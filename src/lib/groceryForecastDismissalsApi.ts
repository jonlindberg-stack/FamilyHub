import { supabase } from './supabase'
import type { GroceryForecastDismissal } from './groceryForecastDismissals'

export const groceryForecastDismissals = {
  async list(familyId: string): Promise<GroceryForecastDismissal[]> {
    const { data, error } = await supabase.from('grocery_forecast_dismissals')
      .select('*')
      .eq('family_id', familyId)
    if (error) throw error
    return data ?? []
  },

  async upsert(familyId: string, productName: string, lastPurchasedAt: string): Promise<GroceryForecastDismissal> {
    const { data, error } = await supabase.rpc('upsert_grocery_forecast_dismissal', {
      p_family_id: familyId,
      p_product_name: productName,
      p_dismissed_after_purchase_at: lastPurchasedAt,
    }).single()
    if (error) throw error
    return data
  },
}
