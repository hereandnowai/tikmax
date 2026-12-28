/**
 * tikmax design tokens.
 *
 * The palette, type scale and elevation are taken from the tikmax brand pages
 * (tikmax.opalminds.com): a cool blue/ink system on a near-white canvas, with a
 * cyan highlight reserved for the brand gradient and a single green for success.
 *
 * Rules of the system:
 *  - `primary` (blue-600) carries actions, links and active state.
 *  - `cyan` is never a fill on its own — it only ends the brand gradient.
 *  - `ink*` is the text ramp; never put ink-550 on anything smaller than 12pt.
 *  - `danger` is only ever an error. Never decorative.
 *
 * Both schemes are defined so screens can be read in full sun or at night on a
 * bus; `useTheme()` in `@/constants/useTheme` resolves the active one.
 */

export type ColorScheme = 'light' | 'dark';

/**
 * The palette contract. Both schemes implement every token, so a screen can
 * never reach for a colour that exists in one mode and not the other.
 */
export interface Palette {
  canvas: string;
  surface: string;
  sectionFill: string;
  rule: string;
  ruleStrong: string;
  ink: string;
  inkBody: string;
  inkMuted: string;
  inkFaint: string;
  primary: string;
  primaryBright: string;
  primaryDeep: string;
  cyan: string;
  primaryFill: string;
  success: string;
  successFill: string;
  warning: string;
  warningFill: string;
  danger: string;
  dangerFill: string;
  critical: string;
  criticalFill: string;
  accentViolet: string;
  accentMagenta: string;
  accentOlive: string;
  accentAmber: string;
  onPrimary: string;
  seatAvailable: string;
  seatBorder: string;
  seatTaken: string;
  seatSelected: string;
  seatLadies: string;
  seatLadiesFill: string;
}

const light: Palette = {
  /** Page background behind every screen. */
  canvas: '#F7FBFF',
  /** Cards, sheets, bars. */
  surface: '#FFFFFF',
  /** Quiet blocks inside a surface: table headers, inset rows. */
  sectionFill: '#EAF1F7',
  /** Hairlines. */
  rule: '#D6E3EE',
  /** Borders that need to be seen: inputs, seat outlines. */
  ruleStrong: '#B9CEDD',

  /** Headings and numerals. */
  ink: '#071018',
  /** Body copy. */
  inkBody: '#1A2C3A',
  /** Secondary copy, labels. */
  inkMuted: '#3D5166',
  /** Placeholders, timestamps, disabled copy. */
  inkFaint: '#546070',

  primary: '#0A78D0',
  primaryBright: '#0398F8',
  primaryDeep: '#0868B6',
  /** Gradient terminator and focus ring only. */
  cyan: '#0FDFE3',
  /** Tinted background for selected rows and chips. */
  primaryFill: '#EAF1F7',

  success: '#067647',
  successFill: '#E4F5EC',
  warning: '#8A4B08',
  warningFill: '#FDF3E3',
  danger: '#C05A16',
  dangerFill: '#FBEDE4',
  /** Errors that must read as a stop, not a caution. */
  critical: '#B3261E',
  criticalFill: '#FDECEA',

  /** Categorical accents for charts, operator avatars and status pills. */
  accentViolet: '#7257C7',
  accentMagenta: '#B23A78',
  accentOlive: '#55752A',
  accentAmber: '#F2B25C',

  /** Text that sits on `primary` or on the brand gradient. */
  onPrimary: '#FFFFFF',

  seatAvailable: '#FFFFFF',
  seatBorder: '#B9CEDD',
  seatTaken: '#D6E3EE',
  seatSelected: '#0A78D0',
  /** Seats held for female travellers. */
  seatLadies: '#B23A78',
  seatLadiesFill: '#FBEBF3',
};

const dark: Palette = {
  canvas: '#0A1420',
  surface: '#0F1D2C',
  sectionFill: '#122335',
  rule: '#1F3345',
  ruleStrong: '#2C4459',

  ink: '#F3F8FC',
  inkBody: '#D7E3EC',
  inkMuted: '#9FB2C2',
  inkFaint: '#7B8FA0',

  primary: '#3D93DD',
  primaryBright: '#4FA3E8',
  primaryDeep: '#0398F8',
  cyan: '#0FDFE3',
  primaryFill: '#122335',

  success: '#3FBE83',
  successFill: '#0F2A20',
  warning: '#F2B25C',
  warningFill: '#2A1F0F',
  danger: '#F2B25C',
  dangerFill: '#2A1A0F',
  critical: '#F2685C',
  criticalFill: '#2E1512',

  accentViolet: '#A68FE8',
  accentMagenta: '#E08AB8',
  accentOlive: '#A3C46B',
  accentAmber: '#F2B25C',

  onPrimary: '#071018',

  seatAvailable: '#0F1D2C',
  seatBorder: '#2C4459',
  seatTaken: '#1F3345',
  seatSelected: '#3D93DD',
  seatLadies: '#E08AB8',
  seatLadiesFill: '#2A1620',
};

export const Palettes: Record<ColorScheme, Palette> = { light, dark };

/** Default export kept so modules outside a React tree (e.g. nav options) can style. */
export const Colors = light;

/**
 * The brand gradient: blue into cyan, top to bottom. Used on the sign-in hero,
 * the home header and nothing else.
 */
export const BrandGradient = [light.primary, light.cyan] as const;

export const Spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
export const Radius = { sm: 6, md: 10, lg: 14, xl: 20, pill: 999 } as const;

/**
 * Type scale. `display` is Space Grotesk (tight, geometric), `body` is IBM Plex
 * Sans (wide apertures, legible at small sizes on cheap panels), `mono` is
 * JetBrains Mono and is used for money, PNRs, seat ids and times — anything a
 * traveller reads back aloud or compares column to column.
 */
export const Fonts = {
  display: 'SpaceGrotesk_700Bold',
  displayMedium: 'SpaceGrotesk_500Medium',
  body: 'IBMPlexSans_400Regular',
  bodyMedium: 'IBMPlexSans_500Medium',
  bodySemiBold: 'IBMPlexSans_600SemiBold',
  bodyBold: 'IBMPlexSans_700Bold',
  mono: 'JetBrainsMono_500Medium',
  monoBold: 'JetBrainsMono_700Bold',
} as const;

export const FontSize = { xs: 11, sm: 13, md: 15, lg: 17, xl: 20, xxl: 26, xxxl: 34 } as const;

/** Line heights that keep French copy (≈15–20% longer than English) from clipping. */
export const LineHeight = { xs: 16, sm: 19, md: 22, lg: 24, xl: 27, xxl: 32, xxxl: 40 } as const;

export function shadow(scheme: ColorScheme) {
  return {
    card: {
      shadowColor: '#071018',
      shadowOpacity: scheme === 'dark' ? 0.3 : 0.08,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 2,
    },
    raised: {
      shadowColor: '#071018',
      shadowOpacity: scheme === 'dark' ? 0.38 : 0.12,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 6,
    },
  } as const;
}

export const Shadow = shadow('light');

/** Minimum tap target. Counter clerks work fast on cheap touchscreens. */
export const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 } as const;
export const MIN_TAP = 44;
