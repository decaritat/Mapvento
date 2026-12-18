import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/app/App'
import { initialProject } from '../src/domain/project'

describe('project loading in the app', () => {
  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('preserves history for invalid files and opens a valid file with blocked storage', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const invalid = JSON.stringify({ ...initialProject, routes: ['broken'] })
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)

    try {
      await act(async () => root.render(<App />))
      const title = container.querySelector<HTMLElement>('[aria-label="Projektname"]')
      expect(title?.textContent).toBe(initialProject.name)
      const redo = () => container.querySelector<HTMLButtonElement>('[aria-keyshortcuts^="Control+Y"]')!
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Projektnamen bearbeiten"]')!.click())
      const name = container.querySelector<HTMLInputElement>('input[aria-label="Projektname"]')!
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, 'Vorheriges Projekt')
        name.dispatchEvent(new Event('input', { bubbles: true }))
        name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      })
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-keyshortcuts="Control+Z"]')!.click())
      expect(redo().disabled).toBe(false)

      const input = container.querySelector<HTMLInputElement>('input[accept=".json,.mapvento.json"]')
      expect(input).not.toBeNull()
      const openPicker = vi.spyOn(input!, 'click').mockImplementation(() => {})
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Hauptmenü"]')!.click())
      await act(async () => Array.from(container.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find((item) => item.textContent === 'Projekt öffnen')!.click())
      expect(openPicker).toHaveBeenCalledOnce()
      Object.defineProperty(input!, 'files', {
        configurable: true,
        value: [{ text: async () => invalid }],
      })
      await act(async () => input!.dispatchEvent(new Event('change', { bubbles: true })))

      expect(container.textContent).toContain('Die Projektdatei konnte nicht gelesen werden.')
      expect(container.querySelector('[aria-label="Projektname"]')?.textContent).toBe(initialProject.name)
      expect(redo().disabled).toBe(false)

      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('Storage blocked', 'QuotaExceededError')
      })
      vi.useFakeTimers()
      const valid = { ...initialProject, name: 'Geöffnetes Projekt', mapLayerId: 'opentopomap' }
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Hauptmenü"]')!.click())
      await act(async () => Array.from(container.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
        .find((item) => item.textContent === 'Projekt öffnen')!.click())
      Object.defineProperty(input!, 'files', {
        configurable: true,
        value: [{ text: async () => JSON.stringify(valid) }],
      })
      await act(async () => input!.dispatchEvent(new Event('change', { bubbles: true })))
      expect(container.querySelector('[aria-label="Projektname"]')?.textContent).toBe(valid.name)
      expect(redo().disabled).toBe(true)
      expect(container.textContent).toContain('Projekt geöffnet.')
      expect(container.querySelector('.map-problem[role="alert"]')?.textContent).toContain('Die Projektdatei konnte nicht gelesen werden.')
      await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
      expect(container.querySelector('.map-problem')?.textContent).toContain('Bitte eine gültige Projektdatei auswählen.')
      expect(container.querySelector('.map-notice-stack [role="status"]')).toBeNull()
      await act(async () => container.querySelector<HTMLButtonElement>('.map-problem button')!.click())
      expect(container.querySelector('.map-problem')).toBeNull()
    } finally {
      await act(async () => root.unmount())
      container.remove()
      vi.useRealTimers()
    }
  })

  it('starts with a new project and reports unavailable layers when opening a project', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const opened = {
      ...initialProject,
      name: 'Geöffnete Tour',
      mapLayerId: 'retired-layer',
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)

    try {
      await act(async () => root.render(<App />))
      const title = container.querySelector<HTMLElement>('[aria-label="Projektname"]')
      expect(title?.textContent).toBe(initialProject.name)
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Kartenlayer auswählen"]')!.click())
      expect(container.querySelector<HTMLInputElement>('input[value="osm"]')?.checked).toBe(true)
      expect(container.textContent).not.toContain('Der gespeicherte Kartenlayer ist nicht verfügbar.')

      const input = container.querySelector<HTMLInputElement>('input[accept=".json,.mapvento.json"]')!
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Hauptmenü"]')!.click())
      await act(async () => Array.from(container.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
        .find((item) => item.textContent === 'Projekt öffnen')!.click())
      Object.defineProperty(input, 'files', {
        configurable: true,
        value: [{ text: async () => JSON.stringify(opened) }],
      })
      await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
      expect(container.querySelector('[aria-label="Projektname"]')?.textContent).toBe(opened.name)
      expect(container.textContent).toContain('Projekt geöffnet. Der gespeicherte Kartenlayer ist nicht verfügbar.')
      expect(container.querySelector<HTMLInputElement>('input[value="osm"]')?.checked).toBe(true)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })
})
