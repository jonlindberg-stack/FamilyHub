import { normalizeGroceryItemKey } from './groceryCatalog.ts'

export type ShoppingList = { id: string; family_id: string; name: string; created_at: string }
export type ShoppingItem = { id: string; list_id: string; name: string; quantity: string | null; is_completed: boolean; added_by: string | null; created_at: string }
export type ShoppingMember = { user_id: string | null; display_name: string }
export type ShoppingHistory = { id: string; family_id: string; grocery_item_id: string | null; event_type: 'added' | 'purchased'; product_name: string; quantity: string | null; occurred_at: string }
export type ShoppingSnapshot = { list: ShoppingList; items: ShoppingItem[]; members: ShoppingMember[]; history: ShoppingHistory[] }
export type ShoppingItemDraft = { name: string; quantity?: string | null; added_by: string }
export type AddShoppingItemResult = { status: 'added' } | { status: 'exists'; item: ShoppingItem } | { status: 'empty' }
export type ExistingListProductDisposition = 'new' | 'already-listed' | 'reactivate'
export function splitShoppingItems(items: ShoppingItem[]): { pending: ShoppingItem[]; completed: ShoppingItem[] } {
  return { pending: items.filter(item => !item.is_completed), completed: items.filter(item => item.is_completed) }
}

export interface ShoppingListGateway {
  findFamilyList(familyId: string): Promise<{ data: ShoppingList | null; error: unknown | null }>
  createFamilyList(familyId: string): Promise<{ data: ShoppingList | null; error: unknown | null }>
  listItems(listId: string): Promise<{ data: ShoppingItem[] | null; error: unknown | null }>
  listMembers(familyId: string): Promise<{ data: ShoppingMember[] | null; error: unknown | null }>
  listHistory(familyId: string): Promise<{ data: ShoppingHistory[] | null; error: unknown | null }>
  addItem(listId: string, item: ShoppingItemDraft): Promise<{ data: ShoppingItem | null; error: unknown | null }>
  updateItem(itemId: string, changes: Partial<Pick<ShoppingItem, 'quantity' | 'is_completed'>>): Promise<{ error: unknown | null }>
  deleteItem(itemId: string): Promise<{ error: unknown | null }>
}

function throwOnError(error: unknown | null): void {
  if (error) throw error
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23505'
}

export function findExistingGroceryItem(name: string, items: ShoppingItem[]): ShoppingItem | undefined {
  const key = normalizeGroceryItemKey(name)
  if (!key) return undefined
  return items.find(item => normalizeGroceryItemKey(item.name) === key)
}

export function getExistingListProductDisposition(item: ShoppingItem | undefined): ExistingListProductDisposition {
  if (!item) return 'new'
  return item.is_completed ? 'reactivate' : 'already-listed'
}

export function createShoppingListService(gateway: ShoppingListGateway) {
  async function getOrCreateList(familyId: string): Promise<ShoppingList> {
    const existing = await gateway.findFamilyList(familyId)
    throwOnError(existing.error)
    if (existing.data) return existing.data

    const created = await gateway.createFamilyList(familyId)
    if (!created.error && created.data) return created.data
    if (isUniqueViolation(created.error)) {
      const concurrent = await gateway.findFamilyList(familyId)
      throwOnError(concurrent.error)
      if (concurrent.data) return concurrent.data
    }
    throwOnError(created.error)
    throw new Error('Inköpslistan kunde inte skapas.')
  }

  return {
    async load(familyId: string): Promise<ShoppingSnapshot> {
      const list = await getOrCreateList(familyId)
      const [itemsResult, membersResult, historyResult] = await Promise.all([
        gateway.listItems(list.id),
        gateway.listMembers(familyId),
        gateway.listHistory(familyId),
      ])
      throwOnError(itemsResult.error)
      throwOnError(membersResult.error)
      throwOnError(historyResult.error)
      return { list, items: itemsResult.data ?? [], members: membersResult.data ?? [], history: historyResult.data ?? [] }
    },
    async add(listId: string, draft: ShoppingItemDraft): Promise<AddShoppingItemResult> {
      const name = draft.name.trim()
      if (!name) return { status: 'empty' }
      const currentItems = await gateway.listItems(listId)
      throwOnError(currentItems.error)
      const existing = findExistingGroceryItem(name, currentItems.data ?? [])
      if (existing) return { status: 'exists', item: existing }
      const result = await gateway.addItem(listId, {
        name,
        quantity: draft.quantity?.trim() || null,
        added_by: draft.added_by,
      })
      if (isUniqueViolation(result.error)) {
        const afterConflict = await gateway.listItems(listId)
        throwOnError(afterConflict.error)
        const concurrentItem = findExistingGroceryItem(name, afterConflict.data ?? [])
        if (concurrentItem) return { status: 'exists', item: concurrentItem }
      }
      throwOnError(result.error)
      if (!result.data) throw new Error('Varan kunde inte läggas till.')
      return { status: 'added' }
    },
    async setCompleted(item: ShoppingItem, isCompleted: boolean): Promise<void> {
      const result = await gateway.updateItem(item.id, { is_completed: isCompleted })
      throwOnError(result.error)
    },
    async setQuantity(itemId: string, quantity: string): Promise<void> {
      const result = await gateway.updateItem(itemId, { quantity: quantity.trim() || null })
      throwOnError(result.error)
    },
    async remove(itemId: string): Promise<void> {
      const result = await gateway.deleteItem(itemId)
      throwOnError(result.error)
    },
  }
}
