import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalizeGroceryItemKey } from '../src/lib/groceryCatalog.ts'

const migration = readFileSync(new URL('../supabase/migrations/20261204070000_grocery_unicode_whitespace_normalization.sql', import.meta.url), 'utf8')
const whitespacePattern = String.raw`[\u0009-\u000D\u0020\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+`

test('normalizes the Unicode White_Space set to one trimmed ASCII space', () => {
  const whitespace = [
    '\u0009', '\u000A', '\u000B', '\u000C', '\u000D', '\u0020', '\u0085',
    '\u00A0', '\u1680', '\u2000', '\u2001', '\u2002', '\u2003', '\u2004',
    '\u2005', '\u2006', '\u2007', '\u2008', '\u2009', '\u200A', '\u2028',
    '\u2029', '\u202F', '\u205F', '\u3000',
  ]

  for (const character of whitespace) {
    assert.equal(normalizeGroceryItemKey(`${character}ÄGG${character}`), 'agg', `U+${character.codePointAt(0).toString(16).toUpperCase()}`)
  }

  assert.equal(normalizeGroceryItemKey('  MJ\u00A0\u2003\t\n\u3000ÖLK  '), 'mj olk')
  assert.equal(normalizeGroceryItemKey('Ä\u00A0  Ö'), 'a o')
})

test('lowercases before mapping Swedish letters without changing product distinctions', () => {
  assert.equal(normalizeGroceryItemKey('ÄGG'), 'agg')
  assert.equal(normalizeGroceryItemKey('ägg'), 'agg')
  assert.equal(normalizeGroceryItemKey('agg'), 'agg')
  assert.equal(normalizeGroceryItemKey('MJÖLK'), 'mjolk')
  assert.equal(normalizeGroceryItemKey('Mjölk'), 'mjolk')
  assert.notEqual(normalizeGroceryItemKey('Mjölk'), normalizeGroceryItemKey('Mellanmjölk'))
})

test('forward migration uses the same explicit whitespace set and checks duplicates before index replacement', () => {
  assert.equal((migration.match(new RegExp(whitespacePattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) ?? []).length, 3)
  assert.equal((migration.match(/U&'\\00E5\\00E4\\00F6'/g) ?? []).length, 3)
  assert.match(migration, /translate\(\s*lower\(btrim\(regexp_replace\(/i)
  assert.ok(migration.indexOf('do $$') < migration.indexOf('drop index if exists public.grocery_items_list_normalized_name_idx'))
  assert.ok(migration.indexOf('drop index if exists public.grocery_items_list_normalized_name_idx') < migration.indexOf('create unique index'))
  assert.match(migration, /having count\(\*\) > 1[\s\S]*?raise exception/i)
  assert.doesNotMatch(migration, /delete\s+from\s+public\.grocery_items/i)
  assert.doesNotMatch(migration, /update\s+public\.grocery_items/i)
})
