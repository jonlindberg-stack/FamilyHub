import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createWeatherPreferencesStore, restoreSavedWeather } from '../src/lib/weatherPreferences.ts'

const migration = readFileSync(new URL('../supabase/migrations/20261204100000_user_weather_preferences.sql', import.meta.url), 'utf8')
const api = readFileSync(new URL('../src/lib/weatherPreferencesApi.ts', import.meta.url), 'utf8')
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
const location = { latitude: 55.605, longitude: 13.0038, label: 'Malmö, Skåne län, Sverige' }

function makeStore() {
  const rows = new Map()
  const store = createWeatherPreferencesStore({
    get: async userId => ({ data: rows.get(userId) ?? null, error: null }),
    insert: async (userId, value) => { if (rows.has(userId)) return { error: { code: '23505', message: 'duplicate key' } }; rows.set(userId, value); return { error: null } },
    update: async (userId, value) => { if (!rows.has(userId)) return { error: { code: 'PGRST116', message: 'row not found' } }; rows.set(userId, value); return { error: null } },
  })
  return { store, rows }
}

test('a saved location survives store recreation for refresh and later sign-in', async () => {
  const { store, rows } = makeStore()
  await store.save('user-a', location)
  const nextSessionStore = createWeatherPreferencesStore({
    get: async userId => ({ data: rows.get(userId) ?? null, error: null }),
    insert: async (userId, value) => { if (rows.has(userId)) return { error: { code: '23505' } }; rows.set(userId, value); return { error: null } },
    update: async (userId, value) => { rows.set(userId, value); return { error: null } },
  })
  assert.deepEqual(await nextSessionStore.load('user-a'), location)
})

test('choosing a location then reloading restores the same location and forecast', async () => {
  const { store, rows } = makeStore()
  await store.save('user-a', location)

  const reloadedStore = createWeatherPreferencesStore({
    get: async userId => ({ data: rows.get(userId) ?? null, error: null }),
    insert: async (userId, value) => { if (rows.has(userId)) return { error: { code: '23505' } }; rows.set(userId, value); return { error: null } },
    update: async (userId, value) => { rows.set(userId, value); return { error: null } },
  })
  const restored = await restoreSavedWeather('user-a', reloadedStore.load, async saved => ({ location: saved.label, temperature: 11 }))

  assert.deepEqual(restored, { location, weather: { location: location.label, temperature: 11 } })
})

test('two users retain distinct weather places', async () => {
  const { store } = makeStore()
  await store.save('user-a', location)
  await store.save('user-b', { latitude: 59.3293, longitude: 18.0686, label: 'Stockholm' })
  assert.deepEqual(await store.load('user-a'), location)
  assert.deepEqual(await store.load('user-b'), { latitude: 59.3293, longitude: 18.0686, label: 'Stockholm' })
})

test('weather restoration loads the saved location before requesting its forecast', async () => {
  const calls = []
  const restored = await restoreSavedWeather('user-a', async userId => {
    calls.push(`preference:${userId}`)
    return location
  }, async savedLocation => {
    calls.push(`forecast:${savedLocation.label}`)
    return { temperature: 12 }
  }, savedLocation => {
    calls.push(`loaded:${savedLocation.label}`)
  })
  assert.deepEqual(calls, ['preference:user-a', 'loaded:Malmö, Skåne län, Sverige', 'forecast:Malmö, Skåne län, Sverige'])
  assert.deepEqual(restored, { location, weather: { temperature: 12 } })
})

test('no saved preference leaves the existing no-location startup path in place', async () => {
  let forecastRequests = 0
  const restored = await restoreSavedWeather('user-a', async () => null, async () => { forecastRequests++; return {} })
  assert.equal(restored, null)
  assert.equal(forecastRequests, 0)
})

