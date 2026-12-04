import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { subscribeToFamilyGroceryList, subscribeToGroceryList } from '../src/lib/groceryListRealtime.ts'

const migration = readFileSync(new URL('../supabase/migrations/20261204080000_grocery_item_soft_delete_realtime.sql', import.meta.url), 'utf8')
const initialSchema = readFileSync(new URL('../supabase/migrations/20261203230000_initial_familyhub_schema.sql', import.meta.url), 'utf8')
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
const shoppingListApi = readFileSync(new URL('../src/lib/shoppingListApi.ts', import.meta.url), 'utf8')
const shoppingListView = readFileSync(new URL('../src/features/groceries/ShoppingList.tsx', import.meta.url), 'utf8')

function makeRealtimeClient() {
  const registrations = []
  let statusListener
  let removed = null
  const channel = {
    on(type, filter, callback) {
      registrations.push({ type, filter, callback })
      return this
    },
    subscribe(callback) {
      statusListener = callback
      return this
    },
  }
  return {
    registrations,
    channel,
    status: value => statusListener(value),
    get removed() { return removed },
    client: {
      channel: name => { assert.equal(name, 'grocery-list:list-1'); return channel },
      removeChannel: async value => { removed = value; return 'ok' },
    },
  }
}

test('one list-scoped channel listens only for RLS-filtered INSERT and UPDATE events and cleans up', async () => {
  const fake = makeRealtimeClient()
  const events = []
  const statuses = []
  const unsubscribe = subscribeToGroceryList(fake.client, 'list-1', event => events.push(event), status => statuses.push(status))

  assert.deepEqual(fake.registrations.map(item => item.filter), [
    { event: 'INSERT', schema: 'public', table: 'grocery_items', filter: 'list_id=eq.list-1' },
    { event: 'UPDATE', schema: 'public', table: 'grocery_items', filter: 'list_id=eq.list-1' },
  ])
  assert.equal(fake.registrations.some(item => item.filter.event === 'DELETE'), false)

  fake.registrations[0].callback({ new: { id: 'item-1', list_id: 'list-1', is_completed: false, deleted_at: null } })
  fake.registrations[1].callback({ new: { id: 'item-1', list_id: 'list-1', is_completed: true, deleted_at: null } })
  fake.status('SUBSCRIBED')
  assert.deepEqual(events.map(event => [event.eventType, event.refreshHistory]), [['INSERT', true], ['UPDATE', false]])
  assert.deepEqual(statuses, ['SUBSCRIBED'])

  unsubscribe()
  await Promise.resolve()
  assert.equal(fake.removed, fake.channel)
})

test('soft-delete migration retains rows and history while making active-name uniqueness partial', () => {
  assert.match(migration, /add column deleted_at timestamptz/i)
  assert.ok(migration.indexOf('do $$') < migration.indexOf('drop index public.grocery_items_list_normalized_name_idx'))
  assert.match(migration, /create unique index grocery_items_list_normalized_name_idx[\s\S]*?where deleted_at is null/i)
  assert.match(migration, /grant update \(deleted_at\) on public\.grocery_items to authenticated/i)
  assert.match(migration, /revoke delete on table public\.grocery_items from authenticated/i)
  assert.match(migration, /drop policy grocery_items_delete_member on public\.grocery_items/i)
  assert.doesNotMatch(migration, /delete\s+from\s+public\.grocery_items/i)
  assert.doesNotMatch(migration, /grocery_item_history/i)
})

test('authenticated physical DELETE is revoked while existing family-scoped SELECT and UPDATE RLS remain', () => {
  assert.match(migration, /revoke delete on table public\.grocery_items from authenticated/i)
  assert.match(migration, /drop policy grocery_items_delete_member on public\.grocery_items/i)
  assert.match(initialSchema, /create policy grocery_items_select_member[\s\S]*?familyhub_private\.is_grocery_list_member\(list_id\)/i)
  assert.match(initialSchema, /create policy grocery_items_update_member[\s\S]*?using \(\(select familyhub_private\.is_grocery_list_member\(list_id\)\)\)[\s\S]*?with check \(\(select familyhub_private\.is_grocery_list_member\(list_id\)\)\)/i)
  assert.doesNotMatch(migration, /revoke\s+delete\s+on\s+table\s+public\.grocery_items\s+from\s+service_role/i)
})

test('Realtime subscriptions are scoped to one grocery list and one family list', () => {
  const realtime = readFileSync(new URL('../src/lib/groceryListRealtime.ts', import.meta.url), 'utf8')
  assert.match(realtime, /filter = `list_id=eq\.\$\{listId\}`/)
  assert.match(realtime, /table: 'grocery_lists', filter: `family_id=eq\.\$\{familyId\}`/)
  assert.match(realtime, /event: 'UPDATE', schema: 'public', table: 'grocery_items'/)
})

