import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { commonGroceryProducts, normalizeGroceryItemKey, normalizeGroceryName } from '../src/lib/groceryCatalog.ts'
import { buildGroceryUsage, getGroceryQuickPicks, getGrocerySuggestions, makeCustomGroceryProduct, resolveEnterProduct } from '../src/lib/grocerySuggestions.ts'
import { findExistingGroceryItem } from '../src/lib/shoppingList.ts'

const familyA = 'family-a'
const familyB = 'family-b'
const at = daysAgo => new Date(Date.UTC(2026, 11, 4) - daysAgo * 86_400_000).toISOString()
const history = (family_id, event_type, product_name, daysAgo = 0) => ({ family_id, event_type, product_name, occurred_at: at(daysAgo) })

test('local catalogue contains about 100 products with category and optional units and aliases', () => {
  assert.ok(commonGroceryProducts.length >= 90 && commonGroceryProducts.length <= 120)
  assert.ok(commonGroceryProducts.every(item => item.name && item.category && Array.isArray(item.aliases)))
  assert.ok(commonGroceryProducts.some(item => item.defaultUnit))
})

test('normalization and autocomplete support Swedish diacritics, aliases, partial matches and case folding', () => {
  assert.equal(normalizeGroceryName('  MJÖLK  '), 'mjolk')
  const result = getGrocerySuggestions('MELLANMJÖ', [], familyA)
  assert.equal(result[0]?.name, 'Mellanmjölk')
  assert.equal(getGrocerySuggestions('mjolk', [], familyA)[0]?.name, 'Mjölk')
})

test('Swedish and unaccented queries find canonical egg and milk product names', () => {
  assert.equal(getGrocerySuggestions('\u00e4gg', [], familyA)[0]?.name, '\u00c4gg')
  assert.equal(getGrocerySuggestions('agg', [], familyA)[0]?.name, '\u00c4gg')
  assert.equal(getGrocerySuggestions('mj\u00f6lk', [], familyA)[0]?.name, 'Mj\u00f6lk')
  assert.equal(getGrocerySuggestions('mjolk', [], familyA)[0]?.name, 'Mj\u00f6lk')
})

test('database product keys match Swedish case, accents, and repeated whitespace consistently', () => {
  assert.equal(normalizeGroceryItemKey('\u00c4GG'), 'agg')
  assert.equal(normalizeGroceryItemKey('\u00e4gg'), 'agg')
  assert.equal(normalizeGroceryItemKey('agg'), 'agg')
  assert.equal(normalizeGroceryItemKey('  MJ\u00d6LK\t  '), 'mjolk')
  assert.equal(normalizeGroceryItemKey('mj\u00f6lk'), 'mjolk')
  assert.equal(normalizeGroceryItemKey('Mellanmj\u00f6lk'), 'mellanmjolk')
  assert.notEqual(normalizeGroceryItemKey('mj\u00f6lk'), normalizeGroceryItemKey('mellanmj\u00f6lk'))
})

test('autocomplete returns skimmable product categories and Enter resolves the best match', () => {
  const suggestions = getGrocerySuggestions('ban', [], familyA)
  assert.equal(suggestions[0]?.name, 'Banan')
  assert.equal(suggestions[0]?.category, 'Frukt & grönt')
  assert.equal(resolveEnterProduct('ban', suggestions)?.name, 'Banan')
  const milkSuggestions = getGrocerySuggestions('mjolk', [], familyA)
  assert.ok(milkSuggestions.length > 1)
  assert.equal(resolveEnterProduct('mjolk', milkSuggestions, 1)?.name, milkSuggestions[1]?.name)
})

