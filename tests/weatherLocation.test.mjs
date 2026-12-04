import test from 'node:test'
import assert from 'node:assert/strict'
import { getWeatherPlaceName, reverseGeocodeWeatherPlace } from '../src/lib/weatherLocation.ts'

test('weather place name prefers the city and falls back to a useful locality', () => {
  assert.equal(getWeatherPlaceName({ city: 'Malmö', locality: 'Västra Hamnen', principalSubdivision: 'Skåne län' }), 'Malmö')
  assert.equal(getWeatherPlaceName({ locality: 'Lund' }), 'Lund')
  assert.equal(getWeatherPlaceName({ principalSubdivision: 'Skåne län', countryName: 'Sverige' }), 'Skåne län')
  assert.equal(getWeatherPlaceName({}), null)
})

test('device weather coordinates are reverse geocoded in Swedish', async () => {
  let requestedUrl = ''
  const place = await reverseGeocodeWeatherPlace({ latitude: 55.605, longitude: 13.0038 }, async input => {
    requestedUrl = String(input)
    return Response.json({ city: 'Malmö', countryName: 'Sverige' })
  })
  const url = new URL(requestedUrl)
  assert.equal(url.origin, 'https://api.bigdatacloud.net')
  assert.equal(url.pathname, '/data/reverse-geocode-client')
  assert.equal(url.searchParams.get('latitude'), '55.605')
  assert.equal(url.searchParams.get('longitude'), '13.0038')
  assert.equal(url.searchParams.get('localityLanguage'), 'sv')
  assert.equal(place, 'Malmö')
})

test('weather reverse geocoding reports an unavailable place name cleanly', async () => {
  await assert.rejects(() => reverseGeocodeWeatherPlace({ latitude: 0, longitude: 0 }, async () => Response.json({})), /Inget ortsnamn hittades/)
  await assert.rejects(() => reverseGeocodeWeatherPlace({ latitude: 0, longitude: 0 }, async () => new Response(null, { status: 503 })), /Ortsnamnet kunde inte hämtas/)
})
