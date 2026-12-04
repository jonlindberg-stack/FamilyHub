import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const migration = readFileSync(new URL('../supabase/migrations/20261204020000_invitation_accept_ambiguity_fix.sql', import.meta.url), 'utf8')

test('forward migration preserves the RPC contract and resolves family_id as a table column', () => {
  assert.match(migration, /create or replace function public\.accept_family_invitation\(\s*invitation_token text default null,\s*p_invitation_id uuid default null\s*\)/i)
  assert.match(migration, /returns table\(family_id uuid, family_name text, member_id uuid\)/i)
  assert.match(migration, /#variable_conflict use_column/i)
  assert.match(migration, /on conflict \(family_id, user_id\) where user_id is not null do nothing/i)
  assert.doesNotMatch(migration, /drop function/i)
})

test('forward migration retains ID and token lookup branches and acceptance security checks', () => {
  assert.match(migration, /if p_invitation_id is not null then/i)
  assert.match(migration, /where i\.id = p_invitation_id/i)
  assert.match(migration, /where i\.token_hash = familyhub_private\.sha256_hex\(invitation_token\)/i)
  assert.match(migration, /email_confirmed_at is null/i)
  assert.match(migration, /target_status is distinct from 'pending'/i)
  assert.match(migration, /target_expiry <= now\(\)/i)
  assert.match(migration, /target_email <> lower\(btrim\(caller_email\)\)/i)
  assert.match(migration, /for update of i/i)
})
