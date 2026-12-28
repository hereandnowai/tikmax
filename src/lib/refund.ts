import { countryOrDefault } from '@/constants/geography';
import type { CurrencyCode } from '@/constants/geography';
import { roundToMinorUnit } from '@/lib/money';

/**
 * Cancellation policy, mirroring `refund_percent_for()` and
 * `validate_refund_tiers()` in
 * `supabase/migrations/20260923100100_tikmax_marketplace_engine.sql`.
 *
 * A policy is a list of tiers, most notice first. Cancelling with at least
 * `hours` to go returns `percent` of the seat fare; below the last tier,
 * nothing. Each operator may set its own; the one in force at the moment of
 * sale is frozen onto the ticket, so this function is always given the
 * ticket's own tiers, not the operator's current ones.
 *
 * Only the seat fare is refunded. The booking fee and VAT are not — the fee
 * has been spent and the tax has been remitted.
 */
export interface RefundTier {
  hours: number;
  percent: number;
}

/** The platform default, and the policy every ticket sold before 2026-09-23 carries. */
export const DEFAULT_REFUND_TIERS: RefundTier[] = [
  { hours: 48, percent: 90 },
  { hours: 24, percent: 75 },
  { hours: 12, percent: 50 },
];

export function refundPercent(hoursLeft: number, tiers: RefundTier[] | null = DEFAULT_REFUND_TIERS): number {
  const sorted = [...(tiers ?? DEFAULT_REFUND_TIERS)].sort((a, b) => b.hours - a.hours);
  return sorted.find((tier) => hoursLeft >= tier.hours)?.percent ?? 0;
}

/**
 * Checks a policy the way the server will, so the editor can refuse it before
 * sending. Returns the policy normalised (most notice first), or null.
 *
 * One to five tiers; whole hours from 1 to 720, all different; whole percents
 * from 0 to 100; and less notice never earns a bigger refund.
 */
export function validateRefundTiers(tiers: RefundTier[]): RefundTier[] | null {
  if (tiers.length < 1 || tiers.length > 5) return null;
  const sorted = [...tiers].sort((a, b) => b.hours - a.hours);
  for (let i = 0; i < sorted.length; i++) {
    const { hours, percent } = sorted[i];
    if (!Number.isInteger(hours) || !Number.isInteger(percent)) return null;
    if (hours < 1 || hours > 720 || percent < 0 || percent > 100) return null;
    if (i > 0 && (hours === sorted[i - 1].hours || percent > sorted[i - 1].percent)) return null;
  }
  return sorted;
}

/**
 * The instant a coach leaves.
 *
 * A departure time is wall-clock local to the country it leaves from: 06:00 in
 * Dakar and 06:00 in Casablanca are an hour apart, and the difference decides
 * which refund band a cancellation falls into. Resolving it in the device's
 * timezone — which is what `new Date('2026-09-20T06:00:00')` does — puts a
 * traveller in the wrong band as soon as they cross a border, which is exactly
 * when they are most likely to be cancelling.
 */
export function departureInstant(
  travelDate: string,
  departureTime: string,
  countryCode: string,
): Date {
  const hhmmss = departureTime.length === 5 ? `${departureTime}:00` : departureTime;
  const { timezone } = countryOrDefault(countryCode);
  const naive = new Date(`${travelDate}T${hhmmss}Z`);

  try {
    // How far the zone is from UTC at that moment, DST included.
    const zoned = new Date(naive.toLocaleString('en-US', { timeZone: timezone }));
    const utc = new Date(naive.toLocaleString('en-US', { timeZone: 'UTC' }));
    return new Date(naive.getTime() - (zoned.getTime() - utc.getTime()));
  } catch {
    // An unknown zone, or an engine without full ICU. Most of the markets
    // tikmax serves are at UTC+0, so that is the least wrong fallback.
    return naive;
  }
}

export function hoursUntilDeparture(
  travelDate: string,
  departureTime: string,
  countryCode: string,
  now: Date = new Date(),
): number {
  return (departureInstant(travelDate, departureTime, countryCode).getTime() - now.getTime()) / 3_600_000;
}

/**
 * `seatFare` is what the traveller paid for the seats — the gross fare less
 * any promo discount — because that is what a refund is a share of.
 */
export function refundAmount(
  seatFare: number,
  hoursLeft: number,
  currency: CurrencyCode,
  tiers: RefundTier[] | null = DEFAULT_REFUND_TIERS,
): number {
  if (hoursLeft <= 0) return 0;
  return roundToMinorUnit((seatFare * refundPercent(hoursLeft, tiers)) / 100, currency);
}
