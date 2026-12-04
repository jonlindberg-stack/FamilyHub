import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { getInstallPlatform, isPwaInstalled, listenForPwaInstallEvents } from '../src/lib/pwaInstall.ts'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')

test('install platform detection covers iOS devices, iPadOS desktop mode, Android, and desktop', () => {
  assert.equal(getInstallPlatform('Mozilla iPhone', 'iPhone', 5), 'ios')
  assert.equal(getInstallPlatform('Mozilla', 'MacIntel', 5), 'ios')
  assert.equal(getInstallPlatform('Mozilla Android Chrome', 'Linux armv8l', 5), 'android')
  assert.equal(getInstallPlatform('Mozilla Chrome Windows', 'Win32', 0), 'desktop')
})

test('installed state recognizes standalone mode and iOS standalone apps', () => {
  assert.equal(isPwaInstalled(true, false), true)
  assert.equal(isPwaInstalled(false, true), true)
  assert.equal(isPwaInstalled(false, false), false)
})

test('install prompt is intercepted, appinstalled is reported, and listeners clean up', () => {
  const target = new EventTarget()
  let deferredPrompt = null
  let installed = 0
  const cleanup = listenForPwaInstallEvents(target, event => { deferredPrompt = event }, () => { installed++ })
  const promptEvent = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: async () => undefined,
    userChoice: Promise.resolve({ outcome: 'accepted', platform: 'web' }),
  })
  target.dispatchEvent(promptEvent)
  assert.equal(promptEvent.defaultPrevented, true)
  assert.equal(deferredPrompt, promptEvent)
  target.dispatchEvent(new Event('appinstalled'))
  assert.equal(installed, 1)
  cleanup()
  target.dispatchEvent(new Event('appinstalled'))
  assert.equal(installed, 1)
})

test('guide only offers native installation when the prompt exists and gives platform instructions', () => {
  const guide = read('../src/features/install/InstallGuide.tsx')
  const app = read('../src/App.tsx')
  assert.match(guide, /\{canInstall && <button type="button" className="button button-dark install-guide-action"[\s\S]*?Installera FamilyHub<\/button>\}/)
  assert.match(guide, /installed \? 'FamilyHub är installerad'/)
  assert.match(guide, /<div className="install-guide-installed" role="status"><span className="install-guide-installed-icon" aria-hidden="true">✓<\/span><p>Du kan öppna den direkt från dina appar eller hemskärmen\.<\/p><\/div>/)
  assert.match(guide, /Du kan öppna den direkt från dina appar eller hemskärmen/)
  assert.match(guide, /FamilyHub blir en egen app på hemskärmen eller skrivbordet/)
  assert.match(guide, /iPhone och iPad · Safari[\s\S]*icon="browser" title="Öppna FamilyHub i Safari"[\s\S]*icon="share" title="Tryck på Dela"[\s\S]*Dela-symbolen finns längst ned på iPhone och högst upp på iPad[\s\S]*Lägg till på hemskärmen[\s\S]*Tryck sedan på Lägg till/)
  assert.match(guide, /Android · Chrome[\s\S]*icon="download" title="Välj Installera app"[\s\S]*Eller Lägg till på startskärmen[\s\S]*title="Bekräfta installationen"/)
  assert.match(guide, /Dator · Chrome, Edge och andra Chromium-webbläsare[\s\S]*Leta efter installationssymbolen[\s\S]*Klicka och välj Installera[\s\S]*webbläsarens meny[\s\S]*Öppna FamilyHub som en egen app/)
  assert.match(guide, /className="install-guide-step-icon"[\s\S]*<svg[\s\S]*aria-hidden="true"/)
  assert.match(app, /const pwaInstall = usePwaInstall\(\)/)
  assert.match(app, /<InstallGuide platform=\{getInstallPlatform\(navigator\.userAgent, navigator\.platform, navigator\.maxTouchPoints\)\}/)
})

test('guide panel uses shared theme surfaces and stays usable on mobile and desktop', () => {
  const styles = read('../src/styles.css')
  assert.match(styles, /\.install-guide-panel \{[^}]*width: min\(380px, calc\(100vw - 28px\)\);[^}]*background: var\(--surface\)/)
  assert.match(styles, /\.install-guide-step-icon \{[^}]*color: var\(--blue\); background: var\(--blue-soft\);/)
  assert.match(styles, /@media \(max-width: 760px\)[\s\S]*?\.install-guide-panel \{ position: fixed; top: 68px; right: 12px;/)
  assert.match(styles, /@media \(max-width: 520px\)[\s\S]*?\.install-guide-trigger \{ width: 38px;/)
})
