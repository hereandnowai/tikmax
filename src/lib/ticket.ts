import type { Booking } from '@/types/domain';

/**
 * What the QR code on a ticket carries.
 *
 * The code has to be checkable at a gate with no signal, so it holds the
 * journey's facts rather than a lookup key: a clerk's scanner can read the
 * PNR, the date, the trip and the seats without a round trip.
 *
 * ⚠ NOT YET SIGNED. The market research calls for an HMAC over
 * trip/seat/passenger/timestamp so a screenshot cannot be forged into a
 * different seat. Doing that properly needs a server-held key, which means an
 * edge function issuing the signature at booking time and a `signature` column
 * on `bookings` — it cannot be done in the client, because any key shipped in
 * the app is a key the forger also has. The payload below is deliberately
 * laid out so a `sig` field can be appended without changing any scanner that
 * already reads it.
 */
export interface TicketPayload {
  v: 1;
  pnr: string;
  trip: number;
  date: string;
  seats: string[];
  /** Number of travellers, so a clerk can count heads against the code. */
  pax: number;
}

export function ticketPayload(booking: Booking): string {
  const payload: TicketPayload = {
    v: 1,
    pnr: booking.pnr,
    trip: booking.trip_id,
    date: booking.travel_date,
    seats: booking.booking_seats.filter((s) => s.active).map((s) => s.seat_id),
    pax: booking.booking_seats.filter((s) => s.active).length,
  };
  return JSON.stringify(payload);
}

/** Reads a scanned code back. Returns null on anything malformed. */
export function parseTicketPayload(raw: string): TicketPayload | null {
  try {
    const parsed = JSON.parse(raw) as TicketPayload;
    if (parsed?.v !== 1 || typeof parsed.pnr !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}
