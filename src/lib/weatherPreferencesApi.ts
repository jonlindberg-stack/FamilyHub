import { supabase } from './supabase'
import { createWeatherPreferencesStore, type SavedWeatherLocation } from './weatherPreferences'

const store = createWeatherPreferencesStore({
  async get(userId) {
    const { data, error } = await supabase
      .from('user_weather_preferences')
      .select('latitude, longitude, location_label')
      .eq('user_id', userId)
      .maybeSingle()
    return {
      data: data ? { latitude: data.latitude, longitude: data.longitude, label: data.location_label } : null,
      error,
    }
  },
  async insert(userId, location: SavedWeatherLocation) {
    const { data, error } = await supabase.from('user_weather_preferences').insert({
      user_id: userId,
      latitude: location.latitude,
      longitude: location.longitude,
      location_label: location.label,
    }).select('user_id').single()
    if (!error && data.user_id !== userId) return { error: new Error('Saved location does not belong to the signed-in user.') }
    return { error }
  },
  async update(userId, location: SavedWeatherLocation) {
    const { data, error } = await supabase.from('user_weather_preferences').update({
      latitude: location.latitude,
      longitude: location.longitude,
      location_label: location.label,
    }).eq('user_id', userId).select('user_id').single()
    if (!error && data.user_id !== userId) return { error: new Error('Saved location does not belong to the signed-in user.') }
    return { error }
  },
})

export const loadUserWeatherPreference = store.load

export async function saveUserWeatherPreference(userId: string, location: SavedWeatherLocation): Promise<void> {
  try {
    const { data, error } = await supabase.auth.getSession()
    if (error) throw error
    if (!data.session || data.session.user.id !== userId) {
      throw new Error('The active Supabase session does not match the weather preference owner.')
    }
    await store.save(userId, location)
  } catch (error) {
    if (import.meta.env.DEV) {
      const source = error && typeof error === 'object' ? error as Record<string, unknown> : {}
      console.error('[weather-preferences] Save failed', {
        code: typeof source.code === 'string' ? source.code : undefined,
        message: typeof source.message === 'string' ? source.message : String(error),
        details: typeof source.details === 'string' ? source.details : undefined,
        hint: typeof source.hint === 'string' ? source.hint : undefined,
        status: typeof source.status === 'number' || typeof source.status === 'string' ? source.status : undefined,
      })
    }
    throw error
  }
}