test('preference reads are user-filtered and writes insert with the authenticated user id', () => {
  assert.match(api, /\.from\('user_weather_preferences'\)[\s\S]*?\.select\('latitude, longitude, location_label'\)[\s\S]*?\.eq\('user_id', userId\)[\s\S]*?\.maybeSingle\(\)/)
  assert.match(api, /\.from\('user_weather_preferences'\)\.insert\(\{[\s\S]*?user_id: userId,[\s\S]*?latitude: location\.latitude,[\s\S]*?location_label: location\.label,[\s\S]*?\}\)\.select\('user_id'\)\.single\(\)/)
  assert.match(api, /\.from\('user_weather_preferences'\)\.update\(\{[\s\S]*?latitude: location\.latitude,[\s\S]*?longitude: location\.longitude,[\s\S]*?location_label: location\.label,[\s\S]*?\}\)\.eq\('user_id', userId\)/)
  assert.doesNotMatch(api, /\.upsert\(/)
  assert.match(api, /supabase\.auth\.getSession\(\)[\s\S]*?data\.session\.user\.id !== userId/)
  assert.match(api, /console\.error\('\[weather-preferences\] Save failed',[\s\S]*?code:[\s\S]*?message:[\s\S]*?details:[\s\S]*?hint:[\s\S]*?status:/)
  assert.doesNotMatch(api, /console\.error\([^\n]*(access_token|refresh_token|session)/i)
  assert.match(api, /\.select\('user_id'\)\.single\(\)/)
  assert.match(app, /restoreSavedWeather\([\s\S]*?loadUserWeatherPreference,[\s\S]*?location => loadWeather\(location, location\.label, userId\)/)
  assert.match(app, /saveUserWeatherPreference\(session!\.user\.id, location\)/)
  assert.match(app, /setWeatherError\(friendlyError\(error, 'Den sparade väderplatsen kunde inte hämtas\.[\s\S]*?setLocationOpen\(true\)/)
  assert.match(app, /if \(saved\) setLocationOpen\(false\)/)
  assert.doesNotMatch(app, /if \(!session \|\| !account\?\.families\.length\) return[\s\S]{0,80}restoreSavedWeather/)
  assert.doesNotMatch(app, /familyhub-weather-city|localStorage\.(getItem|setItem|removeItem)\([^\n]*weather/)
})

test('preference read and write failures propagate instead of becoming a missing preference', async () => {
  const failure = new Error('RLS denied')
  const store = createWeatherPreferencesStore({
    get: async () => ({ data: null, error: failure }),
    insert: async () => ({ error: failure }),
    update: async () => ({ error: failure }),
  })
  await assert.rejects(() => store.load('user-a'), /RLS denied/)
  await assert.rejects(() => store.save('user-a', location), /RLS denied/)
})

test('existing preference updates only granted fields after an insert conflict', async () => {
  const calls = []
  const store = createWeatherPreferencesStore({
    get: async () => ({ data: null, error: null }),
    insert: async (userId, value) => { calls.push(['insert', userId, value]); return { error: { code: '23505' } } },
    update: async (userId, value) => { calls.push(['update', userId, value]); return { error: null } },
  })
  const updatedLocation = { ...location, label: 'Malmö' }
  await store.save('user-a', updatedLocation)
  assert.deepEqual(calls.map(([method, userId]) => [method, userId]), [['insert', 'user-a'], ['update', 'user-a']])
  assert.deepEqual(calls[1][2], updatedLocation)
})

test('non-unique insert errors are surfaced and do not trigger an update', async () => {
  let updates = 0
  const error = { code: '42501', message: 'permission denied for column user_id' }
  const store = createWeatherPreferencesStore({
    get: async () => ({ data: null, error: null }),
    insert: async () => ({ error }),
    update: async () => { updates++; return { error: null } },
  })
  await assert.rejects(() => store.save('user-a', location), caught => caught === error)
  assert.equal(updates, 0)
})

test('a failed update after duplicate insert is surfaced to the caller', async () => {
  const failure = { code: '42501', message: 'permission denied for column user_id' }
  const store = createWeatherPreferencesStore({
    get: async () => ({ data: null, error: null }),
    insert: async () => ({ error: { code: '23505', message: 'duplicate key' } }),
    update: async () => ({ error: failure }),
  })
  await assert.rejects(() => store.save('user-a', location), caught => caught === failure)
})

test('RLS and column grants restrict reads and writes to the authenticated owner', () => {
  assert.match(migration, /user_id uuid primary key references auth\.users \(id\) on delete cascade/)
  assert.match(migration, /alter table public\.user_weather_preferences enable row level security/i)
  assert.match(migration, /grant insert \(user_id, latitude, longitude, location_label\)[\s\S]*?to authenticated/i)
  assert.match(migration, /grant update \(latitude, longitude, location_label\)[\s\S]*?to authenticated/i)
  assert.match(migration, /create policy user_weather_preferences_select_self[\s\S]*?for select to authenticated[\s\S]*?using \(user_id = \(select auth\.uid\(\)\)\)/i)
  assert.match(migration, /create policy user_weather_preferences_insert_self[\s\S]*?for insert to authenticated[\s\S]*?with check \(user_id = \(select auth\.uid\(\)\)\)/i)
  assert.match(migration, /create policy user_weather_preferences_update_self[\s\S]*?for update to authenticated[\s\S]*?using \(user_id = \(select auth\.uid\(\)\)\)[\s\S]*?with check \(user_id = \(select auth\.uid\(\)\)\)/i)
  assert.doesNotMatch(migration, /grant [^;]*delete on table public\.user_weather_preferences/i)
})
