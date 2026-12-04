import test from 'node:test'
import assert from 'node:assert/strict'
import { createShoppingListService, getExistingListProductDisposition, splitShoppingItems } from '../src/lib/shoppingList.ts'

const existingList = { id: 'list-1', family_id: 'family-1', name: 'Veckans inköp', created_at: '2026-01-01' }
const item = (id, is_completed = false) => ({ id, list_id: existingList.id, name: id, quantity: null, is_completed, added_by: 'user-1', created_at: '2026-01-01' })

function makeGateway(overrides = {}) {
  const state = { lists: [existingList], items: [], members: [{ user_id: 'user-1', display_name: 'Jon' }] }
  const gateway = {
    findFamilyList: async familyId => ({ data: state.lists.find(list => list.family_id === familyId) ?? null, error: null }),
    createFamilyList: async familyId => {
      const created = { id: `list-${state.lists.length + 1}`, family_id: familyId, name: 'Inköpslista', created_at: '2026-01-02' }
      state.lists.push(created)
      return { data: created, error: null }
    },
    listItems: async listId => ({ data: state.items.filter(row => row.list_id === listId), error: null }),
    listMembers: async () => ({ data: state.members, error: null }),
    listHistory: async familyId => ({ data: [], error: null }),
    addItem: async (listId, draft) => {
      const created = { ...draft, id: `item-${state.items.length + 1}`, list_id: listId, is_completed: false, created_at: '2026-01-02' }
      state.items.push(created)
      return { data: created, error: null }
    },
    updateItem: async (itemId, changes) => {
      const row = state.items.find(candidate => candidate.id === itemId)
      if (row) Object.assign(row, changes)
      return { error: null }
    },
    deleteItem: async itemId => {
      state.items = state.items.filter(candidate => candidate.id !== itemId)
      return { error: null }
    },
    ...overrides,
  }
  return { gateway, state }
}

test('load reuses the existing family list without changing or recreating it', async () => {
  const { gateway, state } = makeGateway()
  const snapshot = await createShoppingListService(gateway).load('family-1')
  assert.equal(snapshot.list, existingList)
  assert.equal(state.lists.length, 1)
})

test('unique conflict is handled by reading the list another client created', async () => {
  let reads = 0
  const { gateway } = makeGateway({
    findFamilyList: async () => ({ data: ++reads === 1 ? null : existingList, error: null }),
    createFamilyList: async () => ({ data: null, error: { code: '23505', message: 'unique violation' } }),
  })
  const snapshot = await createShoppingListService(gateway).load('family-1')
  assert.equal(snapshot.list.id, existingList.id)
  assert.equal(reads, 2)
})

test('load fails if list creation fails for a reason other than the unique race', async () => {
  const { gateway } = makeGateway({
    findFamilyList: async () => ({ data: null, error: null }),
    createFamilyList: async () => ({ data: null, error: new Error('RLS denied') }),
  })
  await assert.rejects(createShoppingListService(gateway).load('family-1'), /RLS denied/)
})

test('adding a quick item trims its name and stores an empty optional quantity as null', async () => {
  const { gateway, state } = makeGateway()
  const service = createShoppingListService(gateway)
  await service.add(existingList.id, { name: '  Mjölk  ', quantity: '  ', added_by: 'user-1' })
  assert.equal(state.items.length, 1)
  assert.deepEqual({ name: state.items[0].name, quantity: state.items[0].quantity, added_by: state.items[0].added_by }, { name: 'Mjölk', quantity: null, added_by: 'user-1' })
  await service.add(existingList.id, { name: '   ', added_by: 'user-1' })
  assert.equal(state.items.length, 1)
})

test('normalization detects Swedish duplicates without changing the saved product name', async () => {
  const { gateway, state } = makeGateway()
  const service = createShoppingListService(gateway)
  const created = await service.add(existingList.id, { name: '  \u00c4GG  ', added_by: 'user-1' })
  assert.equal(created.status, 'added')
  assert.equal(state.items[0].name, '\u00c4GG')

  const duplicate = await service.add(existingList.id, { name: 'agg', added_by: 'user-1' })
  assert.equal(duplicate.status, 'exists')
  assert.equal(state.items.length, 1)
  assert.equal(state.items[0].name, '\u00c4GG')
})

