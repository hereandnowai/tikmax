import { translate, type Language, type TranslationKey } from '@/i18n';
import { currentLanguage } from '@/store/settingsStore';

/**
 * Turns whatever the database or the network threw into a sentence a traveller
 * can act on, in their language.
 *
 * Every RPC in `supabase/migrations` raises a stable, uppercase error code
 * (`SEAT_UNAVAILABLE`, `HOLD_EXPIRED`, …) precisely so this mapping can exist:
 * the server never has to know what language anyone is reading in, and the app
 * never has to parse a sentence. Anything unmapped falls through to a generic
 * message rather than showing a Postgres error to a passenger.
 */
const CODE_TO_KEY: Record<string, TranslationKey> = {
  SEAT_UNAVAILABLE: 'error.seatTaken',
  NOT_AUTHENTICATED: 'error.notAuthenticated',
  FORBIDDEN: 'error.forbidden',
  ALREADY_DEPARTED: 'error.alreadyDeparted',
  ALREADY_CANCELLED: 'error.alreadyCancelled',
  TRIP_NOT_FOUND: 'error.tripNotFound',
  BOOKING_NOT_FOUND: 'error.notFound',
  INTENT_NOT_FOUND: 'error.notFound',
  HOLD_EXPIRED: 'error.holdExpired',
  INTENT_CLOSED: 'error.paymentFailed',
  OPERATOR_UNAVAILABLE: 'error.operatorSuspended',
  OPERATOR_SUSPENDED: 'error.operatorSuspended',
  ID_DOCUMENT_REQUIRED: 'passengers.errIdNumber',
  LADIES_SEAT: 'error.ladiesSeat',
  INVALID_PASSENGER: 'error.invalidPassenger',
  OFFER_NOT_FOUND: 'error.offerNotFound',
  OFFER_EXPIRED: 'error.offerExpired',
  OFFER_NOT_APPLICABLE: 'error.offerNotApplicable',
  OFFER_MIN_FARE: 'error.offerMinFare',
  OFFER_EXHAUSTED: 'error.offerExhausted',
  OFFER_ALREADY_USED: 'error.offerAlreadyUsed',
  INVALID_RATING: 'error.invalidRating',
  REVIEW_TOO_EARLY: 'error.reviewTooEarly',
  REVIEW_NOT_ALLOWED: 'error.reviewNotAllowed',
  REVIEW_LOCKED: 'error.reviewLocked',
};

/**
 * Codes that only ever reach an operator or an administrator. Where a code
 * carries a detail (`LICENCE_EXPIRED: Koffi Yao`), the message has a
 * `{detail}` placeholder for it.
 */
const BACK_OFFICE_CODES: Record<string, TranslationKey> = {
  NO_OPERATOR: 'op.onboardTitle',
  OPERATOR_NOT_APPROVED: 'op.pendingBanner',
  BUS_HAS_TRIPS: 'op.noTripsBody',
  REASON_REQUIRED: 'error.reasonRequired',
  INVALID_REFUND_POLICY: 'op.policyInvalid',
  CREW_NAME_REQUIRED: 'error.crewNameRequired',
  CREW_NOT_FOUND: 'error.notFound',
  LICENCE_REQUIRED: 'error.licenceRequired',
  LICENCE_EXPIRED: 'error.licenceExpired',
  CREW_DOUBLE_BOOKED: 'error.crewDoubleBooked',
  OFFER_CODE_TAKEN: 'error.offerCodeTaken',
  INVALID_OFFER: 'error.invalidOffer',
  INVALID_CURRENCY: 'error.invalidOffer',
  REFERENCE_REQUIRED: 'error.referenceRequired',
  REFUND_NOT_PENDING: 'error.refundNotPending',
  CITY_NAME_REQUIRED: 'error.cityNameRequired',
  CITY_EXISTS: 'error.cityExists',
  CITY_HAS_TRIPS: 'error.cityHasTrips',
  COUNTRY_HAS_TRIPS: 'error.countryHasTrips',
  INVALID_VAT_RATE: 'error.invalidVatRate',
  INVALID_FEE: 'error.invalidFee',
  INVALID_SETTING: 'error.invalidSetting',
  SETTING_READ_ONLY: 'error.forbidden',
  INVALID_BROADCAST: 'error.invalidBroadcast',
  INVALID_RANGE: 'error.invalidRange',
  INVALID_DATE: 'error.invalidRange',
};

export function isNetworkError(err: unknown): boolean {
  const message = rawMessage(err).toLowerCase();
  return (
    message.includes('network request failed') ||
    message.includes('failed to fetch') ||
    message.includes('timeout')
  );
}

function rawMessage(err: unknown): string {
  if (!err) return '';
  if (typeof err === 'string') return err;
  if (typeof err === 'object' && err !== null) {
    const e = err as { message?: unknown; error_description?: unknown; details?: unknown };
    return String(e.message ?? e.error_description ?? e.details ?? '');
  }
  return String(err);
}

export function errorMessage(err: unknown, lang: Language = currentLanguage()): string {
  const message = rawMessage(err);
  if (!message) return translate(lang, 'error.generic');
  if (isNetworkError(err)) return translate(lang, 'error.network');

  // Our own codes arrive as `CODE` or `CODE: detail`.
  const code = message.split(':')[0].trim().toUpperCase();
  const detail = message.includes(':') ? message.slice(message.indexOf(':') + 1).trim() : '';
  const key = CODE_TO_KEY[code] ?? BACK_OFFICE_CODES[code];
  if (key) return translate(lang, key, { detail });

  // Supabase Auth speaks English regardless of the app's language.
  if (message.includes('Invalid login credentials')) return translate(lang, 'error.badCredentials');
  if (message.includes('User already registered')) return translate(lang, 'auth.hasAccount');
  if (message.includes('Password should be')) return translate(lang, 'auth.passwordTooShort');
  if (message.includes('Unable to validate email')) return translate(lang, 'auth.invalidEmail');

  // A message we do not recognise is far more likely to be a Postgres detail
  // string than something a traveller should read.
  return /^[A-Z_]+$/.test(code) ? translate(lang, 'error.generic') : message;
}

/** The stable server code an error carries (`OFFER_EXHAUSTED`), or ''. */
export function errorCode(err: unknown): string {
  const code = rawMessage(err).split(':')[0].trim().toUpperCase();
  return /^[A-Z_]+$/.test(code) ? code : '';
}

/** The seat id a `SEAT_UNAVAILABLE: 12` error names, if it named one. */
export function conflictingSeat(err: unknown): string | null {
  const parts = rawMessage(err).split(':');
  return parts.length > 1 && parts[0].trim() === 'SEAT_UNAVAILABLE' ? parts[1].trim() : null;
}
