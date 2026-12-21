import type { TextStyle } from 'react-native';

/**
 * FITO design tokens. Single source of truth for DESIGN_SYSTEM.md.
 * Feature and UI code must consume these; raw hex literals outside src/theme are a lint error.
 */

export const colors = {
  bg: '#080B09',
  bgElevated: '#0E1310',
  card: '#151B17',
  cardPressed: '#1B231E',
  border: '#232C26',
  borderStrong: '#2F3A33',

  primary: '#A3E635',
  primaryPressed: '#8FCC2B',
  onPrimary: '#0A0F0B',
  onPrimaryTint: 'rgba(10,15,11,0.12)',
  secondary: '#16C784',

  textPrimary: '#F2F5F3',
  textSecondary: '#A3ADA6',
  textMuted: '#6B756E',

  warning: '#F5B83D',
  danger: '#F25C54',
  info: '#5AB8F0',

  overlay: 'rgba(8,11,9,0.72)',
  /** Behind dialogs: the base background (#080B09), nearly opaque. */
  scrim: 'rgba(8,11,9,0.88)',
  warningTint: 'rgba(245,184,61,0.14)',
  warningBorder: 'rgba(245,184,61,0.45)',
  primaryTint: 'rgba(163,230,53,0.12)',
  primaryBorder: 'rgba(163,230,53,0.40)',
  secondaryTint: 'rgba(22,199,132,0.14)',
  transparent: 'transparent',
} as const;

/**
 * Chart and macro colours. Always paired with a label, never colour alone.
 * Protein blue, carbs orange, fat purple: each is at least 6:1 against `card`.
 */
export const dataColors = {
  kcal: colors.primary,
  protein: '#4FA8FF',
  carbs: '#FF9F43',
  fat: '#B388FF',
  neutral: '#3A463E',
} as const;

export const gradients = {
  primaryGlow: [colors.primary, colors.secondary] as const,
  heroCard: ['#1A2A12', '#121A14', colors.card] as const,
  photoScrim: ['rgba(8,11,9,0)', 'rgba(8,11,9,0.9)'] as const,
  /** Launch screen: a faint lime cast at the top settling into the base and a deeper floor. */
  launchBackdrop: ['#0D160E', colors.bg, '#050706'] as const,
  /** Launch loader sweep: fades in from nothing to lime, ending on the secondary green. */
  launchSweep: ['rgba(163,230,53,0)', colors.primary, colors.secondary] as const,
  /** Home scan card: a lime-lit surface behind the glowing border. */
  scanCard: ['#1C2C12', '#131C14', '#0F1611'] as const,
};

/** 4pt spacing scale. */
export const space = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;
export type SpaceToken = keyof typeof space;

export const radius = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 24,
  full: 999,
} as const;

export const fontFamily = {
  displaySemiBold: 'BarlowCondensed_600SemiBold',
  displayBold: 'BarlowCondensed_700Bold',
  displayExtraBold: 'BarlowCondensed_800ExtraBold',
  bodyRegular: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemiBold: 'Inter_600SemiBold',
  bodyBold: 'Inter_700Bold',
} as const;

export const typography = {
  'display.xl': {
    fontFamily: fontFamily.displayExtraBold,
    fontSize: 48,
    lineHeight: 52,
    letterSpacing: -0.5,
  },
  'display.lg': {
    fontFamily: fontFamily.displayBold,
    fontSize: 36,
    lineHeight: 40,
    letterSpacing: -0.3,
  },
  'heading.lg': { fontFamily: fontFamily.displayBold, fontSize: 28, lineHeight: 32 },
  'heading.md': { fontFamily: fontFamily.displayBold, fontSize: 22, lineHeight: 26 },
  'heading.sm': { fontFamily: fontFamily.bodyBold, fontSize: 17, lineHeight: 22 },
  'body.lg': { fontFamily: fontFamily.bodyMedium, fontSize: 16, lineHeight: 24 },
  'body.md': { fontFamily: fontFamily.bodyRegular, fontSize: 14, lineHeight: 20 },
  'body.sm': { fontFamily: fontFamily.bodyRegular, fontSize: 12, lineHeight: 16 },
  'label.md': { fontFamily: fontFamily.bodySemiBold, fontSize: 14, lineHeight: 18 },
  'label.sm': {
    fontFamily: fontFamily.bodySemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  'numeric.md': {
    fontFamily: fontFamily.bodySemiBold,
    fontSize: 16,
    lineHeight: 20,
    fontVariant: ['tabular-nums'],
  },
} satisfies Record<string, TextStyle>;
export type TypographyVariant = keyof typeof typography;

export const motion = {
  fast: 120,
  base: 220,
  slow: 400,
  ring: 900,
} as const;

/** Minimum touch target (Android guideline). */
export const touchTarget = 48;

/** Cap OS font scaling so layouts never clip (DESIGN_SYSTEM.md §2). */
export const maxFontSizeMultiplier = 1.3;

export const layout = {
  screenPaddingX: space[5],
  cardGap: space[3],
  cardPadding: space[5],
} as const;

export type ColorToken = keyof typeof colors;
