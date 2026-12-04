export type WeatherCoordinates = { latitude: number; longitude: number }

type ReverseGeocodeResult = {
  city?: string
  locality?: string
  principalSubdivision?: string
  countryName?: string
}

export function getWeatherPlaceName(result: ReverseGeocodeResult): string | null {
  return [result.city, result.locality, result.principalSubdivision, result.countryName]
    .find(value => typeof value === 'string' && value.trim().length > 0)?.trim() ?? null
}

export async function reverseGeocodeWeatherPlace(
  coordinates: WeatherCoordinates,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  const params = new URLSearchParams({
    latitude: String(coordinates.latitude),
    longitude: String(coordinates.longitude),
    localityLanguage: 'sv',
  })
  const response = await fetcher(`https://api.bigdatacloud.net/data/reverse-geocode-client?${params}`)
  if (!response.ok) throw new Error('Ortsnamnet kunde inte hämtas.')
  const placeName = getWeatherPlaceName(await response.json() as ReverseGeocodeResult)
  if (!placeName) throw new Error('Inget ortsnamn hittades för platsen.')
  return placeName
}
