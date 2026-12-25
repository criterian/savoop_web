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
    background: '#F3ECE1',
    surface: '#FFFCF7',
    surfaceAlt: '#EFE4D4',
    border: '#E0D1BB',
    text: palette.ink,
    textSecondary: '#46555B',
    primary: palette.teal,
    primaryStrong: palette.deepTeal,
    primarySoft: '#D7E8E9',
    onPrimary: '#FFFFFF',
    accent: palette.ember,
    accentText: '#9E4914', // turuncu metin: açık zeminde 4.5:1 kontrast
    accentSoft: '#F6E0CD',
    success: '#1F6B3A', // ödendi yeşili: successSoft üzerinde 4.5:1
    successSoft: '#DCEFDD',
    successLine: '#9CCBA5',
    hero: palette.deepTeal,
    heroText: '#FFFFFF',
    heroMuted: palette.mist,
  },
  dark: {
    background: palette.ink,
    surface: '#111A20',
    surfaceAlt: '#172429',
    border: '#233539',
    text: palette.sand,
    textSecondary: '#9FB4B7',
    primary: palette.mist,
    primaryStrong: '#A8CED2',
    primarySoft: palette.deepTeal,
    onPrimary: palette.ink,
    accent: palette.ember,
    accentText: '#E8894A', // turuncu metin: koyu zeminde 4.5:1 kontrast
    accentSoft: '#3A1F10',
    success: '#7FD19A',
    successSoft: '#10291A',
    successLine: '#2C6B43',
    hero: palette.deepTeal,
    heroText: '#FFFFFF',
    heroMuted: palette.mist,
  },
} as const;

export type ColorScheme = keyof typeof colors;
export type ColorToken = keyof typeof colors.light;

/** Ödeme yükü grafiklerindeki seri renkleri (koyu teal zemin üzerinde) */
export const seriesColors = {
  fixed: palette.mist,
  bills: palette.sand,
  installments: '#E0782F',
  cardDebt: '#4C6A9A',
  estimate: '#5E7E80',
  planned: '#8A6FB0',
} as const;

/**
 * Varlık / borç grafiği: iki seri, her temada kendi zeminine göre doğrulandı
 * (açıklık bandı, doygunluk, renk körlüğü ayrımı, kontrast).
 */
export const chartColors = {
  light: { assets: '#00897B', debts: '#C6601F' },
  dark: { assets: '#16A3AC', debts: '#D9692A' },
} as const;

export const fonts = {
  body: 'Inter',
  display: 'Space Grotesk',
} as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 } as const;
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32 } as const;
