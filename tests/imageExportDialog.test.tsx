import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { toCanvas } from 'html-to-image'
import L from 'leaflet'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../src/app/App'
import { initialProject } from '../src/domain/project'
import { importProjectFixture } from './projectTestHelpers'

vi.mock('html-to-image', () => ({ toCanvas: vi.fn() }))

afterEach(() => {
  localStorage.clear()
})

it('uses the working view, fits only the preview, and captures its DOM after tile-error confirmation', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  let workingWidth = 640
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains('map-container')) return workingWidth
    if (this.classList.contains('image-export-map-frame')) return 320
    return Number.parseFloat(this.style.width) || 0
  })
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains('map-container')) return 480
    if (this.classList.contains('image-export-map-frame')) return 240
    return Number.parseFloat(this.style.height) || 0
  })
  const observers = new Map<Element, () => void>()
  vi.stubGlobal('ResizeObserver', class {
    private element?: Element
    constructor(private callback: () => void) {}
    observe(element: Element) {
      this.element = element
      observers.set(element, this.callback)
    }
    disconnect() {
      if (this.element) observers.delete(this.element)
    }
  })

  const mapSpy = vi.spyOn(L, 'map')
  const screenshot = document.createElement('canvas')
  const drawImage = vi.fn()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as CanvasRenderingContext2D)
  const blob = new Blob(['map'], { type: 'image/png' })
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(blob))
  const write = vi.fn().mockResolvedValue(undefined)
  const fileHandle = {
    createWritable: async () => ({ write, close: vi.fn() }),
  }
  const showSaveFilePicker = vi.fn().mockResolvedValue(fileHandle)
  vi.stubGlobal('showSaveFilePicker', showSaveFilePicker)

  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<App />))
    await importProjectFixture(host, {
      ...initialProject,
      routes: [{
        ...initialProject.routes[0],
        name: 'Teststrecke',
        nodes: [{ id: 'a', coordinate: [10, 50] }, { id: 'b', coordinate: [11, 51] }],
        geometry: [[10, 50], [11, 51]],
        routingState: 'ready',
      }],
    })
    const workingMap: L.Map = mapSpy.mock.results[0].value
    await act(async () => { workingMap.setView([47, 8], 8, { animate: false }) })
    const workingBounds = workingMap.getBounds()
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Aktionen für Teststrecke"]')!.click())
    const exportAction = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
      .find((item) => item.textContent?.trim() === 'Als Bild exportieren…')!
    await act(async () => exportAction.click())

    const preview: L.Map = mapSpy.mock.results[1].value
    const previewElement = document.querySelector<HTMLDivElement>('.image-export-map-preview')!
    expect(preview.getBounds().equals(workingBounds)).toBe(true)
    expect(preview.getZoom()).toBe(8)
    expect(preview.getSize()).toEqual(L.point(640, 480))

    const [current, route] = document.querySelectorAll<HTMLInputElement>('[name="image-export-mode"]')
    await act(async () => route.click())
    expect(preview.getBounds().contains([50, 10])).toBe(true)
    expect(preview.getBounds().contains([51, 11])).toBe(true)
    expect(preview.getBounds().contains([47, 8])).toBe(false)
    expect(workingMap.getBounds().equals(workingBounds)).toBe(true)
    expect(workingMap.getZoom()).toBe(8)

    workingWidth = 800
    await act(async () => observers.get(workingMap.getContainer())!())
    await act(async () => observers.get(previewElement)!())
    expect(preview.getSize()).toEqual(L.point(800, 480))
    await act(async () => current.click())
    expect(preview.getBounds().equals(workingMap.getBounds())).toBe(true)
    expect(preview.getZoom()).toBe(8)

    const save = document.querySelector<HTMLButtonElement>('.image-export-save')!
    expect(save.disabled).toBe(true)
    let tiles: L.TileLayer | undefined
    preview.eachLayer((layer) => { if (layer instanceof L.TileLayer) tiles = layer })
    await act(async () => { tiles!.fire('load') })
    expect(save.disabled).toBe(false)
    showSaveFilePicker.mockImplementationOnce(async () => {
      tiles!.fire('tileerror')
      return fileHandle
    })
    await act(async () => save.click())
    expect(save.disabled).toBe(true)
    expect(toCanvas).not.toHaveBeenCalled()
    expect(write).not.toHaveBeenCalled()

    const transform = previewElement.style.transform
    vi.mocked(toCanvas).mockImplementation(async (element) => {
      expect(element).toBe(previewElement)
      expect(element.style.transform).toBe('none')
      return screenshot
    })
    await act(async () => document.querySelector<HTMLInputElement>('.image-export-confirmation input')!.click())
    expect(save.disabled).toBe(false)
    await act(async () => save.click())
    expect(toCanvas).toHaveBeenCalledOnce()
    expect(drawImage).toHaveBeenCalledWith(screenshot, 0, 0, expect.any(Number), expect.any(Number))
    expect(toCanvas).toHaveBeenCalledWith(previewElement, { pixelRatio: drawImage.mock.calls[0][3] / 800 })
    expect(previewElement.style.transform).toBe(transform)
    expect(write).toHaveBeenCalledWith(blob)
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})
