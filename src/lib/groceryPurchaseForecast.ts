import { normalizeGroceryItemKey } from './groceryCatalog.ts'
import { calculateGroceryPurchaseStats, type GroceryPurchaseHistoryEntry } from './groceryPurchaseStats.ts'

const millisecondsPerDay = 86_400_000
const nearIntervalThreshold = 0.75

export type GroceryPurchaseForecast = {
  productName: string
  purchaseCount: number
  lastPurchasedAt: string
  medianIntervalDays: number
  expectedNextPurchaseAt: string
  /** Elapsed time divided by the normal interval; values above 1 are overdue. */
  intervalProgress: number
  /** May be negative when the expected purchase date has passed. */
  daysUntilExpected: number
  status: 'early' | 'approaching' | 'due'
}

export type ForecastListItem = { name: string; is_completed: boolean }

/**
 * Projects likely replenishment dates for one family. It is a pure calculation:
 * it never mutates the list or adds products. At least three valid, timestamped
 * purchases and a positive median interval are required for a forecast.
 */
export function calculateGroceryPurchaseForecasts(
  entries: readonly GroceryPurchaseHistoryEntry[],
  familyId: string,
  now = Date.now(),
  existingItems: readonly ForecastListItem[] = [],
): GroceryPurchaseForecast[] {
  if (!Number.isFinite(now)) return []

  const statistics = calculateGroceryPurchaseStats(entries, familyId)
  const currentListKeys = new Set(existingItems
    .filter(item => item.is_completed !== true)
    .map(item => normalizeGroceryItemKey(item.name))
    .filter(Boolean))
  const latestNames = new Map<string, { name: string; timestamp: number }>()

  for (const entry of entries) {
    if (entry.family_id !== familyId || entry.event_type !== 'purchased') continue
    if (typeof entry.product_name !== 'string' || typeof entry.occurred_at !== 'string') continue
    const name = entry.product_name.trim()
    const key = normalizeGroceryItemKey(name)
    const timestamp = Date.parse(entry.occurred_at)
    if (!key || !Number.isFinite(timestamp)) continue
    const latest = latestNames.get(key)
    if (!latest || timestamp > latest.timestamp || (timestamp === latest.timestamp && name.localeCompare(latest.name, 'sv-SE') < 0)) {
      latestNames.set(key, { name, timestamp })
    }
  }

  const forecasts: GroceryPurchaseForecast[] = []
  for (const [key, stats] of statistics) {
    const medianIntervalDays = stats.medianIntervalDays
    const latest = latestNames.get(key)
    if (stats.purchaseCountForIntervals < 3 || !medianIntervalDays || medianIntervalDays <= 0 || !latest) continue
    if (currentListKeys.has(key)) continue

    const intervalMilliseconds = medianIntervalDays * millisecondsPerDay
    const expectedTimestamp = latest.timestamp + intervalMilliseconds
    const intervalProgress = Math.max(0, (now - latest.timestamp) / intervalMilliseconds)
    const status = intervalProgress >= 1
      ? 'due'
      : intervalProgress >= nearIntervalThreshold
        ? 'approaching'
        : 'early'

    forecasts.push({
      productName: latest.name,
      purchaseCount: stats.purchaseCount,
      lastPurchasedAt: new Date(latest.timestamp).toISOString(),
      medianIntervalDays,
      expectedNextPurchaseAt: new Date(expectedTimestamp).toISOString(),
      intervalProgress,
      daysUntilExpected: (expectedTimestamp - now) / millisecondsPerDay,
      status,
    })
  }

  return forecasts.sort((a, b) => b.intervalProgress - a.intervalProgress
    || a.productName.localeCompare(b.productName, 'sv-SE'))
}
