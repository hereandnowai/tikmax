/**
 * The markets tikmax sells in.
 *
 * Every country here has French as an official or working language. The list is
 * the client-side mirror of `public.countries`; the database is the source of
 * truth for cities and routes, but the app needs currency, dialling code and
 * wallet data offline (a traveller may open the app with no data credit).
 *
 * Wallet order matters: the research shows checkout must lead with the wallet
 * that actually dominates each corridor, not an alphabetical list. `wallets` is
 * therefore ordered by real market share in that country, strongest first.
 */

export type CurrencyCode =
  | 'XOF' | 'XAF' | 'MAD' | 'DZD' | 'TND' | 'MRU'
  | 'GNF' | 'CDF' | 'MGA' | 'RWF' | 'BIF' | 'DJF';

export type WalletCode =
  | 'WAVE' | 'ORANGE_MONEY' | 'MTN_MOMO' | 'MOOV_MONEY' | 'FREE_MONEY' | 'WIZALL'
  | 'AIRTEL_MONEY' | 'MPESA' | 'INWI_MONEY' | 'MT_CASH' | 'CIH_PAY' | 'D17'
  | 'FLOUCI' | 'BARIDIMOB' | 'SAMA_MONEY' | 'CASH_COUNTER' | 'CARD';

/** Economic bloc — drives which cross-border corridors need a manifest. */
export type Bloc = 'UEMOA' | 'CEMAC' | 'MAGHREB' | 'EAC' | 'OTHER';

export interface Country {
  /** ISO 3166-1 alpha-2. Primary key everywhere in the app and the database. */
  code: string;
  /** Endonym, in French. This is what the UI shows by default. */
  nameFr: string;
  nameEn: string;
  flag: string;
  currency: CurrencyCode;
  /** International dialling prefix, with the plus. */
  dialCode: string;
  /** Digits after the dialling code in a valid national mobile number. */
  phoneDigits: number;
  /** IANA zone. Departure times are stored local to the trip's origin country. */
  timezone: string;
  bloc: Bloc;
  /** Ordered by real market share; the checkout sheet renders them in this order. */
  wallets: WalletCode[];
}

