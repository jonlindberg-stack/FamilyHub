import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolveThemePreference } from '../src/features/theme/theme.ts'

const root = new URL('../', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8')

test('system theme is the default and a saved light or dark choice takes precedence', () => {
  assert.equal(resolveThemePreference(null, 'dark'), 'dark')
  assert.equal(resolveThemePreference(null, 'light'), 'light')
  assert.equal(resolveThemePreference('light', 'dark'), 'light')
  assert.equal(resolveThemePreference('dark', 'light'), 'dark')
  assert.equal(resolveThemePreference('invalid', 'dark'), 'dark')
})

test('theme changes are stored, applied to the document, and follow system changes only without a manual choice', () => {
  const provider = read('src/features/theme/ThemeProvider.tsx')
  assert.match(provider, /localStorage\.setItem\(STORAGE_KEY, next\)/)
  assert.match(provider, /document\.documentElement\.dataset\.theme = theme/)
  assert.match(provider, /document\.documentElement\.style\.colorScheme = theme/)
  assert.match(provider, /matchMedia\('\(prefers-color-scheme: dark\)'\)/)
  assert.match(provider, /if \(readStoredTheme\(\) === null\) setTheme/)
  assert.match(provider, /removeEventListener\('change', syncSystemTheme\)/)
  assert.match(provider, /addEventListener\('storage', syncStoredTheme\)/)
  assert.match(provider, /removeEventListener\('storage', syncStoredTheme\)/)
})

test('theme is initialized before React and available in public, auth, onboarding, app, and invitation screens', () => {
  const html = read('index.html')
  assert.ok(html.indexOf("localStorage.getItem('familyhub-theme')") < html.indexOf('type="module"'))
  assert.match(html, /prefers-color-scheme: dark/)
  assert.match(read('src/main.tsx'), /<ThemeProvider><BrowserRouter><App \/><\/BrowserRouter><\/ThemeProvider>/)
  for (const file of [
    'src/features/landing/LandingPage.tsx',
    'src/features/auth/AuthScreen.tsx',
    'src/features/auth/FamilyOnboarding.tsx',
    'src/features/family/InvitationJoin.tsx',
    'src/App.tsx',
  ]) assert.match(read(file), /ThemeToggle/)
})

test('dark design tokens cover primary surfaces, text, controls, status colors, and focus states', () => {
  const styles = read('src/styles.css')
  assert.match(styles, /:root\[data-theme='dark'\]/)
  for (const token of ['--navy-surface', '--surface:', '--cool:', '--ink:', '--muted:', '--line:', '--success-soft:', '--danger-soft:', '--focus-ring:']) {
    assert.ok(styles.includes(token), `dark theme defines ${token}`)
  }
  assert.match(styles, /:root\[data-theme='dark'\] \.shopping-item-done/)
  assert.match(read('src/features/landing/landing.css'), /:root\[data-theme='dark'\] \.landing-product-preview/)
})

test('service worker refreshes the shell for early theme initialization without rewriting auth callback URLs', () => {
  const worker = read('public/sw.js')
  assert.match(worker, /familyhub-shell-v5/)
  assert.match(worker, /caches\.match\(event\.request\)/)
  assert.doesNotMatch(worker, /history\.replaceState|searchParams\.delete|\.hash\s*=/)
})
