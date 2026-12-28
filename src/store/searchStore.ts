import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { City } from '@/types/domain';

export interface RecentSearch {
  from: City;
  to: City;
}

interface SearchState {
  from: City | null;
  to: City | null;
  /** 'YYYY-MM-DD'. Not persisted: a stale date is worse than no date. */
  date: string;
  recent: RecentSearch[];
  setFrom: (c: City) => void;
  setTo: (c: City) => void;
  swap: () => void;
  setDate: (iso: string) => void;
  rememberSearch: () => void;
  applyRecent: (r: RecentSearch) => void;
  /** Called when the traveller changes market, so stale cities don't linger. */
  clearForCountry: (countryCode: string) => void;
}

const MAX_RECENT = 6;

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const useSearchStore = create<SearchState>()(
  persist(
    (set, get) => ({
      from: null,
      to: null,
      date: todayIso(),
      recent: [],

      setFrom: (from) => set({ from }),
      setTo: (to) => set({ to }),
      swap: () => set((s) => ({ from: s.to, to: s.from })),
      setDate: (date) => set({ date }),

      rememberSearch: () => {
        const { from, to, recent } = get();
        if (!from || !to) return;
        const rest = recent.filter((r) => !(r.from.id === from.id && r.to.id === to.id));
        set({ recent: [{ from, to }, ...rest].slice(0, MAX_RECENT) });
      },

      applyRecent: (r) => set({ from: r.from, to: r.to }),

      // Switching country keeps history (a Dakar–Bamako run is still worth
      // remembering from Mali) but drops a selection that no longer belongs to
      // the market being browsed.
      clearForCountry: (countryCode) =>
        set((s) => ({
          from: s.from?.country_code === countryCode ? s.from : null,
          to: s.to?.country_code === countryCode ? s.to : null,
        })),
    }),
    {
      name: 'tikmax-search',
      version: 2,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ from: s.from, to: s.to, recent: s.recent }),
      // v1 stored Indian cities with a `state` field and no country. Anything
      // from that schema is meaningless now, so it is dropped rather than
      // migrated into a route that does not exist.
      migrate: (persisted, version) =>
        version < 2 ? { from: null, to: null, recent: [] } : (persisted as Partial<SearchState>),
    },
  ),
);
