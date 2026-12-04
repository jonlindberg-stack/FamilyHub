export type ColorTheme = 'light' | 'dark'

export function resolveThemePreference(saved: string | null, systemTheme: ColorTheme): ColorTheme {
  return saved === 'light' || saved === 'dark' ? saved : systemTheme
}
