import 'vuetify/styles'
import { useI18n } from 'vue-i18n'
import { createVuetify, type ThemeDefinition } from 'vuetify'
import { createVueI18nAdapter } from 'vuetify/locale/adapters/vue-i18n'
import { aliases, mdi } from 'vuetify/iconsets/mdi-svg'
import { i18n } from '@/i18n'
import { SCHEMATIC } from '@/schematicColours'
import { initialThemeName, THEME_PALETTES, type ThemeName, type ThemePalette } from '@/theme'

type VuetifyI18n = Parameters<typeof createVueI18nAdapter>[0]['i18n'] // our i18n has a narrower locale union

/** Palette accents; blue primary is close to the former hard-coded #0a64d6. */
export const ACCENTS: Record<ThemePalette, { light: string; dark: string }> = {
  blue: { light: '#0a64d6', dark: '#8ab4ff' },
  green: { light: '#1b7f3b', dark: '#7bd88f' },
  orange: { light: '#c25e00', dark: '#ffb066' },
  violet: { light: '#6a3fc2', dark: '#c2a6ff' },
}

function theme(palette: ThemePalette, dark: boolean): ThemeDefinition {
  const accent = ACCENTS[palette][dark ? 'dark' : 'light']
  return {
    dark,
    colors: {
      primary: accent,
      secondary: dark ? '#9aa5b4' : '#55606f',
      error: dark ? '#ff6b81' : '#b00020',
      success: dark ? '#6fd08c' : '#1b5e20',
      warning: dark ? '#ffb74d' : '#b35c00',
      info: accent,
      background: dark ? '#121417' : '#f6f7f9',
      surface: dark ? '#1b1f25' : '#ffffff',
      ...SCHEMATIC[dark ? 'dark' : 'light'],
    },
  }
}

const themes = {} as Record<ThemeName, ThemeDefinition>
for (const palette of THEME_PALETTES) {
  themes[`${palette}Light`] = theme(palette, false)
  themes[`${palette}Dark`] = theme(palette, true)
}

/** The default theme is resolved synchronously from the stored choice, so there is no flash. */
export const vuetify = createVuetify({
  theme: { defaultTheme: initialThemeName(), themes },
  // Vuetify's built-in strings follow the vue-i18n locale
  locale: { adapter: createVueI18nAdapter({ i18n: i18n as unknown as VuetifyI18n, useI18n }) },
  // dense editor look; forms override it (FormField: comfortable, details shown)
  defaults: {
    VBtn: { variant: 'tonal' },
    VSelect: { density: 'compact', variant: 'outlined', hideDetails: true },
    VTextField: { density: 'compact', variant: 'outlined', hideDetails: true },
  },
  icons: { defaultSet: 'mdi', aliases, sets: { mdi } },
})
