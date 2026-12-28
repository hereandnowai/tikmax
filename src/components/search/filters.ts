import type { BusType, TripSearchResult } from '@/types/domain';

/**
 * Client-side sorting and filtering of a result set.
 *
 * Kept on the client on purpose: a corridor returns tens of departures, not
 * thousands, and re-querying on every chip tap would burn data the research
 * says behaves like a second price tag. The server already did the expensive
 * part — availability.
 */

export type SortKey = 'departure' | 'price' | 'duration' | 'rating';

/** Departure bands, in local hours. */
export type DepartureBand = 'morning' | 'afternoon' | 'evening' | 'night';

export const DEPARTURE_BANDS: Record<DepartureBand, [number, number]> = {
  morning: [4, 12],
  afternoon: [12, 17],
  evening: [17, 22],
  // Wraps midnight, which `matchesBand` handles explicitly.
  night: [22, 4],
};

export interface Filters {
  bands: DepartureBand[];
  busTypes: BusType[];
  operators: string[];
  maxFare: number | null;
  amenities: string[];
  /** Hides departures with nothing left to sell. */
  availableOnly: boolean;
}

export const EMPTY_FILTERS: Filters = {
  bands: [],
  busTypes: [],
  operators: [],
  maxFare: null,
  amenities: [],
  availableOnly: false,
};

export function activeFilterCount(f: Filters): number {
  return (
    f.bands.length +
    f.busTypes.length +
    f.operators.length +
    f.amenities.length +
    (f.maxFare != null ? 1 : 0) +
    (f.availableOnly ? 1 : 0)
  );
}

function departureHour(time: string): number {
  return Number(time.slice(0, 2));
}

function matchesBand(hour: number, band: DepartureBand): boolean {
  const [start, end] = DEPARTURE_BANDS[band];
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

export function applyFilters(
  trips: TripSearchResult[],
  filters: Filters,
  sort: SortKey,
): TripSearchResult[] {
  const out = trips.filter((t) => {
    if (filters.availableOnly && t.seats_available <= 0) return false;
    if (filters.bands.length && !filters.bands.some((b) => matchesBand(departureHour(t.departure_time), b))) {
      return false;
    }
    if (filters.busTypes.length && !filters.busTypes.includes(t.bus_type)) return false;
    if (filters.operators.length && !filters.operators.includes(t.operator_name)) return false;
    if (filters.maxFare != null && t.base_fare > filters.maxFare) return false;
    if (filters.amenities.length && !filters.amenities.every((a) => t.amenities.includes(a))) return false;
    return true;
  });

  // Sold-out departures always sink to the bottom, whatever the sort: a
  // traveller scanning a list wants something they can actually buy first.
  out.sort((a, b) => {
    const soldOut = Number(a.seats_available <= 0) - Number(b.seats_available <= 0);
    if (soldOut !== 0) return soldOut;
    switch (sort) {
      case 'price':
        return a.base_fare - b.base_fare;
      case 'duration':
        return a.duration_minutes - b.duration_minutes;
      case 'rating':
        return b.rating - a.rating;
      default:
        return a.departure_time.localeCompare(b.departure_time);
    }
  });

  return out;
}

/** Fare thresholds for the price filter, derived from what is actually on offer. */
export function fareSteps(trips: TripSearchResult[]): number[] {
  const fares = trips.map((t) => t.base_fare).filter((f) => f > 0);
  if (fares.length < 2) return [];
  const min = Math.min(...fares);
  const max = Math.max(...fares);
  if (min === max) return [];
  // Three evenly spaced cut-offs between the cheapest and the dearest.
  return [1, 2, 3].map((i) => Math.round(min + ((max - min) * i) / 3));
}
