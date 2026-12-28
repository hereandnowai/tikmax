import { addMinutes, format } from 'date-fns';

/**
 * Clock arithmetic for a journey.
 *
 * Deliberately timezone-free: these helpers work on the wall-clock time
 * printed on a ticket, which is what a traveller compares against the clock at
 * the gare routière. Anything that needs a real instant — the refund window,
 * "has it departed" — uses `departureInstant` in `@/lib/refund` instead.
 */

/**
 * Clock time some minutes after departure, and how many days it rolled over.
 * ('21:00:00', 390) → { time: '03:30', dayOffset: 1 }
 */
export function arrivalClock(departureTime: string, minutes: number): { time: string; dayOffset: number } {
  const startOfDay = new Date(2000, 0, 1, 0, 0);
  const departure = addMinutes(
    startOfDay,
    Number(departureTime.slice(0, 2)) * 60 + Number(departureTime.slice(3, 5)),
  );
  const arrival = addMinutes(departure, minutes);
  return {
    time: format(arrival, 'HH:mm'),
    // Calendar days crossed, counted from midnight on the day of departure.
    dayOffset: Math.floor((arrival.getTime() - startOfDay.getTime()) / 86_400_000),
  };
}

/**
 * Arrival as a window rather than a promise.
 *
 * The market research is blunt about this: an exact arrival time reads as
 * untrustworthy the first time it slips, and on a 20-hour run across a border
 * it always slips. Showing "arrives between 06:15 and 07:00" is both more
 * honest and, in this market, more credible.
 */
export function arrivalWindow(
  departureTime: string,
  durationMinutes: number,
  windowMinutes: number,
): { start: string; end: string; dayOffset: number } {
  const from = arrivalClock(departureTime, durationMinutes);
  const to = arrivalClock(departureTime, durationMinutes + windowMinutes);
  return { start: from.time, end: to.time, dayOffset: to.dayOffset };
}

/** Whole and part hours of a wait or a stop, for a compact label. */
export function offsetClock(departureTime: string, offsetMinutes: number): string {
  return arrivalClock(departureTime, offsetMinutes).time;
}
