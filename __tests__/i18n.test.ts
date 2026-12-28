import { en } from '@/i18n/en';
import { fr } from '@/i18n/fr';
import { formatDuration, parseIsoDate, pluralCategory, translate, translatePlural } from '@/i18n';

describe('dictionaries', () => {
  it('has an English string for every French key', () => {
    const missing = Object.keys(fr).filter((key) => !(key in en));
    expect(missing).toEqual([]);
  });

  it('has no English key that French does not have', () => {
    const extra = Object.keys(en).filter((key) => !(key in fr));
    expect(extra).toEqual([]);
  });

  it('keeps the same placeholders in both languages', () => {
    const placeholders = (s: string) => (s.match(/\{(\w+)\}/g) ?? []).sort();
    for (const key of Object.keys(fr) as (keyof typeof fr)[]) {
      expect({ key, p: placeholders(en[key]) }).toEqual({ key, p: placeholders(fr[key]) });
    }
  });

  it('ships no empty string', () => {
    for (const [key, value] of Object.entries(fr)) expect(`${key}:${value.trim().length > 0}`).toBe(`${key}:true`);
    for (const [key, value] of Object.entries(en)) expect(`${key}:${value.trim().length > 0}`).toBe(`${key}:true`);
  });
});

describe('pluralCategory', () => {
  it('treats zero and one as singular in French', () => {
    expect(pluralCategory(0, 'fr')).toBe('one');
    expect(pluralCategory(1, 'fr')).toBe('one');
    expect(pluralCategory(2, 'fr')).toBe('other');
  });

  it('treats only one as singular in English', () => {
    expect(pluralCategory(0, 'en')).toBe('other');
    expect(pluralCategory(1, 'en')).toBe('one');
  });
});

describe('translate', () => {
  it('interpolates named placeholders', () => {
    expect(translate('fr', 'seats.limitBody', { max: 6 })).toContain('6');
  });

  it('leaves an unknown placeholder alone rather than printing "undefined"', () => {
    expect(translate('fr', 'seats.limitBody', {})).toContain('{max}');
  });

  it('never throws on a key that does not exist', () => {
    // @ts-expect-error deliberately passing an unknown key
    expect(translate('fr', 'nope.not.a.key')).toBe('nope.not.a.key');
  });

  it('picks the right plural form and exposes the count', () => {
    expect(translatePlural('fr', 'results.seatsLeft', 1)).toBe('1 place restante');
    expect(translatePlural('fr', 'results.seatsLeft', 3)).toBe('3 places restantes');
    expect(translatePlural('en', 'results.seatsLeft', 1)).toBe('1 seat left');
    expect(translatePlural('en', 'results.seatsLeft', 0)).toBe('0 seats left');
  });
});

describe('formatDuration', () => {
  it('uses the French convention', () => {
    expect(formatDuration(390, 'fr')).toBe('6 h 30');
    expect(formatDuration(360, 'fr')).toBe('6 h');
  });

  it('uses the English convention', () => {
    expect(formatDuration(390, 'en')).toBe('6h 30m');
  });
});

describe('parseIsoDate', () => {
  it('reads a date string as a local calendar day, not as UTC midnight', () => {
    const date = parseIsoDate('2026-09-19');
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(8);
    expect(date.getDate()).toBe(19);
  });
});
