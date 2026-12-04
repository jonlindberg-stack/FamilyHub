import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { calculateGroceryPurchaseForecasts } from '../src/lib/groceryPurchaseForecast.ts'
import { formatPurchaseIntervalLabel, groceryForecastAddLabel, purchaseForecastStatusLabel } from '../src/lib/groceryText.ts'

const familyA = 'family-a'
const familyB = 'family-b'
const day = value => new Date(Date.UTC(2026, 0, value)).toISOString()
const event = (family_id, product_name, dayOfMonth, occurred_at = day(dayOfMonth)) => ({
  family_id,
  event_type: 'purchased',
  product_name,
  occurred_at,
})
const weeklyHistory = (familyId = familyA, productName = 'Milk') => [
  event(familyId, productName, 1),
  event(familyId, productName, 8),
  event(familyId, productName, 15),
]
const atDay = value => Date.UTC(2026, 0, value)

test('does not forecast before the family reaches its normal purchase interval', () => {
  const [forecast] = calculateGroceryPurchaseForecasts(weeklyHistory(), familyA, atDay(18))
  assert.equal(forecast.status, 'early')
  assert.equal(forecast.medianIntervalDays, 7)
  assert.equal(forecast.intervalProgress, 3 / 7)
  assert.equal(forecast.daysUntilExpected, 4)
  assert.equal(forecast.expectedNextPurchaseAt, day(22))
})

test('marks a product approaching its normal interval near the expected purchase date', () => {
  const [forecast] = calculateGroceryPurchaseForecasts(weeklyHistory(), familyA, atDay(21))
  assert.equal(forecast.status, 'approaching')
  assert.equal(forecast.intervalProgress, 6 / 7)
  assert.equal(forecast.daysUntilExpected, 1)
})

test('marks the normal purchase date as due and retains overdue progress', () => {
  const [onDate] = calculateGroceryPurchaseForecasts(weeklyHistory(), familyA, atDay(22))
  const [overdue] = calculateGroceryPurchaseForecasts(weeklyHistory(), familyA, atDay(25))
  assert.equal(onDate.status, 'due')
  assert.equal(onDate.daysUntilExpected, 0)
  assert.equal(overdue.status, 'due')
  assert.equal(overdue.intervalProgress, 10 / 7)
  assert.equal(overdue.daysUntilExpected, -3)
})

test('returns the most urgent forecasts first', () => {
  const history = [
    event(familyA, 'Almost due', 8),
    event(familyA, 'Almost due', 15),
    event(familyA, 'Almost due', 22),
    event(familyA, 'Overdue', 1),
    event(familyA, 'Overdue', 8),
    event(familyA, 'Overdue', 15),
  ]
  const forecasts = calculateGroceryPurchaseForecasts(history, familyA, atDay(29))
  assert.deepEqual(forecasts.map(forecast => forecast.productName), ['Overdue', 'Almost due'])
  assert.deepEqual(forecasts.map(forecast => forecast.status), ['due', 'due'])
})

test('requires at least three timestamped purchases', () => {
  const twoPurchases = weeklyHistory().slice(0, 2)
  assert.deepEqual(calculateGroceryPurchaseForecasts(twoPurchases, familyA, atDay(30)), [])
})

test('does not forecast a product already present and unpurchased on the list', () => {
  const result = calculateGroceryPurchaseForecasts(weeklyHistory(), familyA, atDay(22), [
    { name: '  MILK ', is_completed: false },
  ])
  assert.deepEqual(result, [])
})

test('a completed list row remains eligible for a forecast', () => {
  const [forecast] = calculateGroceryPurchaseForecasts(weeklyHistory(), familyA, atDay(22), [
    { name: 'milk', is_completed: true },
  ])
  assert.equal(forecast.productName, 'Milk')
})

test('purchase histories from other families never contribute to forecasts', () => {
  const history = [
    ...weeklyHistory(familyA, 'Milk'),
    ...weeklyHistory(familyB, 'Coffee'),
  ]
  const forecasts = calculateGroceryPurchaseForecasts(history, familyA, atDay(22))
  assert.deepEqual(forecasts.map(forecast => forecast.productName), ['Milk'])
})

test('missing or invalid timestamps do not count toward the three purchases needed', () => {
  const history = [
    event(familyA, 'Milk', 1),
    event(familyA, 'Milk', 8, 'invalid timestamp'),
    { family_id: familyA, event_type: 'purchased', product_name: 'Milk' },
    event(familyA, 'Milk', 15),
  ]
  assert.deepEqual(calculateGroceryPurchaseForecasts(history, familyA, atDay(22)), [])
})

test('calculating a forecast does not mutate history or add list products', () => {
  const history = weeklyHistory()
  const originalHistory = structuredClone(history)
  const forecast = calculateGroceryPurchaseForecasts(history, familyA, atDay(22))
  assert.equal(forecast.length, 1)
  assert.deepEqual(history, originalHistory)
})

test('shopping list renders only near and due forecasts and routes clicks through existing product selection', () => {
  const component = readFileSync(new URL('../src/features/groceries/ShoppingList.tsx', import.meta.url), 'utf8')
  assert.match(component, /calculateGroceryPurchaseForecasts\(history, familyId, Date\.now\(\), items\)/)
  assert.match(component, /filter\(\(forecast\): forecast is GroceryPurchaseForecast & \{ status: 'approaching' \| 'due' \} => forecast\.status !== 'early'\)/)
  assert.match(component, /Dags att fylla p\\u00e5\?/)
  assert.match(component, /chooseProduct\(makeCustomGroceryProduct\(forecast\.productName\)\)/)
  assert.match(component, /className="grocery-forecast-product"><strong>\{forecast\.productName\}<\/strong><small>\{formatPurchaseIntervalLabel\(forecast\.medianIntervalDays\)\}/)
  assert.match(component, /className="grocery-forecast-action">\{groceryForecastAddLabel\}/)
  assert.doesNotMatch(component, /grocery-forecast-status|purchaseForecastStatusLabel/)
  assert.match(component, /className="grocery-forecast-dismiss"[\s\S]*?>×<\/button>/)
  assert.match(component, /purchaseForecasts\.map\(forecast =>/)
})

test('forecast labels resolve to correctly accented Swedish UI text and interval grammar', () => {
  assert.equal(groceryForecastAddLabel, '+ L\u00e4gg till')
  assert.equal(purchaseForecastStatusLabel('approaching'), 'Dags snart')
  assert.equal(purchaseForecastStatusLabel('due'), 'Dags att k\u00f6pa')
  assert.equal(formatPurchaseIntervalLabel(1), 'Brukar k\u00f6pas varje dag')
  assert.equal(formatPurchaseIntervalLabel(2), 'Brukar k\u00f6pas var 2:a dag')
  assert.equal(formatPurchaseIntervalLabel(4), 'Brukar k\u00f6pas var 4:e dag')
  assert.equal(formatPurchaseIntervalLabel(0), 'K\u00f6pintervall saknas')
})

test('application source contains no common UTF-8 mojibake sequences', () => {
  const sourceRoot = fileURLToPath(new URL('../src/', import.meta.url))
  const collectSourceFiles = directory => readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return collectSourceFiles(path)
    return /\.(ts|tsx|css)$/.test(entry.name) ? [path] : []
  })
  const sourceText = collectSourceFiles(sourceRoot)
    .map(path => readFileSync(path, 'utf8'))
    .join('\n')
  assert.doesNotMatch(sourceText, /\u00c3[\u00a0-\u00bf]/u)
})