export const COUNTRIES: readonly Country[] = [
  // ---- UEMOA (West African CFA franc, one regulator: BCEAO) -----------------
  { code: 'CI', nameFr: "Côte d'Ivoire", nameEn: "Côte d'Ivoire", flag: '🇨🇮', currency: 'XOF', dialCode: '+225', phoneDigits: 10, timezone: 'Africa/Abidjan',     bloc: 'UEMOA', wallets: ['ORANGE_MONEY', 'WAVE', 'MTN_MOMO', 'MOOV_MONEY', 'CASH_COUNTER'] },
  { code: 'SN', nameFr: 'Sénégal',        nameEn: 'Senegal',        flag: '🇸🇳', currency: 'XOF', dialCode: '+221', phoneDigits: 9,  timezone: 'Africa/Dakar',       bloc: 'UEMOA', wallets: ['WAVE', 'ORANGE_MONEY', 'FREE_MONEY', 'WIZALL', 'CASH_COUNTER'] },
  { code: 'BF', nameFr: 'Burkina Faso',   nameEn: 'Burkina Faso',   flag: '🇧🇫', currency: 'XOF', dialCode: '+226', phoneDigits: 8,  timezone: 'Africa/Ouagadougou', bloc: 'UEMOA', wallets: ['ORANGE_MONEY', 'MOOV_MONEY', 'WAVE', 'CASH_COUNTER'] },
  { code: 'ML', nameFr: 'Mali',           nameEn: 'Mali',           flag: '🇲🇱', currency: 'XOF', dialCode: '+223', phoneDigits: 8,  timezone: 'Africa/Bamako',      bloc: 'UEMOA', wallets: ['ORANGE_MONEY', 'MOOV_MONEY', 'SAMA_MONEY', 'WAVE', 'CASH_COUNTER'] },
  { code: 'TG', nameFr: 'Togo',           nameEn: 'Togo',           flag: '🇹🇬', currency: 'XOF', dialCode: '+228', phoneDigits: 8,  timezone: 'Africa/Lome',        bloc: 'UEMOA', wallets: ['MOOV_MONEY', 'MTN_MOMO', 'CASH_COUNTER'] },
  { code: 'BJ', nameFr: 'Bénin',          nameEn: 'Benin',          flag: '🇧🇯', currency: 'XOF', dialCode: '+229', phoneDigits: 10, timezone: 'Africa/Porto-Novo',  bloc: 'UEMOA', wallets: ['MTN_MOMO', 'MOOV_MONEY', 'CASH_COUNTER'] },
  { code: 'NE', nameFr: 'Niger',          nameEn: 'Niger',          flag: '🇳🇪', currency: 'XOF', dialCode: '+227', phoneDigits: 8,  timezone: 'Africa/Niamey',      bloc: 'UEMOA', wallets: ['AIRTEL_MONEY', 'MOOV_MONEY', 'ORANGE_MONEY', 'CASH_COUNTER'] },
  { code: 'GW', nameFr: 'Guinée-Bissau',  nameEn: 'Guinea-Bissau',  flag: '🇬🇼', currency: 'XOF', dialCode: '+245', phoneDigits: 9,  timezone: 'Africa/Bissau',      bloc: 'UEMOA', wallets: ['ORANGE_MONEY', 'MTN_MOMO', 'CASH_COUNTER'] },

  // ---- CEMAC (Central African CFA franc) -----------------------------------
  { code: 'CM', nameFr: 'Cameroun',       nameEn: 'Cameroon',       flag: '🇨🇲', currency: 'XAF', dialCode: '+237', phoneDigits: 9,  timezone: 'Africa/Douala',      bloc: 'CEMAC', wallets: ['MTN_MOMO', 'ORANGE_MONEY', 'CASH_COUNTER'] },
  { code: 'GA', nameFr: 'Gabon',          nameEn: 'Gabon',          flag: '🇬🇦', currency: 'XAF', dialCode: '+241', phoneDigits: 8,  timezone: 'Africa/Libreville',  bloc: 'CEMAC', wallets: ['AIRTEL_MONEY', 'MOOV_MONEY', 'CASH_COUNTER'] },
  { code: 'CG', nameFr: 'Congo',          nameEn: 'Republic of the Congo', flag: '🇨🇬', currency: 'XAF', dialCode: '+242', phoneDigits: 9, timezone: 'Africa/Brazzaville', bloc: 'CEMAC', wallets: ['AIRTEL_MONEY', 'MTN_MOMO', 'CASH_COUNTER'] },
  { code: 'TD', nameFr: 'Tchad',          nameEn: 'Chad',           flag: '🇹🇩', currency: 'XAF', dialCode: '+235', phoneDigits: 8,  timezone: 'Africa/Ndjamena',    bloc: 'CEMAC', wallets: ['AIRTEL_MONEY', 'MOOV_MONEY', 'CASH_COUNTER'] },
  { code: 'CF', nameFr: 'Centrafrique',   nameEn: 'Central African Republic', flag: '🇨🇫', currency: 'XAF', dialCode: '+236', phoneDigits: 8, timezone: 'Africa/Bangui', bloc: 'CEMAC', wallets: ['ORANGE_MONEY', 'MOOV_MONEY', 'CASH_COUNTER'] },

  // ---- Maghreb -------------------------------------------------------------
  { code: 'MA', nameFr: 'Maroc',          nameEn: 'Morocco',        flag: '🇲🇦', currency: 'MAD', dialCode: '+212', phoneDigits: 9,  timezone: 'Africa/Casablanca',  bloc: 'MAGHREB', wallets: ['ORANGE_MONEY', 'INWI_MONEY', 'MT_CASH', 'CIH_PAY', 'CARD', 'CASH_COUNTER'] },
  { code: 'DZ', nameFr: 'Algérie',        nameEn: 'Algeria',        flag: '🇩🇿', currency: 'DZD', dialCode: '+213', phoneDigits: 9,  timezone: 'Africa/Algiers',     bloc: 'MAGHREB', wallets: ['BARIDIMOB', 'CARD', 'CASH_COUNTER'] },
  { code: 'TN', nameFr: 'Tunisie',        nameEn: 'Tunisia',        flag: '🇹🇳', currency: 'TND', dialCode: '+216', phoneDigits: 8,  timezone: 'Africa/Tunis',       bloc: 'MAGHREB', wallets: ['D17', 'FLOUCI', 'CARD', 'CASH_COUNTER'] },
  { code: 'MR', nameFr: 'Mauritanie',     nameEn: 'Mauritania',     flag: '🇲🇷', currency: 'MRU', dialCode: '+222', phoneDigits: 8,  timezone: 'Africa/Nouakchott',  bloc: 'OTHER',   wallets: ['MOOV_MONEY', 'CASH_COUNTER'] },

  // ---- Rest of Francophone Africa -----------------------------------------
  { code: 'GN', nameFr: 'Guinée',         nameEn: 'Guinea',         flag: '🇬🇳', currency: 'GNF', dialCode: '+224', phoneDigits: 9,  timezone: 'Africa/Conakry',     bloc: 'OTHER', wallets: ['ORANGE_MONEY', 'MTN_MOMO', 'CASH_COUNTER'] },
  { code: 'CD', nameFr: 'RD Congo',       nameEn: 'DR Congo',       flag: '🇨🇩', currency: 'CDF', dialCode: '+243', phoneDigits: 9,  timezone: 'Africa/Kinshasa',    bloc: 'OTHER', wallets: ['MPESA', 'ORANGE_MONEY', 'AIRTEL_MONEY', 'CASH_COUNTER'] },
  { code: 'MG', nameFr: 'Madagascar',     nameEn: 'Madagascar',     flag: '🇲🇬', currency: 'MGA', dialCode: '+261', phoneDigits: 9,  timezone: 'Indian/Antananarivo', bloc: 'OTHER', wallets: ['MPESA', 'ORANGE_MONEY', 'AIRTEL_MONEY', 'CASH_COUNTER'] },
  { code: 'RW', nameFr: 'Rwanda',         nameEn: 'Rwanda',         flag: '🇷🇼', currency: 'RWF', dialCode: '+250', phoneDigits: 9,  timezone: 'Africa/Kigali',      bloc: 'EAC',   wallets: ['MTN_MOMO', 'AIRTEL_MONEY', 'CASH_COUNTER'] },
  { code: 'BI', nameFr: 'Burundi',        nameEn: 'Burundi',        flag: '🇧🇮', currency: 'BIF', dialCode: '+257', phoneDigits: 8,  timezone: 'Africa/Bujumbura',   bloc: 'EAC',   wallets: ['AIRTEL_MONEY', 'CASH_COUNTER'] },
  { code: 'DJ', nameFr: 'Djibouti',       nameEn: 'Djibouti',       flag: '🇩🇯', currency: 'DJF', dialCode: '+253', phoneDigits: 8,  timezone: 'Africa/Djibouti',    bloc: 'OTHER', wallets: ['CASH_COUNTER', 'CARD'] },
] as const;

