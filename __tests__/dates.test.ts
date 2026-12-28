import { addDays, isIsoDate, toIsoDate, todayIso } from '@/lib/dates';

describe('dates', () => {
  it('formats a local calendar day', () => {
    expect(toIsoDate(new Date(2026, 8, 3))).toBe('2026-09-03');
    expect(todayIso(new Date(2026, 0, 31, 23, 59))).toBe('2026-01-31');
  });

  it('adds days across month and year ends', () => {
    expect(addDays('2026-09-30', 1)).toBe('2026-10-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('accepts only real days in YYYY-MM-DD', () => {
    expect(isIsoDate('2026-09-23')).toBe(true);
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('23/09/2026')).toBe(false);
    expect(isIsoDate('')).toBe(false);
  });
});
