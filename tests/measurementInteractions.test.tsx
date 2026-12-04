import { act } from 'react'
import { createRoot } from 'react-dom/client'
import L from 'leaflet'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../src/app/App'
import { initialProject } from '../src/domain/project'
import { importStoredProject } from './projectTestHelpers'

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('supports keyboard positioning and gives an open map panel priority over Escape', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const mapSpy = vi.spyOn(L, 'map')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<App />))
    const map: L.Map = mapSpy.mock.results[0].value
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Entfernung messen"]')!.click())
    const canvas = map.getContainer()
    const key = async (target: EventTarget, name: string) => act(async () => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))
    })
    await act(async () => canvas.focus())
    await key(canvas, 'ArrowRight')
    expect(host.querySelector('.measurement-crosshair.visible')).not.toBeNull()
    await key(canvas, 'Enter')
    expect(host.querySelector('.measurement-crosshair.visible')).not.toBeNull()
    expect(host.querySelector('.measurement-status')?.textContent).toContain('0 m')
    await act(async () => map.setView([51, 14], map.getZoom(), { animate: false }))
    expect(host.querySelector('.measurement-status')?.textContent).not.toContain('0 m,')
    await key(canvas, 'Enter')
    const fixed = host.querySelector('.measurement-status')?.textContent
    await act(async () => map.setView([52, 15], map.getZoom(), { animate: false }))
    expect(host.querySelector('.measurement-status')?.textContent).toBe(fixed)
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Kartenlayer auswählen"]')!.click())
    await key(document, 'Escape')
    expect(host.querySelector('[aria-label="Kartenlayer"]')).toBeNull()
    expect(host.querySelector('.measurement-status')?.textContent).toBe(fixed)
    await key(document, 'Escape')
    expect(host.querySelector('.measurement-status')?.textContent).toBe('')
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})

it('clears a measurement when a project is successfully opened', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const mapSpy = vi.spyOn(L, 'map')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<App />))
    const map: L.Map = mapSpy.mock.results[0].value
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Entfernung messen"]')!.click())
    await act(async () => map.fire('click', { latlng: L.latLng(50, 10), originalEvent: new MouseEvent('click') }))
    expect(host.querySelector('.measurement-status')?.textContent).toContain('0 m')
    localStorage.setItem('mapvento-project', JSON.stringify(initialProject))
    await importStoredProject(host)
    expect(host.querySelector('.measurement-status')?.textContent).toBe('')
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})

it('makes route and POI markers non-interactive only while measuring', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const mapSpy = vi.spyOn(L, 'map')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<App />))
    const map: L.Map = mapSpy.mock.results[0].value
    const clickMap = async (lat: number, lon: number) => act(async () => map.fire('click', {
      latlng: L.latLng(lat, lon), originalEvent: new MouseEvent('click', { clientX: 100, clientY: 100 }),
    }))
    await clickMap(51, 10)
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Punkt oder POI setzen"]')!.click())
    await clickMap(51, 11)
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="POI-Eigenschaften übernehmen"]')!.click())
    expect(host.querySelector('.route-node-wrapper.leaflet-interactive')).not.toBeNull()
    expect(host.querySelector('.point-marker-wrapper.leaflet-interactive')).not.toBeNull()
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Entfernung messen"]')!.click())
    expect(host.querySelector('.route-node-wrapper.leaflet-interactive')).toBeNull()
    expect(host.querySelector('.point-marker-wrapper.leaflet-interactive')).toBeNull()
    await clickMap(51, 10)
    expect(host.querySelectorAll('.route-node')).toHaveLength(1)
    expect(host.querySelectorAll('.point-marker')).toHaveLength(1)
    expect(document.querySelector('[aria-label="POI-Eigenschaften"]')).toBeNull()
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Routenbearbeitung"]')!.click())
    expect(host.querySelector('.route-node-wrapper.leaflet-interactive')).not.toBeNull()
    expect(host.querySelector('.point-marker-wrapper.leaflet-interactive')).not.toBeNull()
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})

it('previews, fixes and clears temporary measurements without editing the route', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const mapSpy = vi.spyOn(L, 'map')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<App />))
    const map: L.Map = mapSpy.mock.results[0].value
    const tool = host.querySelector<HTMLButtonElement>('[aria-label="Entfernung messen"]')!
    await act(async () => tool.click())
    expect(tool.getAttribute('aria-pressed')).toBe('true')
    const click = async (lat: number, lon: number) => act(async () => map.fire('click', {
      latlng: L.latLng(lat, lon), originalEvent: new MouseEvent('click'),
    }))
    const status = () => host.querySelector('.measurement-status')?.textContent
    await click(0, 0)
    expect(status()).toContain('0 m')
    expect(host.querySelector('.measurement-compass text')?.textContent).toBe('N')
    expect(host.querySelector('.measurement-compass-arc')).toBeNull()
    await act(async () => map.fire('mousemove', { containerPoint: map.latLngToContainerPoint([0, 1]) }))
    expect(status()).toContain('90,0°')
    expect(host.querySelector('.measurement-compass-arc')?.getAttribute('d')).toMatch(/A 48 48 0 0 1 112 64/)
    await click(0, 1)
    expect(status()).toContain('111,19 km')
    await act(async () => map.fire('mousemove', { containerPoint: map.latLngToContainerPoint([1, 0]) }))
    expect(status()).toContain('90,0°')
    expect(host.querySelectorAll('.route-node')).toHaveLength(0)
    await click(1, 1)
    expect(status()).toContain('0 m')
    expect(host.querySelector('.measurement-compass-arc')).toBeNull()
    await click(1, 0)
    expect(host.querySelector('.measurement-compass-arc')?.getAttribute('d')).toMatch(/A 48 48 0 1 1/)
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(status()).toBe('')
    expect(host.querySelector('.measurement-compass')).toBeNull()
    expect(tool.getAttribute('aria-pressed')).toBe('true')
    await click(0, 0)
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Karte verschieben, schreibgeschützt"]')!.click())
    expect(host.querySelector('.measurement-status')).toBeNull()
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})
