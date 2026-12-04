import { commonGroceryProducts, normalizeGroceryItemKey, normalizeGroceryName, type GroceryProduct } from './groceryCatalog.ts'
import { calculateGroceryPurchaseStats, type GroceryPurchaseStats } from './groceryPurchaseStats.ts'

export type GroceryHistoryEntry = {
  family_id: string
  event_type: 'added' | 'purchased'
  product_name: string
  occurred_at: string
}

export type GroceryUsage = { purchases: number; additions: number; lastPurchasedAt: string | null; lastAddedAt: string | null }
export type GrocerySuggestion = GroceryProduct & { usage: GroceryUsage; isCustom?: boolean }
export type ExistingGroceryItem = { id: string; name: string; is_completed?: boolean }

const emptyUsage = (): GroceryUsage => ({ purchases: 0, additions: 0, lastPurchasedAt: null, lastAddedAt: null })

function catalogProductForName(name: string): GroceryProduct | undefined {
  const key = normalizeGroceryName(name)
  return commonGroceryProducts.find(candidate => [candidate.name, ...candidate.aliases].some(value => normalizeGroceryName(value) === key))
}

function usageScore(usage: GroceryUsage, now: number): number {
  const frequency = Math.min(100, Math.log2(usage.purchases + 1) * 24)
  const daysSincePurchase = usage.lastPurchasedAt ? Math.max(0, (now - Date.parse(usage.lastPurchasedAt)) / 86_400_000) : Infinity
  const recency = Number.isFinite(daysSincePurchase) ? 36 * Math.exp(-daysSincePurchase / 45) : 0
  const additions = Math.min(12, Math.log2(usage.additions + 1) * 4)
  return frequency + recency + additions
}

export function buildGroceryUsage(
  entries: GroceryHistoryEntry[],
  familyId: string,
): Map<string, GroceryUsage> {
  const stats = new Map<string, GroceryUsage>()
  for (const entry of entries) {
    if (entry.family_id !== familyId || (entry.event_type !== 'purchased' && entry.event_type !== 'added')) continue
    const catalogProduct = catalogProductForName(entry.product_name)
    const key = normalizeGroceryItemKey(catalogProduct?.name ?? entry.product_name)
    if (!key) continue
    const usage = stats.get(key) ?? emptyUsage()
    if (entry.event_type === 'purchased') {
      usage.purchases += 1
      if (!usage.lastPurchasedAt || Date.parse(entry.occurred_at) > Date.parse(usage.lastPurchasedAt)) usage.lastPurchasedAt = entry.occurred_at
    } else {
      usage.additions += 1
      if (!usage.lastAddedAt || Date.parse(entry.occurred_at) > Date.parse(usage.lastAddedAt)) usage.lastAddedAt = entry.occurred_at
    }
    stats.set(key, usage)
  }
  return stats
}

function productUsage(product: GroceryProduct, usage: Map<string, GroceryUsage>): GroceryUsage {
  return [product.name, ...product.aliases].reduce((combined, label) => {
    const match = usage.get(normalizeGroceryItemKey(label))
    if (!match) return combined
    combined.purchases += match.purchases
    combined.additions += match.additions
    if (match.lastPurchasedAt && (!combined.lastPurchasedAt || Date.parse(match.lastPurchasedAt) > Date.parse(combined.lastPurchasedAt))) combined.lastPurchasedAt = match.lastPurchasedAt
    if (match.lastAddedAt && (!combined.lastAddedAt || Date.parse(match.lastAddedAt) > Date.parse(combined.lastAddedAt))) combined.lastAddedAt = match.lastAddedAt
    return combined
  }, emptyUsage())
}

function relevance(query: string, product: GroceryProduct): number {
  const labels = [product.name, ...product.aliases].map(normalizeGroceryName)
  if (labels.some(label => label === query)) return 1000
  if (labels.some(label => label.startsWith(query))) return 750
  if (labels.some(label => label.split(' ').some(word => word.startsWith(query)))) return 650
  if (labels.some(label => label.includes(query))) return 450
  return 0
}

