import { useTheme } from './ThemeProvider'

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme()
  const nextTheme = theme === 'dark' ? 'light' : 'dark'

  return <button
    className="theme-toggle"
    type="button"
    onClick={toggleTheme}
    aria-label={`Aktivera ${nextTheme === 'dark' ? 'mörkt' : 'ljust'} tema`}
    aria-pressed={theme === 'dark'}
    title={`Aktivera ${nextTheme === 'dark' ? 'mörkt' : 'ljust'} tema`}
  >
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {theme === 'dark'
        ? <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></>
        : <path d="M20.5 15.4A8.5 8.5 0 0 1 8.6 3.5 8.5 8.5 0 1 0 20.5 15.4Z"/>}
    </svg>
    <span className="theme-toggle-label">{theme === 'dark' ? 'Ljust läge' : 'Mörkt läge'}</span>
  </button>
}
