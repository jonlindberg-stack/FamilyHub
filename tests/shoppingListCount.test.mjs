import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
const shoppingListView = readFileSync(new URL('../src/features/groceries/ShoppingList.tsx', import.meta.url), 'utf8')
const api = readFileSync(new URL('../src/lib/shoppingListApi.ts', import.meta.url), 'utf8')

test('navigation renders only a positive, active-family pending count', () => {
  assert.equal(app.includes('className="nav-count">4</span>'), false)
  assert.match(app, /pendingItemCount\?\.familyId === activeFamily\.id \? pendingItemCount\.count : null/)
  assert.match(app, /visiblePendingItemCount !== null && visiblePendingItemCount > 0/)
  assert.match(app, /onPendingCountChange=\{reportPendingCount\}/)
})

test('dashboard shopping CTA uses the active count and has no fixed open-list copy', () => {
  assert.match(app, /visiblePendingItemCount === null \? 'Inköpslistan' : `\$\{visiblePendingItemCount\}/)
  assert.match(app, /Familjens gemensamma inköpslista/)
  assert.doesNotMatch(app, /Öppna\s*<small>inköpslistan/)
  assert.doesNotMatch(app, /3\s*<small>händelser/)
})

test('dashboard does not preload sample agenda or task entries', () => {
  assert.match(app, /const events: [^\n]+ = \[\]/)
  assert.match(app, /const initialTasks: DashboardTask\[\] = \[\]/)
  assert.match(app, /Inga planerade händelser ännu/)
  assert.match(app, /Inga uppgifter ännu/)
})

test('initial navigation count uses a count-only query and never loads list history', () => {
  assert.match(app, /shoppingList\.getRealtimeListInfo\(resolvedFamilyId\)/)
  assert.match(api, /\.select\('id', \{ count: 'exact', head: true \}\)[\s\S]*?\.eq\('is_completed', false\)/)
  assert.doesNotMatch(api.slice(api.indexOf('async countPendingItems'), api.indexOf('async createFamilyList')), /grocery_item_history/)
})

test('stale initial list lookups and older count requests cannot overwrite newer reports', () => {
  assert.match(app, /const requestRevision = \+\+pendingCountRevision\.current/)
  assert.match(app, /pendingCountRevision\.current !== requestRevision/)
  assert.match(app, /const request = \+\+countRequest[\s\S]*?const revision = pendingCountRevision\.current/)
  assert.match(app, /request === countRequest && revision === pendingCountRevision\.current/)
})

test('list snapshot updates report pending count and refresh errors invalidate the displayed value', () => {
  assert.match(shoppingListView, /splitShoppingItems\(next\.items\)\.pending\.length/)
  assert.match(shoppingListView, /onPendingCountChange\(familyId, null\)/)
  assert.match(shoppingListView, /commitSnapshot\(data\)/)
})
