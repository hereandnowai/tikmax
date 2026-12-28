import { CURRENCY_SYMBOL, MINOR_UNITS, formatMoney, formatNumber, isValidPhone, normalisePhone, roundToMinorUnit } from '@/lib/money';

const NNBSP = ' ';

describe('roundToMinorUnit', () => {
  it('rounds XOF to whole francs — there is no CFA centime', () => {
    expect(roundToMinorUnit(1234.56, 'XOF')).toBe(1235);
    expect(roundToMinorUnit(1234.4, 'XOF')).toBe(1234);
  });

  it('keeps two decimals in MAD and three in TND', () => {
    expect(roundToMinorUnit(1234.567, 'MAD')).toBe(1234.57);
    expect(roundToMinorUnit(1.23456, 'TND')).toBe(1.235);
  });

  it('agrees with the currency_minor_units() table in SQL', () => {
    expect(MINOR_UNITS.XOF).toBe(0);
    expect(MINOR_UNITS.XAF).toBe(0);
    expect(MINOR_UNITS.MAD).toBe(2);
    expect(MINOR_UNITS.TND).toBe(3);
  });
});

describe('formatMoney', () => {
  it('writes what people actually put on a ticket', () => {
    expect(formatMoney(12500, 'XOF', 'fr')).toBe(`12${NNBSP}500${NNBSP}FCFA`);
    expect(CURRENCY_SYMBOL.XOF).toBe('FCFA');
    expect(CURRENCY_SYMBOL.MAD).toBe('DH');
  });

  it('puts the symbol after the amount in both languages', () => {
    expect(formatMoney(120, 'MAD', 'fr').endsWith(`${NNBSP}DH`)).toBe(true);
    expect(formatMoney(120, 'MAD', 'en').endsWith(`${NNBSP}DH`)).toBe(true);
  });

  it('shows no decimals for a zero-decimal currency', () => {
    expect(formatMoney(5000.4, 'XOF', 'fr')).not.toContain(',');
  });
});

describe('formatNumber', () => {
  it('uses a comma for the decimal mark in French', () => {
    expect(formatNumber(1234.5, 'MAD', 'fr')).toContain(',');
  });

  it('uses a point for the decimal mark in English', () => {
    expect(formatNumber(1234.5, 'MAD', 'en')).toContain('.');
  });
});

describe('phone handling', () => {
  it('strips a dialling code typed in any of the usual ways', () => {
    expect(normalisePhone('+225 07 12 34 56 78', 'CI')).toBe('0712345678');
    expect(normalisePhone('00225-0712345678', 'CI')).toBe('0712345678');
    expect(normalisePhone('0712345678', 'CI')).toBe('0712345678');
  });

  it('validates against the country’s own national length', () => {
    // Côte d'Ivoire is 10 digits, Senegal is 9.
    expect(isValidPhone('0712345678', 'CI')).toBe(true);
    expect(isValidPhone('071234567', 'CI')).toBe(false);
    expect(isValidPhone('771234567', 'SN')).toBe(true);
    expect(isValidPhone('7712345678', 'SN')).toBe(false);
  });

  it('rejects a country tikmax does not sell in', () => {
    expect(isValidPhone('0712345678', 'ZZ')).toBe(false);
  });
});
