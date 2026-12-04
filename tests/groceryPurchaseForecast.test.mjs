import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { calculateGroceryPurchaseForecasts } from '../src/lib/groceryPurchaseForecast.ts'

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
  assert.match(component, /filter\(forecast => forecast\.status !== 'early'\)/)
  assert.match(component, /Dags att fylla p\\u00e5\?/)
  assert.match(component, /forecast\.status === 'due' \? 'Dags att k\\u00f6pa' : 'Dags snart'/)
  assert.match(component, /chooseProduct\(makeCustomGroceryProduct\(forecast\.productName\)\)/)
  assert.match(component, /purchaseForecasts\.map\(forecast =>/)
})