test('soft delete keeps family history and a re-added product gets a fresh row', async () => {
  const serviceModule = await import('../src/lib/shoppingList.ts')
  const list = { id: 'list-1', family_id: 'family-1', name: 'List', created_at: 'now' }
  const rows = []
  const history = []
  const gateway = {
    findFamilyList: async () => ({ data: list, error: null }),
    countPendingItems: async () => ({ count: rows.filter(row => !row.deleted_at && !row.is_completed).length, error: null }),
    createFamilyList: async () => ({ data: list, error: null }),
    listItems: async () => ({ data: rows.filter(row => !row.deleted_at), error: null }),
    listMembers: async () => ({ data: [], error: null }),
    listHistory: async () => ({ data: history, error: null }),
    addItem: async (_listId, draft) => {
      const row = { ...draft, id: `row-${rows.length + 1}`, list_id: list.id, is_completed: false, deleted_at: null }
      rows.push(row)
      history.push({ id: `event-${history.length + 1}`, grocery_item_id: row.id, product_name: row.name })
      return { data: row, error: null }
    },
    updateItem: async (id, changes) => { Object.assign(rows.find(row => row.id === id), changes); return { error: null } },
    softDeleteItem: async id => { Object.assign(rows.find(row => row.id === id), { deleted_at: 'now' }); return { error: null } },
  }
  const service = serviceModule.createShoppingListService(gateway)
  await service.add(list.id, { name: 'Tomat', added_by: 'user-1' })
  await service.remove('row-1')
  await service.add(list.id, { name: 'Tomat', added_by: 'user-1' })
  assert.deepEqual(rows.map(row => row.id), ['row-1', 'row-2'])
  assert.deepEqual(history.map(event => event.grocery_item_id), ['row-1', 'row-2'])
  assert.equal((await service.getItems(list.id)).length, 1)
})

test('family-list creation is discovered by a family-filtered insert subscription', async () => {
  const registrations = []
  let status
  let removed
  const channel = {
    on(_type, filter, callback) { registrations.push({ filter, callback }); return this },
    subscribe(callback) { status = callback; return this },
  }
  const client = {
    channel: name => { assert.equal(name, 'grocery-family-list:family-1'); return channel },
    removeChannel: async value => { removed = value },
  }
  let detected = 0
  const unsubscribe = subscribeToFamilyGroceryList(client, 'family-1', () => detected++, () => {})
  assert.deepEqual(registrations.map(item => item.filter), [
    { event: 'INSERT', schema: 'public', table: 'grocery_lists', filter: 'family_id=eq.family-1' },
  ])
  registrations[0].callback({ new: { family_id: 'family-1' } })
  status('SUBSCRIBED')
  assert.equal(detected, 1)
  unsubscribe()
  await Promise.resolve()
  assert.equal(removed, channel)
})

test('separate family clients immediately receive completion and reactivation UPDATEs', () => {
  const callbacks = [[], []]
  const clients = callbacks.map((events, index) => {
    const channel = {
      on(_type, filter, callback) { if (filter.event === 'UPDATE') this.update = callback; return this },
      subscribe() { return this },
    }
    return {
      channel: name => { assert.equal(name, 'grocery-list:list-1'); return channel },
      removeChannel: async () => {},
      channelRef: channel,
      events,
    }
  })
  clients.forEach(client => subscribeToGroceryList(client, 'list-1', event => client.events.push(event.item), () => {}))
  for (const client of clients) client.channelRef.update({ new: { id: 'milk', list_id: 'list-1', is_completed: true, deleted_at: null } })
  for (const client of clients) client.channelRef.update({ new: { id: 'milk', list_id: 'list-1', is_completed: false, deleted_at: null } })
  for (const client of clients) assert.deepEqual(client.events.map(item => item.is_completed), [true, false])
})

test('application uses soft removal, lazy list discovery, and recovers the open list after reconnect', () => {
  assert.match(shoppingListApi, /update\(\{ deleted_at: new Date\(\)\.toISOString\(\) \}\)/)
  assert.match(shoppingListApi, /\.is\('deleted_at', null\)/)
  assert.doesNotMatch(shoppingListApi, /\.delete\(/)
  assert.match(app, /subscribeToGroceryList\(supabase, listId/)
  assert.match(app, /subscribeToFamilyGroceryList\(supabase, familyId/)
  assert.match(app, /status === 'SUBSCRIBED'/)
  assert.match(app, /status === 'CHANNEL_ERROR' \|\| status === 'TIMED_OUT' \|\| status === 'CLOSED'/)
  assert.match(app, /document\.addEventListener\('visibilitychange'/)
  assert.match(app, /unsubscribe\(\)/)
  assert.match(shoppingListView, /notice\.reconcile/)
  assert.match(shoppingListView, /change\.item\.deleted_at/)
  assert.match(migration, /alter publication supabase_realtime add table public\.grocery_lists/i)
  assert.match(initialSchema, /grocery_items_select_member/)
  assert.match(initialSchema, /grocery_items_update_member/)
})