test('existing custom list products appear as suggestions and match by normalized name only', () => {
  const existingItems = [
    { id: '1', name: 'Hemgjord granola' },
    { id: '2', name: 'Mellanmjölk' },
  ]
  const suggestions = getGrocerySuggestions('hemgjord', [], familyA, { existingItems })
  assert.equal(suggestions[0]?.name, 'Hemgjord granola')
  assert.equal(suggestions[0]?.category, 'Egen vara')
  assert.equal(findExistingGroceryItem('HEMGJORD GRANOLA', existingItems.map(item => ({ ...item, list_id: 'list-1', quantity: null, is_completed: false, added_by: null, created_at: '' })))?.id, '1')
  assert.equal(findExistingGroceryItem('Mjölk', existingItems.map(item => ({ ...item, list_id: 'list-1', quantity: null, is_completed: false, added_by: null, created_at: '' })))?.id, undefined)
  assert.equal(findExistingGroceryItem('Mellanmjolk', existingItems.map(item => ({ ...item, list_id: 'list-1', quantity: null, is_completed: false, added_by: null, created_at: '' })))?.id, '2')
})

test('unmatched input can be added as a family-specific custom product', () => {
  const product = makeCustomGroceryProduct('  Havremjölksglass  ')
  assert.equal(product?.name, 'Havremjölksglass')
  assert.equal(product?.category, 'Egen vara')
  assert.equal(resolveEnterProduct('Havremjölksglass', [], 0)?.name, 'Havremjölksglass')
  assert.equal(makeCustomGroceryProduct('   '), null)
})

test('quick picks use family purchases first and include common defaults when there is no history', () => {
  const entries = [
    history(familyA, 'purchased', 'Havremjölksglass', 2),
    history(familyA, 'purchased', 'Havremjölksglass', 4),
    history(familyA, 'purchased', 'Havremjölksglass', 7),
    history(familyB, 'purchased', 'Tonfisk', 1),
  ]
  assert.equal(getGroceryQuickPicks(entries, familyA)[0]?.name, 'Havremjölksglass')
  assert.deepEqual(getGroceryQuickPicks([], familyA, { limit: 3 }).map(item => item.name), ['Mjölk', 'Ägg', 'Banan'])
})

test('quick picks prioritize recurring purchases over one-off products', () => {
  const entries = [
    ...Array.from({ length: 5 }, (_, index) => history(familyA, 'purchased', 'Coffee beans', 40 + index * 10)),
    history(familyA, 'purchased', 'Fresh basil', 1),
  ]
  const picks = getGroceryQuickPicks(entries, familyA, { now: Date.parse(at(0)), limit: 6 })
  assert.equal(picks[0]?.name, 'Coffee beans')
})

test('quick picks give more weight to recent purchases when frequency is equal', () => {
  const entries = [
    history(familyA, 'purchased', 'Old custom tea', 80),
    history(familyA, 'purchased', 'Recent custom tea', 2),
  ]
  const picks = getGroceryQuickPicks(entries, familyA, { now: Date.parse(at(0)), limit: 6 })
  assert.ok(picks.findIndex(item => item.name === 'Recent custom tea') < picks.findIndex(item => item.name === 'Old custom tea'))
})

test('a single purchase is eligible without interval data and does not outrank recurring products', () => {
  const entries = [
    history(familyA, 'purchased', 'One-time custom product', 1),
    ...Array.from({ length: 3 }, (_, index) => history(familyA, 'purchased', 'Recurring custom product', 15 + index * 10)),
  ]
  const picks = getGroceryQuickPicks(entries, familyA, { now: Date.parse(at(0)), limit: 6 })
  assert.ok(picks.some(item => item.name === 'One-time custom product'))
  assert.ok(picks.findIndex(item => item.name === 'Recurring custom product') < picks.findIndex(item => item.name === 'One-time custom product'))
})

test('median interval boosts a recurring product as it approaches its usual purchase cadence', () => {
  const entries = [
    history(familyA, 'purchased', 'Weekly product', 7),
    history(familyA, 'purchased', 'Weekly product', 14),
    history(familyA, 'purchased', 'Weekly product', 21),
    history(familyA, 'purchased', 'Monthly product', 7),
    history(familyA, 'purchased', 'Monthly product', 37),
    history(familyA, 'purchased', 'Monthly product', 67),
  ]
  const picks = getGroceryQuickPicks(entries, familyA, { now: Date.parse(at(0)), limit: 6 })
  assert.ok(picks.findIndex(item => item.name === 'Weekly product') < picks.findIndex(item => item.name === 'Monthly product'))
})

