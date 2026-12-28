import { useCallback, useMemo } from 'react';

import { countryOrDefault } from '@/constants/geography';
import {
  formatDateLong,
  formatDateShort,
  formatDuration,
  translate,
  translatePlural,
  type Language,
  type TParams,
  type TranslationKey,
} from '@/i18n';
import { formatMoney } from '@/lib/money';
import { useSettings } from '@/store/settingsStore';

export interface Translator {
  lang: Language;
  /** Country the app is currently scoped to. */
  country: ReturnType<typeof countryOrDefault>;
  t: (key: TranslationKey, params?: TParams) => string;
  /** Plural form: `tn('results.seatsLeft', 3)` → `3 places restantes`. */
  tn: (baseKey: string, count: number, params?: TParams) => string;
  /** Money in the active country's currency, formatted for the active language. */
  money: (amount: number) => string;
  /** Money in an explicit currency — used when a trip is priced in another market. */
  moneyIn: (amount: number, currency: Parameters<typeof formatMoney>[1]) => string;
  dateShort: (isoDate: string) => string;
  dateLong: (isoDate: string) => string;
  duration: (minutes: number) => string;
}

/**
 * Everything a screen needs to render text: the translator, the plural helper,
 * and the locale-bound date and money formatters. Bundled into one hook so a
 * screen has one import and one re-render trigger rather than four.
 */
export function useT(): Translator {
  const lang = useSettings((s) => s.language);
  const countryCode = useSettings((s) => s.country);
  const country = useMemo(() => countryOrDefault(countryCode), [countryCode]);

  const t = useCallback((key: TranslationKey, params?: TParams) => translate(lang, key, params), [lang]);
  const tn = useCallback(
    (baseKey: string, count: number, params?: TParams) => translatePlural(lang, baseKey, count, params),
    [lang],
  );
  const money = useCallback((amount: number) => formatMoney(amount, country.currency, lang), [country.currency, lang]);
  const moneyIn = useCallback(
    (amount: number, currency: Parameters<typeof formatMoney>[1]) => formatMoney(amount, currency, lang),
    [lang],
  );
  const dateShort = useCallback((isoDate: string) => formatDateShort(isoDate, lang), [lang]);
  const dateLong = useCallback((isoDate: string) => formatDateLong(isoDate, lang), [lang]);
  const duration = useCallback((minutes: number) => formatDuration(minutes, lang), [lang]);

  return useMemo(
    () => ({ lang, country, t, tn, money, moneyIn, dateShort, dateLong, duration }),
    [lang, country, t, tn, money, moneyIn, dateShort, dateLong, duration],
  );
}