const BY_CODE = new Map(COUNTRIES.map((c) => [c.code, c]));

export function getCountry(code: string | null | undefined): Country | undefined {
  return code ? BY_CODE.get(code.toUpperCase()) : undefined;
}

/** Never throws — falls back to Côte d'Ivoire, the pilot corridor. */
export function countryOrDefault(code: string | null | undefined): Country {
  return getCountry(code) ?? BY_CODE.get('CI')!;
}

/** Countries sorted the way a French speaker expects (accent-insensitive). */
export const COUNTRIES_ALPHABETICAL: readonly Country[] = [...COUNTRIES].sort((a, b) =>
  a.nameFr.localeCompare(b.nameFr, 'fr'),
);

/**
 * Two countries share a currency and a regulator, so a cross-border ticket
 * between them settles in one currency and needs no FX line on the receipt.
 */
export function sharesCurrency(a: string, b: string): boolean {
  const ca = getCountry(a);
  const cb = getCountry(b);
  return !!ca && !!cb && ca.currency === cb.currency;
}

/**
 * ECOWAS/WARSO requires a passenger manifest with an identity document on
 * cross-border journeys. Domestic trips do not need one.
 */
export function requiresManifest(fromCountry: string, toCountry: string): boolean {
  return fromCountry.toUpperCase() !== toCountry.toUpperCase();
}

export const WALLET_LABEL: Record<WalletCode, string> = {
  WAVE: 'Wave',
  ORANGE_MONEY: 'Orange Money',
  MTN_MOMO: 'MTN MoMo',
  MOOV_MONEY: 'Moov Money',
  FREE_MONEY: 'Free Money',
  WIZALL: 'Wizall Money',
  AIRTEL_MONEY: 'Airtel Money',
  MPESA: 'M-Pesa',
  INWI_MONEY: 'inwi money',
  MT_CASH: 'MT Cash',
  CIH_PAY: 'CIH Pay',
  D17: 'D17',
  FLOUCI: 'Flouci',
  BARIDIMOB: 'BaridiMob',
  SAMA_MONEY: 'SAMA Money',
  CASH_COUNTER: 'wallet.cash',
  CARD: 'wallet.card',
};
