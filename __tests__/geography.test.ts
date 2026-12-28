import { COUNTRIES, countryOrDefault, getCountry, requiresManifest, sharesCurrency, WALLET_LABEL } from '@/constants/geography';
import { MINOR_UNITS } from '@/lib/money';

describe('country catalogue', () => {
  it('has a unique ISO code per country', () => {
    const codes = COUNTRIES.map((x) => x.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('knows a minor-unit rule for every currency it sells in', () => {
    for (const country of COUNTRIES) {
      expect({ code: country.code, known: country.currency in MINOR_UNITS }).toEqual({
        code: country.code,
        known: true,
      });
    }
  });

  it('has a label for every wallet any country offers', () => {
    for (const country of COUNTRIES) {
      for (const wallet of country.wallets) {
        expect({ wallet, known: wallet in WALLET_LABEL }).toEqual({ wallet, known: true });
      }
    }
  });

  it('offers a way to pay in every market', () => {
    for (const country of COUNTRIES) expect(country.wallets.length).toBeGreaterThan(0);
  });

  it('gives every country a plausible dialling plan', () => {
    for (const country of COUNTRIES) {
      expect(country.dialCode.startsWith('+')).toBe(true);
      expect(country.phoneDigits).toBeGreaterThanOrEqual(8);
      expect(country.phoneDigits).toBeLessThanOrEqual(10);
    }
  });

  it('puts the eight UEMOA states on the same currency', () => {
    const uemoa = COUNTRIES.filter((x) => x.bloc === 'UEMOA');
    expect(uemoa).toHaveLength(8);
    for (const country of uemoa) expect(country.currency).toBe('XOF');
  });
});

describe('lookup', () => {
  it('is case-insensitive', () => {
    expect(getCountry('ci')?.code).toBe('CI');
    expect(getCountry('CI')?.code).toBe('CI');
  });

  it('falls back to the pilot corridor rather than throwing', () => {
    expect(countryOrDefault('ZZ').code).toBe('CI');
    expect(countryOrDefault(null).code).toBe('CI');
  });
});

describe('cross-border rules', () => {
  it('requires a manifest only between two countries', () => {
    expect(requiresManifest('SN', 'ML')).toBe(true);
    expect(requiresManifest('CI', 'CI')).toBe(false);
    expect(requiresManifest('ci', 'CI')).toBe(false);
  });

  it('knows when a cross-border fare needs no currency conversion', () => {
    // Both in UEMOA, both XOF.
    expect(sharesCurrency('SN', 'ML')).toBe(true);
    // XOF and MAD.
    expect(sharesCurrency('CI', 'MA')).toBe(false);
  });
});
