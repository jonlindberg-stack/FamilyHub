import { normalizeGroceryItemKey } from './groceryCatalog.ts'
import type { GroceryPurchaseForecast } from './groceryPurchaseForecast.ts'

export type GroceryForecastDismissal = {
  id: string
  family_id: string
  product_name: string
  normalized_product_key: string
  dismissed_after_purchase_at: string
}

function samePurchase(left: string, right: string): boolean {
  const leftTime = Date.parse(left)
  const rightTime = Date.parse(right)
  return Number.isFinite(leftTime) && Number.isFinite(rightTime) && leftTime === rightTime
}

export function filterDismissedPurchaseForecasts<T extends GroceryPurchaseForecast>(
  forecasts: readonly T[],
  dismissals: readonly GroceryForecastDismissal[],
  familyId: string,
): T[] {
  const familyDismissals = new Map(
    dismissals
      .filter(dismissal => dismissal.family_id === familyId)
      .map(dismissal => [normalizeGroceryItemKey(dismissal.product_name), dismissal]),
  )

  return forecasts.filter(forecast => {
    const dismissal = familyDismissals.get(normalizeGroceryItemKey(forecast.productName))
    return !dismissal || !samePurchase(dismissal.dismissed_after_purchase_at, forecast.lastPurchasedAt)
  })
}

export function mergeForecastDismissal(
  dismissals: readonly GroceryForecastDismissal[],
  next: GroceryForecastDismissal,
): GroceryForecastDismissal[] {
  const matchingDismissal = dismissals.find(dismissal => dismissal.family_id === next.family_id
    && normalizeGroceryItemKey(dismissal.product_name) === normalizeGroceryItemKey(next.product_name))
  if (matchingDismissal) {
    const currentTime = Date.parse(matchingDismissal.dismissed_after_purchase_at)
    const nextTime = Date.parse(next.dismissed_after_purchase_at)
    if (Number.isFinite(currentTime) && (!Number.isFinite(nextTime) || nextTime < currentTime)) {
      return [...dismissals]
    }
  }

  return [
    ...dismissals.filter(dismissal => dismissal.id !== next.id
      && !(dismissal.family_id === next.family_id
        && normalizeGroceryItemKey(dismissal.product_name) === normalizeGroceryItemKey(next.product_name))),
    next,
  ]
}