test('data layer returns the existing item for a Swedish accent and case-insensitive duplicate', async () => {
  const { gateway, state } = makeGateway()
  state.items = [{ ...item('milk'), name: 'Mjölk', quantity: '2 l' }]
  let additions = 0
  gateway.addItem = async () => { additions++; return { data: item('new'), error: null } }
  const result = await createShoppingListService(gateway).add(existingList.id, { name: '  MJOLK ', added_by: 'user-1' })
  assert.equal(result.status, 'exists')
  assert.equal(result.item.id, 'milk')
  assert.equal(result.item.quantity, '2 l')
  assert.equal(additions, 0)
})

test('data layer treats purchased items as existing and keeps distinct milk variants separate', async () => {
  const { gateway, state } = makeGateway()
  state.items = [{ ...item('milk'), name: 'Mjölk', is_completed: true }]
  let additions = 0
  const originalAdd = gateway.addItem
  gateway.addItem = async (...args) => { additions++; return originalAdd(...args) }
  const service = createShoppingListService(gateway)
  const bought = await service.add(existingList.id, { name: 'mjölk', added_by: 'user-1' })
  const variant = await service.add(existingList.id, { name: 'Mellanmjölk', added_by: 'user-1' })
  assert.equal(bought.status, 'exists')
  assert.equal(bought.item.is_completed, true)
  assert.equal(variant.status, 'added')
  assert.equal(additions, 1)
})

test('existing item disposition distinguishes already-listed, purchased and new products', () => {
  assert.equal(getExistingListProductDisposition(item('milk')), 'already-listed')
  assert.equal(getExistingListProductDisposition(item('milk', true)), 'reactivate')
  assert.equal(getExistingListProductDisposition(undefined), 'new')
})

test('reactivating a purchased product updates its existing row and leaves history untouched', async () => {
  const { gateway, state } = makeGateway()
  state.items = [{ ...item('milk', true), name: 'Mjölk' }]
  state.history = [{ id: 'purchase-1', event_type: 'purchased', product_name: 'Mjölk' }]
  let additions = 0
  const originalAdd = gateway.addItem
  gateway.addItem = async (...args) => { additions++; return originalAdd(...args) }
  const service = createShoppingListService(gateway)
  const purchased = state.items[0]
  await service.setCompleted(purchased, false)
  assert.equal(state.items.length, 1)
  assert.equal(state.items[0].id, purchased.id)
  assert.equal(state.items[0].is_completed, false)
  assert.equal(additions, 0)
  assert.deepEqual(state.history, [{ id: 'purchase-1', event_type: 'purchased', product_name: 'Mjölk' }])
})

function makeHistoryAwareGateway() {
  const { gateway, state } = makeGateway()
  state.history = []
  const addItem = gateway.addItem
  const updateItem = gateway.updateItem
  gateway.listHistory = async familyId => ({
    data: state.history.filter(event => event.family_id === familyId),
    error: null,
  })
  gateway.addItem = async (listId, draft) => {
    const result = await addItem(listId, draft)
    if (!result.error && result.data) {
      state.history.push({
        id: `history-${state.history.length + 1}`,
        family_id: existingList.family_id,
        grocery_item_id: result.data.id,
        event_type: 'added',
        product_name: result.data.name,
      })
    }
    return result
  }
  gateway.updateItem = async (itemId, changes) => {
    const current = state.items.find(row => row.id === itemId)
    const wasCompleted = current?.is_completed
    const result = await updateItem(itemId, changes)
    if (!result.error && wasCompleted === false && changes.is_completed === true) {
      const updated = state.items.find(row => row.id === itemId)
      state.history.push({
        id: `history-${state.history.length + 1}`,
        family_id: existingList.family_id,
        grocery_item_id: itemId,
        event_type: 'purchased',
        product_name: updated.name,
      })
    }
    return result
  }
  return { gateway, state }
}

