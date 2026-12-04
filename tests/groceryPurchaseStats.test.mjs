import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateGroceryPurchaseStats } from '../src/lib/groceryPurchaseStats.ts'

const familyA = 'family-a'
const familyB = 'family-b'
const event = (family_id, event_type, product_name, occurred_at) => ({
  family_id,
  event_type,
  product_name,
  occurred_at,
})
const milk = 'Mj\u00f6lk'
const midMilk = 'Mellanmj\u00f6lk'
const key = value => value.toLocaleLowerCase('sv-SE').replace(/[\u00e5\u00e4]/g, 'a').replace(/\u00f6/g, 'o')

test('empty history returns no product statistics', () => {
  assert.deepEqual(calculateGroceryPurchaseStats([], familyA), new Map())
})

test('one purchase has a count and latest timestamp but no interval', () => {
  const stats = calculateGroceryPurchaseStats([
    event(familyA, 'purchased', milk, '2026-01-03T10:00:00.000Z'),
  ], familyA).get(key(milk))

  assert.deepEqual(stats, {
    purchaseCount: 1,
    lastPurchasedAt: '2026-01-03T10:00:00.000Z',
    purchaseCountForIntervals: 1,
    averageIntervalDays: null,
    medianIntervalDays: null,
  })
})

test('two purchases produce one interval using actual timestamps', () => {
  const stats = calculateGroceryPurchaseStats([
    event(familyA, 'purchased', milk, '2026-01-01T10:00:00.000Z'),
    event(familyA, 'purchased', milk, '2026-01-03T22:00:00.000Z'),
  ], familyA).get(key(milk))

  assert.equal(stats.purchaseCount, 2)
  assert.equal(stats.averageIntervalDays, 2.5)
  assert.equal(stats.medianIntervalDays, 2.5)
})

test('regularly spaced purchases have the matching mean and median interval', () => {
  const stats = calculateGroceryPurchaseStats([
    event(familyA, 'purchased', 'Eggs', '2026-01-01T00:00:00.000Z'),
    event(familyA, 'purchased', 'Eggs', '2026-01-08T00:00:00.000Z'),
    event(familyA, 'purchased', 'Eggs', '2026-01-15T00:00:00.000Z'),
    event(familyA, 'purchased', 'Eggs', '2026-01-22T00:00:00.000Z'),
  ], familyA).get('eggs')

  assert.equal(stats.purchaseCount, 4)
  assert.equal(stats.purchaseCountForIntervals, 4)
  assert.equal(stats.averageIntervalDays, 7)
  assert.equal(stats.medianIntervalDays, 7)
})

test('median resists an outlying interval while mean reflects it', () => {
  const stats = calculateGroceryPurchaseStats([
    event(familyA, 'purchased', 'Coffee', '2026-01-01T00:00:00.000Z'),
    event(familyA, 'purchased', 'Coffee', '2026-01-14T00:00:00.000Z'),
    event(familyA, 'purchased', 'Coffee', '2026-01-28T00:00:00.000Z'),
    event(familyA, 'purchased', 'Coffee', '2026-04-07T00:00:00.000Z'),
  ], familyA).get('coffee')

  assert.equal(stats.averageIntervalDays, 32)
  assert.equal(stats.medianIntervalDays, 14)
})

test('multiple purchases on the same day produce a zero-length interval', () => {
  const stats = calculateGroceryPurchaseStats([
    event(familyA, 'purchased', 'Bread', '2026-01-01T08:00:00.000Z'),
    event(familyA, 'purchased', 'Bread', '2026-01-01T08:00:00.000Z'),
  ], familyA).get('bread')

  assert.equal(stats.purchaseCount, 2)
  assert.equal(stats.averageIntervalDays, 0)
  assert.equal(stats.medianIntervalDays, 0)
})

test('added events never count as purchases or establish an interval', () => {
  const stats = calculateGroceryPurchaseStats([
    event(familyA, 'added', milk, '2026-01-01T00:00:00.000Z'),
    event(familyA, 'purchased', milk, '2026-01-03T00:00:00.000Z'),
    event(familyA, 'added', milk, '2026-01-04T00:00:00.000Z'),
  ], familyA).get(key(milk))

  assert.equal(stats.purchaseCount, 1)
  assert.equal(stats.purchaseCountForIntervals, 1)
  assert.equal(stats.lastPurchasedAt, '2026-01-03T00:00:00.000Z')
  assert.equal(stats.medianIntervalDays, null)
})

test('statistics include only the requested family', () => {
  const stats = calculateGroceryPurchaseStats([
    event(familyA, 'purchased', 'Coffee', '2026-01-01T00:00:00.000Z'),
    event(familyB, 'purchased', 'Coffee', '2026-01-03T00:00:00.000Z'),
    event(familyB, 'purchased', 'Coffee', '2026-01-05T00:00:00.000Z'),
  ], familyA).get('coffee')

  assert.equal(stats.purchaseCount, 1)
  assert.equal(stats.lastPurchasedAt, '2026-01-01T00:00:00.000Z')
  assert.equal(stats.medianIntervalDays, null)
})

test('normalized spelling variants group together but similar products remain separate', () => {
  const stats = calculateGroceryPurchaseStats([
    event(familyA, 'purchased', milk, '2026-01-01T00:00:00.000Z'),
    event(familyA, 'purchased', '  MJOLK  ', '2026-01-05T00:00:00.000Z'),
    event(familyA, 'purchased', midMilk, '2026-01-02T00:00:00.000Z'),
    event(familyA, 'purchased', midMilk, '2026-01-09T00:00:00.000Z'),
  ], familyA)

  assert.equal(stats.get(key(milk)).purchaseCount, 2)
  assert.equal(stats.get(key(milk)).medianIntervalDays, 4)
  assert.equal(stats.get(key(midMilk)).purchaseCount, 2)
  assert.equal(stats.get(key(midMilk)).medianIntervalDays, 7)
  assert.equal(stats.size, 2)
})

test('invalid timestamps are excluded from interval calculations without losing purchase counts', () => {
  const stats = calculateGroceryPurchaseStats([
    event(familyA, 'purchased', 'Tea', '2026-01-01T00:00:00.000Z'),
    event(familyA, 'purchased', 'Tea', 'not-a-date'),
    event(familyA, 'purchased', 'Tea', ''),
    event(familyA, 'purchased', 'Tea', '2026-01-05T00:00:00.000Z'),
  ], familyA).get('tea')

  assert.equal(stats.purchaseCount, 4)
  assert.equal(stats.purchaseCountForIntervals, 2)
  assert.equal(stats.lastPurchasedAt, '2026-01-05T00:00:00.000Z')
  assert.equal(stats.averageIntervalDays, 4)
  assert.equal(stats.medianIntervalDays, 4)
})

test('out-of-order history input gives deterministic chronological intervals', () => {
  const stats = calculateGroceryPurchaseStats([
    event(familyA, 'purchased', 'Rice', '2026-01-15T00:00:00.000Z'),
    event(familyA, 'purchased', 'Rice', '2026-01-01T00:00:00.000Z'),
    event(familyA, 'purchased', 'Rice', '2026-01-08T00:00:00.000Z'),
  ], familyA).get('rice')

  assert.equal(stats.lastPurchasedAt, '2026-01-15T00:00:00.000Z')
  assert.equal(stats.averageIntervalDays, 7)
  assert.equal(stats.medianIntervalDays, 7)
})
