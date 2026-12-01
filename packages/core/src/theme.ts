/**
 * Savoop renk sistemi. Mobil ve web aynı token'ları kullanır.
 * Kaynak palet: #0A0F14 · #0F3D3E · #2E6F73 · #7FB3B8 · #EADCC8 · #C6601F
 */
export const palette = {
  ink: '#0A0F14',
  deepTeal: '#0F3D3E',
  teal: '#2E6F73',
  mist: '#7FB3B8',
  sand: '#EADCC8',
  ember: '#C6601F',
} as const;

export const colors = {
  light: {
    background: '#F6F0E7',
    surface: '#FFFFFF',
    surfaceAlt: '#F0E7DA',
    border: '#E5D9C7',
    text: palette.ink,
    textSecondary: '#4E5A62',
    primary: palette.teal,
    primaryStrong: palette.deepTeal,
    primarySoft: '#DDEBEC',
    onPrimary: '#FFFFFF',
    accent: palette.ember,
    accentText: '#9C4716', // turuncu metin: açık zeminde 4.5:1 kontrast
    accentSoft: '#F7E3D3',
    hero: palette.deepTeal,
    heroText: '#FFFFFF',
    heroMuted: '#A9C9CB',
  },
  dark: {
    background: palette.ink,
    surface: '#121A20',
    surfaceAlt: '#18232A',
    border: '#22313A',
    text: '#F3EBDF',
    textSecondary: '#A3B1B6',
    primary: palette.mist,
    primaryStrong: '#A9CDD1',
    primarySoft: '#16302F',
    onPrimary: palette.ink,
    accent: '#E0782F',
    accentText: '#F0A06A',
    accentSoft: '#3A2112',
    hero: palette.deepTeal,
    heroText: '#FFFFFF',
    heroMuted: '#A9C9CB',
  },
} as const;

export type ColorScheme = keyof typeof colors;
export type ColorToken = keyof typeof colors.light;

/** Ödeme yükü grafiklerindeki seri renkleri (koyu teal zemin üzerinde) */
export const seriesColors = {
  fixed: palette.mist,
  bills: palette.sand,
  installments: '#E0782F',
  estimate: '#5E7E80',
  planned: '#8A6FB0',
} as const;

export const fonts = {
  body: 'Inter',
  display: 'Space Grotesk',
} as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 } as const;
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32 } as const;
