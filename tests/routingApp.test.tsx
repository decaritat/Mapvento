import { act } from 'react'
import { createRoot } from 'react-dom/client'
import L from 'leaflet'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/app/App'
import { initialProject } from '../src/domain/project'
import { importStoredProject } from './projectTestHelpers'

describe('routing and route properties in the app', () => {
  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('cancels undone work, ignores stale results and reuses completed geometry on redo', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const requests: { signal: AbortSignal; finish: (response: Response) => void }[] = []
    vi.stubGlobal('fetch', vi.fn((_url: string, options: RequestInit) =>
      new Promise<Response>((finish) => { requests.push({ signal: options.signal!, finish }) })))
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const step = async (key: string) => {
      await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true })) })
    }
    const response = (height: number) => new Response(JSON.stringify({
      features: [{ geometry: { coordinates: [[8, 49, 100], [8.3, 49.3, height], [9, 50, 100]] } }],
    }))
    try {
      await act(async () => root.render(<App />))
      const map: L.Map = mapSpy.mock.results[0].value
      for (const lat of [49, 50]) {
        await act(async () => { map.fire('click', { latlng: L.latLng(lat, lat - 41), originalEvent: new MouseEvent('click') }) })
      }
      expect(requests).toHaveLength(1)
      await step('z')
      expect(requests[0].signal.aborted).toBe(true)
      expect(container.querySelectorAll('.route-node')).toHaveLength(1)
      await step('y')
      expect(requests).toHaveLength(2)
      await act(async () => requests[0].finish(response(900)))
      expect(container.querySelector('.inspector-routing-loading')).not.toBeNull()
      const markers: L.Marker[] = []
      map.eachLayer((layer) => { if (layer instanceof L.Marker && layer.options.draggable) markers.push(layer) })
      const end = markers.at(-1)!
      await act(async () => { end.fire('dragstart').setLatLng([51, 10]) })
      await act(async () => requests[1].finish(response(400)))
      expect(map.hasLayer(end)).toBe(true)
      const stats = container.querySelector('.route-card-stats')?.textContent
      expect(stats).toContain('300 m')
      await act(async () => { end.fire('dragend') })
      expect(requests).toHaveLength(3)
      await step('z')
      expect(requests[2].signal.aborted).toBe(true)
      expect(container.querySelector('.route-card-stats')?.textContent).toBe(stats)
      await step('z')
      expect(container.querySelectorAll('.route-node')).toHaveLength(1)
      await step('y')
      expect(container.querySelector('.route-card-stats')?.textContent).toBe(stats)
      expect(container.querySelector('.inspector-routing-loading')).toBeNull()
      expect(requests).toHaveLength(3)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it.each(['before', 'after'])(
    'preserves a routing result when properties are saved %s the response',
    async (saveTiming) => {
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
      const saved = {
        ...initialProject,
        routes: [{
          ...initialProject.routes[0],
          nodes: [
            { id: 'one', coordinate: [13, 52] },
            { id: 'two', coordinate: [14, 53] },
          ],
          routingState: 'idle',
        }],
      }
      localStorage.setItem('mapvento-project', JSON.stringify(saved))
      let finish!: (response: Response) => void
      let signal!: AbortSignal
      const fetchMock = vi.fn((_url: string, options: RequestInit) =>
        new Promise<Response>((resolve) => {
          if (!(options.signal instanceof AbortSignal)) throw new Error('Missing signal')
          signal = options.signal
          finish = resolve
        }),
      )
      vi.stubGlobal('fetch', fetchMock)
      const container = document.createElement('div')
      document.body.append(container)
      const root = createRoot(container)

      try {
        await act(async () => root.render(<App />))
        await importStoredProject(container)
        expect(fetchMock).toHaveBeenCalledOnce()
        expect(container.textContent).toContain('Route wird berechnet')

        const trigger = container.querySelector<HTMLButtonElement>('.route-menu-trigger')
        expect(trigger).not.toBeNull()
        await act(async () => trigger!.click())
        const properties = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
          .find((button) => button.textContent?.includes('Eigenschaften'))
        expect(properties).toBeDefined()
        await act(async () => properties!.click())
        const color = document.querySelector<HTMLButtonElement>('.route-editor .color-swatch')
        expect(color).not.toBeNull()
        await act(async () => color!.click())

        const save = document.querySelector<HTMLButtonElement>('[aria-label="Routeneigenschaften übernehmen"]')
        expect(save).not.toBeNull()
        const finishRequest = async () => {
          await act(async () => finish(new Response(JSON.stringify({
            features: [{ geometry: { coordinates: [[13, 52, 50], [14, 53, 100]] } }],
          }), { status: 200 })))
        }

        if (saveTiming === 'before') {
          await act(async () => save!.click())
          expect(signal.aborted).toBe(false)
          await finishRequest()
        } else {
          await finishRequest()
          await act(async () => save!.click())
        }
        expect(container.textContent).not.toContain('Routing aktiv')
        expect(container.textContent).not.toContain('Route wird berechnet')
        expect(fetchMock).toHaveBeenCalledOnce()
      } finally {
        await act(async () => root.unmount())
        container.remove()
      }
    },
  )

  it('keeps one route’s error visible when another succeeds and retries only the failed route', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const route = {
      ...initialProject.routes[0],
      nodes: [
        { id: 'one', coordinate: [13, 52] },
        { id: 'two', coordinate: [14, 53] },
      ],
      routingState: 'idle',
    }
    localStorage.setItem('mapvento-project', JSON.stringify({
      ...initialProject,
      routes: [route, { ...route, id: 'other', name: 'Other' }],
    }))
    const requests: Array<{ resolve: (value: Response) => void; reject: (error: Error) => void }> = []
    const fetchMock = vi.fn(() => new Promise<Response>((resolve, reject) => {
      requests.push({ resolve, reject })
    }))
    vi.stubGlobal('fetch', fetchMock)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const result = () => new Response(JSON.stringify({
      features: [{ geometry: { coordinates: [[13, 52], [14, 53]] } }],
    }), { status: 200 })

    try {
      await act(async () => root.render(<App />))
      await importStoredProject(container)
      expect(requests).toHaveLength(2)
      await act(async () => requests[0].reject(new TypeError('network')))
      expect(container.textContent).toContain('Routing fehlgeschlagen')
      expect(container.textContent).toContain('direkte Verbindung bleibt als Fallback sichtbar')
      await act(async () => requests[1].resolve(result()))
      expect(container.textContent).toContain('Routing fehlgeschlagen')
      const retry = container.querySelector<HTMLButtonElement>('.status-banner-action')
      expect(retry).not.toBeNull()
      await act(async () => retry!.click())
      expect(requests).toHaveLength(3)
      await act(async () => requests[2].resolve(result()))
      expect(container.textContent).not.toContain('Routing fehlgeschlagen')
      expect(fetchMock).toHaveBeenCalledTimes(3)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('retries a failed segment from its end node without rerouting successful segments', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const saved = {
      ...initialProject,
      routes: [{
        ...initialProject.routes[0],
        nodes: [
          { id: 'one', coordinate: [13, 52] },
          { id: 'two', coordinate: [14, 53] },
          { id: 'three', coordinate: [15, 54], segmentMode: 'straight' },
          { id: 'four', coordinate: [16, 55] },
        ],
        routingState: 'idle',
      }],
    }
    localStorage.setItem('mapvento-project', JSON.stringify(saved))
    const requests: Array<{ resolve: (value: Response) => void; reject: (error: Error) => void }> = []
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve, reject) => {
      requests.push({ resolve, reject })
    })))
    const response = (coordinates: number[][]) => new Response(JSON.stringify({
      features: [{ geometry: { coordinates } }],
    }), { status: 200 })
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importStoredProject(container)
      expect(requests).toHaveLength(2)
      await act(async () => requests[0].resolve(response([[13, 52], [14, 53]])))
      await act(async () => requests[1].reject(new TypeError('network')))
      expect(container.textContent).toContain('Routing fehlgeschlagen')
      let end: L.Marker | undefined
      mapSpy.mock.results[0].value.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Marker && layer.getLatLng().lng === 16) end = layer
      })
      await act(async () => end!.fire('contextmenu', {
        originalEvent: new MouseEvent('contextmenu', { clientX: 100, clientY: 100 }),
      }))
      const retry = Array.from(container.querySelectorAll<HTMLButtonElement>('.context-menu button'))
        .find((item) => item.textContent?.includes('Berechnung erneut versuchen'))
      expect(retry).toBeDefined()
      await act(async () => retry!.click())
      expect(requests).toHaveLength(3)
      await act(async () => requests[2].resolve(response([[15, 54], [16, 55]])))
      expect(container.textContent).not.toContain('Routing fehlgeschlagen')
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('recalculates the incoming segment when a straight node is switched to following paths', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    let finish!: (value: Response) => void
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => { finish = resolve }))
    vi.stubGlobal('fetch', fetchMock)
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const map = mapSpy.mock.results[0].value
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Gerade Linie"]')!.click())
      for (const [lat, lng] of [[52, 13], [53, 14]]) {
        await act(async () => map.fire('click', { latlng: L.latLng(lat, lng), originalEvent: new MouseEvent('click') }))
      }
      expect(fetchMock).not.toHaveBeenCalled()
      let end: L.Marker | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Marker && layer.getLatLng().lng === 14) end = layer
      })
      await act(async () => end!.fire('contextmenu', {
        originalEvent: new MouseEvent('contextmenu', { clientX: 100, clientY: 100 }),
      }))
      const followPaths = Array.from(container.querySelectorAll<HTMLButtonElement>('.context-menu button'))
        .find((button) => button.textContent?.includes('Wegen folgen'))
      expect(followPaths).toBeDefined()
      await act(async () => followPaths!.click())
      expect(fetchMock).toHaveBeenCalledOnce()
      await act(async () => finish(new Response(JSON.stringify({
        features: [{ geometry: { coordinates: [[13, 52], [13.5, 53.2], [14, 53]] } }],
      }), { status: 200 })))
      let line: L.Polyline | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Polyline && layer.options.interactive) line = layer
      })
      expect(line?.getLatLngs()).toContainEqual(L.latLng(53.2, 13.5))
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('displays a recalculated segment while another segment is still being routed', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const requests: Array<(value: Response) => void> = []
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => requests.push(resolve))))
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const map = mapSpy.mock.results[0].value
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Gerade Linie"]')!.click())
      for (const [lat, lng] of [[52, 13], [53, 14], [54, 15]]) {
        await act(async () => map.fire('click', { latlng: L.latLng(lat, lng), originalEvent: new MouseEvent('click') }))
      }
      const followPathsAt = async (longitude: number) => {
        let marker: L.Marker | undefined
        map.eachLayer((layer: L.Layer) => {
          if (layer instanceof L.Marker && layer.getLatLng().lng === longitude) marker = layer
        })
        await act(async () => marker!.fire('contextmenu', {
          originalEvent: new MouseEvent('contextmenu', { clientX: 100, clientY: 100 }),
        }))
        const action = Array.from(container.querySelectorAll<HTMLButtonElement>('.context-menu button'))
          .find((button) => button.textContent?.includes('Wegen folgen'))!
        await act(async () => action.click())
      }
      await followPathsAt(15)
      await followPathsAt(14)
      expect(requests).toHaveLength(2)
      await act(async () => requests[1](new Response(JSON.stringify({
        features: [{ geometry: { coordinates: [[13, 52], [13.5, 53.2], [14, 53]] } }],
      }), { status: 200 })))
      let line: L.Polyline | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Polyline && layer.options.interactive) line = layer
      })
      expect(line?.getLatLngs()).toContainEqual(L.latLng(53.2, 13.5))
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })
})
