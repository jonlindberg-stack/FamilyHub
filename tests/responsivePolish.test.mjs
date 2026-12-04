import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8')

test('authentication theme control is in the page header, not among the login or signup content', () => {
  const auth = read('src/features/auth/AuthScreen.tsx')
  assert.match(auth, /<header className="access-header">[\s\S]*?<ThemeToggle \/>[\s\S]*?<\/header>/)
  assert.doesNotMatch(auth, /<section className="access-main">\s*<div className="auth-theme-toggle">/)
  assert.match(read('src/features/auth/FamilyOnboarding.tsx'), /onboarding-header-actions"><ThemeToggle\/>/)
  assert.match(read('src/features/landing/LandingPage.tsx'), /<nav className="landing-nav"[\s\S]*?<ThemeToggle\s*\/>/)
  assert.match(read('src/App.tsx'), /<div className="top-actions">[\s\S]*?<ThemeToggle\s*\/>/)
})

test('mobile page starts have shared top padding and dashboard action remains a labelled button', () => {
  const styles = read('src/styles.css')
  assert.match(styles, /--space-7: 1\.75rem/)
  assert.match(styles, /@media \(max-width: 760px\)[\s\S]*?\.content-wrap,\.family-manage-page \{ padding: var\(--space-7\) 20px/)
  assert.match(styles, /\.shopping-page \{ padding: var\(--space-7\) 20px 112px/)
  assert.match(styles, /\.main-area \{ margin: 0; padding-bottom: 78px; \}/)
  assert.match(read('src/App.tsx'), /quick-add-full">Lägg till på dagen<\/span><span className="quick-add-short">Lägg till/)
  assert.match(styles, /\.quick-add-full \{ display: none; \}[\s\S]*?\.quick-add-short \{ display: inline; \}/)
  assert.match(styles, /\.welcome-row > \.button \{ width: auto; min-width: 0; min-height: 40px/)
})

test('mobile headers keep visible spacing between weather, theme, and account controls', () => {
  const styles = read('src/styles.css')
  assert.match(styles, /@media \(max-width: 520px\)[\s\S]*?\.top-actions \{ gap: 8px; \}/)
  assert.match(styles, /\.top-actions \.theme-toggle \{ width: 38px; min-height: 38px; padding: 0; \}/)
  assert.match(styles, /\.onboarding-header-actions \{ display: flex; align-items: center; gap: 10px; \}/)
  assert.match(read('src/features/landing/landing.css'), /\.landing-header \{ display: flex; min-height: 82px; align-items: center/)
})

test('wordmarks stay joined in mobile app, landing, auth, and onboarding headers', () => {
  const styles = read('src/styles.css')
  const landingStyles = read('src/features/landing/landing.css')
  assert.match(styles, /\.brand > span,[\s\S]*?\.mobile-brand > span \{[\s\S]*?white-space: nowrap;/)
  assert.match(styles, /\.mobile-brand \{ flex: 0 0 auto; white-space: nowrap; \}/)
  assert.match(landingStyles, /\.landing-brand > span \{ flex: none; white-space: nowrap; \}/)
  assert.match(read('src/App.tsx'), /className="mobile-brand"[\s\S]*?<span>family<span className="brand-light">hub<\/span><\/span>/)
  for (const path of ['src/features/auth/AuthScreen.tsx', 'src/features/auth/FamilyOnboarding.tsx']) {
    assert.match(read(path), /<span>family<span className="brand-light">hub<\/span><\/span>/)
  }
})

test('weather labels show a readable place and avoid widening the desktop header', () => {
  const app = read('src/App.tsx')
  const styles = read('src/styles.css')
  assert.match(app, /reverseGeocodeWeatherPlace\(coords\)\.catch\(\(\) => 'Din plats'\)/)
  assert.doesNotMatch(app, /coords\.latitude\.toFixed\(2\).*coords\.longitude\.toFixed\(2\)/)
  assert.match(styles, /\.weather-pill small \{[\s\S]*?max-width: 18ch;[\s\S]*?text-overflow: ellipsis;[\s\S]*?white-space: nowrap;/)
  assert.match(styles, /\.today-pill span,\.weather-pill small,\.top-profile \{ display: none; \}/)
})

test('shopping row quantity and forecast add action share the row centerline', () => {
  const styles = read('src/styles.css')
  const shopping = read('src/features/groceries/ShoppingList.tsx')
  assert.match(shopping, /shopping-item-description"><strong>\{item\.name\}<\/strong>[\s\S]*?Tillagd av \{memberNames\.get\(item\.added_by\)\}[\s\S]*?className="shopping-quantity"/)
  assert.match(styles, /\.shopping-item-copy \{[^}]*align-self: stretch;[^}]*align-items: center;/)
  assert.match(styles, /\.shopping-item-description \{[^}]*align-content: center;/)
  assert.match(styles, /\.shopping-quantity \{ width: 100%;[^}]*text-align: right;/)
  assert.match(styles, /\.grocery-forecast-action \{ grid-area: auto; grid-row: 1 \/ -1; grid-column: 2; align-self: center; justify-self: end; \}/)
  assert.match(styles, /\.grocery-forecast \{ display: grid; min-height: 56px; grid-template-columns: minmax\(0, 1fr\) auto; grid-template-areas: 'product action';/)
  assert.doesNotMatch(styles, /\.grocery-forecast-status/)
})
