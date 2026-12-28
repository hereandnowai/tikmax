/**
 * tikmax identity in one place.
 *
 * tikmax is an intercity bus ticketing platform for Francophone Africa. The
 * public-facing product never carries the name, colours or operator names of
 * any other ticketing brand.
 */
const name = 'tikmax';
const legalName = 'tikmax SAS';

export const BRAND = {
  name,
  legalName,
  /** Shown under the wordmark on the sign-in and home screens. */
  taglineKey: 'brand.tagline',
  website: 'tikmax.com',
  supportEmail: 'support@tikmax.com',
  /** Support line, in international format so it dials from any country. */
  supportPhone: '+225 27 20 00 00 00',
  whatsapp: '+225 07 00 00 00 00',
  /** Used for the HMAC ticket payload prefix and PNR prefix. */
  pnrPrefix: 'TKX',
} as const;

/** Default market when a signed-out visitor has never chosen a country. */
export const DEFAULT_COUNTRY = 'CI';

/** French is the product default; English is opt-in from Settings. */
export const DEFAULT_LANGUAGE = 'fr';
