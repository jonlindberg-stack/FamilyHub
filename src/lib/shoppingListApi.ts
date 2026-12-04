import { supabase } from './supabase'
import { createShoppingListService, type ShoppingHistory, type ShoppingItem, type ShoppingItemDraft, type ShoppingList } from './shoppingList'

const gateway = {
  async findFamilyList(familyId: string) {
    const { data, error } = await supabase.from('grocery_lists').select('*').eq('family_id', familyId).maybeSingle()
    return { data: data as ShoppingList | null, error }
  },
  async countPendingItems(listId: string) {
    const { count, error } = await supabase.from('grocery_items')
      .select('id', { count: 'exact', head: true })
      .eq('list_id', listId)
      .eq('is_completed', false)
      .is('deleted_at', null)
    return { count, error }
  },
  async createFamilyList(familyId: string) {
    const { data, error } = await supabase.from('grocery_lists').insert({ family_id: familyId, name: 'Inköpslista' }).select('*').single()
    return { data: data as ShoppingList | null, error }
  },
  async listItems(listId: string) {
    const { data, error } = await supabase.from('grocery_items').select('*').eq('list_id', listId).is('deleted_at', null).order('created_at', { ascending: true })
    return { data: data as ShoppingItem[] | null, error }
  },
  async listMembers(familyId: string) {
    const { data, error } = await supabase.from('family_members').select('user_id,display_name').eq('family_id', familyId)
    return { data, error }
  },
  async listHistory(familyId: string) {
    const pageSize = 500
    const rows: ShoppingHistory[] = []
    let start = 0
    while (true) {
      const { data, error } = await supabase.from('grocery_item_history')
        .select('id,family_id,grocery_item_id,event_type,product_name,quantity,occurred_at')
        .eq('family_id', familyId)
        .order('occurred_at', { ascending: false })
        .order('id', { ascending: true })
        .range(start, start + pageSize - 1)
      if (error) return { data: null, error }
      const page = (data ?? []) as ShoppingHistory[]
      rows.push(...page)
      if (page.length < pageSize) return { data: rows, error: null }
      start += pageSize
    }
  },
  async addItem(listId: string, item: ShoppingItemDraft) {
    const { data, error } = await supabase.from('grocery_items').insert({
      list_id: listId,
      name: item.name,
      quantity: item.quantity,
      added_by: item.added_by,
    }).select('*').single()
    return { data: data as ShoppingItem | null, error }
  },
  async updateItem(itemId: string, changes: Partial<Pick<ShoppingItem, 'quantity' | 'is_completed'>>) {
    const { error } = await supabase.from('grocery_items').update(changes).eq('id', itemId)
    return { error }
  },
  async softDeleteItem(itemId: string) {
    const { error } = await supabase.from('grocery_items').update({ deleted_at: new Date().toISOString() }).eq('id', itemId)
    return { error }
  },
}

export const shoppingList = createShoppingListService(gateway)
