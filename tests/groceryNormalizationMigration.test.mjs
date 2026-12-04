import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalizeGroceryItemKey } from '../src/lib/groceryCatalog.ts'

const migration = readFileSync(new URL('../supabase/migrations/20261204060000_grocery_normalization_order_fix.sql', import.meta.url), 'utf8')

test('new index and duplicate check lowercase before Swedish character translation', () => {
  const expressions = migration.match(/translate\([\s\S]*?'aao'\s*\)/gi) ?? []
  assert.equal(expressions.length, 3)
  for (const expression of expressions) {
    assert.match(expression, /translate\(\s*lower\(btrim\(regexp_replace\(/i)
    assert.match(expression, /\[ \\t\\n\\r\\f\\v\]\+/)
    assert.match(expression, /'åäö',\s*'aao'/i)
  }
})

test('migration checks normalized duplicates before replacing the index and never edits product rows', () => {
  const duplicateCheckIndex = migration.indexOf('do $$')
  const dropIndex = migration.indexOf('drop index if exists public.grocery_items_list_normalized_name_idx')
  const createIndex = migration.indexOf('create unique index grocery_items_list_normalized_name_idx')
  assert.ok(duplicateCheckIndex >= 0 && duplicateCheckIndex < dropIndex && dropIndex < createIndex)
  assert.match(migration, /having count\(\*\) > 1/i)
  assert.match(migration, /raise exception[\s\S]*?duplicate_row\.list_id[\s\S]*?duplicate_row\.normalized_name[\s\S]*?duplicate_row\.duplicate_count/i)
  assert.doesNotMatch(migration, /delete\s+from\s+public\.grocery_items/i)
  assert.doesNotMatch(migration, /update\s+public\.grocery_items/i)
  assert.match(migration, /begin;[\s\S]*?commit;/i)
})

test('client normalization examples match the intended database identity', () => {
  const names = ['\u00c4GG', '\u00e4gg', 'agg', '  \u00c4GG  ', '\t\u00e4gg\n']
  assert.deepEqual(new Set(names.map(normalizeGroceryItemKey)), new Set(['agg']))
  assert.equal(normalizeGroceryItemKey('MJ\u00d6LK'), 'mjolk')
  assert.equal(normalizeGroceryItemKey('Mellanmj\u00f6lk'), 'mellanmjolk')
  assert.notEqual(normalizeGroceryItemKey('Mj\u00f6lk'), normalizeGroceryItemKey('Mellanmj\u00f6lk'))
})