function customHistoryProducts(entries: GroceryHistoryEntry[], familyId: string): GroceryProduct[] {
  const products = new Map<string, GroceryProduct>()
  for (const entry of entries) {
    if (entry.family_id !== familyId || !entry.product_name.trim() || catalogProductForName(entry.product_name)) continue
    const key = normalizeGroceryItemKey(entry.product_name)
    if (!key || products.has(key)) continue
    products.set(key, {
      id: `custom-${key.replace(/[^a-z0-9]+/g, '-')}`,
      name: entry.product_name.trim(),
      category: 'Egen vara',
      aliases: [],
    })
  }
  return [...products.values()]
}

function existingListProducts(items: ExistingGroceryItem[] = []): GroceryProduct[] {
  const products = new Map<string, GroceryProduct>()
  for (const item of items) {
    if (!item.name.trim() || catalogProductForName(item.name)) continue
    const key = normalizeGroceryItemKey(item.name)
    if (key && !products.has(key)) products.set(key, {
      id: `list-${key.replace(/[^a-z0-9]+/g, '-')}`,
      name: item.name.trim(),
      category: 'Egen vara',
      aliases: [],
    })
  }
  return [...products.values()]
}

export function getGrocerySuggestions(
  query: string,
  entries: GroceryHistoryEntry[],
  familyId: string,
  options: { limit?: number; now?: number; existingItems?: ExistingGroceryItem[] } = {},
): GrocerySuggestion[] {
  const normalizedQuery = normalizeGroceryName(query)
  if (!normalizedQuery) return []
  const usage = buildGroceryUsage(entries, familyId)
  const candidateMap = new Map<string, GroceryProduct>()
  for (const product of [...commonGroceryProducts, ...customHistoryProducts(entries, familyId), ...existingListProducts(options.existingItems)]) {
    const key = normalizeGroceryItemKey(product.name)
    if (!candidateMap.has(key)) candidateMap.set(key, product)
  }
  const candidates = [...candidateMap.values()]
  return candidates
    .map(product => ({ product, relevance: relevance(normalizedQuery, product), usage: productUsage(product, usage) }))
    .filter(result => result.relevance > 0)
    .sort((a, b) => b.relevance - a.relevance
      || usageScore(b.usage, options.now ?? Date.now()) - usageScore(a.usage, options.now ?? Date.now())
      || a.product.name.localeCompare(b.product.name, 'sv-SE'))
    .slice(0, options.limit ?? 8)
    .map(({ product, usage: productStats }) => ({ ...product, usage: productStats }))
}

const defaultQuickPickIds = ['mjolk', 'agg', 'banan', 'formfranska', 'hushallsost', 'tomat']

function quickPickPurchaseScore(stats: GroceryPurchaseStats | undefined, now: number): number {
  if (!stats?.purchaseCount || !stats.lastPurchasedAt) return 0
  const daysSincePurchase = Math.max(0, (now - Date.parse(stats.lastPurchasedAt)) / 86_400_000)
  if (!Number.isFinite(daysSincePurchase)) return 0

  // Recurrence gives products a clear lead over one-off purchases. Recency
  // decays steadily, while the median interval adds a due-soon boost as the
  // family approaches its usual time between purchases.
  const frequency = stats.purchaseCount > 1
    ? 48 + 12 * Math.log2(stats.purchaseCount)
    : 12
  const recency = 30 * Math.exp(-daysSincePurchase / 90)
  const cadence = stats.medianIntervalDays && stats.medianIntervalDays > 0
    ? 20 * Math.min(daysSincePurchase / stats.medianIntervalDays, 1)
    : 0
  return frequency + recency + cadence
}

