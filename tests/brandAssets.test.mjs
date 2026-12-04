import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8')

test('all app brand placements use the new symbol with a readable text wordmark', () => {
  for (const path of ['src/App.tsx', 'src/features/auth/AuthScreen.tsx', 'src/features/auth/FamilyOnboarding.tsx']) {
    const source = read(path)
    assert.match(source, /<img className="brand-mark" src="\/familyhub-icon-512\.png" alt=""\s*\/>/)
    assert.doesNotMatch(source, /<span className="brand-mark">/)
  }
  assert.match(read('src/App.tsx'), /family<span className="brand-light">hub<\/span>/)
  assert.match(read('src/features/auth/AuthScreen.tsx'), /family<span className="brand-light">hub<\/span>/)
  assert.match(read('src/features/auth/FamilyOnboarding.tsx'), /family<span className="brand-light">hub<\/span>/)
})

test('favicon, Apple touch icon, and PWA icon variants exist with their declared dimensions', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest'))
  const icons = [
    { path: 'public/favicon.png', width: 48, height: 48 },
    { path: 'public/apple-touch-icon.png', width: 180, height: 180 },
    { path: 'public/familyhub-icon-192.png', width: 192, height: 192 },
    { path: 'public/familyhub-icon-512.png', width: 512, height: 512 },
    { path: 'public/familyhub-icon-maskable-512.png', width: 512, height: 512 },
  ]
  for (const icon of icons) {
    const bytes = readFileSync(new URL(`../${icon.path}`, import.meta.url))
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${icon.path} is PNG`)
    assert.equal(bytes.readUInt32BE(16), icon.width, `${icon.path} width`)
    assert.equal(bytes.readUInt32BE(20), icon.height, `${icon.path} height`)
  }
  assert.deepEqual(manifest.icons.map(icon => [icon.src, icon.sizes, icon.purpose]), [
    ['/familyhub-icon-192.png', '192x192', 'any'],
    ['/familyhub-icon-512.png', '512x512', 'any'],
    ['/familyhub-icon-maskable-512.png', '512x512', 'maskable'],
  ])
  const html = read('index.html')
  assert.match(html, /rel="icon" type="image\/png" sizes="48x48" href="\/favicon\.png"/)
  assert.match(html, /rel="apple-touch-icon" sizes="180x180" href="\/apple-touch-icon\.png"/)
})

test('service worker updates its cache and precaches the new brand assets', () => {
  const serviceWorker = read('public/sw.js')
  assert.match(serviceWorker, /familyhub-shell-v3/)
  for (const asset of ['/favicon.png', '/apple-touch-icon.png', '/familyhub-icon-192.png', '/familyhub-icon-512.png', '/familyhub-icon-maskable-512.png']) {
    assert.ok(serviceWorker.includes(`'${asset}'`), `${asset} is precached`)
  }
  assert.ok(existsSync(new URL('../public/familyhub-logo.png', import.meta.url)))
})
