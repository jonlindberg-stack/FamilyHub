import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { filterDismissedPurchaseForecasts, mergeForecastDismissal } from '../src/lib/groceryForecastDismissals.ts'
import { normalizeGroceryItemKey } from '../src/lib/groceryCatalog.ts'
import { subscribeToGroceryForecastDismissals } from '../src/lib/groceryListRealtime.ts'

const migration = readFileSync(new URL('../supabase/migrations/20261204090000_grocery_forecast_dismissals.sql', import.meta.url), 'utf8')
const normalizationMigration = readFileSync(new URL('../supabase/migrations/20261204070000_grocery_unicode_whitespace_normalization.sql', import.meta.url), 'utf8')
const initialMigration = readFileSync(new URL('../supabase/migrations/20261203230000_initial_familyhub_schema.sql', import.meta.url), 'utf8')
const api = readFileSync(new URL('../src/lib/groceryForecastDismissalsApi.ts', import.meta.url), 'utf8')
const component = readFileSync(new URL('../src/features/groceries/ShoppingList.tsx', import.meta.url), 'utf8')
const styles = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')

const forecast = (productName, lastPurchasedAt = '2026-10-10T10:00:00.000Z') => ({
  productName,
  purchaseCount: 5,
  lastPurchasedAt,
  medianIntervalDays: 7,
  expectedNextPurchaseAt: '2026-10-17T10:00:00.000Z',
  intervalProgress: 1,
  daysUntilExpected: 0,
  status: 'due',
})
const dismissal = (overrides = {}) => ({
  id: 'dismissal-1',
  family_id: 'family-a',
  product_name: 'Ägg',
  normalized_product_key: 'agg',
  dismissed_after_purchase_at: '2026-10-10T10:00:00.000Z',
  ...overrides,
})

test('a family dismissal hides only that normalized product for the purchase cycle it records', () => {
  const visible = filterDismissedPurchaseForecasts([
    forecast('ägg'),
    forecast('Mjölk'),
    forecast('Ägg', '2026-10-18T10:00:00.000Z'),
  ], [dismissal()], 'family-a')

  assert.deepEqual(visible.map(item => [item.productName, item.lastPurchasedAt]), [
    ['Mjölk', '2026-10-10T10:00:00.000Z'],
    ['Ägg', '2026-10-18T10:00:00.000Z'],
  ])
})

test('dismissals from another family never hide local forecasts', () => {
  assert.equal(filterDismissedPurchaseForecasts([forecast('Ägg')], [
    dismissal({ family_id: 'family-b' }),
  ], 'family-a').length, 1)
})

test('dismissal matching uses the same case, Swedish-letter, and Unicode-whitespace key as the list', () => {
  const visible = filterDismissedPurchaseForecasts([forecast('ägg')], [
    dismissal({ product_name: '\u00A0ÄGG\u2003', normalized_product_key: 'agg' }),
  ], 'family-a')
  assert.equal(visible.length, 0)
})

test('dismissal keys preserve Swedish normalization and reject empty normalized keys', () => {
  assert.equal(normalizeGroceryItemKey(' ÄGG '), 'agg')
  assert.equal(normalizeGroceryItemKey('ÅÄÖ'), 'aao')
  assert.equal(normalizeGroceryItemKey('\u00A0Ägg\u2003mjölk\u3000'), 'agg mjolk')
  assert.equal(normalizeGroceryItemKey('\u2003\u00A0'), '')
  assert.match(migration, /check \(length\(normalized_product_key\) > 0\)/i)
})

test('a later real purchase makes the product eligible for a new forecast', () => {
  const laterForecast = forecast('Ägg', '2026-10-18T10:00:00.000Z')
  assert.deepEqual(filterDismissedPurchaseForecasts([laterForecast], [dismissal()], 'family-a'), [laterForecast])
})

test('similar product variants stay separate and concurrent client results merge by family product key', () => {
  const visible = filterDismissedPurchaseForecasts([forecast('Mjölk'), forecast('Mellanmjölk')], [
    dismissal({ product_name: 'Mjölk', normalized_product_key: 'mjolk' }),
  ], 'family-a')
  assert.deepEqual(visible.map(item => item.productName), ['Mellanmjölk'])

  const merged = mergeForecastDismissal([
    dismissal({ id: 'older', product_name: 'AGG', normalized_product_key: 'agg' }),
  ], dismissal({ id: 'newer', product_name: 'Ägg' }))
  assert.equal(merged.length, 1)
  assert.equal(merged[0].id, 'newer')
})

test('a late stale RPC result cannot overwrite a newer family dismissal received over Realtime', () => {
  const latest = dismissal({ dismissed_after_purchase_at: '2026-10-18T10:00:00.000Z' })
  const merged = mergeForecastDismissal([latest], dismissal({ id: 'stale', dismissed_after_purchase_at: '2026-10-10T10:00:00.000Z' }))
  assert.deepEqual(merged, [latest])
})

