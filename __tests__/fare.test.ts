import type { CurrencyCode } from '@/constants/geography';
import { computeFare, emptyFare, offerDiscount, seatFare, type FareInputs } from '@/lib/fare';

/**
 * These tests exist to pin the client-side fare preview to `quote_fare()` in
 * supabase/migrations/20260919100300_tikmax_functions.sql. If a rule changes
 * in one place and not the other, a traveller sees one price and is charged
 * another — so the numbers below were taken from running the SQL.
 */

/** Côte d'Ivoire: XOF has no minor unit, VAT 18%, 300 XOF booking fee. */
const CI: FareInputs = {
  baseFare: 5000,
  sleeperMultiplier: 1.35,
  currency: 'XOF' as CurrencyCode,
  vatRate: 0.18,
  bookingFeePerSeat: 300,
};

/** Morocco: MAD has two minor units, VAT 20%, 5 DH booking fee. */
const MA: FareInputs = {
  baseFare: 120,
  sleeperMultiplier: 1.35,
  currency: 'MAD' as CurrencyCode,
  vatRate: 0.2,
  bookingFeePerSeat: 5,
};

describe('seatFare', () => {
  it('charges the base fare for a seat', () => {
    expect(seatFare(5000, 1.35, 'seater', 'XOF')).toBe(5000);
  });

  it('applies the multiplier to a berth and rounds to whole francs', () => {
    // 5000 × 1.35 = 6750 exactly; there is no CFA centime to round to.
    expect(seatFare(5000, 1.35, 'sleeper', 'XOF')).toBe(6750);
    expect(seatFare(4999, 1.35, 'sleeper', 'XOF')).toBe(Math.round(4999 * 1.35));
  });

  it('keeps two decimals in a currency that has them', () => {
    expect(seatFare(120, 1.35, 'sleeper', 'MAD')).toBe(162);
    expect(seatFare(33.33, 1.5, 'sleeper', 'MAD')).toBe(50);
  });
});

describe('computeFare', () => {
  it('matches the server quote for two seats in XOF', () => {
    const fare = computeFare([{ kind: 'seater' }, { kind: 'seater' }], CI);
    // Verified against: select public.quote_fare(<trip>, array['1','2']);
    //   {"fare": 10000, "booking_fee": 600, "tax": 1800, "total": 12400}
    expect(fare.fare).toBe(10000);
    expect(fare.bookingFee).toBe(600);
    expect(fare.tax).toBe(1800);
    expect(fare.total).toBe(12400);
    expect(fare.seatCount).toBe(2);
  });

  it('matches the server quote for two seats in MAD', () => {
    const fare = computeFare([{ kind: 'seater' }, { kind: 'seater' }], MA);
    //   {"fare": 240.00, "booking_fee": 10.00, "tax": 48.00, "total": 298.00}
    expect(fare.fare).toBe(240);
    expect(fare.bookingFee).toBe(10);
    expect(fare.tax).toBe(48);
    expect(fare.total).toBe(298);
  });

  it('mixes seats and berths', () => {
    const fare = computeFare([{ kind: 'seater' }, { kind: 'sleeper' }], CI);
    expect(fare.fare).toBe(5000 + 6750);
    expect(fare.bookingFee).toBe(600);
    expect(fare.tax).toBe(Math.round(11750 * 0.18));
  });

  it('taxes the seat fare only — never the booking fee', () => {
    const fare = computeFare([{ kind: 'seater' }], CI);
    expect(fare.tax).toBe(Math.round(5000 * 0.18));
    expect(fare.total).toBe(5000 + 300 + 900);
  });

  it('is zero with no seats', () => {
    const fare = computeFare([], CI);
    expect(fare.total).toBe(0);
    expect(fare.seatCount).toBe(0);
  });
});

describe('emptyFare', () => {
  it('gives a renderable zero in the right currency', () => {
    const fare = emptyFare('XOF', 0.18);
    expect(fare.total).toBe(0);
    expect(fare.currency).toBe('XOF');
    expect(fare.vatRate).toBe(0.18);
  });
});

/**
 * Promo codes. Figures from running the marketplace migrations against a
 * throwaway Postgres: initiate_payment with BIENVENUE (10%, capped at 800)
 * on two 5 000 XOF seats, and LAGUNE500 (500 flat) on one.
 */
describe('offerDiscount', () => {
  const pct = { discountType: 'PERCENT' as const, discountValue: 10, maxDiscount: 800, currency: 'XOF' as CurrencyCode };

  it('takes a percentage, capped', () => {
    expect(offerDiscount(pct, 10000)).toBe(800);
    expect(offerDiscount(pct, 5000)).toBe(500);
  });

  it('rounds a percentage to the currency', () => {
    expect(offerDiscount({ ...pct, maxDiscount: null }, 4999)).toBe(500);
    expect(offerDiscount({ ...pct, maxDiscount: null, currency: 'MAD' as CurrencyCode }, 123.45)).toBe(12.35);
  });

  it('never takes more than the fare', () => {
    expect(offerDiscount({ ...pct, discountType: 'FLAT', discountValue: 9000 }, 5000)).toBe(5000);
  });
});

describe('computeFare with a discount', () => {
  it('charges VAT on the discounted seat fare, and leaves the fee alone', () => {
    // SQL: {"fare": 10000, "discount": 800, "tax": 1656, "total": 11456}
    const fare = computeFare([{ kind: 'seater' }, { kind: 'seater' }], CI, 800);
    expect(fare.discount).toBe(800);
    expect(fare.bookingFee).toBe(600);
    expect(fare.tax).toBe(1656);
    expect(fare.total).toBe(11456);
  });

  it('matches the operator-funded flat code', () => {
    // SQL: intent amount 5610 for one seat with LAGUNE500.
    expect(computeFare([{ kind: 'seater' }], CI, 500).total).toBe(5610);
  });

  it('clamps a discount to the fare', () => {
    const fare = computeFare([{ kind: 'seater' }], CI, 99999);
    expect(fare.discount).toBe(5000);
    expect(fare.tax).toBe(0);
    expect(fare.total).toBe(300);
  });

  it('is unchanged with no discount', () => {
    expect(computeFare([{ kind: 'seater' }, { kind: 'seater' }], CI).total).toBe(12400);
  });
});
