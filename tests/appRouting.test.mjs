import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { appPathWithInvitation, authPathForMode, authPathForProtectedApp } from '../src/lib/appRouting.ts'

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
const main = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8')
const authScreen = readFileSync(new URL('../src/features/auth/AuthScreen.tsx', import.meta.url), 'utf8')

test('public landing, login, signup, and the protected app use React Router', () => {
  assert.match(main, /<BrowserRouter><App \/><\/BrowserRouter>/)
  for (const route of ['/', '/login', '/signup', '/app']) {
    assert.ok(app.includes(`path="${route}"`), `${route} route exists`)
  }
  assert.match(app, /if \(!session\) return <Routes>/)
  assert.match(app, /if \(location\.pathname !== '\/app'\) return <Navigate to="\/app"/)
  assert.match(app, /location\.pathname === '\/' && !invitationLinkOpened && !location\.search && !location\.hash\) return <LandingPage \/>/)
  assert.match(app, /onModeChange=\{nextMode => navigate\(authPathForMode/)
  assert.match(authScreen, /mode === 'signup'\) await onSignup/)
  assert.match(authScreen, /else await onLogin/)
})

test('unauthenticated app redirects retain the invite fragment and callback query', () => {
  const token = 'a'.repeat(64)
  assert.equal(authPathForProtectedApp(`?code=pkce&invitation_id=${'1'.repeat(8)}-${'2'.repeat(4)}-4${'3'.repeat(3)}-8${'4'.repeat(3)}-${'5'.repeat(12)}`, `#invite=${token}`, true), `/signup?code=pkce&invitation_id=${'1'.repeat(8)}-${'2'.repeat(4)}-4${'3'.repeat(3)}-8${'4'.repeat(3)}-${'5'.repeat(12)}#invite=${token}`)
  assert.equal(authPathForMode('signup', '?invitation_id=abc&code=pkce', `#invite=${token}`), `/signup?invitation_id=abc&code=pkce#invite=${token}`)
  assert.equal(authPathForProtectedApp('?code=pkce&state=state-value', '#access_token=auth-token', false), '/login?code=pkce&state=state-value#access_token=auth-token')
})

test('app navigation preserves invitation credentials without putting token secrets in query strings', () => {
  const invitationId = '12345678-1234-4234-8234-123456789abc'
  const token = 'b'.repeat(64)
  assert.equal(appPathWithInvitation(invitationId, token), `/app?invitation_id=${invitationId}`)
  assert.equal(appPathWithInvitation(null, token), `/app#invite=${token}`)
  assert.equal(appPathWithInvitation(null, null), '/app')
  assert.doesNotMatch(appPathWithInvitation(null, token).split('#')[0], /invite|token/i)
})

test('signup confirmation redirects to /app and only uses the non-secret invitation ID', () => {
  assert.match(app, /emailRedirectTo: invitationId[\s\S]*?invitationAuthReturnUrl\(window\.location\.origin, '\/app', invitationId\)[\s\S]*?: new URL\('\/app'/)
  assert.doesNotMatch(app.match(/emailRedirectTo:[\s\S]*?\n\s*},/i)?.[0] ?? '', /invitationToken/)
  assert.match(app, /navigate\(appPathWithInvitation\(invitationId, invitationToken\), \{ replace: true \}\)/)
})
