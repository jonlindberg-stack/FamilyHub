import test from 'node:test'
import assert from 'node:assert/strict'
import {
  captureInvitationFromUrl,
  clearInvitationFromUrl,
  extractInvitationId,
  extractInvitedEmail,
  extractInvitationToken,
  invitationAuthReturnUrl,
} from '../src/lib/invitationUrl.ts'
import { classifyInvitationAcceptError } from '../src/lib/invitationAcceptError.ts'

const token = 'a'.repeat(64)
const invitationId = '123e4567-e89b-42d3-a456-426614174000'
const email = 'louise@example.com'

test('captures invitation ID and normalized invited email from URL fragment across refresh', () => {
  const href = `https://familyhub.test/#invitation_id=${invitationId}&email=Louise%40Example.com`
  const firstLoad = captureInvitationFromUrl(href)
  const refreshedLoad = captureInvitationFromUrl(href)

  assert.equal(firstLoad.invitationId, invitationId)
  assert.equal(firstLoad.invitedEmail, email)
  assert.equal(firstLoad.invalid, false)
  assert.equal(firstLoad.cleanedUrl, `/#invitation_id=${invitationId}&email=Louise%40Example.com`)
  assert.equal(refreshedLoad.invitationId, invitationId)
})

test('captures callback invitation ID while preserving Supabase PKCE query parameters', () => {
  const href = `https://familyhub.test/?code=pkce-auth-code&invitation_id=${invitationId}`
  const captured = captureInvitationFromUrl(href)

  assert.equal(captured.invitationId, invitationId)
  assert.equal(captured.cleanedUrl, `/?code=pkce-auth-code&invitation_id=${invitationId}`)
  assert.equal(captureInvitationFromUrl(`https://familyhub.test${captured.cleanedUrl}`).invitationId, invitationId)
})

test('builds email confirmation return URL with only the non-secret invitation ID', () => {
  const returnUrl = invitationAuthReturnUrl('https://familyhub.test', '/', invitationId)
  const url = new URL(returnUrl)

  assert.equal(url.searchParams.get('invitation_id'), invitationId)
  assert.equal(url.hash, '')
  assert.equal(returnUrl.includes(token), false)
})

test('rejects raw invitation secrets in query parameters and removes them from the URL', () => {
  const captured = captureInvitationFromUrl(`https://familyhub.test/?invite=${token}`)

  assert.equal(captured.present, true)
  assert.equal(captured.invalid, true)
  assert.equal(captured.token, null)
  assert.equal(captured.cleanedUrl, '/')
})

test('retains the existing raw-token invitation fragment flow', () => {
  const href = `https://familyhub.test/#invite=${token}`
  const captured = captureInvitationFromUrl(href)

  assert.equal(captured.token, token)
  assert.equal(captured.invalid, false)
  assert.equal(extractInvitationToken(href), token)
})

test('accepts ID links from onboarding input and strips invitation data after use', () => {
  const link = `https://familyhub.test/#invitation_id=${invitationId}&email=${encodeURIComponent(email)}`
  assert.equal(extractInvitationId(link), invitationId)
  assert.equal(extractInvitedEmail(link), email)
  assert.equal(clearInvitationFromUrl(link), '/')
})

test('clears a callback invitation ID only when acceptance succeeds', () => {
  const callback = `https://familyhub.test/?invitation_id=${invitationId}`
  const captured = captureInvitationFromUrl(callback)

  assert.equal(captured.cleanedUrl, `/?invitation_id=${invitationId}`)
  assert.equal(clearInvitationFromUrl(`https://familyhub.test${captured.cleanedUrl}`), '/')
})

test('keeps auth callback fragment credentials when clearing invitation fields', () => {
  const href = `https://familyhub.test/#access_token=auth-token&type=signup&invitation_id=${invitationId}&email=${encodeURIComponent(email)}`
  assert.equal(clearInvitationFromUrl(href), '/#access_token=auth-token&type=signup')
})

test('rejects malformed, email-less, or mixed invitation fragments', () => {
  assert.equal(captureInvitationFromUrl('https://familyhub.test/#invitation_id=bad&email=x%40example.com').invalid, true)
  assert.equal(captureInvitationFromUrl(`https://familyhub.test/#invitation_id=${invitationId}`).invalid, true)
  assert.equal(captureInvitationFromUrl(`https://familyhub.test/#invitation_id=${invitationId}&invite=${token}&email=${encodeURIComponent(email)}`).invalid, true)
  assert.equal(extractInvitationToken('bad'), null)
})

test('classifies invalid, expired, revoked, used, and email-mismatch invitation errors as permanent', () => {
  const invalid = classifyInvitationAcceptError({ code: '22023', message: 'Invitation is invalid or expired.' })
  const emailMismatch = classifyInvitationAcceptError({ code: '22023', message: 'Invitation is addressed to another email.' })

  assert.equal(invalid.retryable, false)
  assert.match(invalid.message, /gått ut|återkallats|redan använts/)
  assert.equal(emailMismatch.retryable, false)
  assert.match(emailMismatch.message, /annan e-postadress/)
})

test('classifies network, profile-setup, and server failures as retryable', () => {
  assert.equal(classifyInvitationAcceptError(new TypeError('Failed to fetch')).retryable, true)
  assert.equal(classifyInvitationAcceptError({ code: '23503' }).retryable, true)
  assert.equal(classifyInvitationAcceptError({ status: 503 }).retryable, true)
})
