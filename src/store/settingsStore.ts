import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { DEFAULT_COUNTRY, DEFAULT_LANGUAGE } from '@/constants/brand';
import { getCountry } from '@/constants/geography';
import type { ColorScheme } from '@/constants/theme';
import type { Language } from '@/i18n';

export type ThemePreference = 'system' | 'light' | 'dark';

interface SettingsState {
  /** French unless the traveller opts out in Settings. */
  language: Language;
  /** ISO-2 of the market the app is showing. Drives cities, currency, wallets. */
  country: string;
  theme: ThemePreference;
  /** Ticket delivery channels. WhatsApp is primary, SMS is the fallback. */
  whatsappNotifications: boolean;
  smsNotifications: boolean;
  /** Skips decorative imagery on metered connections. */
  dataSaver: boolean;
  /** True once the traveller has been through the country picker at least once. */
  onboarded: boolean;
  /**
   * Set when someone signs up saying they run a coach company. Sign-up itself
   * always creates a PASSENGER — the role only changes once an application is
   * submitted — so this flag is what sends them to that form on first launch.
   */
  operatorIntent: boolean;

  setLanguage: (language: Language) => void;
  setCountry: (country: string) => void;
  setTheme: (theme: ThemePreference) => void;
  setWhatsappNotifications: (on: boolean) => void;
  setSmsNotifications: (on: boolean) => void;
  setDataSaver: (on: boolean) => void;
  markOnboarded: () => void;
  setOperatorIntent: (on: boolean) => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      language: DEFAULT_LANGUAGE,
      country: DEFAULT_COUNTRY,
      theme: 'system',
      whatsappNotifications: true,
      smsNotifications: true,
      dataSaver: false,
      onboarded: false,
      operatorIntent: false,

      setLanguage: (language) => set({ language }),
      // Ignore a country we do not sell in, so a bad deep link cannot brick the app.
      setCountry: (country) => set(getCountry(country) ? { country: country.toUpperCase() } : {}),
      setTheme: (theme) => set({ theme }),
      setWhatsappNotifications: (whatsappNotifications) => set({ whatsappNotifications }),
      setSmsNotifications: (smsNotifications) => set({ smsNotifications }),
      setDataSaver: (dataSaver) => set({ dataSaver }),
      markOnboarded: () => set({ onboarded: true }),
      setOperatorIntent: (operatorIntent) => set({ operatorIntent }),
    }),
    {
      name: 'tikmax-settings',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);

/** Non-reactive read, for modules that run outside the React tree. */
export function currentLanguage(): Language {
  return useSettings.getState().language;
}

export function currentCountry(): string {
  return useSettings.getState().country;
}

export function resolveScheme(preference: ThemePreference, system: ColorScheme | null | undefined): ColorScheme {
  if (preference === 'system') return system === 'dark' ? 'dark' : 'light';
  return preference;
}
