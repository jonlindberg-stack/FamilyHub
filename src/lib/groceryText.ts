export const groceryForecastAddLabel = '+ L\u00e4gg till'

export function formatPurchaseIntervalLabel(intervalDays: number): string {
  if (!Number.isFinite(intervalDays) || intervalDays <= 0) return 'K\u00f6pintervall saknas'

  const days = Math.max(1, Math.round(intervalDays))
  if (days === 1) return 'Brukar k\u00f6pas varje dag'
  const ordinal = days <= 2 ? 'a' : 'e'
  return `Brukar k\u00f6pas var ${days}:${ordinal} dag`
}

export function purchaseForecastStatusLabel(status: 'approaching' | 'due'): string {
  return status === 'due' ? 'Dags att k\u00f6pa' : 'Dags snart'
}
