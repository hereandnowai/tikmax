import { getCountry, type CurrencyCode } from '@/constants/geography';

/**
 * Money for a multi-currency, French-first product.
 *
 * Three things bite here and all three are handled below:
 *  1. Minor units differ. XOF and XAF have none (there is no CFA centime in
 *     circulation), TND has three. Rounding a TND fare like an XOF one loses
 *     money; rounding an XOF one to two decimals invents a coin that does not
 *     exist. `MINOR_UNITS` is the single source of truth.
 *  2. Francophone number formatting uses a narrow no-break space for grouping
 *     and a comma for the decimal mark: 12 500,50 — not 12,500.50.
 *  3. `Intl` is present on Hermes but has been patchy on old Android WebViews,
 *     so every path has a hand-rolled fallback and never throws.
 *
 * Amounts are stored and passed around as whole major units for zero-decimal
 * currencies and as decimal numbers otherwise, matching the numeric(12,3)
 * columns in Postgres.
 */

/** Digits after the decimal separator, per ISO 4217. */
export const MINOR_UNITS: Record<CurrencyCode, number> = {
  XOF: 0,
  XAF: 0,
  GNF: 0,
  MGA: 0,
  RWF: 0,
  BIF: 0,
  DJF: 0,
  MAD: 2,
  DZD: 2,
  MRU: 2,
  CDF: 2,
  TND: 3,
};

/**
 * What people actually write on a ticket. `FCFA` is universal in West and
 * Central Africa; nobody writes "XOF" on a receipt.
 */
export const CURRENCY_SYMBOL: Record<CurrencyCode, string> = {
  XOF: 'FCFA',
  XAF: 'FCFA',
  MAD: 'DH',
  DZD: 'DA',
  TND: 'DT',
  MRU: 'UM',
  GNF: 'FG',
  CDF: 'FC',
  MGA: 'Ar',
  RWF: 'FRw',
  BIF: 'FBu',
  DJF: 'FDj',
};

const NNBSP = ' '; // narrow no-break space, the French grouping separator

/** Rounds to the smallest coin that exists in this currency. */
export function roundToMinorUnit(amount: number, currency: CurrencyCode): number {
  const factor = 10 ** MINOR_UNITS[currency];
  return Math.round(amount * factor) / factor;
}

function groupManually(value: number, decimals: number, locale: string): string {
  const fixed = Math.abs(value).toFixed(decimals);
  const [whole, fraction] = fixed.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, locale === 'en' ? ',' : NNBSP);
  const point = locale === 'en' ? '.' : ',';
  const body = fraction ? `${grouped}${point}${fraction}` : grouped;
  return value < 0 ? `-${body}` : body;
}

/** Just the digits, grouped and with the right decimal mark. No symbol. */
export function formatNumber(value: number, currency: CurrencyCode, locale = 'fr'): string {
  const decimals = MINOR_UNITS[currency];
  try {
    return new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(value);
  } catch {
    return groupManually(value, decimals, locale);
  }
}

/**
 * The canonical money string: `12 500 FCFA`, `1 250,00 DH`.
 * The symbol trails the amount in every market tikmax sells in.
 */
export function formatMoney(amount: number, currency: CurrencyCode, locale = 'fr'): string {
  return `${formatNumber(roundToMinorUnit(amount, currency), currency, locale)}${NNBSP}${CURRENCY_SYMBOL[currency]}`;
}

/** Money for a country code rather than a currency code. */
export function formatMoneyForCountry(amount: number, countryCode: string, locale = 'fr'): string {
  const country = getCountry(countryCode);
  return formatMoney(amount, country?.currency ?? 'XOF', locale);
}

/**
 * A phone number as it is written locally: `+225 07 12 34 56 78`.
 * Grouping is by twos, which is how numbers are read aloud across the region.
 */
export function formatPhone(national: string, countryCode: string): string {
  const country = getCountry(countryCode);
  const digits = national.replace(/\D/g, '');
  const pairs = digits.replace(/(\d{2})(?=\d)/g, '$1 ').trim();
  return country ? `${country.dialCode} ${pairs}` : pairs;
}

/**
 * Strips a number down to national digits, tolerating the many ways people type
 * one: `+225 0712345678`, `00225-07 12 34 56 78`, `0712345678`.
 */
export function normalisePhone(input: string, countryCode: string): string {
  const country = getCountry(countryCode);
  let digits = input.replace(/\D/g, '');
  if (!country) return digits;
  const cc = country.dialCode.replace('+', '');
  if (digits.startsWith(`00${cc}`)) digits = digits.slice(2 + cc.length);
  else if (digits.startsWith(cc) && digits.length > country.phoneDigits) digits = digits.slice(cc.length);
  return digits;
}

export function isValidPhone(input: string, countryCode: string): boolean {
  const country = getCountry(countryCode);
  if (!country) return false;
  return normalisePhone(input, countryCode).length === country.phoneDigits;
}
