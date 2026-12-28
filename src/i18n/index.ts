import { format as formatDate, formatDistanceToNowStrict } from 'date-fns';
import { enGB, fr as frLocale } from 'date-fns/locale';

import { en } from '@/i18n/en';
import { fr, type TranslationKey } from '@/i18n/fr';

export type { TranslationKey };
export type Language = 'fr' | 'en';

export const LANGUAGES: readonly Language[] = ['fr', 'en'];

const DICTIONARIES: Record<Language, Record<string, string>> = { fr, en };
const DATE_LOCALES = { fr: frLocale, en: enGB } as const;

export type TParams = Record<string, string | number>;

function interpolate(template: string, params?: TParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
  );
}

/**
 * Plural category. French puts 0 and 1 in the singular ("0 place restante"),
 * English puts only 1 there ("0 seats left"). Getting this wrong is the kind of
 * bug that survives a whole launch, so it is a named function with a test.
 */
export function pluralCategory(count: number, lang: Language): 'one' | 'other' {
  const n = Math.abs(count);
  if (lang === 'fr') return n < 2 ? 'one' : 'other';
  return n === 1 ? 'one' : 'other';
}

/**
 * Translate outside a React tree (error mappers, notification payloads).
 * Falls back to French, then to the key itself, and never throws: a missing
 * string must not be able to take a screen down.
 */
export function translate(lang: Language, key: TranslationKey, params?: TParams): string {
  const template = DICTIONARIES[lang]?.[key] ?? DICTIONARIES.fr[key] ?? key;
  return interpolate(template, params);
}

/** Translate a `key_one` / `key_other` pair. `count` is also available as `{count}`. */
export function translatePlural(
  lang: Language,
  baseKey: string,
  count: number,
  params?: TParams,
): string {
  const key = `${baseKey}_${pluralCategory(count, lang)}` as TranslationKey;
  return translate(lang, key, { count, ...params });
}

// ------------------------------------------------------------ date and time

/** 'YYYY-MM-DD' → 'sam. 19 sept.' / 'Sat, 19 Sep'. */
export function formatDateShort(isoDate: string, lang: Language): string {
  return formatDate(parseIsoDate(isoDate), lang === 'fr' ? 'EEE d MMM' : 'EEE, d MMM', {
    locale: DATE_LOCALES[lang],
  });
}

/** 'YYYY-MM-DD' → '19 septembre 2026' / '19 September 2026'. */
export function formatDateLong(isoDate: string, lang: Language): string {
  return formatDate(parseIsoDate(isoDate), 'd MMMM yyyy', { locale: DATE_LOCALES[lang] });
}

export function formatWeekday(date: Date, lang: Language): string {
  return formatDate(date, 'EEEE', { locale: DATE_LOCALES[lang] });
}

export function formatRelative(date: Date, lang: Language): string {
  return formatDistanceToNowStrict(date, { addSuffix: true, locale: DATE_LOCALES[lang] });
}

/**
 * Parses 'YYYY-MM-DD' as a local calendar day.
 * `new Date('2026-09-19')` is parsed as UTC midnight, which is the previous day
 * in the Americas and at UTC-offset zones west of Greenwich — not a hazard in
 * West Africa but a real one for a support agent in another timezone.
 */
export function parseIsoDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

/** Minutes → '6 h 30' / '6h 30m'. */
export function formatDuration(minutes: number, lang: Language): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (lang === 'fr') return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** '06:30:00' → '06:30'. Times are 24-hour everywhere; nobody uses AM/PM here. */
export function hhmm(time: string): string {
  return time.slice(0, 5);
}
