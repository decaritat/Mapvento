import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  requestRouteGeometry,
  RoutingError,
  routingProfileLabel,
} from '../src/features/route-routing/brouter'
import { brouterFixture } from './brouterFixture'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('BRouter integration', () => {
  it('selects and labels the route-specific profiles', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      {
        ok: true,
        json: async () => brouterFixture([[13.4, 52.5, 35], [13.5, 52.6, 40]]),
      },
    )
    vi.stubGlobal('fetch', fetchMock)

    const { signal } = new AbortController()
    await requestRouteGeometry('hiking', [[13.4, 52.5], [13.5, 52.6]], signal)
    await requestRouteGeometry('cycling', [[13.4, 52.5], [13.5, 52.6]], new AbortController().signal)

    const url = new URL(fetchMock.mock.calls[0][0])
    expect(url.origin + url.pathname).toBe('https://brouter.de/brouter')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      lonlats: '13.4,52.5|13.5,52.6', profile: 'hiking-beta', alternativeidx: '0', format: 'geojson',
    })
    expect(fetchMock.mock.calls[0][1].signal).toBe(signal)
    expect(new URL(fetchMock.mock.calls[1][0]).searchParams.get('profile')).toBe('trekking')
    expect(routingProfileLabel('hiking')).toBe('Wandern (hiking-beta)')
    expect(routingProfileLabel('cycling')).toBe('Radfahren (trekking)')
  })

  it('rejects requests with fewer than two waypoints before fetching', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(requestRouteGeometry('hiking', [[13.4, 52.5]], new AbortController().signal))
      .rejects.toThrow('Mindestens zwei Routenpunkte erforderlich')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('normalizes valid route coordinates and includes elevations only when complete', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        {
          ok: true,
          json: async () => brouterFixture([[13.4, 52.5, 35], [13.5, 52.6, 42]]),
        },
      ),
    )

    await expect(
      requestRouteGeometry('hiking', [[13.4, 52.5], [13.5, 52.6]], new AbortController().signal),
    ).resolves.toEqual({
      coordinates: [[13.4, 52.5], [13.5, 52.6]],
      elevations: [35, 42],
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, json: async () => brouterFixture([[13, 52, 35], [14, 53]]),
    }))
    await expect(requestRouteGeometry('hiking', [[13, 52], [14, 53]], new AbortController().signal))
      .resolves.toEqual({ coordinates: [[13, 52], [14, 53]] })
  })

  it.each([
    null, {}, { type: 'FeatureCollection', features: {} },
    { type: 'FeatureCollection', features: [null] },
    brouterFixture([[13, 52], [14, 53]], 'MultiPoint'),
    brouterFixture('not an array'),
    ...[null, [13], [NaN, 52], ['13', 52], [13, 52, Infinity], [13, 52, null]]
      .map((point) => brouterFixture([[13, 52], point, [14, 53]])),
  ])('rejects malformed payload %j without dropping invalid points', async (payload) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => payload }))
    await expect(requestRouteGeometry('hiking', [[13, 52], [14, 53]], new AbortController().signal))
      .rejects.toMatchObject({ kind: 'invalid-response' })
  })

  it('preserves cancellation while reading the response', async () => {
    const controller = new AbortController()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => {
        controller.abort()
        throw controller.signal.reason
      },
    }))
    await expect(requestRouteGeometry('hiking', [[13, 52], [14, 53]], controller.signal))
      .rejects.toMatchObject({ name: 'AbortError' })
  })

  it.each([[181, 52], [-181, 52], [13, 91], [13, -91]])(
    'rejects out-of-range provider coordinates: %s, %s',
    async (longitude, latitude) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: async () => brouterFixture([[13, 52], [longitude, latitude]]),
      }))
      await expect(
        requestRouteGeometry('hiking', [[13, 52], [14, 53]], new AbortController().signal),
      ).rejects.toMatchObject({ kind: 'invalid-response' })
    },
  )

  it('surfaces provider and invalid-response errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        text: async () => 'provider down',
      }),
    )
    await expect(
      requestRouteGeometry('cycling', [[13.4, 52.5], [13.5, 52.6]], new AbortController().signal),
    ).rejects.toMatchObject({
      kind: 'provider',
      message: 'BRouter ist vorübergehend nicht verfügbar (HTTP 503): provider down',
      status: 503,
    })

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => {
          throw new SyntaxError('invalid JSON')
        },
      }),
    )
    await expect(
      requestRouteGeometry('cycling', [[13.4, 52.5], [13.5, 52.6]], new AbortController().signal),
    ).rejects.toThrow('BRouter hat keine gültige Routingantwort geliefert')
  })

  it('classifies rate-limit and authentication responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 429,
          text: async () => '',
        })
        .mockResolvedValueOnce({
          ok: false,
          status: 403,
          text: async () => 'blocked',
        }),
    )

    await expect(
      requestRouteGeometry('hiking', [[13.4, 52.5], [13.5, 52.6]], new AbortController().signal),
    ).rejects.toMatchObject({
      kind: 'rate-limit',
      message: expect.stringContaining('Rate-Limit'),
    })
    await expect(
      requestRouteGeometry('hiking', [[13.4, 52.5], [13.5, 52.6]], new AbortController().signal),
    ).rejects.toMatchObject({
      kind: 'authentication',
      message: expect.stringContaining('verweigert'),
    })
  })

  it('classifies network failures without hiding the provider context', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    await expect(
      requestRouteGeometry('cycling', [[13.4, 52.5], [13.5, 52.6]], new AbortController().signal),
    ).rejects.toMatchObject({
      kind: 'network',
      message: 'BRouter ist nicht erreichbar. Prüfe die Internetverbindung.',
    })
  })

  it('returns typed no-route errors for empty provider geometry', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ type: 'FeatureCollection', features: [] }),
      }),
    )

    await expect(
      requestRouteGeometry('hiking', [[13.4, 52.5], [13.5, 52.6]], new AbortController().signal),
    ).rejects.toBeInstanceOf(RoutingError)
    await expect(
      requestRouteGeometry('hiking', [[13.4, 52.5], [13.5, 52.6]], new AbortController().signal),
    ).rejects.toMatchObject({ kind: 'no-route' })
  })

  it('rejects a provider geometry with only one valid point', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => brouterFixture([[13, 52]]),
    }))
    await expect(
      requestRouteGeometry('hiking', [[13, 52], [14, 53]], new AbortController().signal),
    ).rejects.toMatchObject({ kind: 'no-route' })
  })
})
