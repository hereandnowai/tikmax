import { arrivalClock, arrivalWindow, offsetClock } from '@/lib/journey';

describe('arrivalClock', () => {
  it('adds minutes to a departure time', () => {
    expect(arrivalClock('06:00:00', 210)).toEqual({ time: '09:30', dayOffset: 0 });
  });

  it('rolls over midnight and reports the day offset', () => {
    expect(arrivalClock('21:00:00', 390)).toEqual({ time: '03:30', dayOffset: 1 });
  });

  it('handles a run longer than a day', () => {
    // Dakar–Bamako at 20 hours, leaving at 15:00, arrives 11:00 the next day.
    expect(arrivalClock('15:00:00', 1200)).toEqual({ time: '11:00', dayOffset: 1 });
    expect(arrivalClock('15:00:00', 1200 + 1440)).toEqual({ time: '11:00', dayOffset: 2 });
  });
});

describe('arrivalWindow', () => {
  it('presents arrival as a range, not a promise', () => {
    // The market research is explicit that a bare timestamp reads as
    // untrustworthy the first time it slips.
    expect(arrivalWindow('06:00:00', 210, 45)).toEqual({ start: '09:30', end: '10:15', dayOffset: 0 });
  });

  it('carries the day offset from the far end of the window', () => {
    expect(arrivalWindow('21:00:00', 170, 45)).toEqual({ start: '23:50', end: '00:35', dayOffset: 1 });
  });
});

describe('offsetClock', () => {
  it('gives the clock time of a waypoint', () => {
    expect(offsetClock('06:30:00', 165)).toBe('09:15');
  });
});