test('quick picks filter pending list products but retain purchased rows for reactivation', () => {
  const entries = [
    history(familyA, 'purchased', 'Pending product', 1),
    history(familyA, 'purchased', 'Bought product', 2),
  ]
  const picks = getGroceryQuickPicks(entries, familyA, {
    now: Date.parse(at(0)),
    existingItems: [
      { id: 'pending', name: 'Pending product', is_completed: false },
      { id: 'bought', name: 'Bought product', is_completed: true },
    ],
    limit: 6,
  })
  assert.ok(!picks.some(item => item.name === 'Pending product'))
  assert.ok(picks.some(item => item.name === 'Bought product'))
})

test('autocomplete prioritizes relevance, then purchase frequency and recent purchases', () => {
  const entries = [
    ...Array.from({ length: 4 }, () => history(familyA, 'purchased', 'Plommonmix', 80)),
    history(familyA, 'purchased', 'Plommondryck', 1),
  ]
  const suggestions = getGrocerySuggestions('plom', entries, familyA, { now: Date.parse(at(0)) })
  assert.equal(suggestions[0]?.name, 'Plommonmix', 'purchase frequency should influence ranking')

  const recencyOnly = [history(familyA, 'purchased', 'Plommonmix', 70), history(familyA, 'purchased', 'Plommondryck', 1)]
  const recent = getGrocerySuggestions('plom', recencyOnly, familyA, { now: Date.parse(at(0)) })
  assert.equal(recent[0]?.name, 'Plommondryck', 'more recent purchase should win when frequency is equal')
})

test('family isolation excludes another family history from suggestions and quick picks', () => {
  const entries = [history(familyB, 'purchased', 'Havremjölksglass', 1)]
  assert.deepEqual(getGrocerySuggestions('havremjölksglass', entries, familyA), [])
  assert.notEqual(getGroceryQuickPicks(entries, familyA)[0]?.name, 'Havremjölksglass')
})

test('history API always scopes reads to the active family', () => {
  const api = readFileSync(new URL('../src/lib/shoppingListApi.ts', import.meta.url), 'utf8')
  assert.match(api, /from\('grocery_item_history'\)[\s\S]*?\.eq\('family_id', familyId\)/)
})

test('shopping search shows already-listed status but no purchased status label', () => {
  const component = readFileSync(new URL('../src/features/groceries/ShoppingList.tsx', import.meta.url), 'utf8')
  assert.match(component, /Ligger redan i listan/)
  assert.match(component, /disposition === 'reactivate'/)
  assert.doesNotMatch(component, /Köpt/)
})

test('quick picks use name-only labels while self attribution says dig', () => {
  const component = readFileSync(new URL('../src/features/groceries/ShoppingList.tsx', import.meta.url), 'utf8')
  const quickPickSection = component.slice(component.indexOf('className="grocery-quick-picks"'), component.indexOf('{error &&'))
  assert.match(component, /member\.user_id === userId \? 'dig' : member\.display_name/)
  assert.match(quickPickSection, /onClick=\{\(\) => chooseProduct\(product\)\}/)
  assert.match(quickPickSection, /<span>\{product\.name\}<\/span>/)
  assert.doesNotMatch(quickPickSection, /L\u00e4gg till|Lägg till|\+ /)
})

test('added events are supplemental and never increase purchase counts', () => {
  const usage = buildGroceryUsage([
    history(familyA, 'added', 'Mjölk', 1),
    history(familyA, 'purchased', 'Mjölk', 8),
  ], familyA).get('mjolk')
  assert.equal(usage?.purchases, 1)
  assert.equal(usage?.additions, 1)

  const addedOnly = buildGroceryUsage([history(familyA, 'added', 'Havremjölksglass', 1)], familyA)
  assert.equal(addedOnly.get('havremjolksglass')?.purchases, 0)
  assert.equal(addedOnly.get('havremjolksglass')?.additions, 1)
})

test('searching suggestions does not modify or create history events', () => {
  const entries = [history(familyA, 'added', 'Mjölk')]
  const before = structuredClone(entries)
  getGrocerySuggestions('mjöl', entries, familyA)
  assert.deepEqual(entries, before)
})
