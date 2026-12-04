import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const migration = readFileSync(new URL('../supabase/migrations/20261204040000_grocery_item_history.sql', import.meta.url), 'utf8')
const forwardMigration = readFileSync(new URL('../supabase/migrations/20261204050000_grocery_duplicate_and_history_rules.sql', import.meta.url), 'utf8')

test('migration records an added event when a grocery item is inserted', () => {
  assert.match(migration, /create trigger grocery_item_history_after_insert\s+after insert on public\.grocery_items/i)
  assert.match(migration, /if tg_op = 'INSERT' then[\s\S]*?'added'[\s\S]*new\.created_at/i)
  assert.match(migration, /on conflict \(grocery_item_id, event_type\)[\s\S]*?do nothing/i)
})

test('migration records a purchased event when an item is marked completed', () => {
  assert.match(migration, /create trigger grocery_item_history_after_completion_change\s+after update of is_completed on public\.grocery_items/i)
  assert.match(migration, /old\.is_completed is distinct from new\.is_completed then[\s\S]*?if new\.is_completed then[\s\S]*?'purchased'/i)
  assert.match(migration, /if new\.is_completed then[\s\S]*?nullif\(btrim\(new\.quantity\), ''\)/i)
})

test('forward migration records every completed transition and preserves purchase history on uncheck', () => {
  assert.match(migration, /else\s+-- Unchecking a completed item corrects the purchase event\.\s+delete from public\.grocery_item_history\s+where grocery_item_id = new\.id\s+and event_type = 'purchased'/i)
  const start = forwardMigration.indexOf('create or replace function familyhub_private.record_grocery_item_history()')
  const end = forwardMigration.indexOf('revoke all on function familyhub_private.record_grocery_item_history()', start)
  const updatedFunction = forwardMigration.slice(start, end)
  assert.match(updatedFunction, /old\.is_completed is false and new\.is_completed is true then[\s\S]*?insert into public\.grocery_item_history[\s\S]*?'purchased'/i)
  assert.doesNotMatch(updatedFunction, /delete\s+from\s+public\.grocery_item_history/i)
})

test('history snapshots and item deletion preserve past events while empty quantities become null', () => {
  assert.match(migration, /grocery_item_id uuid references public\.grocery_items \(id\) on delete set null/i)
  assert.match(migration, /product_name text not null/i)
  assert.match(migration, /nullif\(btrim\(new\.quantity\), ''\)/i)
  assert.match(migration, /quantity text\s+check \(quantity is null or length\(btrim\(quantity\)\) between 1 and 80\)/i)
})

test('history reads are isolated to family members and clients cannot write history directly', () => {
  assert.match(migration, /alter table public\.grocery_item_history enable row level security/i)
  assert.match(migration, /create policy grocery_item_history_select_family[\s\S]*?for select to authenticated[\s\S]*?familyhub_private\.is_family_member\(family_id\)/i)
  assert.match(migration, /revoke all on public\.grocery_item_history from public, anon, authenticated/i)
  assert.match(migration, /grant select on public\.grocery_item_history to authenticated/i)
  assert.doesNotMatch(migration, /grant\s+(insert|update|delete|all)\s+on\s+public\.grocery_item_history\s+to\s+authenticated/i)
  assert.doesNotMatch(migration, /create policy [\s\S]*?for (insert|update|delete) to authenticated/i)
})
