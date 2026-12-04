import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const landing = readFileSync(new URL('../src/features/landing/LandingPage.tsx', import.meta.url), 'utf8')

test('landing page has the requested hero, CTAs, problem, and closing message', () => {
  assert.match(landing, /Familjelivet\.<br\/><span>Lite mer samlat\.<\/span>/)
  assert.match(landing, /to="\/signup">Kom igång/)
  assert.match(landing, /to="\/login">Logga in/)
  assert.match(landing, /Vardagslogistiken/)
  assert.match(landing, /Mindre vardagslogistik\.<br\/><span>Mer familjeliv\.<\/span>/)
  assert.match(landing, /to="\/signup">Skapa konto/)
})

test('landing page clearly separates available shopping features from upcoming features', () => {
  assert.match(landing, /FINNS IDAG/)
  assert.match(landing, /En inköpslista för hela familjen/)
  assert.match(landing, /PÅ VÄG/)
  assert.match(landing, /ännu inte tillgängliga/)
  assert.match(landing, /Illustrativ produktvy/)
  assert.match(landing, /Inte live-data/)
})

test('landing brand uses the existing logo and responsive styling with reduced-motion support', () => {
  assert.match(landing, /familyhub-icon-512\.png/)
  const styles = readFileSync(new URL('../src/features/landing/landing.css', import.meta.url), 'utf8')
  assert.match(styles, /@media \(max-width: 700px\)/)
  assert.match(styles, /\.landing-brand > span \{ flex: none; white-space: nowrap; \}/)
  assert.match(styles, /\.preview-brand b \{ white-space: nowrap; \}/)
  assert.match(styles, /@media \(max-width: 380px\)[\s\S]*?\.landing-header \{ gap: 8px; \}[\s\S]*?\.landing-nav \{ gap: 8px; \}/)
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/)
})