test('purchase, search reactivation and repurchase preserve the same row and two purchase events', async () => {
  const { gateway, state } = makeHistoryAwareGateway()
  const service = createShoppingListService(gateway)

  const added = await service.add(existingList.id, { name: 'Milk', added_by: 'user-1' })
  assert.equal(added.status, 'added')
  const originalItem = state.items[0]
  const addedEvents = state.history.filter(event => event.event_type === 'added')
  assert.equal(addedEvents.length, 1)
  assert.equal(addedEvents[0].grocery_item_id, originalItem.id)

  await service.setCompleted(originalItem, true)
  assert.deepEqual(state.history.filter(event => event.event_type === 'purchased').map(event => event.grocery_item_id), [originalItem.id])

  const searchResult = await service.add(existingList.id, { name: 'milk', added_by: 'user-1' })
  assert.equal(searchResult.status, 'exists')
  assert.equal(searchResult.item.id, originalItem.id)
  await service.setCompleted(searchResult.item, false)
  assert.equal(state.items.length, 1)
  assert.equal(state.items[0].id, originalItem.id)
  assert.equal(state.items[0].is_completed, false)
  assert.equal(state.history.filter(event => event.event_type === 'purchased').length, 1)

  await service.setCompleted(state.items[0], true)
  const purchases = state.history.filter(event => event.event_type === 'purchased')
  assert.equal(purchases.length, 2)
  assert.deepEqual(purchases.map(event => event.grocery_item_id), [originalItem.id, originalItem.id])
  assert.equal(state.history.filter(event => event.event_type === 'added').length, 1)
})

test('reactivating a purchased search result never inserts another product row', async () => {
  const { gateway, state } = makeHistoryAwareGateway()
  const service = createShoppingListService(gateway)
  await service.add(existingList.id, { name: 'Apples', added_by: 'user-1' })
  const originalId = state.items[0].id
  await service.setCompleted(state.items[0], true)

  const searchResult = await service.add(existingList.id, { name: 'apples', added_by: 'user-1' })
  assert.equal(searchResult.status, 'exists')
  await service.setCompleted(searchResult.item, false)

  assert.equal(state.items.length, 1)
  assert.equal(state.items[0].id, originalId)
  assert.equal(state.items[0].is_completed, false)
  assert.equal(state.history.filter(event => event.event_type === 'added').length, 1)
})

test('data layer recovers from a unique-index race by reading the competing row', async () => {
  const { gateway, state } = makeGateway()
  gateway.addItem = async (listId, draft) => {
    state.items.push({ ...item('raced'), ...draft, id: 'raced', list_id: listId })
    return { data: null, error: { code: '23505', message: 'unique violation' } }
  }
  const result = await createShoppingListService(gateway).add(existingList.id, { name: 'Mjölk', added_by: 'user-1' })
  assert.equal(result.status, 'exists')
  assert.equal(result.item.id, 'raced')
})

test('shopping actions toggle, edit quantity and remove only the selected item', async () => {
  const { gateway, state } = makeGateway()
  state.items = [item('milk'), item('bread')]
  const service = createShoppingListService(gateway)
  await service.setCompleted(state.items[0], true)
  await service.setQuantity('milk', '  2 liter  ')
  await service.remove('bread')
  assert.equal(state.items.length, 1)
  assert.equal(state.items[0].is_completed, true)
  assert.equal(state.items[0].quantity, '2 liter')
})

test('items split into pending first and completed separately', () => {
  const rows = [item('milk'), item('bread', true), item('eggs')]
  const split = splitShoppingItems(rows)
  assert.deepEqual(split.pending.map(row => row.id), ['milk', 'eggs'])
  assert.deepEqual(split.completed.map(row => row.id), ['bread'])
})
