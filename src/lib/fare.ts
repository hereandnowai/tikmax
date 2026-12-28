import type { CurrencyCode } from '@/constants/geography';
import { roundToMinorUnit } from '@/lib/money';
import type { SeatKind } from '@/types/domain';

/**
 * Client-side fare preview.
 *
 * This mirrors `seat_fare()` and `quote_fare()` in
 * `supabase/migrations/20260919100300_tikmax_functions.sql`, and
 * `offer_discount()` / `quote_with_discount()` in
 * `supabase/migrations/20260923100100_tikmax_marketplace_engine.sql`. The database is
 * the authority — every price a traveller actually pays is recomputed there at
 * sale time — but the seat map has to show a running total without a round
 * trip per tap, so the same arithmetic lives here.
 *
 * `__tests__/fare.test.ts` pins the two together. If you change one, change
 * both, and the test will tell you if you forgot.
 */

export function seatFare(
  baseFare: number,
  sleeperMultiplier: number,
  kind: SeatKind,
  currency: CurrencyCode,
): number {
  return roundToMinorUnit(kind === 'sleeper' ? baseFare * sleeperMultiplier : baseFare, currency);
}

export interface FareBreakdown {
  /** Sum of the seat fares, before discount, fee and tax. */
  fare: number;
  /** Promo-code discount, taken off the seat fare. Zero without a code. */
  discount: number;
  bookingFee: number;
  tax: number;
  total: number;
  seatCount: number;
  currency: CurrencyCode;
  /** As a fraction: 0.18, not 18. Carried so the UI can label the tax line. */
  vatRate: number;
}

export interface FareInputs {
  baseFare: number;
  sleeperMultiplier: number;
  currency: CurrencyCode;
  /** From the country of departure, not a global constant. */
  vatRate: number;
  bookingFeePerSeat: number;
}

/**
 * A discount is taken off the seat fare only. VAT is then charged on what the
 * traveller actually pays for the seat, so it is computed after the discount;
 * the booking fee is untouched.
 */
export function computeFare(seats: { kind: SeatKind }[], inputs: FareInputs, discount = 0): FareBreakdown {
  const { baseFare, sleeperMultiplier, currency, vatRate, bookingFeePerSeat } = inputs;
  const fare = seats.reduce((sum, s) => sum + seatFare(baseFare, sleeperMultiplier, s.kind, currency), 0);
  const off = Math.min(Math.max(0, discount), fare);
  const bookingFee = roundToMinorUnit(bookingFeePerSeat * seats.length, currency);
  const tax = roundToMinorUnit((fare - off) * vatRate, currency);
  return {
    fare,
    discount: off,
    bookingFee,
    tax,
    total: roundToMinorUnit(fare - off + bookingFee + tax, currency),
    seatCount: seats.length,
    currency,
    vatRate,
  };
}

/** An empty basket, so a screen can render a fare row before seats are picked. */
export function emptyFare(currency: CurrencyCode, vatRate = 0): FareBreakdown {
  return { fare: 0, discount: 0, bookingFee: 0, tax: 0, total: 0, seatCount: 0, currency, vatRate };
}

export interface OfferTerms {
  discountType: 'PERCENT' | 'FLAT';
  /** PERCENT: 1–90. FLAT: an amount in `currency`. */
  discountValue: number;
  /** Cap on a PERCENT discount. */
  maxDiscount: number | null;
  currency: CurrencyCode;
}

/** What an offer takes off a seat fare. Never more than the fare itself. */
export function offerDiscount(terms: OfferTerms, fare: number): number {
  const raw =
    terms.discountType === 'PERCENT'
      ? Math.min(roundToMinorUnit((fare * terms.discountValue) / 100, terms.currency), terms.maxDiscount ?? fare)
      : roundToMinorUnit(terms.discountValue, terms.currency);
  return Math.min(fare, raw);
}
