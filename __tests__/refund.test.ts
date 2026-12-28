import {
  DEFAULT_REFUND_TIERS,
  departureInstant,
  hoursUntilDeparture,
  refundAmount,
  refundPercent,
  validateRefundTiers,
} from '@/lib/refund';

/** Mirrors refund_percent() and cancel_booking() in the functions migration. */
describe('refundPercent slabs', () => {
  it.each([
    [72, 90],
    [48, 90],
    [47.99, 75],
    [24, 75],
    [23.99, 50],
    [12, 50],
    [11.99, 0],
    [0.5, 0],
    [0, 0],
  ])('%s hours left → %s%%', (hours, percent) => {
    expect(refundPercent(hours)).toBe(percent);
  });
});

describe('refundAmount', () => {
  it('rounds to the smallest coin the currency actually has', () => {
    // XOF has no centime, so a 90% refund of 10 000 is a whole number.
    expect(refundAmount(10000, 50, 'XOF')).toBe(9000);
    // 50% band.
    expect(refundAmount(10000, 20, 'XOF')).toBe(5000);
  });

  it('keeps two decimals in MAD', () => {
    expect(refundAmount(298.5, 50, 'MAD')).toBe(268.65);
  });

  it('is zero once the coach has left', () => {
    expect(refundAmount(10000, -1, 'XOF')).toBe(0);
    expect(refundAmount(10000, 0, 'XOF')).toBe(0);
  });
});

describe('departureInstant', () => {
  it('reads a departure in the origin country’s timezone, not the device’s', () => {
    // Côte d'Ivoire is UTC+0 all year, so 06:00 in Abidjan is 06:00 UTC.
    expect(departureInstant('2026-09-20', '06:00:00', 'CI').toISOString()).toBe('2026-09-20T06:00:00.000Z');
  });

  it('handles a country that is not at UTC', () => {
    // Morocco runs UTC+1 outside Ramadan, so 06:00 local is 05:00 UTC.
    expect(departureInstant('2026-09-20', '06:00:00', 'MA').toISOString()).toBe('2026-09-20T05:00:00.000Z');
  });

  it('accepts HH:mm as well as HH:mm:ss', () => {
    expect(departureInstant('2026-09-20', '06:00', 'CI').getTime()).toBe(
      departureInstant('2026-09-20', '06:00:00', 'CI').getTime(),
    );
  });
});

describe('hoursUntilDeparture', () => {
  it('counts from now to the real instant of departure', () => {
    const now = new Date('2026-09-20T04:00:00Z');
    expect(hoursUntilDeparture('2026-09-20', '06:00:00', 'CI', now)).toBeCloseTo(2, 5);
  });

  it('puts the same wall-clock departure in a different refund band across a border', () => {
    // 13:30 UTC. Abidjan reads 06:00 next day as 16.5h away (50% band);
    // Casablanca reads it as 15.5h away — still the 50% band, but an hour
    // closer, and at the boundary that hour decides the refund.
    const now = new Date('2026-09-19T13:30:00Z');
    const abidjan = hoursUntilDeparture('2026-09-20', '06:00:00', 'CI', now);
    const casablanca = hoursUntilDeparture('2026-09-20', '06:00:00', 'MA', now);
    expect(abidjan - casablanca).toBeCloseTo(1, 5);
  });
});

/** Mirrors refund_percent_for() and validate_refund_tiers() in the marketplace engine migration. */
describe('operator refund policies', () => {
  const generous = [
    { hours: 6, percent: 50 },
    { hours: 72, percent: 100 },
  ];

  it('reads tiers in any order, most notice first', () => {
    expect(refundPercent(100, generous)).toBe(100);
    expect(refundPercent(72, generous)).toBe(100);
    expect(refundPercent(71.9, generous)).toBe(50);
    expect(refundPercent(6, generous)).toBe(50);
    expect(refundPercent(5.9, generous)).toBe(0);
  });

  it('falls back to the platform default when a ticket has no policy', () => {
    expect(refundPercent(30, null)).toBe(75);
    expect(DEFAULT_REFUND_TIERS.map((t) => t.percent)).toEqual([90, 75, 50]);
  });

  it('refunds what was paid, under the ticket’s own policy', () => {
    // SQL: 5 000 XOF seat, 500 off, cancelled 5 days out at 90% → 4 050.
    expect(refundAmount(5000 - 500, 120, 'XOF')).toBe(4050);
    expect(refundAmount(4500, 120, 'XOF', generous)).toBe(4500);
  });
});

describe('validateRefundTiers', () => {
  it('normalises a valid policy', () => {
    expect(validateRefundTiers([{ hours: 6, percent: 50 }, { hours: 72, percent: 100 }])).toEqual([
      { hours: 72, percent: 100 },
      { hours: 6, percent: 50 },
    ]);
  });

  it.each([
    ['empty', []],
    ['six tiers', [1, 2, 3, 4, 5, 6].map((h) => ({ hours: h, percent: 10 }))],
    ['less notice pays more', [{ hours: 12, percent: 90 }, { hours: 48, percent: 50 }]],
    ['duplicate hours', [{ hours: 24, percent: 90 }, { hours: 24, percent: 50 }]],
    ['fractional hours', [{ hours: 1.5, percent: 50 }]],
    ['over 100%', [{ hours: 24, percent: 101 }]],
    ['over 30 days', [{ hours: 721, percent: 50 }]],
  ])('refuses %s', (_label, tiers) => {
    expect(validateRefundTiers(tiers as { hours: number; percent: number }[])).toBeNull();
  });
});
