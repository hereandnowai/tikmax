import { useMemo } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';

import {
  Palettes,
  shadow,
  type ColorScheme,
  type Palette,
} from '@/constants/theme';
import { resolveScheme, useSettings } from '@/store/settingsStore';

export interface Theme {
  scheme: ColorScheme;
  c: Palette;
  shadow: ReturnType<typeof shadow>;
  isDark: boolean;
}

/**
 * The active palette. Follows the OS unless the traveller pinned light or dark
 * in Settings — a bus at night and a gare routière at noon are very different
 * reading conditions, and people do pin it.
 */
export function useTheme(): Theme {
  // React Native can report 'unspecified'; treat anything that is not an
  // explicit 'dark' as light rather than propagating a third state.
  const system = useColorScheme();
  const preference = useSettings((s) => s.theme);
  const scheme = resolveScheme(preference, system === 'dark' ? 'dark' : 'light');
  return useMemo(
    () => ({ scheme, c: Palettes[scheme], shadow: shadow(scheme), isDark: scheme === 'dark' }),
    [scheme],
  );
}

type StyleFactory<T> = (c: Palette, theme: Theme) => T;

/**
 * Per-scheme StyleSheet, built once per factory per scheme rather than on every
 * render. `StyleSheet.create` is cheap but not free, and the seat map re-renders
 * on every tap.
 */
const cache = new WeakMap<StyleFactory<unknown>, Partial<Record<ColorScheme, unknown>>>();

export function useThemedStyles<T extends StyleSheet.NamedStyles<T>>(factory: StyleFactory<T>): T {
  const theme = useTheme();
  return useMemo(() => {
    let byScheme = cache.get(factory as StyleFactory<unknown>);
    if (!byScheme) {
      byScheme = {};
      cache.set(factory as StyleFactory<unknown>, byScheme);
    }
    if (!byScheme[theme.scheme]) {
      byScheme[theme.scheme] = StyleSheet.create(factory(theme.c, theme));
    }
    return byScheme[theme.scheme] as T;
  }, [factory, theme]);
}
