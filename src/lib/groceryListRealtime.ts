import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import type { ShoppingItem } from './shoppingList'
import type { GroceryForecastDismissal } from './groceryForecastDismissals'

export type GroceryListRealtimeEvent = {
  eventType: 'INSERT' | 'UPDATE'
  item: ShoppingItem
  refreshHistory: boolean
}

export const GROCERY_LIST_SYNC_EVENT = 'familyhub:grocery-list-sync'

export type GroceryListSyncNotice = {
  familyId: string
  listId: string
  change?: GroceryListRealtimeEvent
  reconcile?: boolean
}

export function subscribeToGroceryForecastDismissals(
  client: Pick<SupabaseClient<Database>, 'channel' | 'removeChannel'>,
  familyId: string,
  onChange: (dismissal: GroceryForecastDismissal) => void,
  onStatus: (status: string) => void,
): () => void {
  const filter = `family_id=eq.${familyId}`
  const channel: RealtimeChannel = client.channel(`grocery-forecast-dismissals:${familyId}`)
    .on('postgres_changes', {
      event: 'INSERT', schema: 'public', table: 'grocery_forecast_dismissals', filter,
    }, payload => onChange(payload.new as unknown as GroceryForecastDismissal))
    .on('postgres_changes', {
      event: 'UPDATE', schema: 'public', table: 'grocery_forecast_dismissals', filter,
    }, payload => onChange(payload.new as unknown as GroceryForecastDismissal))

  channel.subscribe(onStatus)
  return () => { void client.removeChannel(channel) }
}

export function subscribeToGroceryList(
  client: Pick<SupabaseClient<Database>, 'channel' | 'removeChannel'>,
  listId: string,
  onChange: (event: GroceryListRealtimeEvent) => void,
  onStatus: (status: string) => void,
): () => void {
  const filter = `list_id=eq.${listId}`
  const channel: RealtimeChannel = client.channel(`grocery-list:${listId}`)
    .on('postgres_changes', {
      event: 'INSERT', schema: 'public', table: 'grocery_items', filter,
    }, payload => {
      onChange({
        eventType: 'INSERT',
        item: payload.new as unknown as ShoppingItem,
        refreshHistory: true,
      })
    })
    .on('postgres_changes', {
      event: 'UPDATE', schema: 'public', table: 'grocery_items', filter,
    }, payload => {
      const item = payload.new as unknown as ShoppingItem
      onChange({ eventType: 'UPDATE', item, refreshHistory: false })
    })

  channel.subscribe(onStatus)
  return () => { void client.removeChannel(channel) }
}

export function subscribeToFamilyGroceryList(
  client: Pick<SupabaseClient<Database>, 'channel' | 'removeChannel'>,
  familyId: string,
  onListCreated: () => void,
  onStatus: (status: string) => void,
): () => void {
  const channel: RealtimeChannel = client.channel(`grocery-family-list:${familyId}`)
    .on('postgres_changes', {
      event: 'INSERT', schema: 'public', table: 'grocery_lists', filter: `family_id=eq.${familyId}`,
    }, () => onListCreated())

  channel.subscribe(onStatus)
  return () => { void client.removeChannel(channel) }
}