/** Ranks an already-built quick-pick candidate set from family purchase stats. */
export function rankGroceryQuickPicks(
  products: GrocerySuggestion[],
  purchaseStats: Map<string, GroceryPurchaseStats>,
  now = Date.now(),
): GrocerySuggestion[] {
  return products
    .map((product, index) => ({
      product,
      index,
      score: quickPickPurchaseScore(purchaseStats.get(normalizeGroceryItemKey(product.name)), now),
    }))
    .sort((a, b) => b.score - a.score
      || a.index - b.index
      || a.product.name.localeCompare(b.product.name, 'sv-SE'))
    .map(({ product }) => product)
}

export function getGroceryQuickPicks(
  entries: GroceryHistoryEntry[],
  familyId: string,
  options: { limit?: number; now?: number; existingItems?: ExistingGroceryItem[] } = {},
): GrocerySuggestion[] {
  const usage = buildGroceryUsage(entries, familyId)
  const now = options.now ?? Date.now()
  const purchaseStats = calculateGroceryPurchaseStats(entries, familyId)
  const existingByName = new Map((options.existingItems ?? []).map(item => [normalizeGroceryItemKey(item.name), item]))
  const catalogKeys = new Set(commonGroceryProducts.map(product => normalizeGroceryItemKey(product.name)))
  const familyPurchaseHistory = entries.filter(entry => entry.family_id === familyId && entry.event_type === 'purchased')
  const candidates: GroceryProduct[] = [...commonGroceryProducts, ...customHistoryProducts(familyPurchaseHistory, familyId)]
  const withFamilyActivity = candidates
    .map(product => ({ product, usage: productUsage(product, usage) }))
    .filter(({ usage: productStats }) => productStats.purchases > 0)
  const defaults = defaultQuickPickIds
    .map(id => commonGroceryProducts.find(product => product.id === id))
    .filter((product): product is GroceryProduct => Boolean(product))
    .filter(product => !withFamilyActivity.some(({ product: active }) => normalizeGroceryItemKey(active.name) === normalizeGroceryItemKey(product.name)))
    .map(product => ({ product, usage: productUsage(product, usage) }))
  const result = [...withFamilyActivity, ...defaults, ...candidates
    .filter(product => !catalogKeys.has(normalizeGroceryItemKey(product.name)) && !withFamilyActivity.some(({ product: active }) => active.id === product.id))
    .map(product => ({ product, usage: productUsage(product, usage) }))]
  const seen = new Set<string>()
  const candidatesForRanking = result.filter(({ product }) => {
    const key = normalizeGroceryItemKey(product.name)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
    // Pending rows are already on the list and should not be offered as new
    // quick picks. Completed rows remain eligible so the existing click handler
    // can reactivate that same row instead of inserting a duplicate.
    .filter(({ product }) => {
      const existing = existingByName.get(normalizeGroceryItemKey(product.name))
      return !existing || existing.is_completed === true
    })
    .map(({ product, usage: productStats }) => ({ ...product, usage: productStats }))

  return rankGroceryQuickPicks(candidatesForRanking, purchaseStats, now).slice(0, options.limit ?? 6)
}

export function resolveEnterProduct(
  query: string,
  suggestions: GrocerySuggestion[],
  activeIndex = 0,
): GrocerySuggestion | GroceryProduct | null {
  const name = query.trim()
  if (!name) return null
  if (suggestions.length) return suggestions[Math.max(0, Math.min(activeIndex, suggestions.length - 1))]
  return {
    id: `custom-${normalizeGroceryItemKey(name).replace(/[^a-z0-9]+/g, '-')}`,
    name,
    category: 'Egen vara',
    aliases: [],
  }
}

export function makeCustomGroceryProduct(query: string): GroceryProduct | null {
  const name = query.trim()
  if (!name) return null
  return {
    id: `custom-${normalizeGroceryItemKey(name).replace(/[^a-z0-9]+/g, '-')}`,
    name,
    category: 'Egen vara',
    aliases: [],
  }
}
