export type SavedWeatherLocation = {
  latitude: number
  longitude: number
  label: string
}

type WeatherPreferencesGateway = {
  get: (userId: string) => Promise<{ data: SavedWeatherLocation | null; error: unknown | null }>
  insert: (userId: string, location: SavedWeatherLocation) => Promise<{ error: unknown | null }>
  update: (userId: string, location: SavedWeatherLocation) => Promise<{ error: unknown | null }>
}

function errorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object' || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

export function createWeatherPreferencesStore(gateway: WeatherPreferencesGateway) {
  return {
    async load(userId: string): Promise<SavedWeatherLocation | null> {
      const { data, error } = await gateway.get(userId)
      if (error) throw error
      return data
    },
    async save(userId: string, location: SavedWeatherLocation): Promise<void> {
      if (!userId.trim()) throw new Error('Användaren saknas.')
      if (!Number.isFinite(location.latitude) || location.latitude < -90 || location.latitude > 90) throw new Error('Ogiltig latitud.')
      if (!Number.isFinite(location.longitude) || location.longitude < -180 || location.longitude > 180) throw new Error('Ogiltig longitud.')
      if (!location.label.trim() || location.label.trim().length > 120) throw new Error('Ogiltigt ortsnamn.')
      const normalizedLocation = { ...location, label: location.label.trim() }
      const inserted = await gateway.insert(userId, normalizedLocation)
      if (!inserted.error) return
      if (errorCode(inserted.error) !== '23505') throw inserted.error

      // The table intentionally grants UPDATE only on the preference fields,
      // not user_id. Avoid ON CONFLICT DO UPDATE, which may require UPDATE on
      // every column in the insert payload. The RLS policy keeps this scoped
      // to the authenticated user's existing row.
      const updated = await gateway.update(userId, normalizedLocation)
      if (updated.error) throw updated.error
    },
  }
}

export async function restoreSavedWeather<TWeather>(
  userId: string,
  loadPreference: (userId: string) => Promise<SavedWeatherLocation | null>,
  fetchWeather: (location: SavedWeatherLocation) => Promise<TWeather>,
  onLocationLoaded?: (location: SavedWeatherLocation) => void,
): Promise<{ location: SavedWeatherLocation; weather: TWeather } | null> {
  const location = await loadPreference(userId)
  if (!location) return null
  onLocationLoaded?.(location)
  return { location, weather: await fetchWeather(location) }
}
