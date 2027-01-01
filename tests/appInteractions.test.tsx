import { act } from 'react'
import { createRoot } from 'react-dom/client'
import L from 'leaflet'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/app/App'
import { initialProject } from '../src/domain/project'
import { parseGpx } from '../src/domain/gpx'
import type { ProjectFile } from '../src/domain/routeModel'
import { tileCache } from '../src/integrations/map/tileCache'
import { placesCache } from '../src/features/osm-places/placesCache'
import { importProjectFixture } from './projectTestHelpers'
import { brouterFixture } from './brouterFixture'

function button(container: ParentNode, label: string) {
  const result = container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
  if (!result) throw new Error(`Button not found: ${label}`)
  return result
}

async function headerAction(container: HTMLElement, label: string) {
  await act(async () => button(container, 'Hauptmenü').click())
  const action = Array.from(container.querySelectorAll<HTMLButtonElement>('.header-menu button'))
    .find((item) => item.textContent?.trim() === label)
  if (!action) throw new Error(`Menu action not found: ${label}`)
  await act(async () => action.click())
}

async function changeText(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')!.set!
  await act(async () => {
    setter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('application interactions', () => {
  afterEach(() => {
    vi.useRealTimers()
    localStorage.clear()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('moves whole tours by grip and keyboard, preserving live state through history and project files', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const write = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('showSaveFilePicker', vi.fn().mockResolvedValue({
      createWritable: async () => ({ write, close: async () => {} }),
    }))
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const routes = ['Tal', 'Pass', 'See'].map((name) => ({ ...initialProject.routes[0], id: name, name }))
    const point = { id: 'hut', name: 'Hütte', description: '', source: 'poi', coordinate: [8, 49], routeIds: ['Tal', 'See'] }
    const order = () => Array.from(container.querySelectorAll('.route-card-title'), (el) => el.textContent)
    try {
      await act(async () => root.render(<App />))
      expect(container.querySelector('.route-move-target')).toBeNull()
      await importProjectFixture(container, { ...initialProject, activeRouteId: 'Pass', routes, points: [point] })
      const grip = container.querySelector<HTMLElement>('[aria-label="Tal: Tour verschieben"]')!
      grip.setPointerCapture = vi.fn()
      grip.scrollIntoView = vi.fn()
      const list = container.querySelector<HTMLElement>('.route-list')!
      list.getBoundingClientRect = () => new DOMRect(0, 0, 250, 220)
      list.scrollBy = (_optionsOrX?: ScrollToOptions | number, y = 0) => {
        list.scrollTop = Math.max(0, Math.min(80, list.scrollTop + y))
      }
      Array.from(list.children).forEach((entry, index) => {
        entry.getBoundingClientRect = () => new DOMRect(0, index * 100 - list.scrollTop, 250, 100)
      })
      const pointer = async (type: string, y: number, x = 14, pointerType = 'mouse') => {
        const event = Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }), { pointerType })
        await act(async () => { grip.dispatchEvent(event) })
        return event
      }
      const key = (key: string) => act(async () => {
        grip.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key }))
      })
      expect(container.querySelector('.route-move')).toBeNull()
      await pointer('pointerover', 50)
      expect(grip.querySelector('.route-move')).not.toBeNull()
      await pointer('pointerout', 50)
      expect(container.querySelector('.route-move')).toBeNull()
      await pointer('pointerover', 50, 14, 'touch')
      expect(container.querySelector('.route-move')).toBeNull()
      await pointer('pointerdown', 50, 14, 'touch')
      expect(grip.querySelector('.route-move')).not.toBeNull()
      await pointer('pointercancel', 50, 14, 'touch')
      expect(container.querySelector('.route-move')).toBeNull()
      await pointer('pointerover', 50)
      const dragStart = await pointer('pointerdown', 50)
      expect(dragStart.defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(grip)
      await pointer('pointermove', 170)
      await pointer('pointermove', 215)
      await act(async () => vi.waitFor(() => {
        expect(list.scrollTop).toBe(80)
      }))
      expect(document.querySelector('.route-drop')?.textContent).toBe('Tal')
      expect(order()).toEqual(['Tal', 'Pass', 'See'])
      await pointer('pointerup', 215)
      expect(order()).toEqual(['Pass', 'See', 'Tal'])
      expect(grip.querySelector('.route-move')).toBeNull()
      await pointer('pointermove', 215)
      expect(grip.querySelector('.route-move')).not.toBeNull()
      await pointer('pointerout', 215)
      expect(container.querySelector('.route-entry.selected .route-card-title')?.textContent).toBe('Pass')
      await act(async () => button(container, 'See: Route grau darstellen').click())
      await act(async () => button(container, 'Rückgängig: Touren neu angeordnet').click())
      expect(order()).toEqual(['Tal', 'Pass', 'See'])
      await key('ArrowUp')
      await pointer('pointerdown', 50)
      await pointer('pointermove', 195)
      expect(document.querySelector('.route-drop')).not.toBeNull()
      await key('Escape')
      expect(document.querySelector('.route-drop')).toBeNull()
      await pointer('pointerup', 290)
      await pointer('pointerdown', 50)
      await pointer('pointerup', 290, 300)
      await act(async () => button(container, 'Wiederholen: Touren neu angeordnet').click())
      expect(order()).toEqual(['Pass', 'See', 'Tal'])
      await key('ArrowDown')
      await key('Home')
      expect(order()).toEqual(['Tal', 'Pass', 'See'])
      await key('ArrowDown')
      expect(document.activeElement).toBe(grip)
      expect(grip.getAttribute('aria-valuenow')).toBe('2')
      await headerAction(container, 'Projekt speichern')
      const saved = JSON.parse(write.mock.calls[0][0])
      expect(saved.points[0].routeIds).toEqual(point.routeIds)
      expect(saved.routes[2]).toMatchObject({ id: 'See', visibility: 'muted' })
      expect(saved.activeRouteId).toBe('Pass')
      await importProjectFixture(container, saved)
      expect(order()).toEqual(['Pass', 'Tal', 'See'])
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('opens only the chosen online map at the latest target and preserves redo', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('scrollTo', vi.fn())
    const mapSpy = vi.spyOn(L, 'map')
    const tab = { opener: window, document: document.implementation.createHTMLDocument(), location: { replace: vi.fn() } }
    const open = vi.fn(() => tab)
    vi.stubGlobal('open', open)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const actions = () => Array.from(container.querySelectorAll<HTMLButtonElement>('.context-menu button'))
    try {
      await act(async () => root.render(<App />))
      const map: L.Map = mapSpy.mock.results[0].value
      await act(async () => { map.setView([49.5, 8.5], 15, { animate: false }) })
      await act(async () => { map.fire('click', { latlng: L.latLng(49, 8), originalEvent: new MouseEvent('click') }) })
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-keyshortcuts="Control+Z"]')!.click())
      const surface = map.getContainer()
      const center = map.getCenter().wrap()
      await act(async () => {
        surface.focus()
        surface.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true }))
      })
      expect(actions().map((item) => item.textContent)).toEqual(['In OpenStreetMap öffnen', 'In Google Maps öffnen'])
      expect(document.activeElement).toBe(actions()[0])
      expect(container.querySelector('.map-menu-target')).not.toBeNull()
      expect(open).not.toHaveBeenCalled()
      await act(async () => actions()[0].click())
      expect(open).toHaveBeenCalledWith('about:blank', '_blank')
      expect(tab.opener).toBeNull()
      expect(tab.location.replace).toHaveBeenCalledWith(`https://www.openstreetmap.org/#map=15/${center.lat}/${center.lng}`)
      expect(document.activeElement).toBe(surface)
      expect(container.querySelector('.map-menu-target')).toBeNull()
      const context = (lon: number) => act(async () => {
        map.fire('contextmenu', { latlng: L.latLng(-12.25, lon), originalEvent: new MouseEvent('contextmenu') })
      })
      await context(8)
      await context(350)
      expect(actions()).toHaveLength(2)
      await act(async () => actions()[1].click())
      expect(tab.location.replace).toHaveBeenLastCalledWith('https://www.google.com/maps/@?api=1&map_action=map&center=-12.25%2C-10&zoom=15')
      await context(8)
      await act(async () => { map.fire('zoomstart') })
      expect(actions()).toHaveLength(0)
      await context(8)
      await act(async () => { map.fire('movestart') })
      expect(actions()).toHaveLength(0)
      await act(async () => { surface.querySelector('.leaflet-control')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })) })
      expect(actions()).toHaveLength(0)
      expect(open).toHaveBeenCalledTimes(2)
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-keyshortcuts^="Control+Y"]')!.click())
      expect(container.querySelectorAll('.route-node')).toHaveLength(1)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('uses the read-only POI anchor while measuring and provides a selectable URL for blocked tabs', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('scrollTo', vi.fn())
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const map: L.Map = mapSpy.mock.results[0].value
      const input = container.querySelector<HTMLInputElement>('input[accept^=".gpx"]')!
      const text = async () => `<gpx><wpt lat="49.25" lon="8.75"><name>Privat</name></wpt>
        <trk><name>Weg</name><trkseg><trkpt lat="49" lon="8"/><trkpt lat="50" lon="9"/></trkseg></trk></gpx>`
      Object.defineProperty(input, 'files', { value: [{ text }] })
      await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
      await act(async () => button(container, 'Entfernung messen').click())
      await act(async () => { map.fire('click', { latlng: L.latLng(49, 8), originalEvent: new MouseEvent('click') }) })
      const poi = container.querySelector<HTMLElement>('.point-marker-wrapper')!
      const status = () => container.querySelector('.measurement-status')?.textContent
      const start = status()
      expect(start).toContain('0 m')
      await act(async () => {
        poi.focus()
        poi.dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }))
      })
      expect(document.activeElement?.textContent).toBe('In OpenStreetMap öffnen')
      await act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
      expect(document.activeElement).toBe(poi)
      expect(status()).toBe(start)
      const rightClick = () => act(async () => {
        poi.querySelector('.point-marker-label')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, button: 2, clientX: 500, clientY: 250 }))
      })
      await rightClick()
      expect(container.querySelectorAll('.context-menu button')).toHaveLength(2)
      await act(async () => map.getContainer().click())
      expect(container.querySelector('.context-menu')).toBeNull()
      expect(status()).toBe(start)
      expect(open).not.toHaveBeenCalled()
      await rightClick()
      await act(async () => container.querySelector<HTMLButtonElement>('.context-menu button')!.click())
      const link = container.querySelector<HTMLInputElement>('[role="alert"] input[readonly]')!
      expect(link.value).toBe(`https://www.openstreetmap.org/#map=${map.getZoom()}/49.25/8.75`)
      expect(container.querySelector('.context-menu')).toBeNull()
      expect(status()).toBe(start)
      expect(document.querySelector('.poi-editor')).toBeNull()
      const line = container.querySelector<SVGPathElement>('.leaflet-overlay-pane path:not(.leaflet-interactive)')!
      const position = map.containerPointToLatLng([120, 85]).wrap()
      await act(async () => {
        line.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, button: 2, clientX: 120, clientY: 85 }))
      })
      await act(async () => container.querySelector<HTMLButtonElement>('.context-menu button')!.click())
      expect(container.querySelector<HTMLInputElement>('.map-link')?.value)
        .toBe(`https://www.openstreetmap.org/#map=${map.getZoom()}/${position.lat}/${position.lng}`)
      expect(status()).toBe(start)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it.each(['project', 'tour'] as const)('switches and clears POI selection in the %s list', async (list) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('scrollTo', vi.fn())
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const route = initialProject.routes[0]
    const points = [
      { id: 'spring', name: 'Quelle', description: '', source: 'poi', coordinate: [8, 49], routeIds: [route.id] },
      { id: 'peak', name: 'Gipfel', description: '', source: 'poi', coordinate: [9, 50], routeIds: [route.id] },
    ]
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, { ...initialProject, points })
      if (list === 'project') {
        await act(async () => button(container, 'POIs 2').click())
      } else {
        await act(async () => container.querySelector<HTMLElement>('.route-pois summary')!.click())
      }
      const entries = Array.from(container.querySelectorAll<HTMLButtonElement>(
        list === 'project' ? '.poi-list-entry-main' : '.route-poi-item',
      ))
      const spring = entries.find((entry) => entry.textContent?.includes('Quelle'))!
      const peak = entries.find((entry) => entry.textContent?.includes('Gipfel'))!
      const selectedMarkers = () => Array.from(container.querySelectorAll('.point-marker-selected'),
        (marker) => marker.getAttribute('aria-label'))
      const panTo = vi.spyOn(mapSpy.mock.results[0].value as L.Map, 'panTo')
      await act(async () => spring.click())
      expect(spring.getAttribute('aria-pressed')).toBe('true')
      expect(selectedMarkers()).toEqual(['POI Quelle'])
      await act(async () => peak.click())
      expect(spring.getAttribute('aria-pressed')).toBe('false')
      expect(peak.getAttribute('aria-pressed')).toBe('true')
      expect(selectedMarkers()).toEqual(['POI Gipfel'])
      panTo.mockClear()
      await act(async () => peak.click())
      expect(peak.getAttribute('aria-pressed')).toBe('false')
      expect(selectedMarkers()).toEqual([])
      expect(panTo).not.toHaveBeenCalled()
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('clears POI selection on tool change, new draft, and editor dismissal without recording extra project edits', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('scrollTo', vi.fn())
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const point = { id: 'spring', name: 'Quelle', description: '', source: 'poi', coordinate: [8, 49], routeIds: [] }
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, { ...initialProject, points: [point] })
      await act(async () => button(container, 'POIs 1').click())
      const entry = () => container.querySelector<HTMLButtonElement>('.poi-list-entry-main')!
      const marker = () => container.querySelector<HTMLElement>('[aria-label="POI Quelle"]')!
      const select = async () => {
        await act(async () => entry().click())
        expect(entry().getAttribute('aria-pressed')).toBe('true')
        expect(marker().classList.contains('point-marker-selected')).toBe(true)
      }
      const expectDeselected = () => {
        expect(entry().getAttribute('aria-pressed')).toBe('false')
        expect(marker().classList.contains('point-marker-selected')).toBe(false)
      }
      await select()
      await act(async () => button(container, 'Punkt oder POI setzen').click())
      expectDeselected()
      await select()
      const map: L.Map = mapSpy.mock.results[0].value
      await act(async () => {
        map.fire('click', { latlng: L.latLng(50, 9), originalEvent: new MouseEvent('click') })
      })
      expect(document.querySelector('[aria-label="Neuen POI anlegen"]')).not.toBeNull()
      expectDeselected()
      await act(async () => button(document, 'POI-Eigenschaften verwerfen und schließen').click())
      await act(async () => {
        marker().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      })
      expect(document.querySelector('[aria-label="POI Quelle bearbeiten"]')).not.toBeNull()
      expect(entry().getAttribute('aria-pressed')).toBe('true')
      expect(marker().classList.contains('point-marker-selected')).toBe(true)
      await act(async () => {
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      })
      expect(document.querySelector('.poi-editor')).toBeNull()
      expectDeselected()
      expect(container.querySelector<HTMLButtonElement>('[aria-keyshortcuts="Control+Z"]')!.disabled).toBe(true)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('omits coordinates from the POI dialog and records map drags separately from property edits', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('scrollTo', vi.fn())
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const undo = () => container.querySelector<HTMLButtonElement>('[aria-keyshortcuts="Control+Z"]')!
    const redo = () => container.querySelector<HTMLButtonElement>('[aria-keyshortcuts^="Control+Y"]')!
    const shortcut = async (key: string, shiftKey = false, target: EventTarget = window) => {
      await act(async () => { target.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, shiftKey, bubbles: true })) })
    }
    try {
      await act(async () => root.render(<App />))
      const map: L.Map = mapSpy.mock.results[0].value
      const original = L.latLng(49.345678901234, 8.75)
      const click = () => act(async () => {
        map.fire('click', { latlng: original, originalEvent: new MouseEvent('click') })
      })
      const poi = () => {
        const layers: L.Marker[] = []
        map.eachLayer((layer) => {
          if (layer instanceof L.Marker && layer.getElement()?.classList.contains('point-marker-wrapper')) layers.push(layer)
        })
        expect(layers).toHaveLength(1)
        return layers[0]
      }
      expect(undo().disabled).toBe(true)
      await click()
      await act(async () => button(container, 'Punkt oder POI setzen').click())
      await click()
      const save = button(document, 'POI-Eigenschaften übernehmen')
      const title = document.querySelector<HTMLInputElement>('[aria-label="POI-Titel"]')!
      expect(Array.from(document.querySelectorAll('.poi-editor input'))).toEqual([title])
      expect(document.querySelector('.poi-editor')!.textContent).not.toMatch(/Breitengrad|Längengrad|49[,.]345|8[,.]75/)
      await shortcut('z', false, title)
      expect(container.querySelectorAll('.route-node')).toHaveLength(1)
      await changeText(title, 'Quelle')
      await act(async () => save.click())
      expect(poi().getLatLng()).toEqual(original)
      expect(poi().dragging?.enabled()).toBe(true)
      await act(async () => button(container, 'POIs 1').click())
      const poiEntry = container.querySelector('.poi-list-entry')!
      const panTo = vi.spyOn(map, 'panTo')
      await act(async () => poiEntry.querySelector<HTMLButtonElement>('.poi-list-entry-main')!.click())
      expect(panTo).toHaveBeenCalledWith([original.lat, original.lng], { animate: false })
      expect(poiEntry.querySelector('button')?.getAttribute('aria-pressed')).toBe('true')
      expect(poi().getElement()?.classList.contains('point-marker-selected')).toBe(true)
      await act(async () => { map.fire('zoomend') })
      expect(poi().getElement()?.classList.contains('point-marker-selected')).toBe(true)
      panTo.mockClear()
      await act(async () => poiEntry.querySelector('summary')!.click())
      expect(Array.from(poiEntry.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).map((item) => item.checked))
        .toEqual([true])
      expect(panTo).not.toHaveBeenCalled()
      await act(async () => button(container, 'Routen 1').click())
      await act(async () => { poi().fire('dragstart').setLatLng([50, 9]) })
      expect(undo().disabled).toBe(true)
      await shortcut('z')
      await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
      expect(poi().getLatLng()).toEqual(original)
      await act(async () => { poi().fire('dragstart').setLatLng([51, 10]).fire('dragend') })
      expect(undo().ariaLabel).toContain('Quelle')
      expect(document.querySelector('.poi-editor')).toBeNull()
      await shortcut('z')
      expect(poi().getLatLng()).toEqual(original)
      await shortcut('Z', true)
      expect(poi().getLatLng()).toEqual(L.latLng(51, 10))
      await act(async () => undo().click())
      await act(async () => button(container, 'POIs 1').click())
      await act(async () => container.querySelector<HTMLButtonElement>('.poi-list-entry-main')!.click())
      expect(redo().disabled).toBe(false)
      await act(async () => undo().click())
      expect(container.querySelector('.point-marker')).toBeNull()
      expect(container.querySelectorAll('.route-node')).toHaveLength(1)
      await shortcut('z')
      expect(container.querySelector('.route-node')).toBeNull()
      await shortcut('y')
      await act(async () => redo().click())
      expect(poi().getLatLng()).toEqual(original)
      await act(async () => button(container, 'Routen 1').click())
      panTo.mockClear()
      await act(async () => {
        poi().getElement()!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
        poi().getElement()!.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
        poi().getElement()!.click()
      })
      expect(button(container, 'Routen 1').getAttribute('aria-pressed')).toBe('true')
      expect(button(container, 'POIs 1').getAttribute('aria-pressed')).toBe('false')
      expect(container.querySelector('.poi-list-entry')).toBeNull()
      expect(container.querySelector('.route-poi-item.selected')?.getAttribute('aria-pressed')).toBe('true')
      expect(poi().getElement()?.classList.contains('point-marker-selected')).toBe(true)
      expect(panTo).not.toHaveBeenCalled()
      expect(document.querySelector('.poi-editor')!.textContent).not.toMatch(/Breitengrad|Längengrad|49[,.]345|8[,.]75/)
      await changeText(document.querySelector<HTMLInputElement>('[aria-label="POI-Titel"]')!, 'Brunnen')
      await act(async () => button(document, 'POI-Eigenschaften übernehmen').click())
      expect(poi().getLatLng()).toEqual(original)
      expect(container.querySelector('.route-poi-item.selected')).toBeNull()
      expect(poi().getElement()?.classList.contains('point-marker-selected')).toBe(false)
      expect(redo().disabled).toBe(true)
      expect(container.querySelector('.point-marker-label')?.textContent).toBe('Brunnen')
      await shortcut('z')
      expect(container.querySelector('.point-marker-label')?.textContent).toBe('Quelle')
      await act(async () => {
        poi().getElement()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      })
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      await act(async () => button(document, 'POI löschen').click())
      expect(container.querySelector('.point-marker')).toBeNull()
      await shortcut('z')
      expect(poi().getLatLng()).toEqual(original)
      expect(container.querySelector('.poi-list-entry.selected')).toBeNull()
      expect(poi().getElement()?.classList.contains('point-marker-selected')).toBe(false)
      expect(document.querySelector('.poi-editor')).toBeNull()
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('undoes a GPX import atomically and restores its read-only waypoints without a second file read', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const text = vi.fn(async () => `<gpx><wpt lat="49" lon="8"><name>Wasser</name></wpt>
        <trk><name>Weinsteig</name><trkseg><trkpt lat="49" lon="8"/><trkpt lat="50" lon="9"/></trkseg></trk></gpx>`)
      const input = container.querySelector<HTMLInputElement>('input[accept^=".gpx"]')!
      Object.defineProperty(input, 'files', { value: [{ text }] })
      await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
      expect(container.querySelector('.route-entry.selected')?.textContent).toContain('Weinsteig')
      await act(async () => button(container, 'Rückgängig: GPX „Weinsteig“ importiert').click())
      expect(container.querySelectorAll('.route-entry')).toHaveLength(1)
      expect(container.querySelector('.route-entry.selected')?.textContent).toContain(initialProject.routes[0].name)
      expect(container.querySelector('.point-marker')).toBeNull()
      await act(async () => button(container, 'Wiederholen: GPX „Weinsteig“ importiert').click())
      expect(text).toHaveBeenCalledOnce()
      expect(container.querySelectorAll('.route-entry')).toHaveLength(2)
      await act(async () => button(container, 'POIs 1').click())
      const importedPoi = Array.from(container.querySelectorAll<HTMLElement>('.poi-list-entry'))
        .find((entry) => entry.textContent?.includes('Wasser'))!
      await act(async () => importedPoi.querySelector('summary')!.click())
      expect(Array.from(importedPoi.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).map((item) => item.checked))
        .toEqual([false, true])
      const marker = container.querySelector<HTMLElement>('.point-marker-wrapper')!
      expect(marker.classList.contains('leaflet-marker-draggable')).toBe(false)
      await act(async () => marker.click())
      expect(document.querySelector('.poi-editor .lock-badge')).not.toBeNull()
      expect(document.querySelector('.poi-editor')!.textContent).not.toMatch(/Breitengrad|Längengrad|49°|8°/)
      const tour = Array.from(document.querySelectorAll<HTMLButtonElement>('.poi-route-pill'))
        .find((item) => item.textContent === 'Weinsteig')!
      expect(tour.getAttribute('aria-pressed')).toBe('true')
      await act(async () => tour.click())
      expect(tour.getAttribute('aria-pressed')).toBe('false')
      await act(async () => button(document, 'POI-Eigenschaften übernehmen').click())
      await act(async () => importedPoi.querySelector('summary')!.click())
      expect(Array.from(importedPoi.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).map((item) => item.checked))
        .toEqual([false, false])
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-keyshortcuts="Control+Z"]')!.click())
      expect(Array.from(container.querySelectorAll<HTMLInputElement>('.poi-list-assignment input')).map((item) => item.checked))
        .toEqual([false, true])
      await act(async () => button(container, 'Wasser: POI abblenden').click())
      expect(container.querySelector<HTMLElement>('.point-marker-wrapper')?.style.opacity).toBe('0.5')
      await act(async () => button(container, 'Wasser: POI ausblenden').click())
      expect(container.querySelector('.point-marker-wrapper')).toBeNull()
      expect(container.querySelector<HTMLButtonElement>('[aria-keyshortcuts^="Control+Y"]')!.disabled).toBe(false)
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-keyshortcuts^="Control+Y"]')!.click())
      expect(container.querySelector('.point-marker-wrapper')).toBeNull()
      await act(async () => button(container, 'Wasser: POI einblenden').click())
      expect(container.querySelector('.point-marker-wrapper')).not.toBeNull()
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('imports all GPX tracks in one undo step with a shared POI', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const text = vi.fn(async () => `<gpx>
        <wpt lat="49" lon="8"><name>Wasser</name></wpt><wpt lat="91" lon="8"/>
        <trk><name>Etappe B</name><trkseg><trkpt lat="49" lon="8"/><trkpt lat="50" lon="9"/></trkseg></trk>
        <trk><name>Etappe A</name><trkseg><trkpt lat="50" lon="9"/><trkpt lat="51" lon="10"/></trkseg></trk>
      </gpx>`)
      const input = container.querySelector<HTMLInputElement>('input[accept^=".gpx"]')!
      Object.defineProperty(input, 'files', { value: [{ text }] })
      await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
      expect(container.textContent).toContain('1 ungültiger GPX-Wegpunkt übersprungen.')
      const routes = () => Array.from(container.querySelectorAll('.route-entry'), (entry) => entry.textContent)
      expect(routes()).toEqual([expect.stringContaining(initialProject.routes[0].name), expect.stringContaining('Etappe B'), expect.stringContaining('Etappe A')])
      expect(container.querySelector('.route-entry.selected')?.textContent).toContain('Etappe B')
      await act(async () => button(container, 'Rückgängig: GPX mit 2 Touren importiert').click())
      expect(routes()).toHaveLength(1)
      expect(container.querySelector('.point-marker')).toBeNull()
      await act(async () => button(container, 'Wiederholen: GPX mit 2 Touren importiert').click())
      expect(text).toHaveBeenCalledOnce()
      expect(routes()).toHaveLength(3)
      await act(async () => button(container, 'POIs 1').click())
      const poi = container.querySelector('.poi-list-entry')!
      expect(poi.textContent).toContain('Wasser')
      await act(async () => poi.querySelector('summary')!.click())
      expect(Array.from(poi.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'), ({ checked }) => checked))
        .toEqual([false, true, true])
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('updates the map when its container changes size and disconnects on unmount', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    let notify!: ResizeObserverCallback
    const observe = vi.fn()
    const disconnect = vi.fn()
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: ResizeObserverCallback) { notify = callback }
      observe = observe
      disconnect = disconnect
    })
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    let unmounted = false
    try {
      await act(async () => root.render(<App />))
      const map = mapSpy.mock.results[0].value
      const invalidate = vi.spyOn(map, 'invalidateSize')
      expect(observe).toHaveBeenCalledWith(map.getContainer())
      await act(async () => notify([], {} as ResizeObserver))
      expect(invalidate).toHaveBeenCalledWith({ debounceMoveend: true })
      await act(async () => root.unmount())
      unmounted = true
      expect(disconnect).toHaveBeenCalledOnce()
    } finally {
      if (!unmounted) await act(async () => root.unmount())
      container.remove()
    }
  })

  it('keeps the north arrow exclusive to the export and toggles export overlays independently', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const picker = vi.fn()
    vi.stubGlobal('showSaveFilePicker', picker)
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    })
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const map = container.querySelector('.map-canvas .leaflet-container')!
      expect(map.querySelector('.north-arrow-svg')).toBeNull()
      expect(map.querySelector('.leaflet-bottom.leaflet-left .leaflet-control-scale')).not.toBeNull()

      await act(async () => button(container, `Aktionen für ${initialProject.routes[0].name}`).click())
      const exportAction = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
        .find((item) => item.textContent?.trim() === 'Als Bild exportieren…')!
      await act(async () => exportAction.click())
      const preview = document.querySelector('.image-export-map-preview')!
      const arrow = () => preview.querySelector('.leaflet-top.leaflet-left .image-export-north-arrow svg[aria-label="Norden"]')
      const scale = () => preview.querySelector('.leaflet-bottom.leaflet-left .leaflet-control-scale')
      expect(arrow()).not.toBeNull()
      expect(scale()).not.toBeNull()
      const overlay = (name: string) => Array.from(document.querySelectorAll<HTMLLabelElement>('.image-export-overlays label'))
        .find((label) => label.textContent?.trim() === name)!.querySelector('input')!
      await act(async () => overlay('Nordpfeil').click())
      expect(arrow()).toBeNull()
      expect(scale()).not.toBeNull()
      await act(async () => overlay('Maßstab').click())
      expect(scale()).toBeNull()
      await act(async () => overlay('Nordpfeil').click())
      expect(arrow()).not.toBeNull()
      expect(scale()).toBeNull()
      const shortcut = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true })
      await act(async () => document.activeElement?.dispatchEvent(shortcut))
      expect(shortcut.defaultPrevented).toBe(true)
      expect(picker).not.toHaveBeenCalled()
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('identifies the default, preset and custom route colors and keeps the custom color', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await act(async () => button(container, `Aktionen für ${initialProject.routes[0].name}`).click())
      await act(async () => document.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click())
      const editor = document.querySelector<HTMLElement>('.route-editor')!
      const defaultColor = button(editor, 'Hellgrün (Standardfarbe), #7ee787')
      const orange = button(editor, 'Orange, #ffb86c')
      const custom = editor.querySelector<HTMLInputElement>('input[aria-label="Eigene Routenfarbe"]')!
      const current = editor.querySelector('.route-color-current')!
      expect(defaultColor.getAttribute('aria-pressed')).toBe('true')
      expect(current.textContent).toContain('Hellgrün (Standardfarbe)')
      expect(Array.from(editor.querySelectorAll('.color-swatch')).every((item) => item.getAttribute('aria-label'))).toBe(true)

      await act(async () => { orange.focus(); orange.click() })
      expect(document.activeElement).toBe(orange)
      expect(orange.getAttribute('aria-pressed')).toBe('true')
      expect(defaultColor.getAttribute('aria-pressed')).toBe('false')
      expect(current.textContent).toContain('Orange')

      await changeText(custom, '#123456')
      expect(current.textContent).toContain('Eigene Farbe (#123456)')
      expect(editor.querySelectorAll('.color-swatch[aria-pressed="true"]')).toHaveLength(0)
      await act(async () => defaultColor.click())
      expect(defaultColor.getAttribute('aria-pressed')).toBe('true')
      expect(custom.value).toBe('#123456')
      await act(async () => button(editor, 'Routeneigenschaften übernehmen').click())
      await act(async () => button(container, `Aktionen für ${initialProject.routes[0].name}`).click())
      await act(async () => document.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click())
      expect(document.querySelector<HTMLInputElement>('input[aria-label="Eigene Routenfarbe"]')?.value).toBe('#123456')
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('creates and removes a route node and creates an editable POI through the map', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const map = mapSpy.mock.results[0].value
      expect(map).toBeDefined()
      await act(async () => map.fire('click', {
        latlng: L.latLng(52, 13),
        originalEvent: new MouseEvent('click', { clientX: 100, clientY: 100 }),
      }))
      expect(container.querySelectorAll('.route-node')).toHaveLength(1)
      const node = container.querySelector<HTMLElement>('.route-node')!
      await act(async () => node.click())
      expect(node.classList.contains('selected') || container.querySelector('.route-node.selected')).toBeTruthy()
      await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })))
      expect(container.querySelectorAll('.route-node')).toHaveLength(0)

      await act(async () => button(container, 'Punkt oder POI setzen').click())
      await act(async () => map.fire('click', {
        latlng: L.latLng(52, 181),
        originalEvent: new MouseEvent('click', { clientX: 200, clientY: 200 }),
      }))
      expect(document.querySelector('[aria-label="Neuen POI anlegen"]')).not.toBeNull()
      await act(async () => button(document, 'POI-Eigenschaften übernehmen').click())
      expect(container.querySelectorAll('.point-marker')).toHaveLength(1)
      expect(container.textContent).toContain('POI angelegt.')
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('renders inactive routes according to their visibility and labels the next action', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    const projectFixture = {
      ...initialProject,
      routes: [
        initialProject.routes[0],
        {
          ...initialProject.routes[0],
          id: 'other',
          name: 'Andere Route',
          color: '#c21472',
          nodes: [{ id: 'start', coordinate: [13, 52] }, { id: 'end', coordinate: [14, 53] }],
          geometry: [[13, 52], [14, 53]],
          routingState: 'ready',
        },
      ],
    }
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, projectFixture)
      const map = mapSpy.mock.results[0].value
      const line = () => {
        let result: L.Polyline | undefined
        map.eachLayer((layer: L.Layer) => {
          if (layer instanceof L.Polyline && layer.options.weight === 3) result = layer
        })
        return result
      }
      const visibilityButton = () => Array.from(container.querySelectorAll<HTMLElement>('.route-entry'))
        .find((entry) => entry.textContent?.includes('Andere Route'))!
        .querySelector<HTMLButtonElement>('.route-action-button')!

      expect(line()?.options.color).toBe('#c21472')
      expect(visibilityButton().title).toBe('Route grau darstellen')
      expect(visibilityButton().getAttribute('aria-description')).toBe('Aktuell vollständig sichtbar')
      await act(async () => visibilityButton().click())
      expect(line()?.options.color).toBe('#808080')
      expect(visibilityButton().title).toBe('Route ausblenden')
      expect(visibilityButton().getAttribute('aria-description')).toBe('Aktuell grau dargestellt')
      expect(container.querySelectorAll('.route-node-wrapper')).toHaveLength(2)
      await act(async () => visibilityButton().click())
      expect(line()).toBeUndefined()
      expect(container.querySelectorAll('.route-node-wrapper')).toHaveLength(0)
      expect(visibilityButton().title).toBe('Route vollständig einblenden')
      expect(visibilityButton().getAttribute('aria-description')).toBe('Aktuell ausgeblendet')
      await act(async () => visibilityButton().click())
      expect(line()?.options.color).toBe('#c21472')
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('combines the brightest assigned tour with individual POI visibility on the map', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const routeA = { ...initialProject.routes[0], name: 'Tour A' }
    const routeB = { ...routeA, id: 'route-b', name: 'Tour B' }
    const project: ProjectFile = {
      ...initialProject,
      routes: [routeA, routeB],
      points: [
        { id: 'shared', name: 'Quelle', description: '', source: 'manual', coordinate: [8, 49], routeIds: [routeA.id, routeB.id] },
        { id: 'solo', name: 'Hütte', description: '', source: 'manual', coordinate: [9, 50], routeIds: [routeA.id] },
        { id: 'loose', name: 'Gipfel', description: '', source: 'manual', coordinate: [10, 51], routeIds: [] },
      ],
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const click = (label: string) => act(async () => button(container, label).click())
    const opacity = (name: string) => {
      const marker = container.querySelector<HTMLElement>(`.point-marker-wrapper[aria-label="POI ${name}"]`)
      return marker ? marker.style.opacity || '1' : null
    }
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, project)
      await click('Tour A: Route grau darstellen')
      expect(opacity('Quelle')).toBe('1')
      expect(opacity('Hütte')).toBe('0.5')
      await click('Tour A: Route ausblenden')
      expect(opacity('Quelle')).toBe('1')
      expect(opacity('Hütte')).toBeNull()
      await click('Tour B: Route grau darstellen')
      expect(opacity('Quelle')).toBe('0.5')
      await click('Tour B: Route ausblenden')
      expect(opacity('Quelle')).toBeNull()
      expect(opacity('Gipfel')).toBe('1')

      await click('POIs 3')
      expect(button(container, 'Quelle: POI abblenden').getAttribute('aria-description'))
        .toBe('Individuell sichtbar. Auf der Karte ausgeblendet (durch Tourzuordnung).')
      await click('Quelle: POI abblenden')
      await click('Gipfel: POI abblenden')
      expect(opacity('Quelle')).toBeNull()
      expect(opacity('Gipfel')).toBe('0.5')

      await click('Routen 2')
      await click('Tour A: Route vollständig einblenden')
      expect(opacity('Quelle')).toBe('0.5')
      expect(opacity('Hütte')).toBe('1')
      await click('POIs 3')
      await click('Quelle: POI ausblenden')
      expect(opacity('Quelle')).toBeNull()
      expect(Array.from(button(container, 'Quelle: POI einblenden').closest('article')!
        .querySelectorAll<HTMLInputElement>('input[type="checkbox"]'), ({ checked }) => checked)).toEqual([true, true])
      await click('Quelle: POI einblenden')
      expect(opacity('Quelle')).toBe('1')
      expect(container.querySelectorAll('.point-marker-wrapper[aria-label="POI Quelle"]')).toHaveLength(1)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('lets map interactions pass through inactive routes and restores their interactions on selection', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    const projectFixture = {
      ...initialProject,
      routes: [
        {
          ...initialProject.routes[0],
          name: 'Aktive Route',
          nodes: [{ id: 'a1', coordinate: [10, 50] }, { id: 'a2', coordinate: [11, 51] }],
          geometry: [[10, 50], [11, 51]],
          routingState: 'ready',
        },
        {
          ...initialProject.routes[0],
          id: 'route-2',
          name: 'Andere Route',
          nodes: [{ id: 'b1', coordinate: [13, 52] }, { id: 'b2', coordinate: [14, 53] }],
          geometry: [[13, 52], [14, 53]],
          routingState: 'ready',
        },
      ],
    }
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, projectFixture)
      const map = mapSpy.mock.results[0].value
      const markerAt = (lat: number, lng: number) => {
        let result: L.Marker | undefined
        map.eachLayer((layer: L.Layer) => {
          if (layer instanceof L.Marker && layer.getLatLng().equals(L.latLng(lat, lng))) result = layer
        })
        if (!result) throw new Error('Route marker not found')
        return result
      }
      const routeLine = (weight: number) => {
        let result: L.Polyline | undefined
        map.eachLayer((layer: L.Layer) => {
          if (layer instanceof L.Polyline && layer.options.weight === weight) result = layer
        })
        if (!result) throw new Error('Route line not found')
        return result
      }
      const inactiveMarker = markerAt(52, 13)
      expect(inactiveMarker.options.interactive).toBe(false)
      expect(inactiveMarker.options.keyboard).toBe(false)
      expect(inactiveMarker.getElement()?.classList.contains('leaflet-interactive')).toBe(false)
      expect(inactiveMarker.getElement()?.hasAttribute('tabindex')).toBe(false)
      expect(routeLine(3).options.interactive).toBe(false)
      expect(routeLine(4).options.interactive).toBe(true)
      expect(markerAt(50, 10).options.keyboard).toBe(true)

      await act(async () => map.fire('click', {
        latlng: L.latLng(52, 13),
        originalEvent: new MouseEvent('click'),
      }))
      expect(container.querySelectorAll('.route-node-wrapper.active')).toHaveLength(3)
      let addedAtClick = false
      map.eachLayer((layer: L.Layer) => {
        if (
          layer instanceof L.Marker &&
          layer.getElement()?.classList.contains('route-node-wrapper') &&
          layer.getElement()?.classList.contains('active') &&
          layer.getLatLng().equals(L.latLng(52, 13))
        ) addedAtClick = true
      })
      expect(addedAtClick).toBe(true)
      expect(container.querySelector('.route-card.selected')?.textContent).toContain('Aktive Route')

      await act(async () => button(container, 'Karte verschieben, schreibgeschützt').click())
      expect(routeLine(3).options.interactive).toBe(false)
      await act(async () => map.fire('click', {
        latlng: L.latLng(52.5, 13.5),
        originalEvent: new MouseEvent('click'),
      }))
      expect(container.querySelectorAll('.route-node-wrapper.active')).toHaveLength(3)

      await act(async () => button(container, 'Punkt oder POI setzen').click())
      expect(routeLine(3).options.interactive).toBe(false)
      await act(async () => map.fire('click', {
        latlng: L.latLng(52.5, 13.5),
        originalEvent: new MouseEvent('click'),
      }))
      expect(document.querySelector('[aria-label="Neuen POI anlegen"]')).not.toBeNull()
      await act(async () => button(document, 'POI-Eigenschaften verwerfen und schließen').click())

      const routeButton = Array.from(container.querySelectorAll<HTMLButtonElement>('.route-card-main'))
        .find((element) => element.textContent?.includes('Andere Route'))!
      await act(async () => routeButton.click())
      expect(container.querySelector('.route-card.selected')?.textContent).toContain('Andere Route')
      expect(markerAt(52, 13).options.interactive).toBe(true)
      expect(markerAt(52, 13).options.keyboard).toBe(true)
      expect(markerAt(50, 10).options.interactive).toBe(false)
      expect(markerAt(50, 10).options.keyboard).toBe(false)
      expect(routeLine(3).options.interactive).toBe(false)
      expect(routeLine(4).options.interactive).toBe(true)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('keeps selection, fitting, visibility, editing and image export independent', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    })
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    const write = vi.fn<(content: string) => Promise<void>>().mockResolvedValue(undefined)
    vi.stubGlobal('showSaveFilePicker', vi.fn().mockResolvedValue({
      createWritable: async () => ({ write, close: async () => {} }),
    }))
    const route = {
      ...initialProject.routes[0],
      name: 'Teststrecke',
      nodes: [{ id: 'a', coordinate: [10, 50] }, { id: 'b', coordinate: [11, 51] }],
      geometry: [[10, 50], [11, 51]],
      routingState: 'ready',
      color: '#123456',
    }
    const otherRoute = { ...route, id: 'other', name: 'Andere', editable: false }
    const projectFixture = {
      ...initialProject,
      routes: [route, otherRoute],
      points: [{ id: 'poi', name: 'POI', description: '', source: 'poi', coordinate: [10.5, 50.5], routeIds: [] }],
    }
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, projectFixture)
      const map = mapSpy.mock.results[0].value
      const fitBounds = vi.spyOn(map, 'fitBounds').mockReturnValue(map)
      await act(async () => button(container, 'Andere zentrieren und vollständig einpassen').click())
      expect(fitBounds).toHaveBeenCalledOnce()
      expect(container.querySelector('.route-card.selected')?.textContent).toContain('Teststrecke')
      await act(async () => {
        Array.from(container.querySelectorAll<HTMLButtonElement>('.route-card-main'))
          .find((item) => item.textContent?.includes('Andere'))!.click()
      })
      expect(fitBounds).toHaveBeenCalledOnce()
      expect(container.querySelector('.route-card.selected')?.textContent).toContain('Andere')
      await act(async () => {
        Array.from(container.querySelectorAll<HTMLButtonElement>('.route-card-main'))
          .find((item) => item.textContent?.includes('Teststrecke'))!.click()
      })

      await act(async () => button(container, 'Teststrecke: Route grau darstellen').click())
      let greyLine = false
      const markerOpacities: number[] = []
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Polyline && layer.options.color === '#808080') greyLine = true
        if (layer instanceof L.Marker && layer.getElement()?.classList.contains('route-node-wrapper')) {
          markerOpacities.push(layer.options.opacity ?? 1)
        }
      })
      expect(greyLine).toBe(true)
      expect(markerOpacities).toEqual([0.5, 0.5])
      expect(container.querySelector('.point-marker')).not.toBeNull()
      await act(async () => map.fire('click', {
        latlng: L.latLng(52, 12),
        originalEvent: new MouseEvent('click'),
      }))
      expect(container.querySelectorAll('.route-node')).toHaveLength(3)

      await act(async () => button(container, 'Teststrecke: Route ausblenden').click())
      expect(container.querySelectorAll('.route-node')).toHaveLength(0)
      expect(container.querySelector('.point-marker')).not.toBeNull()
      expect(container.textContent).toContain('Die aktive Route ist ausgeblendet.')
      await act(async () => map.fire('click', {
        latlng: L.latLng(53, 13),
        originalEvent: new MouseEvent('click'),
      }))
      await act(async () => button(container, 'Teststrecke zentrieren und vollständig einpassen').click())
      expect(fitBounds).toHaveBeenCalledTimes(2)
      expect(container.querySelector('.route-card.selected')?.textContent).toContain('Teststrecke')
      await headerAction(container, 'Projekt speichern')
      const saved = JSON.parse(write.mock.calls[0][0])
      expect(saved.routes[0].visibility).toBe('hidden')
      expect(saved.routes[0].nodes).toHaveLength(3)

      await act(async () => button(container, 'Aktionen für Teststrecke').click())
      const exportAction = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
        .find((item) => item.textContent?.trim() === 'Als Bild exportieren…')!
      await act(async () => exportAction.click())
      const exportMap: L.Map = mapSpy.mock.results[1].value
      const exportColors: string[] = []
      exportMap.eachLayer((layer) => {
        if (layer instanceof L.LayerGroup) layer.eachLayer((child) => {
          if (child instanceof L.Polyline && child.options.color) exportColors.push(child.options.color)
        })
      })
      expect(exportColors).toContain('#123456')
      await act(async () => button(document, 'Schließen').click())
      await act(async () => button(container, 'Teststrecke: Route vollständig einblenden').click())
      expect(container.querySelectorAll('.route-node')).toHaveLength(3)
      expect(container.textContent).not.toContain('Die aktive Route ist ausgeblendet.')
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('prepares an OSM POI draft without saving until the user accepts it', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.useFakeTimers()
    vi.spyOn(placesCache, 'getVisible').mockResolvedValue(new Map())
    vi.spyOn(placesCache, 'get').mockResolvedValue(new Map())
    vi.spyOn(placesCache, 'put').mockResolvedValue()
    let placePosition = { latitude: 51.1657, longitude: 10.4515 }
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response(JSON.stringify({ elements: [
      { type: 'node', id: 501, lat: placePosition.latitude, lon: placePosition.longitude, tags: {
        amenity: 'restaurant', name: 'Waldschänke', description: 'Kleine Gaststätte', cuisine: 'regional',
      } },
    ] }))))
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const map = mapSpy.mock.results[0].value
      Object.defineProperties(map.getContainer(), {
        clientWidth: { configurable: true, value: 700 },
        clientHeight: { configurable: true, value: 500 },
      })
      await act(async () => map.invalidateSize({ pan: false }))
      await act(async () => { await vi.advanceTimersByTimeAsync(700) })
      const center = map.getCenter()
      placePosition = { latitude: center.lat, longitude: center.lng }
      await act(async () => button(container, 'OSM-Orte und Filter').click())
      const restaurantOption = Array.from(container.querySelectorAll<HTMLLabelElement>('.osm-places-option'))
        .find((item) => item.textContent?.trim() === 'Restaurants')!.querySelector('input')!
      await act(async () => restaurantOption.click())
      await act(async () => { await vi.advanceTimersByTimeAsync(700) })
      await act(async () => button(container, 'Orte laden').click())
      await act(async () => { await vi.advanceTimersByTimeAsync(1100) })

      let marker: L.Marker | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Marker && layer.getElement()?.classList.contains('osm-place-marker-wrapper')) marker = layer
      })
      expect(marker).toBeDefined()
      await act(async () => marker!.fire('click', { originalEvent: new MouseEvent('click') }))
      const createButton = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
        .find((item) => item.textContent?.trim() === 'Einen POI erstellen')!
      await act(async () => createButton.click())

      const editor = document.querySelector<HTMLElement>('[aria-label="Neuen POI anlegen"]')!
      expect(editor.querySelector<HTMLInputElement>('[aria-label="POI-Titel"]')?.value).toBe('Waldschänke')
      expect(editor.querySelector<HTMLTextAreaElement>('[aria-label="POI-Beschreibung"]')?.value).toBe('Kleine Gaststätte')
      expect(editor.querySelector('.poi-icon-picker-current')?.textContent).toContain('Restaurant')
      expect(editor.querySelector('.poi-icon-picker-toggle svg')).toBeNull()
      expect(editor.querySelectorAll('input:not([aria-label="POI-Titel"])')).toHaveLength(0)
      expect(editor.textContent).not.toContain('OpenStreetMap')
      expect(container.querySelectorAll('.point-marker')).toHaveLength(0)

      await changeText(editor.querySelector<HTMLInputElement>('[aria-label="POI-Titel"]')!, 'Entwurf behalten')
      await act(async () => marker!.fire('click', { originalEvent: new MouseEvent('click') }))
      vi.spyOn(window, 'confirm').mockReturnValue(false)
      const replaceButton = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
        .find((item) => item.textContent?.trim() === 'Einen POI erstellen')!
      await act(async () => replaceButton.click())
      expect(document.querySelector<HTMLInputElement>('[aria-label="POI-Titel"]')?.value).toBe('Entwurf behalten')
      await act(async () => button(document, 'Ortsdetails schließen').click())
      await act(async () => button(document, 'POI-Eigenschaften verwerfen und schließen').click())
      expect(container.querySelectorAll('.point-marker')).toHaveLength(0)

      let currentMarker: L.Marker | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Marker && layer.getElement()?.classList.contains('osm-place-marker-wrapper')) currentMarker = layer
      })
      await act(async () => currentMarker!.fire('click', { originalEvent: new MouseEvent('click') }))
      const secondCreateButton = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
        .find((item) => item.textContent?.trim() === 'Einen POI erstellen')!
      await act(async () => secondCreateButton.click())
      await changeText(document.querySelector<HTMLInputElement>('[aria-label="POI-Titel"]')!, 'Rastplatz')
      await act(async () => button(document, 'POI-Eigenschaften übernehmen').click())
      expect(container.querySelectorAll('.point-marker')).toHaveLength(1)
      expect(container.querySelector('.point-marker-label')?.textContent).toBe('Rastplatz')
      let savedMarker: L.Marker | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Marker && layer.getElement()?.classList.contains('point-marker-wrapper')) savedMarker = layer
      })
      expect(savedMarker?.getLatLng().lat).toBe(placePosition.latitude)
      expect(savedMarker?.getLatLng().lng).toBe(placePosition.longitude)
      await act(async () => savedMarker!.fire('click', { originalEvent: new MouseEvent('click') }))
      expect(document.querySelector('[aria-label="POI Rastplatz bearbeiten"]')).not.toBeNull()
      const savedEditor = document.querySelector<HTMLElement>('[aria-label="POI Rastplatz bearbeiten"]')!
      expect(savedEditor.querySelectorAll('input:not([aria-label="POI-Titel"])')).toHaveLength(0)
      expect(savedEditor.textContent).not.toContain('OpenStreetMap')
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('distinguishes route start, end, and intermediate nodes and exposes keyboard focus', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const map = mapSpy.mock.results[0].value
      const addNode = async (longitude: number) => {
        await act(async () => map.fire('click', {
          latlng: L.latLng(52, longitude),
          originalEvent: new MouseEvent('click', { clientX: 100, clientY: 100 }),
        }))
      }

      await addNode(13)
      expect(container.querySelector('.route-node.start')).not.toBeNull()
      expect(container.querySelector('.route-node.end')).toBeNull()

      await addNode(14)
      expect(container.querySelector('.route-node.start')).not.toBeNull()
      expect(container.querySelector('.route-node.end')).not.toBeNull()
      expect(container.querySelector('.route-node.waypoint')).toBeNull()

      await addNode(15)
      const nodes = container.querySelectorAll<HTMLElement>('.route-node')
      expect(nodes).toHaveLength(3)
      expect(container.querySelector('.route-node-number')?.textContent).toBe('1')
      const marker = container.querySelector<HTMLElement>('.route-node.end')!
      const markerElement = marker.closest<HTMLElement>('.leaflet-marker-icon')!
      await act(async () => markerElement.focus())
      expect(container.querySelector('.route-node.end.selected')).not.toBeNull()
      expect(markerElement.getAttribute('tabindex')).toBe('0')
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('selects a route point on the first mouse click and shows it in the elevation profile', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const projectFixture = {
      ...initialProject,
      routes: [{
        ...initialProject.routes[0],
        nodes: [{ id: 'one', coordinate: [13, 52] }, { id: 'two', coordinate: [14, 53] }],
        geometry: [[13, 52], [14, 53]],
        elevations: [100, 200],
        routingState: 'ready',
      }],
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, projectFixture)
      await act(async () => button(container, 'Höhenprofil ausklappen: Interaktives Profil mit Höhen- und Distanzanalyse öffnen').click())
      const marker = () => container.querySelector<HTMLElement>('.route-node.end')!.closest<HTMLElement>('.leaflet-marker-icon')!
      const clickMarker = async () => {
        const element = marker()
        await act(async () => element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })))
        await act(async () => element.focus())
        await act(async () => element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 })))
        await act(async () => element.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 })))
      }

      await clickMarker()
      expect(container.querySelector('.route-node.end.selected')).not.toBeNull()
      expect(container.querySelector('.profile-chart-area.has-selection')).not.toBeNull()
      expect(container.querySelector('.profile-chart-area line[stroke="#ffb86c"]')).not.toBeNull()
      await act(async () => button(container, 'Höhenprofil schließen').focus())
      expect(container.querySelector('.route-node.end.selected')).not.toBeNull()
      expect(container.querySelector('.profile-chart-area.has-selection')).not.toBeNull()

      await clickMarker()
      expect(container.querySelector('.route-node.selected')).toBeNull()
      expect(container.querySelector('.profile-chart-area.has-selection')).toBeNull()
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('shows a non-interactive insertion cursor while hovering an editable route line', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    const projectFixture = {
      ...initialProject,
      routes: [{
        ...initialProject.routes[0],
        nodes: [{ id: 'one', coordinate: [13, 52] }, { id: 'two', coordinate: [14, 53] }],
        geometry: [[13, 52], [14, 53]],
        routingState: 'ready',
      }],
    }
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, projectFixture)
      const map = mapSpy.mock.results[0].value
      let line: L.Polyline | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Polyline && layer.options.interactive) line = layer
      })
      expect(line).toBeDefined()

      const getInsertionCursor = () => {
        let cursor: L.CircleMarker | undefined
        map.eachLayer((layer: L.Layer) => {
          if (layer instanceof L.CircleMarker && layer.options.className === 'route-insertion-cursor') {
            cursor = layer
          }
        })
        return cursor
      }
      await act(async () => line!.fire('mousemove', { latlng: L.latLng(52.4, 13.4) }))
      const cursor = getInsertionCursor()
      expect(cursor).toBeDefined()
      expect(cursor!.options.interactive).toBe(false)
      expect(cursor!.options.radius).toBe(3)
      expect(cursor!.getLatLng().equals(L.latLng(52.4, 13.4))).toBe(true)

      await act(async () => line!.fire('mousemove', { latlng: L.latLng(52.6, 13.6) }))
      expect(cursor!.getLatLng().equals(L.latLng(52.6, 13.6))).toBe(true)
      await act(async () => line!.fire('mouseout'))
      expect(map.hasLayer(cursor!)).toBe(false)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('clears route-node focus when the map moves, a node is added, Escape is pressed, a tool changes, or the node is clicked again', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    const projectFixture = {
      ...initialProject,
      routes: [{
        ...initialProject.routes[0],
        nodes: [{ id: 'one', coordinate: [13, 52] }, { id: 'two', coordinate: [14, 53] }],
        geometry: [[13, 52], [14, 53]],
        routingState: 'ready',
      }],
    }
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, projectFixture)
      const map = mapSpy.mock.results[0].value
      const focusEndNode = async () => {
        const node = container.querySelector<HTMLElement>('.route-node.end')!
        const marker = node.closest<HTMLElement>('.leaflet-marker-icon')!
        await act(async () => marker.focus())
        expect(container.querySelector('.route-node.end.selected')).not.toBeNull()
        return marker
      }

      await focusEndNode()
      await act(async () => map.fire('dragstart'))
      expect(container.querySelector('.route-node.selected')).toBeNull()
      expect(document.activeElement?.closest('.route-node-wrapper')).toBeNull()

      await focusEndNode()
      await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
      expect(container.querySelector('.route-node.selected')).toBeNull()

      await focusEndNode()
      const selectedMarker = container.querySelector<HTMLElement>('.route-node.end')!.closest<HTMLElement>('.leaflet-marker-icon')!
      let leafletMarker: L.Marker | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Marker && layer.getElement() === selectedMarker) leafletMarker = layer
      })
      expect(leafletMarker).toBeDefined()
      await act(async () => leafletMarker!.fire('click', { originalEvent: new MouseEvent('click') }))
      expect(container.querySelector('.route-node.selected')).toBeNull()

      await focusEndNode()
      await act(async () => map.fire('click', {
        latlng: L.latLng(52.5, 14.5),
        originalEvent: new MouseEvent('click', { clientX: 100, clientY: 100 }),
      }))
      expect(container.querySelector('.route-node.selected')).toBeNull()

      await focusEndNode()
      await act(async () => button(container, 'Karte verschieben, schreibgeschützt').click())
      expect(container.querySelector('.route-node.selected')).toBeNull()
      expect(document.activeElement?.closest('.route-node-wrapper')).toBeNull()
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('inserts and drags route nodes while preserving the map editing workflow', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    const saved = {
      ...initialProject,
      routes: [{
        ...initialProject.routes[0],
        nodes: [{ id: 'one', coordinate: [13, 52] }, { id: 'two', coordinate: [14, 53] }],
        geometry: [[13, 52], [14, 53]],
        routingState: 'ready',
      }],
    }
    const mapSpy = vi.spyOn(L, 'map')
    const write = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('showSaveFilePicker', vi.fn().mockResolvedValue({
      createWritable: async () => ({ write, close: async () => {} }),
    }))
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, saved)
      const map = mapSpy.mock.results[0].value
      let line: L.Polyline | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Polyline && layer.options.interactive) line = layer
      })
      expect(line).toBeDefined()
      await act(async () => line!.fire('click', {
        latlng: L.latLng(52.5, 13.5),
        originalEvent: new MouseEvent('click'),
      }))
      expect(container.querySelectorAll('.route-node')).toHaveLength(3)

      let marker: L.Marker | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Marker && layer.options.draggable && layer.getLatLng().lng === 13.5) {
          marker = layer
        }
      })
      expect(marker).toBeDefined()
      await act(async () => {
        marker!.setLatLng([52.6, 13.6])
        marker!.fire('dragend')
      })
      await headerAction(container, 'Projekt speichern')
      const project = JSON.parse(write.mock.calls[0][0])
      const coordinates = project.routes[0].nodes.map((node: { coordinate: number[] }) => node.coordinate)
      expect(coordinates[0]).toEqual([13, 52])
      expect(coordinates[1][0]).toBeCloseTo(13.6)
      expect(coordinates[1][1]).toBeCloseTo(52.6)
      expect(coordinates[2]).toEqual([14, 53])

      const undo = () => container.querySelector<HTMLButtonElement>('[aria-keyshortcuts="Control+Z"]')!
      const redo = () => container.querySelector<HTMLButtonElement>('[aria-keyshortcuts^="Control+Y"]')!
      const waypoint = (longitude: number) => {
        let target: L.Marker | undefined
        map.eachLayer((layer: L.Layer) => {
          if (layer instanceof L.Marker && layer.options.draggable &&
              Math.abs(layer.getLatLng().lng - longitude) < 1e-8) target = layer
        })
        return target
      }
      await act(async () => undo().click())
      expect(waypoint(13.5)).toBeDefined()
      expect(undo().getAttribute('aria-label')).toContain('eingefügt')
      await act(async () => { waypoint(13.5)!.fire('dragend') })
      expect(redo().getAttribute('aria-label')).toContain('verschoben')
      await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true })))
      expect(waypoint(13.6)).toBeDefined()

      const element = waypoint(13.6)!.getElement()!
      await act(async () => element.focus())
      await act(async () => element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })))
      expect(container.querySelectorAll('.route-node')).toHaveLength(2)
      expect(undo().getAttribute('aria-label')).toContain('gelöscht')
      await act(async () => undo().click())
      expect(waypoint(13.6)).toBeDefined()
      expect(undo().getAttribute('aria-label')).toContain('verschoben')
      await act(async () => redo().click())
      expect(container.querySelectorAll('.route-node')).toHaveLength(2)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('switches segment tools, inserts with the active tool and changes a node mode', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    const projectFixture = {
      ...initialProject,
      routes: [{
        ...initialProject.routes[0],
        nodes: [{ id: 'one', coordinate: [13, 52] }, { id: 'two', coordinate: [14, 53] }],
        geometry: [[13, 52], [14, 53]],
        routingState: 'ready',
      }],
    }
    const mapSpy = vi.spyOn(L, 'map')
    const write = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('showSaveFilePicker', vi.fn().mockResolvedValue({
      createWritable: async () => ({ write, close: async () => {} }),
    }))
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, projectFixture)
      const map = mapSpy.mock.results[0].value
      await act(async () => button(container, 'Gerade Linie').click())
      await act(async () => map.fire('click', {
        latlng: L.latLng(54, 15),
        originalEvent: new MouseEvent('click'),
      }))
      expect(container.querySelector('[aria-label*="eingehender Abschnitt: Gerade Linie"]')).not.toBeNull()
      await act(async () => button(container, 'Routenbearbeitung').click())
      await act(async () => map.fire('click', {
        latlng: L.latLng(55, 16),
        originalEvent: new MouseEvent('click'),
      }))
      await act(async () => button(container, 'Gerade Linie').click())
      let line: L.Polyline | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Polyline && layer.options.interactive) line = layer
      })
      await act(async () => line!.fire('click', {
        latlng: L.latLng(52.5, 13.5),
        originalEvent: new MouseEvent('click'),
      }))
      let inserted: L.Marker | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Marker && layer.getLatLng().lng === 13.5) inserted = layer
      })
      expect(inserted?.options.draggable).toBe(true)
      const insertedElement = inserted!.getElement()!
      await act(async () => insertedElement.focus())
      expect(container.querySelector('.route-node-segment-label')?.textContent).toBe('Gerade Linie')
      await act(async () => insertedElement.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'ContextMenu',
        bubbles: true,
      })))
      expect(document.activeElement?.textContent).toContain('Wegen folgen')
      await act(async () => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
      })))
      expect(document.activeElement).toBe(insertedElement)
      await act(async () => insertedElement.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'F10',
        shiftKey: true,
        bubbles: true,
      })))
      const routed = Array.from(container.querySelectorAll<HTMLButtonElement>('.context-menu button'))
        .find((item) => item.textContent?.includes('Wegen folgen'))!
      await act(async () => routed.click())
      expect(document.activeElement?.classList.contains('route-node-wrapper')).toBe(true)
      await headerAction(container, 'Projekt speichern')
      const saved = JSON.parse(write.mock.calls[0][0])
      const nodes = saved.routes[0].nodes
      expect(nodes).toHaveLength(5)
      expect(nodes[1].segmentMode).toBe('routed')
      expect(nodes[2].segmentMode).toBeUndefined()
      expect(nodes[3].segmentMode).toBe('straight')
      expect(nodes[4].segmentMode).toBeUndefined()
      let deleted: L.Marker | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Marker && layer.getLatLng().lng === 14) deleted = layer
      })
      await act(async () => deleted!.fire('contextmenu', {
        originalEvent: new MouseEvent('contextmenu', { clientX: 100, clientY: 100 }),
      }))
      const deleteButton = Array.from(container.querySelectorAll<HTMLButtonElement>('.context-menu button'))
        .find((item) => item.textContent?.includes('Routenpunkt löschen'))!
      await act(async () => deleteButton.click())
      await headerAction(container, 'Projekt speichern')
      const afterDelete = JSON.parse(write.mock.calls.at(-1)![0]).routes[0].nodes
      expect(afterDelete).toHaveLength(4)
      expect(afterDelete[2].segmentMode).toBe('straight')
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it.each(['Routenbearbeitung', 'Gerade Linie'])(
    'dismisses a node menu on a map click without adding a point with %s',
    async (tool) => {
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
      vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
      const projectFixture = {
        ...initialProject,
        routes: [{
          ...initialProject.routes[0],
          nodes: [{ id: 'one', coordinate: [13, 52] }, { id: 'two', coordinate: [14, 53] }],
          geometry: [[13, 52], [14, 53]],
          routingState: 'ready',
        }],
      }
      const mapSpy = vi.spyOn(L, 'map')
      const container = document.createElement('div')
      document.body.append(container)
      const root = createRoot(container)
      try {
        await act(async () => root.render(<App />))
        await importProjectFixture(container, projectFixture)
        const map = mapSpy.mock.results[0].value
        await act(async () => button(container, tool).click())
        let marker: L.Marker | undefined
        map.eachLayer((layer: L.Layer) => {
          if (layer instanceof L.Marker && layer.getLatLng().lng === 14) marker = layer
        })
        await act(async () => marker!.fire('contextmenu', {
          originalEvent: new MouseEvent('contextmenu', { clientX: 100, clientY: 100 }),
        }))
        expect(container.querySelector('.context-menu')).not.toBeNull()
        await act(async () => {
          map.getContainer().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 200, clientY: 200 }))
        })
        expect(container.querySelector('.context-menu')).toBeNull()
        expect(container.querySelectorAll('.route-node')).toHaveLength(2)
        await act(async () => map.fire('click', {
          latlng: L.latLng(54, 15),
          originalEvent: new MouseEvent('click'),
        }))
        expect(container.querySelectorAll('.route-node')).toHaveLength(3)
      } finally {
        await act(async () => root.unmount())
        container.remove()
      }
    },
  )

  it('dismisses the node menu without activating a route line or another marker', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('scrollTo', vi.fn())
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    const projectFixture = {
      ...initialProject,
      routes: [{
        ...initialProject.routes[0],
        nodes: [{ id: 'one', coordinate: [13, 52] }, { id: 'two', coordinate: [14, 53] }],
        geometry: [[13, 52], [14, 53]],
        routingState: 'ready',
      }],
    }
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, projectFixture)
      const map = mapSpy.mock.results[0].value
      const markerAt = (longitude: number) => {
        let marker: L.Marker | undefined
        map.eachLayer((layer: L.Layer) => {
          if (layer instanceof L.Marker && layer.getLatLng().lng === longitude) marker = layer
        })
        return marker!
      }
      const openMenu = async () => {
        await act(async () => markerAt(14).fire('contextmenu', {
          originalEvent: new MouseEvent('contextmenu', { clientX: 100, clientY: 100 }),
        }))
        expect(container.querySelector('.context-menu')).not.toBeNull()
      }
      const click = async (target: Element) => {
        await act(async () => {
          target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))
          target.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }))
          target.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }))
        })
      }
      await openMenu()
      let line: L.Polyline | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Polyline && layer.options.interactive) line = layer
      })
      await click(line!.getElement()!)
      expect(container.querySelector('.context-menu')).toBeNull()
      expect(container.querySelectorAll('.route-node')).toHaveLength(2)

      await openMenu()
      await click(markerAt(13).getElement()!)
      expect(container.querySelector('.context-menu')).toBeNull()
      expect(container.querySelector('.route-node.selected')?.closest('.route-node-wrapper'))
        .toBe(markerAt(14).getElement())

      const selected = markerAt(14).getElement()!
      await act(async () => {
        selected.focus()
        selected.dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }))
      })
      expect(container.querySelector('.context-menu')).not.toBeNull()
      await click(map.getContainer())
      expect(container.querySelector('.context-menu')).toBeNull()
      expect(document.activeElement).toBe(markerAt(14).getElement())
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('cancels a waypoint drag with Escape without changing the saved route', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('scrollTo', vi.fn())
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    const projectFixture = {
      ...initialProject,
      routes: [{
        ...initialProject.routes[0],
        nodes: [{ id: 'one', coordinate: [13, 52] }, { id: 'two', coordinate: [14, 53] }],
        geometry: [[13, 52], [14, 53]], routingState: 'ready',
      }],
    }
    const mapSpy = vi.spyOn(L, 'map')
    const write = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('showSaveFilePicker', vi.fn().mockResolvedValue({
      createWritable: async () => ({ write, close: async () => {} }),
    }))
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, projectFixture)
      const map = mapSpy.mock.results[0].value
      let marker: L.Marker | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Marker && layer.options.draggable && layer.getLatLng().lng === 13) marker = layer
      })
      const element = marker!.getElement()!
      const downBeforeMovement = new MouseEvent('mousedown', { bubbles: true, button: 0, buttons: 1, clientX: 100, clientY: 100 })
      Object.defineProperty(downBeforeMovement, 'which', { value: 1 })
      await act(async () => {
        element.dispatchEvent(downBeforeMovement)
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
        element.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, buttons: 1, clientX: 140, clientY: 140 }))
        element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 140, clientY: 140 }))
        element.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 140, clientY: 140 }))
      })
      expect(marker!.getLatLng().equals(L.latLng(52, 13))).toBe(true)
      expect(container.querySelector('.route-node.selected')).toBeNull()
      await act(async () => {
        const down = new MouseEvent('mousedown', { bubbles: true, button: 0, buttons: 1, clientX: 100, clientY: 100 })
        Object.defineProperty(down, 'which', { value: 1 })
        element.dispatchEvent(down)
        element.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, buttons: 1, clientX: 140, clientY: 140 }))
      })
      expect(marker!.getLatLng().equals(L.latLng(52, 13))).toBe(false)
      await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
      expect(marker!.getLatLng().equals(L.latLng(52, 13))).toBe(true)
      expect(marker!.dragging?.enabled()).toBe(true)
      await act(async () => {
        element.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, buttons: 1, clientX: 160, clientY: 160 }))
        document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 160, clientY: 160 }))
        element.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 160, clientY: 160 }))
      })
      expect(marker!.getLatLng().equals(L.latLng(52, 13))).toBe(true)
      await headerAction(container, 'Projekt speichern')
      const project = JSON.parse(write.mock.calls[0][0])
      expect(project.routes[0].nodes.map((node: { coordinate: number[] }) => node.coordinate)).toEqual([[13, 52], [14, 53]])
      expect(project.routes[0].geometry).toEqual([[13, 52], [14, 53]])
      const down = new MouseEvent('mousedown', { bubbles: true, button: 0, buttons: 1, clientX: 100, clientY: 100 })
      Object.defineProperty(down, 'which', { value: 1 })
      await act(async () => {
        element.dispatchEvent(down)
        element.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, buttons: 1, clientX: 150, clientY: 150 }))
        element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 150, clientY: 150 }))
      })
      await headerAction(container, 'Projekt speichern')
      expect(JSON.parse(write.mock.calls[1][0]).routes[0].nodes[0].coordinate).not.toEqual([13, 52])
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('cancels a route-line drag with Escape and suppresses its release click', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    const projectFixture = {
      ...initialProject,
      routes: [{
        ...initialProject.routes[0],
        nodes: [{ id: 'one', coordinate: [13, 52] }, { id: 'two', coordinate: [14, 53] }],
        geometry: [[13, 52], [14, 53]], routingState: 'ready',
      }],
    }
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, projectFixture)
      const map = mapSpy.mock.results[0].value
      let line: L.Polyline | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Polyline && layer.options.interactive) line = layer
      })
      for (const moved of [false, true]) {
        await act(async () => {
          line!.fire('mousedown', {
            latlng: L.latLng(52.5, 13.5),
            originalEvent: new MouseEvent('mousedown', { button: 0, clientX: 100, clientY: 100 }),
          })
          if (moved) document.dispatchEvent(new MouseEvent('mousemove', { clientX: 130, clientY: 130 }))
        })
        expect(map.dragging.enabled()).toBe(false)
        await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
        expect(map.dragging.enabled()).toBe(true)
        const guides: L.Polyline[] = []
        map.eachLayer((layer: L.Layer) => {
          if (layer instanceof L.Polyline && layer.options.dashArray === '4 6') guides.push(layer)
        })
        expect(guides).toHaveLength(0)
        await act(async () => {
          document.dispatchEvent(new MouseEvent('mousemove', { clientX: 150, clientY: 150 }))
          document.dispatchEvent(new MouseEvent('mouseup', { clientX: 150, clientY: 150 }))
          line!.fire('click', { latlng: L.latLng(52.5, 13.5), originalEvent: new MouseEvent('click') })
        })
        expect(container.querySelectorAll('.route-node')).toHaveLength(2)
      }
      await act(async () => line!.fire('click', { latlng: L.latLng(52.5, 13.5), originalEvent: new MouseEvent('click') }))
      expect(container.querySelectorAll('.route-node')).toHaveLength(3)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('keeps the dragged segment when another route finishes routing and records one undo step', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const requests: Array<(response: Response) => void> = []
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { requests.push(resolve) })))
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const projectFixture = {
      ...initialProject,
      mapOverlayIds: ['waymarked-hiking'],
      routes: [{
        ...initialProject.routes[0],
        nodes: [
          { id: 'one', coordinate: [0, 0] },
          { id: 'two', coordinate: [1, 0] },
          { id: 'three', coordinate: [2, 0] },
          { id: 'four', coordinate: [3, 0] },
        ],
        geometry: [[0, 0], [2.5, 2], [1, 0], [2, 0], [3, 0]],
        routingState: 'ready',
      }, {
        ...initialProject.routes[0],
        id: 'other',
        nodes: [{ id: 'other-start', coordinate: [10, 50] }, { id: 'other-end', coordinate: [11, 51] }],
        routingState: 'idle',
      }],
    }
    const mapSpy = vi.spyOn(L, 'map')
    const write = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('showSaveFilePicker', vi.fn().mockResolvedValue({
      createWritable: async () => ({ write, close: async () => {} }),
    }))
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, projectFixture)
      expect(requests).toHaveLength(1)
      const undo = () => container.querySelector<HTMLButtonElement>('[aria-keyshortcuts="Control+Z"]')!
      const redo = () => container.querySelector<HTMLButtonElement>('[aria-keyshortcuts^="Control+Y"]')!
      expect(undo().disabled).toBe(true)
      const map = mapSpy.mock.results[0].value
      vi.spyOn(map.getContainer(), 'getBoundingClientRect').mockReturnValue({
        left: 0, top: 0, right: 500, bottom: 500, width: 500, height: 500, x: 0, y: 0,
        toJSON: () => ({}),
      })
      vi.spyOn(map, 'containerPointToLatLng').mockImplementation((point: L.Point) =>
        L.latLng(0, point.x / 100),
      )
      let line: L.Polyline | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Polyline && layer.options.interactive) line = layer
      })
      await act(async () => line!.fire('mousedown', {
        latlng: L.latLng(1, 1.25),
        originalEvent: new MouseEvent('mousedown', { clientX: 125, clientY: 100 }),
      }))
      expect(map.dragging.enabled()).toBe(false)
      const image = document.createElement('img')
      map.getPane('routeOverlays')!.append(image)
      const dragStart = new Event('dragstart', { bubbles: true, cancelable: true })
      image.dispatchEvent(dragStart)
      expect(dragStart.defaultPrevented).toBe(true)

      await act(async () => document.dispatchEvent(new MouseEvent('mousemove', { clientX: 280, clientY: 100 })))
      const guides: L.Polyline[] = []
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Polyline && layer.options.dashArray === '4 6') guides.push(layer)
      })
      expect(guides).toHaveLength(2)
      expect(guides.map((guide) => (guide.getLatLngs() as L.LatLng[])[1].lng)).toEqual([0, 1])

      await act(async () => requests[0](Response.json(brouterFixture([[10, 50], [10.5, 50.3], [11, 51]]))))
      expect(guides.every((guide) => map.hasLayer(guide))).toBe(true)
      await act(async () => document.dispatchEvent(new MouseEvent('mouseup', { clientX: 280, clientY: 100 })))
      expect(container.querySelectorAll('.route-node')).toHaveLength(7)
      expect(map.dragging.enabled()).toBe(true)
      const afterDrag = new Event('dragstart', { bubbles: true, cancelable: true })
      image.dispatchEvent(afterDrag)
      expect(afterDrag.defaultPrevented).toBe(false)
      await act(async () => map.fire('click', {
        latlng: L.latLng(0, 2.8),
        originalEvent: new MouseEvent('click'),
      }))
      expect(container.querySelectorAll('.route-node')).toHaveLength(7)
      expect(guides.every((guide) => !map.hasLayer(guide))).toBe(true)
      await headerAction(container, 'Projekt speichern')
      const project = JSON.parse(write.mock.calls[0][0])
      expect(project.routes[1].geometry).toContainEqual([10.5, 50.3])
      const coordinates = project.routes[0].nodes.map((node: { coordinate: number[] }) => node.coordinate)
      expect(coordinates[1][0]).toBeCloseTo(2.8)
      expect(coordinates[1][1]).toBe(0)
      expect([coordinates[0], ...coordinates.slice(2)]).toEqual([[0, 0], [1, 0], [2, 0], [3, 0]])
      await act(async () => undo().click())
      expect(container.querySelectorAll('.route-node')).toHaveLength(6)
      expect(undo().disabled).toBe(true)
      await act(async () => redo().click())
      expect(container.querySelectorAll('.route-node')).toHaveLength(7)
      await headerAction(container, 'Projekt speichern')
      expect(JSON.parse(write.mock.calls.at(-1)![0]).routes.map((route: { nodes: unknown }) => route.nodes))
        .toEqual(project.routes.map((route: { nodes: unknown }) => route.nodes))
      await act(async () => {
        map.getContainer().dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
        map.fire('click', {
          latlng: L.latLng(0, 4),
          originalEvent: new MouseEvent('click'),
        })
      })
      expect(container.querySelectorAll('.route-node')).toHaveLength(8)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it.each(['edited route geometry', 'removed neighbor', 'replaced project'])(
    'validates the dragged insertion target after %s changes',
    async (change) => {
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
      const requests: Array<(response: Response) => void> = []
      vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { requests.push(resolve) })))
      const updatesGeometry = change === 'edited route geometry'
      const projectFixture = {
        ...initialProject,
        routes: [{
          ...initialProject.routes[0],
          nodes: [{ id: 'one', coordinate: [13, 52] }, { id: 'two', coordinate: [14, 53] }],
          geometry: [[13, 52], [14, 53]],
          routingState: updatesGeometry ? 'idle' : 'ready',
        }],
      }
      const mapSpy = vi.spyOn(L, 'map')
      const container = document.createElement('div')
      document.body.append(container)
      const root = createRoot(container)
      try {
        await act(async () => root.render(<App />))
        await importProjectFixture(container, projectFixture)
        const map: L.Map = mapSpy.mock.results[0].value
        vi.spyOn(map.getContainer(), 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 500, 500))
        vi.spyOn(map, 'containerPointToLatLng').mockReturnValue(L.latLng(52.4, 13.6))
        let line: L.Polyline | undefined
        let neighbor: L.Marker | undefined
        map.eachLayer((layer) => {
          if (layer instanceof L.Polyline && layer.options.interactive) line = layer
          if (layer instanceof L.Marker && layer.options.draggable && layer.getLatLng().lng === 14) neighbor = layer
        })
        await act(async () => {
          line!.fire('mousedown', {
            latlng: L.latLng(52.5, 13.5),
            originalEvent: new MouseEvent('mousedown', { clientX: 100, clientY: 100 }),
          })
          document.dispatchEvent(new MouseEvent('mousemove', { clientX: 120, clientY: 100 }))
        })
        expect(map.dragging.enabled()).toBe(false)

        if (updatesGeometry) {
          expect(requests).toHaveLength(1)
          await act(async () => requests[0](Response.json(brouterFixture([[13, 52], [13.8, 52.3], [14, 53]]))))
          expect(map.hasLayer(line!)).toBe(false)
          expect(map.dragging.enabled()).toBe(false)
        } else if (change === 'removed neighbor') {
          await act(async () => neighbor!.fire('contextmenu', {
            originalEvent: new MouseEvent('contextmenu', { clientX: 100, clientY: 100 }),
          }))
          const deleteButton = Array.from(container.querySelectorAll<HTMLButtonElement>('.context-menu button'))
            .find((item) => item.textContent?.includes('Routenpunkt löschen'))!
          await act(async () => deleteButton.click())
        } else {
          await importProjectFixture(container, { ...projectFixture, name: 'Anderes Projekt' })
        }

        await act(async () => {
          document.dispatchEvent(new MouseEvent('mouseup', { clientX: 120, clientY: 100 }))
          map.fire('click', { latlng: L.latLng(52.4, 13.6), originalEvent: new MouseEvent('click') })
        })
        expect(map.dragging.enabled()).toBe(true)
        expect(container.querySelectorAll('.route-node')).toHaveLength(
          updatesGeometry ? 3 : change === 'removed neighbor' ? 1 : 2,
        )
        const undo = container.querySelector<HTMLButtonElement>('[aria-keyshortcuts="Control+Z"]')!
        if (change === 'replaced project') {
          expect(undo.disabled).toBe(true)
        } else {
          await act(async () => undo.click())
          expect(container.querySelectorAll('.route-node')).toHaveLength(2)
          expect(undo.disabled).toBe(true)
        }
      } finally {
        await act(async () => root.unmount())
        container.remove()
      }
    },
  )

  it('handles a route-line DOM click once without also appending a map waypoint', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const projectFixture = {
      ...initialProject,
      mapOverlayIds: ['waymarked-hiking'],
      routes: [{
        ...initialProject.routes[0],
        nodes: [{ id: 'one', coordinate: [13, 52] }, { id: 'two', coordinate: [14, 53] }],
        geometry: [[13, 52], [14, 53]],
        routingState: 'ready',
      }],
    }
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, projectFixture)
      const map = mapSpy.mock.results[0].value
      let line: L.Polyline | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Polyline && layer.options.interactive) line = layer
      })
      const path = line!.getElement()
      expect(path).toBeDefined()
      await act(async () => {
        path!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))
        path!.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }))
        path!.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }))
      })
      expect(container.querySelectorAll('.route-node')).toHaveLength(3)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('restores map dragging when a line drag is interrupted by opening the editor', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const projectFixture = {
      ...initialProject,
      routes: [{
        ...initialProject.routes[0],
        nodes: [{ id: 'one', coordinate: [13, 52] }, { id: 'two', coordinate: [14, 53] }],
        geometry: [[13, 52], [14, 53]],
        routingState: 'ready',
      }],
    }
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, projectFixture)
      const map = mapSpy.mock.results[0].value
      let line: L.Polyline | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Polyline && layer.options.interactive) line = layer
      })
      expect(map.dragging.enabled()).toBe(true)
      await act(async () => line!.fire('mousedown', {
        latlng: L.latLng(52.5, 13.5),
        originalEvent: new MouseEvent('mousedown', { clientX: 100, clientY: 100 }),
      }))
      expect(map.dragging.enabled()).toBe(false)
      const image = document.createElement('img')
      map.getPane('routeOverlays')!.append(image)
      await act(async () => document.dispatchEvent(new MouseEvent('mousemove', { clientX: 120, clientY: 120 })))
      const duringDrag = new Event('dragstart', { bubbles: true, cancelable: true })
      image.dispatchEvent(duringDrag)
      expect(duringDrag.defaultPrevented).toBe(true)
      await act(async () => button(container, `Aktionen für ${initialProject.routes[0].name}`).click())
      const properties = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
        .find((item) => item.textContent?.includes('Eigenschaften'))!
      await act(async () => properties.click())
      expect(map.dragging.enabled()).toBe(true)
      const afterCancel = new Event('dragstart', { bubbles: true, cancelable: true })
      image.dispatchEvent(afterCancel)
      expect(afterCancel.defaultPrevented).toBe(false)
      await act(async () => document.dispatchEvent(new MouseEvent('mouseup', { clientX: 120, clientY: 120 })))
      expect(container.querySelectorAll('.route-node')).toHaveLength(2)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('cancels a line drag on window blur and cleans up an active drag on unmount', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const projectFixture = {
      ...initialProject,
      routes: [{
        ...initialProject.routes[0],
        nodes: [{ id: 'one', coordinate: [13, 52] }, { id: 'two', coordinate: [14, 53] }],
        geometry: [[13, 52], [14, 53]],
        routingState: 'ready',
      }],
    }
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    let unmounted = false
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, projectFixture)
      const map = mapSpy.mock.results[0].value
      let line: L.Polyline | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Polyline && layer.options.interactive) line = layer
      })
      const startDrag = () => line!.fire('mousedown', {
        latlng: L.latLng(52.5, 13.5),
        originalEvent: new MouseEvent('mousedown', { clientX: 100, clientY: 100 }),
      })
      await act(async () => {
        startDrag()
        document.dispatchEvent(new MouseEvent('mousemove', { clientX: 120, clientY: 120 }))
        window.dispatchEvent(new Event('blur'))
      })
      expect(map.dragging.enabled()).toBe(true)
      await act(async () => {
        document.dispatchEvent(new MouseEvent('mouseup', { clientX: 120, clientY: 120 }))
        map.fire('click', { latlng: L.latLng(52.5, 13.5), originalEvent: new MouseEvent('click') })
      })
      expect(container.querySelectorAll('.route-node')).toHaveLength(2)
      await act(async () => {
        startDrag()
        document.dispatchEvent(new MouseEvent('mousemove', { clientX: 120, clientY: 120 }))
        root.unmount()
      })
      unmounted = true
      expect(map.dragging.enabled()).toBe(false)
      const dragStart = new Event('dragstart', { cancelable: true })
      window.dispatchEvent(dragStart)
      expect(dragStart.defaultPrevented).toBe(false)
    } finally {
      if (!unmounted) await act(async () => root.unmount())
      container.remove()
    }
  })

  it('does not insert a waypoint when a drag ends outside the map', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const projectFixture = {
      ...initialProject,
      routes: [{
        ...initialProject.routes[0],
        nodes: [{ id: 'one', coordinate: [13, 52] }, { id: 'two', coordinate: [14, 53] }],
        geometry: [[13, 52], [14, 53]],
        routingState: 'ready',
      }],
    }
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, projectFixture)
      const map = mapSpy.mock.results[0].value
      vi.spyOn(map.getContainer(), 'getBoundingClientRect').mockReturnValue({
        left: 0, top: 0, right: 200, bottom: 200, width: 200, height: 200, x: 0, y: 0,
        toJSON: () => ({}),
      })
      let line: L.Polyline | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.Polyline && layer.options.interactive) line = layer
      })
      await act(async () => line!.fire('mousedown', {
        latlng: L.latLng(52.5, 13.5),
        originalEvent: new MouseEvent('mousedown', { button: 2, clientX: 100, clientY: 100 }),
      }))
      expect(map.dragging.enabled()).toBe(true)
      await act(async () => {
        line!.fire('mousedown', {
          latlng: L.latLng(52.5, 13.5),
          originalEvent: new MouseEvent('mousedown', { clientX: 100, clientY: 100 }),
        })
        document.dispatchEvent(new MouseEvent('mousemove', { clientX: 210, clientY: 100 }))
        document.dispatchEvent(new MouseEvent('mouseup', { clientX: 210, clientY: 100 }))
      })
      expect(map.dragging.enabled()).toBe(true)
      expect(container.querySelectorAll('.route-node')).toHaveLength(2)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('imports a GPX route and waypoints as read-only through the route dialog', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const mapSpy = vi.spyOn(L, 'map')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await act(async () => button(container, 'Neue Route erstellen oder GPX importieren').click())
      const radio = document.querySelector<HTMLInputElement>('input[name="route-creation-mode"][value="gpx"]')!
      await act(async () => radio.click())
      const confirm = Array.from(document.querySelectorAll<HTMLButtonElement>('.route-creation-dialog button'))
        .find((item) => item.textContent?.includes('Weiter'))!
      await act(async () => confirm.click())
      const input = container.querySelector<HTMLInputElement>('input[accept=".gpx,application/gpx+xml"]')!
      const xml = '<gpx><wpt lat="52" lon="13"><name>Gipfel</name></wpt><trk><name>Testtour</name><trkseg><trkpt lat="52" lon="13"/><trkpt lat="53" lon="14"/></trkseg></trk></gpx>'
      Object.defineProperty(input, 'files', { configurable: true, value: [{ text: async () => xml }] })
      await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
      expect(container.textContent).toContain('Testtour')
      expect(container.textContent).toContain('GPX schreibgeschützt importiert.')
      expect(container.textContent).toContain('Schreibgeschützt')
      expect(container.querySelectorAll('.point-marker')).toHaveLength(1)
      expect(container.querySelectorAll('.route-node')).toHaveLength(0)
      await act(async () => mapSpy.mock.results[0].value.fire('click', {
        latlng: L.latLng(52.5, 13.5),
        originalEvent: new MouseEvent('click'),
      }))
      expect(container.textContent).toContain('Diese Route ist schreibgeschützt.')
      expect(container.querySelectorAll('.route-node')).toHaveLength(0)
      await act(async () => button(container, 'Aktionen für Testtour').click())
      expect(document.querySelector('[role="menu"]')?.textContent).toContain('GPX exportieren')
      const properties = document.querySelector<HTMLButtonElement>('[role="menuitem"]')!
      await act(async () => properties.click())
      expect(document.querySelector<HTMLInputElement>('[aria-label="Routenname"]')?.disabled).toBe(true)
      expect(document.querySelector<HTMLTextAreaElement>('[aria-label="Routenbeschreibung"]')?.disabled).toBe(true)
      const readOnlyRoute = document.querySelector<HTMLElement>('[role="dialog"]')!
      expect(readOnlyRoute.querySelector('.lock-badge')?.textContent).toContain('Schreibgeschützt')
      expect(document.activeElement).toBe(readOnlyRoute)
      await act(async () => readOnlyRoute.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true })))
      expect(document.activeElement).toBe(button(document, 'Routeneigenschaften übernehmen'))
      await act(async () => button(document, 'Routeneigenschaften verwerfen und schließen').click())
      await act(async () => container.querySelector<HTMLElement>('.point-marker')!.click())
      expect(document.querySelector('.poi-editor .lock-badge')?.textContent).toContain('Schreibgeschützt')
      expect(document.querySelector<HTMLInputElement>('[aria-label="POI-Titel"]')?.disabled).toBe(true)
      expect(document.activeElement).toBe(button(document, 'POI-Ansicht schließen'))
      expect(document.querySelector('[aria-label="POI löschen"]')).toBeNull()
      expect(document.querySelector('[aria-label="POI-Eigenschaften übernehmen"]')).toBeNull()
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('saves route and POI edits and discards cancelled drafts', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const mapSpy = vi.spyOn(L, 'map')
    const write = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('showSaveFilePicker', vi.fn().mockResolvedValue({
      createWritable: async () => ({ write, close: async () => {} }),
    }))
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const openProperties = async (name: string) => {
        await act(async () => button(container, `Aktionen für ${name}`).click())
        await act(async () => document.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click())
      }

      await openProperties(initialProject.routes[0].name)
      const routeName = document.querySelector<HTMLInputElement>('[aria-label="Routenname"]')!
      expect(document.activeElement).toBe(routeName)
      await act(async () => routeName.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true })))
      expect(document.activeElement).toBe(button(document, 'Routeneigenschaften übernehmen'))
      await act(async () => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })))
      expect(document.activeElement).toBe(routeName)
      await changeText(routeName, 'Neue Tour')
      await changeText(document.querySelector<HTMLTextAreaElement>('[aria-label="Routenbeschreibung"]')!, 'Am See')
      await act(async () => button(document, 'Routeneigenschaften übernehmen').click())
      expect(container.textContent).toContain('Neue Tour')
      await act(async () => button(container, 'Rückgängig: Eigenschaften von „Neue Tour“ geändert').click())
      expect(container.querySelector('.route-card-title')?.textContent).toBe(initialProject.routes[0].name)
      await act(async () => button(container, 'Wiederholen: Eigenschaften von „Neue Tour“ geändert').click())
      await openProperties('Neue Tour')
      expect(document.querySelector<HTMLTextAreaElement>('[aria-label="Routenbeschreibung"]')?.value).toBe('Am See')
      await changeText(document.querySelector<HTMLInputElement>('[aria-label="Routenname"]')!, 'Verworfene Tour')
      await act(async () => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
      expect(document.querySelector('[aria-label="Routenname"]')).toBeNull()
      expect(container.textContent).toContain('Neue Tour')
      expect(container.textContent).not.toContain('Verworfene Tour')

      await act(async () => button(container, 'Punkt oder POI setzen').click())
      await act(async () => mapSpy.mock.results[0].value.fire('click', {
        latlng: L.latLng(52, 13),
        originalEvent: new MouseEvent('click', { clientX: 100, clientY: 100 }),
      }))
      await changeText(document.querySelector<HTMLInputElement>('[aria-label="POI-Titel"]')!, 'Hütte')
      await act(async () => button(document, 'POI-Eigenschaften übernehmen').click())
      expect(container.querySelector('.point-marker-label')?.textContent).toBe('Hütte')
      await act(async () => container.querySelector<HTMLElement>('.point-marker')!.click())
      expect(Array.from(document.querySelectorAll('.poi-editor .route-editor-actions button'))
        .map((item) => item.textContent?.trim())).toEqual(['Löschen', 'Abbrechen', 'Übernehmen'])
      await changeText(document.querySelector<HTMLInputElement>('[aria-label="POI-Titel"]')!, 'Rastplatz')
      await changeText(document.querySelector<HTMLTextAreaElement>('[aria-label="POI-Beschreibung"]')!, 'Am Wasser')
      await act(async () => button(document, 'POI-Eigenschaften übernehmen').click())
      expect(container.querySelector('.point-marker-label')?.textContent).toBe('Rastplatz')
      expect(container.textContent).toContain('POI aktualisiert.')
      await act(async () => container.querySelector<HTMLElement>('.point-marker')!.click())
      await changeText(document.querySelector<HTMLInputElement>('[aria-label="POI-Titel"]')!, 'Verworfen')
      const iconPicker = document.querySelector<HTMLButtonElement>('.poi-icon-picker-toggle')!
      await act(async () => iconPicker.click())
      expect(iconPicker.getAttribute('aria-expanded')).toBe('true')
      const iconOption = document.querySelector<HTMLButtonElement>('.poi-icon-option')!
      expect(iconOption.getAttribute('aria-label')).toBe('Trinkwasser')
      expect(iconOption.getAttribute('title')).toBe('Trinkwasser')
      expect(iconOption.getAttribute('aria-pressed')).toBe('false')
      expect(button(document, 'Markierung').getAttribute('aria-pressed')).toBe('true')
      await act(async () => iconOption.click())
      expect(document.activeElement).toBe(iconPicker)
      await act(async () => iconPicker.click())
      expect(button(document, 'Trinkwasser').getAttribute('aria-pressed')).toBe('true')
      expect(button(document, 'Markierung').getAttribute('aria-pressed')).toBe('false')
      const selectedIconOption = button(document, 'Trinkwasser')
      await act(async () => selectedIconOption.focus())
      await act(async () => selectedIconOption.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
      expect(iconPicker.getAttribute('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(iconPicker)
      expect(document.querySelector('[aria-label="POI-Titel"]')).not.toBeNull()
      await act(async () => iconPicker.click())
      await act(async () => document.querySelectorAll<HTMLButtonElement>('.poi-icon-option').item(0).focus())
      const pointTitle = document.querySelector<HTMLInputElement>('[aria-label="POI-Titel"]')!
      await act(async () => pointTitle.focus())
      expect(iconPicker.getAttribute('aria-expanded')).toBe('false')
      expect(document.querySelector('.poi-icon-picker-options')).toBeNull()
      expect(document.activeElement).toBe(pointTitle)
      await act(async () => document.querySelector<HTMLInputElement>('[aria-label="POI-Titel"]')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
      expect(container.querySelector('.point-marker-label')?.textContent).toBe('Rastplatz')

      await headerAction(container, 'Projekt speichern')
      const saved = JSON.parse(write.mock.calls[0][0])
      expect(saved.routes[0]).toMatchObject({ name: 'Neue Tour', description: 'Am See' })
      expect(saved.points).toHaveLength(1)
      expect(saved.points[0]).toMatchObject({ name: 'Rastplatz', description: 'Am Wasser', coordinate: [13, 52] })
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('handles Escape and focus in the creation dialog and route menu', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const open = button(container, 'Neue Route erstellen oder GPX importieren')
      await act(async () => open.focus())
      await act(async () => open.click())
      const radio = document.querySelector<HTMLInputElement>('input[name="route-creation-mode"][value="new"]')!
      expect(document.activeElement).toBe(radio)
      await act(async () => radio.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true })))
      expect(document.activeElement?.textContent).toBe('Weiter')
      await act(async () => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })))
      expect(document.activeElement).toBe(radio)
      await act(async () => document.querySelector<HTMLElement>('.route-editor-backdrop')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
      expect(document.querySelector('.route-creation-dialog')).not.toBeNull()
      await act(async () => radio.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
      expect(document.querySelector('.route-creation-dialog')).toBeNull()
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
      expect(document.activeElement).toBe(open)
      expect(container.querySelectorAll('.route-card')).toHaveLength(1)

      const trigger = button(container, `Aktionen für ${initialProject.routes[0].name}`)
      await act(async () => trigger.click())
      const firstAction = document.querySelector<HTMLButtonElement>('[role="menuitem"]')!
      expect(document.activeElement).toBe(firstAction)
      const menuItems = () => Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
      await act(async () => firstAction.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })))
      expect(document.activeElement).toBe(menuItems()[1])
      await act(async () => menuItems()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true })))
      expect(document.activeElement).toBe(firstAction)
      await act(async () => firstAction.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true })))
      expect(document.activeElement).toBe(menuItems().at(-1))
      await act(async () => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true })))
      expect(document.activeElement).toBe(firstAction)
      await act(async () => firstAction.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
      expect(document.querySelector('[role="menu"]')).toBeNull()
      expect(document.activeElement).toBe(trigger)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('collapses the route sidebar while keeping route selection and actions available', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const workspace = container.querySelector<HTMLElement>('.workspace')!
      expect(workspace.classList.contains('sidebar-collapsed')).toBe(false)
      const createRoute = button(container, 'Neue Route erstellen oder GPX importieren')
      expect(createRoute.closest('.route-list-section')?.querySelector('h2')?.textContent).toBe('Routen')
      expect(createRoute.querySelector('svg')).not.toBeNull()
      const sidebarToggle = button(container, 'Seitenleiste verkleinern')
      expect(sidebarToggle.querySelector('svg')).not.toBeNull()
      expect(sidebarToggle.parentElement?.textContent).toBe('Projekt')
      expect(
        container.querySelector('.sidebar-heading [aria-label="Neue Route erstellen oder GPX importieren"]'),
      ).toBeNull()

      const routeName = initialProject.routes[0].name
      await act(async () => {
        sidebarToggle.focus()
        sidebarToggle.click()
      })
      expect(workspace.classList.contains('sidebar-collapsed')).toBe(true)
      expect(button(container, 'Seitenleiste vergrößern')).toBe(sidebarToggle)
      expect(sidebarToggle.getAttribute('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(sidebarToggle)

      const routeActions = button(container, `Aktionen für ${routeName}`)
      await act(async () => routeActions.click())
      expect(document.querySelector('[role="menu"]')).not.toBeNull()
      const menuItems = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'))
        .map((item) => item.textContent?.trim())
      expect(menuItems).toContain('Eigenschaften')
      expect(menuItems.slice(-2)).toEqual(['Route kopieren', 'Route entfernen'])
      expect(menuItems).toContain('Als Bild exportieren…')
      expect(menuItems).toContain('GPX exportieren')
      expect(workspace.classList.contains('sidebar-collapsed')).toBe(true)

      const properties = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
        .find((item) => item.textContent?.trim() === 'Eigenschaften')!
      await act(async () => properties.click())
      expect(document.querySelector('.route-editor')).not.toBeNull()
      expect(workspace.classList.contains('sidebar-collapsed')).toBe(true)
      const cancel = Array.from(document.querySelectorAll<HTMLButtonElement>('.route-editor button'))
        .find((item) => item.textContent?.trim() === 'Abbrechen')!
      await act(async () => cancel.click())

      await act(async () => routeActions.click())
      const copy = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
        .find((item) => item.textContent?.trim() === 'Route kopieren')!
      await act(async () => copy.click())
      const copyName = `${routeName} (2)`
      const routeButton = Array.from(container.querySelectorAll<HTMLButtonElement>('.route-card-main'))
        .find((item) => item.textContent?.includes(copyName))!
      expect(container.querySelector('.route-card.selected')?.textContent).toContain(copyName)
      expect(routeButton.getAttribute('aria-current')).toBe('true')

      await act(async () => routeButton.focus())
      expect(document.querySelector('[role="tooltip"]')?.textContent).toContain(copyName)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('traps focus in the About dialog and restores it after Escape', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const trigger = button(container, 'Hauptmenü')
      await headerAction(container, 'Info')
      const dialog = document.querySelector<HTMLElement>('.about-dialog')!
      expect(document.activeElement).toBe(dialog)
      await vi.waitFor(() =>
        expect(dialog.querySelector('input[type="search"]')).not.toBeNull(),
      )
      const focusable = dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input, select, summary, [tabindex="0"]',
      )
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      first.focus()
      await act(async () => first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })))
      expect(document.activeElement).toBe(last)
      await act(async () => last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })))
      expect(document.activeElement).toBe(first)
      await act(async () => first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
      expect(document.querySelector('.about-dialog')).toBeNull()
      await act(async () => new Promise((resolve) => setTimeout(resolve, 0)))
      expect(document.activeElement).toBe(trigger)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  }, 30_000)

  it('opens the cache dialog from the header and restores focus after Escape', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.spyOn(tileCache, 'stats').mockResolvedValue({
      bytes: 100, count: 1, stale: 0,
      layers: { osm: { bytes: 100, count: 1, stale: 0, zooms: [7], tiles: [] } },
    })
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const trigger = button(container, 'Hauptmenü')
      await headerAction(container, 'Cache verwalten')
      const dialog = document.querySelector<HTMLElement>('[role="dialog"][aria-labelledby="cache-title"]')!
      expect(document.activeElement).toBe(dialog)
      expect(container.querySelector('.app-shell')?.hasAttribute('inert')).toBe(true)
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 150)) })
      expect(dialog.textContent).toContain('OpenStreetMap')
      expect(dialog.textContent).toContain('Gesamten Kachelcache löschen')
      const controls = dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])')
      controls[0].focus()
      await act(async () => controls[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })))
      expect(document.activeElement).toBe(controls[controls.length - 1])
      await act(async () => controls[controls.length - 1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })))
      expect(document.activeElement).toBe(controls[0])
      await act(async () => dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
      expect(document.querySelector('[aria-labelledby="cache-title"]')).toBeNull()
      await act(async () => new Promise((resolve) => setTimeout(resolve, 0)))
      expect(document.activeElement).toBe(trigger)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('exports the editable route and saves the project through the file picker', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const write = vi.fn().mockResolvedValue(undefined)
    const close = vi.fn().mockResolvedValue(undefined)
    const picker = vi.fn().mockResolvedValue({ createWritable: async () => ({ write, close }) })
    vi.stubGlobal('showSaveFilePicker', picker)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await act(async () => button(container, `Aktionen für ${initialProject.routes[0].name}`).click())
      const exportButton = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
        .find((item) => item.textContent?.includes('GPX exportieren'))!
      await act(async () => exportButton.click())
      expect(write.mock.calls[0][0]).toContain('<gpx')
      expect(write.mock.calls[0][0]).toContain(initialProject.routes[0].name)
      await headerAction(container, 'Projekt speichern')
      expect(JSON.parse(write.mock.calls[1][0])).toEqual(initialProject)
      expect(picker).toHaveBeenCalledTimes(2)
      expect(close).toHaveBeenCalledTimes(2)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('exports imported tours directly and retries a split GPX export without repeating completed files', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const imported = parseGpx(`<gpx xmlns="http://www.topografix.com/GPX/1/1">
      <wpt lat="52" lon="13"><name>Quelle</name></wpt>
      <trk><name>Original</name><trkseg><trkpt lat="52.123456789" lon="13"/></trkseg></trk>
    </gpx>`)!
    const legacy = { ...imported.routes[0], id: 'legacy', name: 'Altimport', originalGpxTrack: undefined }
    const write = vi.fn().mockResolvedValue(undefined)
    const handle = { createWritable: async () => ({ write, close: async () => {} }) }
    const picker = vi.fn().mockResolvedValue(handle)
    vi.stubGlobal('showSaveFilePicker', picker)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const dialog = () => document.querySelector<HTMLElement>('.gpx-export-dialog')!
    const routeExport = async (name: string) => {
      await act(async () => button(container, `Aktionen für ${name}`).click())
      const item = Array.from(document.querySelectorAll<HTMLButtonElement>('.route-menu-item'))
        .find((entry) => entry.textContent?.trim() === 'GPX exportieren')!
      await act(async () => item.click())
    }
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, {
        ...initialProject, activeRouteId: legacy.id, routes: [...imported.routes, legacy],
        points: [...imported.waypoints, { ...imported.waypoints[0], id: 'loose', name: 'Frei', routeIds: [] }],
      })
      await routeExport('Original')
      expect(write.mock.calls[0][0]).toContain('52.123456789')
      expect(write.mock.calls[0][0]).toContain('Quelle')
      expect(write.mock.calls[0][0]).not.toContain('Frei')
      await routeExport('Altimport')
      expect(dialog().textContent).toContain('Kein 1:1-Export für „Altimport“')
      expect(picker).toHaveBeenCalledTimes(1)
      await act(async () => dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))

      await headerAction(container, 'GPX Export')
      expect(Array.from(dialog().querySelectorAll<HTMLInputElement>('input[type="checkbox"]'), ({ checked }) => checked))
        .toEqual([true, true, false])
      const legacyOption = Array.from(dialog().querySelectorAll('label')).find((item) => item.textContent === 'Altimport')!
      await act(async () => legacyOption.querySelector('input')!.click())
      expect(dialog().textContent).not.toContain('Kein 1:1-Export')
      await act(async () => dialog().querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click())
      await act(async () => dialog().querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[2].click())
      await act(async () => dialog().querySelector<HTMLButtonElement>('[type="submit"]')!.click())
      expect(dialog().textContent).toContain('Datei 2 von 2: _unassigned-poi.gpx')
      expect(picker).toHaveBeenCalledTimes(2)
      picker.mockRejectedValueOnce(new DOMException('Aborted', 'AbortError'))
      await act(async () => dialog().querySelector<HTMLButtonElement>('[type="submit"]')!.click())
      expect(dialog().textContent).toContain('Dateiauswahl abgebrochen')
      picker.mockRejectedValueOnce(new Error('write failed'))
      await act(async () => dialog().querySelector<HTMLButtonElement>('[type="submit"]')!.click())
      expect(dialog().querySelector('[role="alert"]')?.textContent).toContain('konnte nicht gespeichert werden')
      await act(async () => dialog().querySelector<HTMLButtonElement>('[type="submit"]')!.click())
      expect(dialog()).toBeNull()
      expect(write.mock.calls).toHaveLength(3)
      expect(write.mock.calls[2][0]).toContain('<name>Frei</name>')
      expect(write.mock.calls[2][0]).not.toContain('<trk>')
      expect(container.textContent).toContain('2 GPX-Dateien gespeichert')
      expect(button(container, 'Rückgängig').disabled).toBe(true)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('restores a map layer, switches it, and removes the map on unmount', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const mapSpy = vi.spyOn(L, 'map')
    const tiles = vi.spyOn(L, 'tileLayer')
    const removeMap = vi.spyOn(L.Map.prototype, 'remove')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, { ...initialProject, mapLayerId: 'opentopomap' })
      expect(tiles.mock.calls.at(-1)?.[0]).toContain('opentopomap.org')
      const map = mapSpy.mock.results[0].value
      const initialTiles = tiles.mock.results.at(-1)!.value
      expect(map.hasLayer(initialTiles)).toBe(true)
      await act(async () => button(container, 'Kartenlayer auswählen').click())
      const osm = container.querySelector<HTMLInputElement>('input[value="osm"]')!
      await act(async () => osm.click())
      expect(tiles.mock.calls.at(-1)?.[0]).toContain('tile.openstreetmap.org')
      expect(osm.checked).toBe(true)
      const currentTiles = tiles.mock.results.at(-1)!.value
      expect(map.hasLayer(initialTiles)).toBe(false)
      expect(map.hasLayer(currentTiles)).toBe(true)
      await act(async () => initialTiles.fire('tileerror'))
      expect(container.textContent).not.toContain('Kartenlayer nicht erreichbar')
      await act(async () => currentTiles.fire('tileerror'))
      expect(container.textContent).toContain('Kartenlayer nicht erreichbar')
      const retry = container.querySelector<HTMLButtonElement>('.status-banner-action')!
      await act(async () => retry.click())
      expect(container.textContent).not.toContain('Kartenlayer nicht erreichbar')
      expect(tiles).toHaveBeenCalledTimes(4)
      await act(async () => currentTiles.fire('tileerror'))
      expect(container.textContent).not.toContain('Kartenlayer nicht erreichbar')
    } finally {
      await act(async () => root.unmount())
      expect(removeMap).toHaveBeenCalledOnce()
      container.remove()
    }
  })

  it('closes the map layer panel with its close button and restores focus', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const trigger = button(container, 'Kartenlayer auswählen')
      await act(async () => trigger.click())
      expect(Array.from(container.querySelectorAll('.map-layer-panel legend')).map((legend) => legend.textContent))
        .toEqual(['Basiskarte', 'Kartenebenen'])
      const close = button(container, 'Kartenlayer schließen')
      close.focus()
      await act(async () => close.click())
      expect(container.querySelector('.map-layer-panel')).toBeNull()
      expect(trigger.getAttribute('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(trigger)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('keeps map panels exclusive and preserves focus on close and outside clicks', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const search = button(container, 'Orte suchen')
      const layers = button(container, 'Kartenlayer auswählen')
      const places = button(container, 'OSM-Orte und Filter')
      await act(async () => { search.focus(); search.click() })
      expect(container.querySelector('.map-search-panel')).not.toBeNull()
      expect(document.activeElement).toBe(search)

      await act(async () => { layers.focus(); layers.click() })
      expect(container.querySelector('.map-search-panel')).toBeNull()
      expect(container.querySelector('#map-layer-panel')).not.toBeNull()
      expect(document.activeElement).toBe(layers)

      await act(async () => { places.focus(); places.click() })
      expect(container.querySelector('#map-layer-panel')).toBeNull()
      expect(container.querySelector('#osm-places-panel')).not.toBeNull()
      expect(document.activeElement).toBe(places)
      await act(async () => places.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
      expect(container.querySelector('#osm-places-panel')).toBeNull()
      expect(document.activeElement).toBe(places)

      await act(async () => { search.focus(); search.click() })
      const searchClose = button(container, 'Suche schließen')
      searchClose.focus()
      await act(async () => searchClose.click())
      expect(container.querySelector('.map-search-panel')).toBeNull()
      expect(document.activeElement).toBe(search)

      await act(async () => { layers.focus(); layers.click() })
      const layerClose = button(container, 'Kartenlayer schließen')
      layerClose.focus()
      await act(async () => layerClose.click())
      expect(document.activeElement).toBe(layers)

      await act(async () => { places.focus(); places.click() })
      const placesClose = button(container, 'OSM-Orte schließen')
      placesClose.focus()
      await act(async () => placesClose.click())
      expect(document.activeElement).toBe(places)

      await act(async () => search.click())
      const outside = button(container, 'Höhenprofil ausklappen')
      await act(async () => {
        outside.focus()
        outside.dispatchEvent(new Event('pointerdown', { bubbles: true }))
      })
      expect(container.querySelector('.map-search-panel')).toBeNull()
      expect(document.activeElement).toBe(outside)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('combines and saves overlays, restoring them only when opened, with per-layer error handling', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const tiles = vi.spyOn(L, 'tileLayer')
    const mapSpy = vi.spyOn(L, 'map')
    const write = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('showSaveFilePicker', vi.fn().mockResolvedValue({
      createWritable: async () => ({ write, close: async () => {} }),
    }))
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const map = mapSpy.mock.results[0].value
      const base = tiles.mock.results[0].value
      const trigger = button(container, 'Kartenlayer auswählen')
      await act(async () => trigger.click())
      const hiking = container.querySelector<HTMLInputElement>('.map-layer-panel input[type="checkbox"]')!
      const cycling = container.querySelectorAll<HTMLInputElement>('.map-layer-panel input[type="checkbox"]')[1]
      await act(async () => hiking.click())
      const hikingTiles = tiles.mock.results.at(-1)!.value
      expect(tiles.mock.calls.at(-1)?.[0]).toContain('/hiking/')
      expect(hikingTiles.options.pane).toBe('routeOverlays')
      expect(hikingTiles.options.maxNativeZoom).toBe(18)
      expect(map.hasLayer(base)).toBe(true)
      expect(map.hasLayer(hikingTiles)).toBe(true)
      expect(container.querySelector('.leaflet-control-attribution')?.textContent).toContain('Waymarked Trails')
      await act(async () => cycling.click())
      const cyclingTiles = tiles.mock.results.at(-1)!.value
      expect(tiles.mock.calls.at(-1)?.[0]).toContain('/cycling/')
      expect(map.hasLayer(hikingTiles)).toBe(true)
      expect(map.hasLayer(cyclingTiles)).toBe(true)
      await act(async () => container.querySelector<HTMLInputElement>('input[value="opentopomap"]')!.click())
      expect(map.hasLayer(base)).toBe(false)
      expect(map.hasLayer(hikingTiles)).toBe(true)
      expect(map.hasLayer(cyclingTiles)).toBe(true)
      expect(tiles.mock.calls.at(-1)?.[0]).toContain('opentopomap.org')

      await act(async () => hikingTiles.fire('tileerror'))
      expect(container.textContent).toContain('Waymarked Trails – Wanderwege')
      await act(async () => cyclingTiles.fire('tileerror'))
      await act(async () => cyclingTiles.fire('load'))
      await act(async () => hikingTiles.fire('load'))
      expect(container.textContent).toContain('Waymarked Trails – Wanderwege')
      await act(async () => container.querySelector<HTMLButtonElement>('.status-banner-action')!.click())
      const retriedHiking = tiles.mock.results.at(-1)!.value
      expect(tiles.mock.calls.at(-1)?.[0]).toContain('/hiking/')
      expect(map.hasLayer(hikingTiles)).toBe(false)
      expect(map.hasLayer(cyclingTiles)).toBe(true)
      await act(async () => hikingTiles.fire('tileerror'))
      expect(container.textContent).toContain('Waymarked Trails – Fahrradrouten')
      await act(async () => container.querySelector<HTMLButtonElement>('.status-banner-action')!.click())
      expect(tiles.mock.calls.at(-1)?.[0]).toContain('/cycling/')
      expect(map.hasLayer(cyclingTiles)).toBe(false)
      expect(map.hasLayer(retriedHiking)).toBe(true)
      expect(container.textContent).not.toContain('Kartenlayer nicht erreichbar')
      await act(async () => retriedHiking.fire('tileerror'))
      expect(container.textContent).toContain('Waymarked Trails – Wanderwege')
      await act(async () => hiking.click())
      expect(map.hasLayer(retriedHiking)).toBe(false)
      expect(container.textContent).not.toContain('Kartenlayer nicht erreichbar')
      await act(async () => hiking.click())
      await headerAction(container, 'Projekt speichern')
      const saved = JSON.parse(write.mock.calls[0][0])
      expect(saved.mapOverlayIds).toEqual(['waymarked-cycling', 'waymarked-hiking'])
      expect(saved.mapLayerId).toBe('opentopomap')

      await act(async () => trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
      expect(trigger.getAttribute('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(trigger)
      await act(async () => root.unmount())
      const restored = createRoot(container)
      try {
        await act(async () => restored.render(<App />))
        await importProjectFixture(container, saved)
        await act(async () => button(container, 'Kartenlayer auswählen').click())
        expect(Array.from(container.querySelectorAll<HTMLInputElement>('.map-layer-panel input[type="checkbox"]'))
          .map((input) => input.checked)).toEqual([true, true])
      } finally {
        await act(async () => restored.unmount())
      }
    } finally {
      container.remove()
    }
  })

  it('searches for a place and removes its map marker when the search closes', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ place_id: 1, display_name: 'Berlin', lat: '52.52', lon: '13.405' }],
    })
    vi.stubGlobal('fetch', fetchMock)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await act(async () => button(container, 'Orte suchen').click())
      const input = container.querySelector<HTMLInputElement>('[aria-label="Suchbegriff"]')!
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      await act(async () => {
        setValue.call(input, 'Berlin')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const form = container.querySelector<HTMLFormElement>('.map-search-form')!
      await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
      expect(fetchMock).toHaveBeenCalledOnce()
      const result = container.querySelector<HTMLButtonElement>('.map-search-results button')!
      expect(result.textContent).toBe('Berlin')
      await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
      expect(fetchMock).toHaveBeenCalledOnce()
      await act(async () => result.click())
      expect(container.querySelector('.search-result-pin')).not.toBeNull()
      await act(async () => button(container, 'Suche schließen').click())
      expect(container.querySelector('.search-result-pin')).toBeNull()
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('shows a useful error when the geocoding provider returns malformed data', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ place_id: 1, display_name: 'Invalid place', lat: 'not-a-coordinate', lon: '13' }],
    }))
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await act(async () => button(container, 'Orte suchen').click())
      const input = container.querySelector<HTMLInputElement>('[aria-label="Suchbegriff"]')!
      await changeText(input, 'Invalid place')
      await act(async () => container.querySelector<HTMLFormElement>('.map-search-form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))

      expect(container.textContent).toContain(
        'Die Ortssuche ist fehlgeschlagen. Prüfe deine Internetverbindung und versuche es erneut.',
      )
      expect(container.querySelector('.map-search-results')).toBeNull()
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('cancels the active search when its query changes and ignores its late result', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    let resolveResponse!: (response: Response) => void
    const fetchMock = vi.fn((_input: RequestInfo | URL, init: RequestInit) => {
      return new Promise<Response>((resolve) => {
        resolveResponse = resolve
        expect(init.signal?.aborted).toBe(false)
      })
    })
    vi.stubGlobal('fetch', fetchMock)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await act(async () => button(container, 'Orte suchen').click())
      const input = container.querySelector<HTMLInputElement>('[aria-label="Suchbegriff"]')!
      await changeText(input, 'First query')
      await act(async () => container.querySelector<HTMLFormElement>('.map-search-form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
      const signal = fetchMock.mock.calls[0][1].signal
      expect(signal?.aborted).toBe(false)

      await changeText(input, 'Updated query')
      expect(signal?.aborted).toBe(true)
      await act(async () => resolveResponse({
        ok: true,
        json: async () => [{ place_id: 1, display_name: 'Stale result', lat: '52.5', lon: '13.4' }],
      } as Response))

      expect(container.querySelector('.map-search-results')).toBeNull()
      expect(container.textContent).not.toContain('Stale result')
      expect(input.value).toBe('Updated query')
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('closes place search on Escape, aborts its request and restores focus', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init: RequestInit) =>
      new Promise<Response>(() => {}),
    )
    vi.stubGlobal('fetch', fetchMock)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const trigger = button(container, 'Orte suchen')
      await act(async () => trigger.click())
      const input = container.querySelector<HTMLInputElement>('[aria-label="Suchbegriff"]')!
      await changeText(input, 'Berlin')
      await act(async () => container.querySelector<HTMLFormElement>('.map-search-form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
      const signal = fetchMock.mock.calls[0][1].signal
      await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
      expect(signal?.aborted).toBe(true)
      expect(container.querySelector('.map-search-panel')).toBeNull()
      expect(document.activeElement).toBe(trigger)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('aborts the active browser request when the application unmounts', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init: RequestInit) =>
      new Promise<Response>(() => {}),
    )
    vi.stubGlobal('fetch', fetchMock)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => root.render(<App />))
    await act(async () => button(container, 'Orte suchen').click())
    const input = container.querySelector<HTMLInputElement>('[aria-label="Suchbegriff"]')!
    await changeText(input, 'Unmount test')
    await act(async () => container.querySelector<HTMLFormElement>('.map-search-form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    const signal = fetchMock.mock.calls[0][1].signal

    await act(async () => root.unmount())
    expect(signal?.aborted).toBe(true)
    container.remove()
  })

  it('analyzes a read-only section live, refines it in detail and restores the map on collapse', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const mapSpy = vi.spyOn(L, 'map')
    const route = {
      ...initialProject.routes[0], editable: false, color: '#ff8800',
      nodes: [{ id: 'one', coordinate: [13, 52] }, { id: 'two', coordinate: [13, 52.1] }],
      geometry: [[13, 52], [13, 52.1]], elevations: [100, 300], routingState: 'ready',
      timestamps: ['2026-01-01T10:00:00Z', '2026-01-01T11:00:00Z'],
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, { ...initialProject, routes: [route] })
      await act(async () => button(container, 'Höhenprofil ausklappen').click())
      const map: L.Map = mapSpy.mock.results[0].value
      const chart = container.querySelector<SVGElement>('.elevation-chart')!
      vi.spyOn(chart, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 560, 190))
      const mouse = async (type: string, clientX: number, target: Element = chart) =>
        act(async () => { target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX })) })
      const key = async (target: Element, key: string, shiftKey = false) =>
        act(async () => { target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key, shiftKey })) })
      const click = async (text: string) => act(async () => {
        Array.from(container.querySelectorAll<HTMLButtonElement>('.profile-actions button'))
          .find((item) => item.textContent === text)!.click()
      })
      const metric = (index: number) => container.querySelectorAll('.metric strong')[index].textContent
      const grip = () => container.querySelector<HTMLElement>('.profile-grip.start')!
      const lines = () => {
        const layers: L.Polyline[] = []
        map.eachLayer((layer) => { if (layer instanceof L.Polyline) layers.push(layer) })
        return layers
      }
      const center = map.getCenter()
      await mouse('pointerdown', 423)
      await mouse('pointermove', 169)
      expect(metric(0)).toBe('5,56 km')
      expect(container.querySelector('.inspector-title-row')?.textContent).toContain('2,78–8,34 km')
      expect(metric(1)).toBe('30 min')
      expect(metric(2)).toBe('100 m')
      expect(metric(4)).toBe('250 m')
      expect(metric(5)).toBe('150 m')
      expect(lines().some((line) => line.options.color === '#808080')).toBe(true)
      const overlay = lines().find((line) => line.options.className === 'route-section')!
      expect(overlay.options).toMatchObject({ color: route.color, interactive: false })
      expect(overlay.getBounds().getSouth()).toBeCloseTo(52.025)
      expect(overlay.getBounds().getNorth()).toBeCloseTo(52.075)
      expect(container.querySelectorAll('.route-section-endpoint')).toHaveLength(2)
      expect(map.getCenter().equals(center)).toBe(true)
      await mouse('pointerup', 169)
      await mouse('click', 169)
      expect(container.querySelector('.profile-selection')).toBeNull()
      await click('Detailansicht')
      expect(container.querySelector('.profile-overview .profile-grip')).not.toBeNull()
      await key(chart, 'Home')
      expect(chart.getAttribute('aria-valuetext')).toContain('0 min ab Teilstreckenstart')
      await key(chart, 'End')
      expect(chart.getAttribute('aria-valuetext')).toContain('30 min ab Teilstreckenstart')
      await key(chart, 'Escape')
      const axis = () => container.querySelector('.elevation-axis-label-x.align-end')!.textContent
      const initialAxis = axis()
      await mouse('pointerdown', 42)
      await mouse('pointermove', 296)
      expect(metric(1)).toBe('15 min')
      expect(axis()).toBe(initialAxis)
      await key(chart, 'Escape')
      expect(metric(1)).toBe('30 min')
      await mouse('pointerdown', 42)
      await mouse('pointerup', 296)
      expect(axis()).not.toBe(initialAxis)
      expect(metric(1)).toBe('15 min')
      const before = Number(grip().getAttribute('aria-valuenow'))
      await key(grip(), 'ArrowRight')
      await key(grip(), 'ArrowRight', true)
      expect(Number(grip().getAttribute('aria-valuenow'))).toBeCloseTo(before + 0.11)
      vi.spyOn(grip().parentElement!, 'getBoundingClientRect').mockReturnValue(new DOMRect(42, 0, 508, 48))
      await mouse('pointerdown', 174, grip())
      await mouse('pointermove', -100, grip())
      await mouse('pointerup', -100, grip())
      expect(grip().getAttribute('aria-valuenow')).toBe('0')
      await click('Gesamtprofil')
      expect(metric(1)).toBe('30 min')
      await key(grip(), 'End')
      expect(metric(0)).toBe('< 0,01 km')
      await key(grip(), 'Escape')
      expect(grip()).toBeNull()
      await key(chart, 'Home')
      await click('Start setzen')
      expect(metric(1)).toBe('1 h 0 min')
      await key(chart, 'End')
      await click('Ende setzen')
      await act(async () => button(container, 'Höhenprofil schließen').click())
      expect(lines().some((line) => line.options.className === 'route-section')).toBe(false)
      expect(lines().some((line) => line.options.color === route.color)).toBe(true)
      expect(container.querySelector('.route-section-endpoint')).toBeNull()
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('keeps the section through visibility changes but not a route switch', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const route = {
      ...initialProject.routes[0], name: 'Anstieg', editable: false, color: '#ff8800',
      nodes: [{ id: 'start', coordinate: [13, 52] }, { id: 'end', coordinate: [13, 52.1] }],
      geometry: [[13, 52], [13, 52.05], [13, 52.1]], routingState: 'ready',
    }
    const other = { ...route, id: 'other', name: 'Rückweg', color: '#00aaff' }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, { ...initialProject, routes: [route, other] })
      await act(async () => button(container, 'Höhenprofil ausklappen').click())
      const chart = container.querySelector<SVGElement>('.elevation-chart')!
      await act(async () => { chart.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Home' })) })
      await act(async () => { chart.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' })) })
      await act(async () => container.querySelector<HTMLButtonElement>('.profile-actions button')!.click())
      expect(document.activeElement).toBe(chart)
      expect(container.querySelector('.profile-message')?.textContent).toContain('synthetische Ersatzwerte')
      await act(async () => button(container, 'Aktionen für Anstieg').click())
      await act(async () => document.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click())
      await act(async () => button(document, 'Orange, #ffb86c').click())
      await act(async () => button(document, 'Routeneigenschaften übernehmen').click())
      expect(container.querySelector('.route-section')?.getAttribute('stroke')).toBe('#ffb86c')
      await act(async () => button(container, 'Rückgängig: Eigenschaften von „Anstieg“ geändert').click())
      await act(async () => button(container, 'Anstieg: Route grau darstellen').click())
      expect(container.querySelector('.route-section')?.getAttribute('stroke')).toBe(route.color)
      await act(async () => button(container, 'Anstieg: Route ausblenden').click())
      expect(container.querySelector('.route-section')?.getAttribute('stroke')).toBe(route.color)
      expect(container.querySelectorAll('.route-section-endpoint')).toHaveLength(2)
      expect(container.querySelector('path[stroke="#808080"]')).toBeNull()
      expect(container.querySelector(`path[stroke="${other.color}"]`)).not.toBeNull()
      expect(container.querySelector('.profile-grip')).not.toBeNull()
      await act(async () => { chart.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' })) })
      expect(container.querySelector(`path[stroke="${route.color}"]`)).toBeNull()
      expect(container.querySelector('.route-section-endpoint')).toBeNull()
      await act(async () => { chart.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' })) })
      await act(async () => container.querySelector<HTMLButtonElement>('.profile-actions button')!.click())
      expect(container.querySelector('.route-section')?.getAttribute('stroke')).toBe(route.color)
      await act(async () => button(container, 'Anstieg: Route vollständig einblenden').click())
      expect(container.querySelector('.route-section')).not.toBeNull()
      const cards = container.querySelectorAll<HTMLButtonElement>('.route-card-main')
      await act(async () => cards[1].click())
      await act(async () => cards[0].click())
      expect(container.querySelector('.profile-grip')).toBeNull()
      expect(container.querySelector('.route-section')).toBeNull()
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('splits only from the map, restores focus on cancel and replays without routing', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const mapSpy = vi.spyOn(L, 'map')
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const route = {
      ...initialProject.routes[0], name: 'Tal', routingState: 'ready',
      nodes: [{ id: 'a', coordinate: [8, 49] }, { id: 'b', coordinate: [10, 49] }],
      geometry: [[8, 49], [9, 49], [10, 49]], elevations: [100, 200, 100],
    }
    const action = (name: string) => Array.from(document.querySelectorAll('button')).find((b) => b.textContent === name)!
    const click = async (name: string) => act(async () => { action(name).click() })
    const titles = () => Array.from(container.querySelectorAll('.route-card-title'), (el) => el.textContent)
    try {
      await act(async () => root.render(<App />))
      const poi = { id: 'hut', name: 'Hütte', description: '', source: 'poi', coordinate: [8.1, 49], routeIds: [route.id] }
      await importProjectFixture(container, { ...initialProject, routes: [route], points: [poi] })
      const map: L.Map = mapSpy.mock.results[0].value
      const openSplitAt = async (longitude: number) => {
        const event = new MouseEvent('contextmenu', { button: 2 })
        Object.defineProperty(event, 'target', { value: container.querySelector('.active-route-line') })
        await act(async () => { map.fire('contextmenu', { originalEvent: event, latlng: L.latLng(49, longitude) }) })
        await click('Hier trennen')
      }
      await openSplitAt(8)
      expect(container.textContent).toContain('zwischen Start und Ziel')
      expect(document.querySelector('[aria-labelledby="split-title"]')).toBeNull()
      await openSplitAt(9)
      expect(document.querySelector<HTMLInputElement>('input[name="source"]')?.checked).toBe(true)
      expect(document.querySelector<HTMLInputElement>('input[name="assignment"]')?.checked).toBe(true)
      await click('Abbrechen')
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)) })
      expect(document.activeElement).toBe(map.getContainer())
      expect(titles()).toEqual(['Tal'])
      await act(async () => button(container, 'Höhenprofil ausklappen').click())
      const chart = container.querySelector<SVGElement>('.elevation-chart')!
      await act(async () => {
        chart.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Home' }))
        chart.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' }))
      })
      expect(container.querySelector('.profile-actions')?.textContent).toContain('Start setzen')
      expect(action('Hier trennen')).toBeUndefined()
      await openSplitAt(8.5)
      await act(async () => { document.querySelectorAll<HTMLInputElement>('input[name="source"]')[1].click() })
      await act(async () => { document.querySelectorAll<HTMLInputElement>('input[name="assignment"]')[2].click() })
      await click('Route trennen')
      expect(titles()).toEqual(['Tal', 'Tal (Teil 1)', 'Tal (Teil 2)'])
      expect(container.querySelector('[aria-label="POIs für Tal (Teil 2), 1 POI"]')).not.toBeNull()
      expect(container.querySelector('[aria-label="POIs für Tal, 1 POI"]')).not.toBeNull()
      for (const key of ['z', 'y']) {
        await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true })) })
        expect(titles()).toHaveLength(key === 'z' ? 1 : 3)
      }
      expect(fetch).not.toHaveBeenCalled()
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('updates and clears the expanded elevation profile at chart edges', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const mapSpy = vi.spyOn(L, 'map')
    const route = {
      ...initialProject.routes[0],
      editable: false,
      nodes: [{ id: 'one', coordinate: [13, 52] }, { id: 'two', coordinate: [14, 53] }],
      geometry: [[13, 52], [14, 53]],
      elevations: [100, 200],
      routingState: 'ready',
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      await importProjectFixture(container, { ...initialProject, routes: [route] })
      await act(async () => button(container, 'Höhenprofil ausklappen: Interaktives Profil mit Höhen- und Distanzanalyse öffnen').click())
      const chart = container.querySelector<SVGElement>('.elevation-chart')!
      const axisLabels = [...container.querySelectorAll<HTMLElement>('.elevation-axis-label-x')]
      expect(axisLabels.at(-1)?.classList.contains('align-end')).toBe(true)
      expect(parseFloat(axisLabels.at(-1)!.style.left) - parseFloat(axisLabels.at(-2)!.style.left)).toBeGreaterThanOrEqual(9)
      const help = button(container, 'Hilfe zur Höhenprofilbedienung')
      const tooltip = container.querySelector<HTMLElement>('[role="tooltip"]')!
      expect(help.getAttribute('aria-describedby')).toBe(tooltip.id)
      expect(chart.getAttribute('aria-describedby')).toBe(tooltip.id)
      expect(tooltip.textContent).toContain('Pfeiltasten')
      await act(async () => help.focus())
      await act(async () => help.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' })))
      expect(tooltip.classList.contains('dismissed')).toBe(true)
      expect(document.activeElement).toBe(help)
      await act(async () => help.blur())
      await act(async () => help.focus())
      expect(tooltip.classList.contains('dismissed')).toBe(false)
      vi.spyOn(chart, 'getBoundingClientRect').mockReturnValue({
        x: 0, y: 0, left: 0, top: 0, right: 560, bottom: 190,
        width: 560, height: 190, toJSON: () => ({}),
      })
      await act(async () => chart.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 42 })))
      expect(container.querySelector('.profile-selection')?.textContent).toContain('100 m Höhe')
      const map = mapSpy.mock.results[0].value
      let profileMarker: L.CircleMarker | undefined
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.CircleMarker && layer.options.radius === 8) profileMarker = layer
      })
      expect(profileMarker?.getLatLng().equals(L.latLng(52, 13))).toBe(true)
      await act(async () => chart.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 550 })))
      expect(container.querySelector('.profile-selection')?.textContent).toContain('200 m Höhe')
      expect(profileMarker?.getLatLng().equals(L.latLng(53, 14))).toBe(true)
      await act(async () => chart.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 551 })))
      expect(container.querySelector('.profile-selection')).toBeNull()
      expect(map.hasLayer(profileMarker!)).toBe(false)
      vi.spyOn(chart, 'getBoundingClientRect').mockReturnValue({
        x: 100, y: 0, left: 100, top: 0, right: 1220, bottom: 190,
        width: 1120, height: 190, toJSON: () => ({}),
      })
      await act(async () => chart.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 184 })))
      expect(container.querySelector('.profile-selection')?.textContent).toContain('100 m Höhe')
      await act(async () => chart.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 1200 })))
      expect(container.querySelector('.profile-selection')?.textContent).toContain('200 m Höhe')
      await act(async () => chart.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 1201 })))
      expect(container.querySelector('.profile-selection')).toBeNull()

      await act(async () => chart.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Home' })))
      expect(chart.getAttribute('aria-valuetext')).toContain('100 m Höhe')
      expect(container.querySelector('.profile-live-status')?.textContent).toContain('100 m Höhe')
      map.eachLayer((layer: L.Layer) => {
        if (layer instanceof L.CircleMarker && layer.options.radius === 8) profileMarker = layer
      })
      expect(profileMarker?.getLatLng().equals(L.latLng(52, 13))).toBe(true)
      await act(async () => chart.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' })))
      expect(chart.getAttribute('aria-valuetext')).toContain('200 m Höhe')
      expect(profileMarker?.getLatLng().equals(L.latLng(53, 14))).toBe(true)
      await act(async () => chart.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowLeft' })))
      expect(chart.getAttribute('aria-valuetext')).toContain('100 m Höhe')
      await act(async () => chart.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'End' })))
      expect(chart.getAttribute('aria-valuetext')).toContain('200 m Höhe')
      expect(chart.getAttribute('aria-valuetext')).toContain('ab Start')

      await act(async () => chart.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 1200 })))
      expect(profileMarker?.getLatLng().equals(L.latLng(53, 14))).toBe(true)
      await act(async () => chart.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 184 })))
      await act(async () => chart.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })))
      expect(container.querySelector('.profile-selection')?.textContent).toContain('100 m Höhe')
      expect(profileMarker?.getLatLng().equals(L.latLng(52, 13))).toBe(true)
      await act(async () => chart.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' })))
      expect(container.querySelector('.profile-selection')).toBeNull()
      expect(chart.getAttribute('aria-valuetext')).toBe('Keine Position ausgewählt')
      expect(map.hasLayer(profileMarker!)).toBe(false)
      await act(async () => button(container, 'Höhenprofil schließen').click())
      expect(container.querySelector('.elevation-chart')).toBeNull()
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('expands and collapses the profile using its corner button', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      const toggle = button(container, 'Höhenprofil ausklappen')
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      await act(async () => toggle.focus())
      await act(async () => toggle.click())
      expect(container.querySelector('.inspector.expanded')).not.toBeNull()
      expect(button(container, 'Höhenprofil schließen')).toBe(toggle)
      expect(toggle.getAttribute('aria-expanded')).toBe('true')
      expect(document.activeElement).toBe(toggle)
      await act(async () => toggle.click())
      expect(container.querySelector('.inspector.compact')).not.toBeNull()
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(toggle)
      await act(async () => button(container, 'Höhenprofil ausklappen: Interaktives Profil mit Höhen- und Distanzanalyse öffnen').click())
      expect(container.querySelector('.inspector.expanded')).not.toBeNull()
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('explains empty profiles and calculated fallback heights', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<App />))
      expect(container.querySelector('.route-card-stats')?.textContent).toContain('– km')
      expect(container.querySelector('.compact-metric-grid')?.textContent).toContain('– m Aufstieg')
      expect(container.querySelector('.metric-unavailable')).toBeNull()
      expect(container.querySelector('.compact-metric-grid')?.textContent).not.toContain('1 min')
      await act(async () => button(container, 'Höhenprofil ausklappen: Interaktives Profil mit Höhen- und Distanzanalyse öffnen').click())
      expect(container.querySelector('.profile-message')).toBeNull()
      expect(container.querySelector('[role="slider"]')).toBeNull()
      expect(container.querySelector('.metric-grid')?.textContent).toContain('– km')
      expect(container.querySelector('.metric-grid')?.textContent).not.toContain('1 min')

      const single = {
        ...initialProject.routes[0], editable: false,
        nodes: [{ id: 'one', coordinate: [13, 52] }],
        elevations: [100],
      }
      await importProjectFixture(container, { ...initialProject, routes: [single] })
      expect(container.querySelector('.route-card-stats')?.textContent).toContain('– km')
      expect(container.querySelector('.metric-grid')?.textContent).toContain('– m')
      expect(container.querySelector('[role="slider"]')).toBeNull()

      const route = {
        ...initialProject.routes[0], editable: false,
        nodes: [{ id: 'one', coordinate: [13, 52] }, { id: 'two', coordinate: [14, 53] }],
        geometry: [[13, 52], [14, 53]], routingState: 'ready',
      }
      await importProjectFixture(container, { ...initialProject, routes: [route] })
      expect(container.querySelector('.route-card-stats')?.textContent).toContain('ca.')
      expect(container.querySelector('.metric-grid')?.textContent).toContain('ca.')
      expect(container.textContent).toContain('Keine vollständigen Höhenwerte vorhanden. Das Profil verwendet synthetische Ersatzwerte.')
      const chart = container.querySelector<SVGElement>('[role="slider"]')!
      await act(async () => chart.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'End' })))
      expect(chart.getAttribute('aria-valuetext')).toContain('Höhe')
      expect(container.querySelector('.profile-selection')?.textContent).toContain('ab Start')
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })
})
