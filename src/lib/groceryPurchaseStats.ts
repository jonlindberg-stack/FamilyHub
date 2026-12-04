import { normalizeGroceryItemKey } from './groceryCatalog.ts'
import type { ShoppingHistory } from './shoppingList.ts'

export type GroceryPurchaseHistoryEntry = Pick<
  ShoppingHistory,
  'family_id' | 'event_type' | 'product_name' | 'occurred_at'
>

export type GroceryPurchaseStats = {
  /** Number of purchased history events for this family and normalized product. */
  purchaseCount: number
  /** Latest usable event timestamp, preserving the source timestamp. */
  lastPurchasedAt: string | null
  /** Number of timestamped purchase events used to derive intervals. */
  purchaseCountForIntervals: number
  /** Arithmetic mean of adjacent purchase intervals, in days. */
  averageIntervalDays: number | null
  /** Median of adjacent purchase intervals, in days. */
  medianIntervalDays: number | null
}

type TimedPurchase = { timestamp: number; occurredAt: string }
type ProductPurchases = { names: Set<string>; purchases: TimedPurchase[]; purchaseCount: number }

function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return sorted[middle]
  return (sorted[middle - 1] + sorted[middle]) / 2
}

/**
 * Calculates purchase intervals independently of storage and UI. Product keys
 * use the same normalization as grocery-list duplicate detection; variants
 * remain separate. Only purchased events for the requested family are counted.
 */
export function calculateGroceryPurchaseStats(
  entries: readonly GroceryPurchaseHistoryEntry[],
  familyId: string,
): Map<string, GroceryPurchaseStats> {
  const grouped = new Map<string, ProductPurchases>()

  for (const entry of entries) {
    if (entry.family_id !== familyId || entry.event_type !== 'purchased') continue
    if (typeof entry.product_name !== 'string') continue
    const productName = entry.product_name.trim()
    const key = normalizeGroceryItemKey(productName)
    if (!key) continue

    const group = grouped.get(key) ?? { names: new Set<string>(), purchases: [], purchaseCount: 0 }
    group.purchaseCount += 1
    group.names.add(productName)

    if (typeof entry.occurred_at === 'string') {
      const timestamp = Date.parse(entry.occurred_at)
      if (Number.isFinite(timestamp)) group.purchases.push({ timestamp, occurredAt: entry.occurred_at })
    }
    grouped.set(key, group)
  }

  const result = new Map<string, GroceryPurchaseStats>()
  for (const [key, group] of grouped) {
    const purchases = [...group.purchases].sort((a, b) => a.timestamp - b.timestamp || a.occurredAt.localeCompare(b.occurredAt))
    const intervals = purchases.slice(1).map((purchase, index) =>
      (purchase.timestamp - purchases[index].timestamp) / 86_400_000,
    )
    const averageIntervalDays = intervals.length
      ? intervals.reduce((total, interval) => total + interval, 0) / intervals.length
      : null

    result.set(key, {
      purchaseCount: group.purchaseCount,
      lastPurchasedAt: purchases.at(-1)?.occurredAt ?? null,
      purchaseCountForIntervals: purchases.length,
      averageIntervalDays,
      medianIntervalDays: median(intervals),
    })
  }
  return result
}
