import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PoiList } from '../src/components/points/PoiList'
import { initialProject } from '../src/domain/project'
import type { MapPoint, ProjectFile } from '../src/domain/routeModel'

const firstRoute = { ...initialProject.routes[0], id: 'route-a', name: 'Waldtour' }
const secondRoute = { ...initialProject.routes[0], id: 'route-b', name: 'Bergtour' }
const points: MapPoint[] = [
  { id: 'spring', name: 'Quelle', description: '', coordinate: [8, 49], source: 'poi', routeIds: ['route-a'], icon: 'spring' },
  { id: 'summit', name: 'Gipfel', description: '', coordinate: [9, 50], source: 'poi', routeIds: ['route-b'], icon: 'summit' },
  { id: 'camp', name: 'Rastplatz', description: '', coordinate: [10, 51], source: 'poi', routeIds: [], icon: 'camp' },
]
const project: ProjectFile = {
  ...initialProject,
  routes: [firstRoute, secondRoute],
  points,
  activeRouteId: firstRoute.id,
}

describe('project POI list', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lists POIs once and filters by name, tour, category, and unassigned status', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<PoiList project={project} compact={false} selectedPoi={null} onSelectPoi={vi.fn()} onRouteAssignment={vi.fn()} onCycleVisibility={vi.fn()} />))
      expect(container.querySelectorAll('.poi-list-entry')).toHaveLength(points.length)
      expect(container.querySelector('.poi-control-panel')).toBeNull()

      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="POI-Suche"]')!.click())
      const search = container.querySelector<HTMLInputElement>('[aria-label="POIs nach Namen suchen"]')!
      expect(document.activeElement).toBe(search)
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'Quelle')
        search.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(container.querySelectorAll('.poi-list-entry')).toHaveLength(1)
      expect(container.textContent).toContain('Quelle')

      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="POI-Filter"]')!.click())
      expect(container.querySelector('[aria-label="POIs nach Namen suchen"]')).toBeNull()
      expect(container.textContent).toContain('1 von 3 POIs')
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="POI-Suche"]')!.click())
      const restoredSearch = container.querySelector<HTMLInputElement>('[aria-label="POIs nach Namen suchen"]')!
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(restoredSearch, '')
        restoredSearch.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="POI-Filter"]')!.click())
      const routeFilter = container.querySelector<HTMLSelectElement>('[aria-label="POIs nach Tour filtern"]')!
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(routeFilter, 'route-a')
        routeFilter.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(container.querySelectorAll('.poi-list-entry')).toHaveLength(1)
      expect(container.textContent).toContain('Quelle')

      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(routeFilter, 'all')
        routeFilter.dispatchEvent(new Event('change', { bubbles: true }))
      })
      const categoryFilter = container.querySelector<HTMLSelectElement>('[aria-label="POIs nach Symbolkategorie filtern"]')!
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(categoryFilter, 'info')
        categoryFilter.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(container.querySelectorAll('.poi-list-entry')).toHaveLength(1)
      expect(container.textContent).toContain('Gipfel')

      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(categoryFilter, 'all')
        categoryFilter.dispatchEvent(new Event('change', { bubbles: true }))
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(routeFilter, 'unassigned')
        routeFilter.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(container.querySelectorAll('.poi-list-entry')).toHaveLength(1)
      expect(container.textContent).toContain('Rastplatz')
      expect(container.querySelector('[aria-label="1 Filter aktiv"]')).not.toBeNull()
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="POI-Filter"]')!.click())
      expect(container.querySelector('.poi-control-panel')).toBeNull()
      expect(container.querySelector('[aria-label="1 Filter aktiv"]')).not.toBeNull()
      expect(container.textContent).toContain('1 von 3 POIs')
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="POI-Filter"]')!.click())
      const reset = Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
        .find((button) => button.textContent === 'Filter zurücksetzen')!
      await act(async () => reset.click())
      expect(container.querySelectorAll('.poi-list-entry')).toHaveLength(3)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('sorts by name, tour or category in either direction without duplicating shared POIs', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const shared = { ...points[0], routeIds: ['route-a', 'route-b'] }
    const pond = { ...points[0], id: 'pond', name: 'Teich' }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const names = () => Array.from(container.querySelectorAll('.poi-list-entry strong')).map((item) => item.textContent)
    const choose = async (value: string) => {
      const select = container.querySelector<HTMLSelectElement>('[aria-label="POIs sortieren nach"]')!
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, value)
        select.dispatchEvent(new Event('change', { bubbles: true }))
      })
    }
    try {
      await act(async () => root.render(<PoiList project={{ ...project, points: [shared, ...points.slice(1), pond] }} compact={false} selectedPoi={null} onSelectPoi={vi.fn()} onRouteAssignment={vi.fn()} onCycleVisibility={vi.fn()} />))
      expect(names()).toEqual(['Gipfel', 'Quelle', 'Rastplatz', 'Teich'])
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="POI-Sortierung"]')!.click())
      await choose('route')
      expect(names()).toEqual(['Gipfel', 'Quelle', 'Teich', 'Rastplatz'])
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Sortierreihenfolge: aufsteigend"]')!.click())
      expect(names()).toEqual(['Teich', 'Gipfel', 'Quelle', 'Rastplatz'])
      await choose('category')
      expect(names()).toEqual(['Quelle', 'Teich', 'Rastplatz', 'Gipfel'])
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Sortierreihenfolge: absteigend"]')!.click())
      expect(names()).toEqual(['Gipfel', 'Rastplatz', 'Quelle', 'Teich'])
      await choose('name')
      expect(names()).toEqual(['Gipfel', 'Quelle', 'Rastplatz', 'Teich'])
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('exposes independent tour checkboxes for a POI that can be shared', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const onRouteAssignment = vi.fn()
    const onCycleVisibility = vi.fn()
    const onSelectPoi = vi.fn()
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<PoiList project={project} compact={false} selectedPoi={null} onSelectPoi={onSelectPoi} onRouteAssignment={onRouteAssignment} onCycleVisibility={onCycleVisibility} />))
      const details = Array.from(container.querySelectorAll<HTMLDetailsElement>('.poi-list-assignment'))
        .find((item) => item.querySelector('summary')?.getAttribute('aria-label')?.includes('Quelle'))!
      await act(async () => details.querySelector('summary')!.click())
      const checkboxes = details.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')
      expect(checkboxes[0].checked).toBe(true)
      expect(checkboxes[1].checked).toBe(false)
      await act(async () => checkboxes[1].click())
      expect(onRouteAssignment).toHaveBeenCalledWith('spring', 'route-b', true)
      const entry = details.closest('.poi-list-entry')!
      expect(entry.querySelector('.poi-list-icon svg')).not.toBeNull()
      const visibility = entry.querySelector<HTMLButtonElement>('button[aria-label="Quelle: POI abblenden"]')!
      visibility.focus()
      expect(document.activeElement).toBe(visibility)
      await act(async () => visibility.click())
      expect(onCycleVisibility).toHaveBeenCalledWith('spring')
      expect(onSelectPoi).not.toHaveBeenCalled()
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('keeps read-only status visible without listing assigned tours in the entry', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(<PoiList project={{ ...project, points: [{ ...points[0], editable: false }] }}
        compact={false} selectedPoi={null} onSelectPoi={vi.fn()} onRouteAssignment={vi.fn()} onCycleVisibility={vi.fn()} />))
      const main = container.querySelector('.poi-list-entry-main')!
      expect(main.textContent).toContain('Schreibgeschützt')
      expect(main.textContent).not.toContain('Waldtour')
      expect(main.querySelector('.poi-list-entry-meta .lock-badge')).not.toBeNull()
      expect(container.querySelector<HTMLInputElement>('.poi-list-assignment input')!.checked).toBe(true)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('reveals a map selection by clearing only conflicting filters and leaves tour assignment independent', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const onSelectPoi = vi.fn()
    const onRouteAssignment = vi.fn()
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const render = (selectedPoi: { pointId: string; source: 'map' } | null) =>
      root.render(<PoiList project={project} compact={false} selectedPoi={selectedPoi}
        onSelectPoi={onSelectPoi} onRouteAssignment={onRouteAssignment} onCycleVisibility={vi.fn()} />)
    try {
      await act(async () => render(null))
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="POI-Filter"]')!.click())
      const route = container.querySelector<HTMLSelectElement>('[aria-label="POIs nach Tour filtern"]')!
      const category = container.querySelector<HTMLSelectElement>('[aria-label="POIs nach Symbolkategorie filtern"]')!
      await act(async () => {
        route.value = 'route-a'
        route.dispatchEvent(new Event('change', { bubbles: true }))
        category.value = 'info'
        category.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await act(async () => render({ pointId: 'summit', source: 'map' }))
      expect(route.value).toBe('all')
      expect(category.value).toBe('info')
      expect(container.querySelector('.poi-list-entry.selected button')?.getAttribute('aria-pressed')).toBe('true')
      expect(container.querySelector('.poi-list-entry.selected')?.textContent).toContain('Gipfel')
      await act(async () => container.querySelector<HTMLButtonElement>('.poi-list-entry-main')!.click())
      expect(onSelectPoi).toHaveBeenCalledWith(points[1])
      onSelectPoi.mockClear()
      await act(async () => container.querySelector<HTMLElement>('.poi-list-assignment summary')!.click())
      await act(async () => container.querySelector<HTMLInputElement>('.poi-list-assignment input')!.click())
      expect(onSelectPoi).not.toHaveBeenCalled()
      expect(onRouteAssignment).toHaveBeenCalledOnce()
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })
})