test('Realtime listens only for family-filtered dismissal INSERT and UPDATE and cleans up', async () => {
  const registrations = []
  let statusListener
  let removed = null
  const channel = {
    on(type, filter, callback) { registrations.push({ type, filter, callback }); return this },
    subscribe(callback) { statusListener = callback; return this },
  }
  const client = {
    channel: name => { assert.equal(name, 'grocery-forecast-dismissals:family-a'); return channel },
    removeChannel: async value => { removed = value },
  }
  const received = []
  const statuses = []
  const unsubscribe = subscribeToGroceryForecastDismissals(client, 'family-a', row => received.push(row), status => statuses.push(status))

  assert.deepEqual(registrations.map(item => item.filter), [
    { event: 'INSERT', schema: 'public', table: 'grocery_forecast_dismissals', filter: 'family_id=eq.family-a' },
    { event: 'UPDATE', schema: 'public', table: 'grocery_forecast_dismissals', filter: 'family_id=eq.family-a' },
  ])
  assert.equal(registrations.some(item => item.filter.event === 'DELETE'), false)
  registrations[0].callback({ new: dismissal() })
  registrations[1].callback({ new: dismissal({ dismissed_after_purchase_at: '2026-10-18T10:00:00.000Z' }) })
  statusListener('SUBSCRIBED')
  assert.equal(received.length, 2)
  assert.deepEqual(statuses, ['SUBSCRIBED'])
  unsubscribe()
  await Promise.resolve()
  assert.equal(removed, channel)
})

test('dismissal migration uses the existing Unicode product key and protects writes by family RLS', () => {
  const whitespace = String.raw`[\u0009-\u000D\u0020\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+`
  assert.ok(migration.includes(whitespace))
  assert.ok(normalizationMigration.includes(whitespace))
  assert.match(migration, /generated always as \([\s\S]*?translate\([\s\S]*?lower\(btrim\(regexp_replace\(/i)
  assert.match(migration, /U&'\\00E5\\00E4\\00F6'[\s\S]*?'aao'/i)
  assert.match(migration, /unique \(family_id, normalized_product_key\)/i)
  assert.match(migration, /check \(length\(normalized_product_key\) > 0\)/i)
  assert.match(migration, /references public\.families \(id\) on delete cascade/i)
  assert.match(migration, /enable row level security/i)
  assert.match(migration, /is_family_member\(family_id\)/i)
  assert.match(initialMigration, /create function familyhub_private\.is_family_member\(target_family_id uuid\)[\s\S]*?security definer[\s\S]*?set search_path = ''[\s\S]*?set row_security = off[\s\S]*?from public\.family_members as fm[\s\S]*?fm\.family_id = target_family_id[\s\S]*?fm\.user_id = \(select auth\.uid\(\)\)/i)
  assert.match(migration, /grant select on public\.grocery_forecast_dismissals to authenticated/i)
  assert.match(migration, /grant insert \(family_id, product_name, dismissed_after_purchase_at\)/i)
  assert.match(migration, /grant update \(dismissed_after_purchase_at\)/i)
  assert.doesNotMatch(migration, /grant update \([^)]*family_id|grant update \([^)]*product_name/i)
  assert.match(migration, /create function public\.upsert_grocery_forecast_dismissal\([\s\S]*?security invoker[\s\S]*?on conflict on constraint grocery_forecast_dismissals_family_product_key[\s\S]*?do update set\s+dismissed_after_purchase_at = greatest\(\s+public\.grocery_forecast_dismissals\.dismissed_after_purchase_at,\s+excluded\.dismissed_after_purchase_at/i)
  assert.doesNotMatch(migration.match(/do update set([\s\S]*?)returning \*/i)?.[1] ?? '', /family_id/i)
  assert.match(migration, /revoke all on function public\.upsert_grocery_forecast_dismissal\(uuid, text, timestamptz\)[\s\S]*?grant execute on function public\.upsert_grocery_forecast_dismissal\(uuid, text, timestamptz\)\s+to authenticated/i)
  assert.doesNotMatch(migration, /grant delete|for delete/i)
  assert.match(migration, /alter publication supabase_realtime add table public\.grocery_forecast_dismissals/i)
  assert.doesNotMatch(migration, /public\.grocery_items|public\.grocery_item_history/i)
})

test('dismissal API uses family-filtered reads and an atomic monotonic family/product UPSERT', () => {
  assert.match(api, /from\('grocery_forecast_dismissals'\)[\s\S]*?\.eq\('family_id', familyId\)/)
  assert.match(api, /rpc\('upsert_grocery_forecast_dismissal',[\s\S]*?p_family_id: familyId,[\s\S]*?p_product_name: productName,[\s\S]*?p_dismissed_after_purchase_at: lastPurchasedAt/)
  assert.match(migration, /greatest\(\s*public\.grocery_forecast_dismissals\.dismissed_after_purchase_at,\s*excluded\.dismissed_after_purchase_at\s*\)/i)
})

test('forecast dismiss control is separate from add and list-row actions', () => {
  assert.match(component, /className="grocery-forecast-dismiss"[\s\S]*?dismissPurchaseForecast\(forecast\)/)
  assert.match(component, /aria-label=\{`Dölj \$\{forecast\.productName\} från familjens prognoser`\}/)
  assert.match(component, /subscribeToGroceryForecastDismissals\(supabase, familyId/)
  assert.match(component, /filterDismissedPurchaseForecasts\(calculatedPurchaseForecasts, forecastDismissals, familyId\)/)
  assert.match(component, /groceryForecastDismissals\.upsert\(familyId, forecast\.productName, forecast\.lastPurchasedAt\)/)
  assert.match(component, /chooseProduct\(makeCustomGroceryProduct\(forecast\.productName\)\)/)
  assert.doesNotMatch(styles.match(/\.grocery-forecasts\s*\{([^}]*)\}/)?.[1] ?? '', /border-left/i)
})
