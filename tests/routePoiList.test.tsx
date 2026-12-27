import { act } from 'react'
import { createRef } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RouteList } from '../src/components/routes/RouteList'
import { initialProject } from '../src/domain/project'
import { DEFAULT_SETTINGS } from '../src/domain/settings'
import type { MapPoint, ProjectFile, Route } from '../src/domain/routeModel'

const route: Route = {
  ...initialProject.routes[0],
  id: 'route-a',
  name: 'Waldtour',
  description: 'Eine Tour durch den Wald.',
  nodes: [{ id: 'start', coordinate: [0, 0] }, { id: 'end', coordinate: [2, 0] }],
  geometry: [[0, 0], [2, 0]],
}

const endPoint: MapPoint = {
  id: 'end-point', name: 'Alpha', description: '', coordinate: [1.7, 0],
  source: 'poi', routeIds: ['route-a'], icon: 'camp',
}
const startPoint: MapPoint = {
  id: 'start-point', name: 'Beta', description: '', coordinate: [0.3, 0],
  source: 'poi', routeIds: ['route-a'], icon: 'spring',
}
const middlePoint: MapPoint = {
  id: 'middle-point', name: 'Alpha', description: '', coordinate: [1, 0],
  source: 'poi', routeIds: ['route-a'], icon: 'summit',
}

function createProject(points: MapPoint[] = [endPoint, startPoint, middlePoint]): ProjectFile {
  return { ...initialProject, routes: [route], points, activeRouteId: route.id }
}

function renderRouteList(project: ProjectFile) {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const onSelectPoi = vi.fn()
  const routeCardRefs = { current: new Map<string, HTMLDivElement>() }
  return {
    container,
    onSelectPoi,
    render: async () => {
      await act(async () => {
        root.render(<RouteList
          project={project}
          units={DEFAULT_SETTINGS.units}
          compact={false}
          onCreateRoute={vi.fn()}
          onMoveRoute={vi.fn()}
          openRouteMenu={null}
          setOpenRouteMenu={() => {}}
          routeMenuRef={createRef<HTMLDivElement>()}
          routeMenuPopoverRef={createRef<HTMLDivElement>()}
          routeMenuButtonRef={createRef<HTMLButtonElement>()}
          routeCardRefs={routeCardRefs}
          selectRoute={vi.fn()}
          focusRoute={vi.fn()}
          cycleVisibility={vi.fn()}
          openRouteActions={vi.fn()}
          showRouteProperties={vi.fn()}
          exportRoute={vi.fn()}
          openImageExport={vi.fn()}
          confirmDeleteRoute={vi.fn()}
          selectedPoi={null}
          onSelectPoi={onSelectPoi}
        />)
      })
    },
    unmount: async () => {
      await act(async () => root.unmount())
      container.remove()
    },
  }
}

describe('route POI list', () => {
  afterEach(() => vi.restoreAllMocks())

  it('keeps the route description first and explains an empty assignment list', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const view = renderRouteList(createProject())
    try {
      await view.render()
      const routeCard = view.container.querySelector('.route-card')!
      expect(routeCard.querySelector('.route-card-title')?.textContent).toContain('Waldtour')
      expect(routeCard.querySelector('.route-card-description')?.textContent).toBe(route.description)

      const emptyView = renderRouteList(createProject([]))
      try {
        await emptyView.render()
        const disclosure = emptyView.container.querySelector<HTMLDetailsElement>('.route-pois')!
        expect(disclosure.open).toBe(false)
        expect(disclosure.querySelector('.route-poi-sort')?.parentElement).toBe(disclosure)
        expect(disclosure.querySelector('.route-poi-sort')?.nextElementSibling?.className).toBe('route-poi-content')
        const summary = disclosure.querySelector('summary')!
        expect(summary.tabIndex).toBeGreaterThanOrEqual(0)
        summary.focus()
        expect(document.activeElement).toBe(summary)
        await act(async () => summary.click())
        expect(disclosure.open).toBe(true)
        expect(disclosure.textContent).toContain('Noch keine POIs dieser Tour zugeordnet.')
      } finally {
        await emptyView.unmount()
      }
    } finally {
      await view.unmount()
    }
  })

  it('sorts independently by route position, name, and category with stable ties', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const view = renderRouteList(createProject())
    const names = () => Array.from(view.container.querySelectorAll('.route-poi-item > span:last-child'))
      .map((item) => item.textContent)
    const click = async (selector: string) => {
      await act(async () => view.container.querySelector<HTMLButtonElement>(selector)!.click())
    }
    try {
      await view.render()
      await act(async () => view.container.querySelector('summary')!.click())
      expect(names()).toEqual(['Beta', 'Alpha', 'Alpha'])

      await click('[aria-label="Nach Name sortieren"]')
      expect(names()).toEqual(['Alpha', 'Alpha', 'Beta'])
      expect(Array.from(view.container.querySelectorAll<HTMLButtonElement>('.route-poi-item')).map((item) => item.title))
        .toEqual(['Alpha · Unterkunft', 'Alpha · Info', 'Beta · Wasser'])
      expect(view.container.querySelector('.route-poi-item[aria-label="Alpha, Unterkunft"]')).not.toBeNull()
      expect(view.container.querySelectorAll('.route-poi-item[aria-label="Alpha, Info"]')).toHaveLength(1)
      expect(view.container.querySelector('.route-poi-item svg.route-poi-icon')).not.toBeNull()

      await click('[aria-label="Nach Symbolkategorie sortieren"]')
      expect(names()).toEqual(['Alpha', 'Alpha', 'Beta'])
      expect(Array.from(view.container.querySelectorAll<HTMLButtonElement>('.route-poi-item')).map((item) => item.title))
        .toEqual(['Alpha · Info', 'Alpha · Unterkunft', 'Beta · Wasser'])
      expect(view.container.querySelector('.route-poi-item[aria-label="Alpha, Info"]')).not.toBeNull()

      await click('[aria-label="Sortierreihenfolge aufsteigend"]')
      expect(names()).toEqual(['Beta', 'Alpha', 'Alpha'])
      expect(Array.from(view.container.querySelectorAll<HTMLButtonElement>('.route-poi-item')).map((item) => item.title))
        .toEqual(['Beta · Wasser', 'Alpha · Unterkunft', 'Alpha · Info'])
      expect(view.container.querySelectorAll('.route-poi-sort-button[aria-pressed="true"]')).toHaveLength(1)

      await click('[aria-label="Entlang der Route sortieren"]')
      expect(names()).toEqual(['Beta', 'Alpha', 'Alpha'])
      await click('[aria-label="Entlang der Route sortieren, aufsteigend"]')
      expect(names()).toEqual(['Alpha', 'Alpha', 'Beta'])

      await act(async () => view.container.querySelector<HTMLButtonElement>('.route-poi-item')!.click())
      expect(view.onSelectPoi).toHaveBeenCalledWith(endPoint)
    } finally {
      await view.unmount()
    }
  })

  it('uses stored project order for routes without usable geometry', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const noGeometryRoute = { ...route, geometry: undefined, nodes: [] }
    const view = renderRouteList({
      ...createProject(),
      routes: [noGeometryRoute],
      points: [endPoint, startPoint, middlePoint],
    })
    const names = () => Array.from(view.container.querySelectorAll('.route-poi-item > span:last-child'))
      .map((item) => item.textContent)
    try {
      await view.render()
      await act(async () => view.container.querySelector('summary')!.click())
      expect(names()).toEqual(['Alpha', 'Beta', 'Alpha'])
      const sortByRoute = view.container.querySelector<HTMLButtonElement>('[aria-label="Entlang der Route sortieren, aufsteigend"]')!
      expect(sortByRoute.disabled).toBe(false)
      await act(async () => sortByRoute.click())
      expect(names()).toEqual(['Alpha', 'Beta', 'Alpha'])
      expect(Array.from(view.container.querySelectorAll<HTMLButtonElement>('.route-poi-item')).map((item) => item.title))
        .toEqual(['Alpha · Info', 'Beta · Wasser', 'Alpha · Unterkunft'])
    } finally {
      await view.unmount()
    }
  })

  it('shows shared POIs in each route and calculates their positions independently', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const reverseRoute: Route = {
      ...route,
      id: 'route-b',
      name: 'Rückweg',
      nodes: [{ id: 'reverse-start', coordinate: [2, 0] }, { id: 'reverse-end', coordinate: [0, 0] }],
      geometry: [[2, 0], [0, 0]],
    }
    const sharedPoints = [endPoint, startPoint, middlePoint].map((point) => ({
      ...point,
      routeIds: ['route-a', 'route-b'],
    }))
    const view = renderRouteList({
      ...createProject(sharedPoints),
      routes: [route, reverseRoute],
    })
    const names = (entry: Element) => Array.from(entry.querySelectorAll('.route-poi-item > span:last-child'))
      .map((item) => item.textContent)
    try {
      await view.render()
      const entries = view.container.querySelectorAll('.route-entry')
      for (const entry of entries) {
        await act(async () => entry.querySelector('summary')!.click())
      }
      expect(names(entries[0])).toEqual(['Beta', 'Alpha', 'Alpha'])
      expect(names(entries[1])).toEqual(['Alpha', 'Alpha', 'Beta'])
      expect(Array.from(view.container.querySelectorAll('.route-poi-item'))).toHaveLength(6)
      expect(sharedPoints.map((point) => point.routeIds)).toEqual([
        ['route-a', 'route-b'],
        ['route-a', 'route-b'],
        ['route-a', 'route-b'],
      ])

      const nameSortForFirstRoute = entries[0].querySelector<HTMLButtonElement>('[aria-label="Nach Name sortieren"]')!
      await act(async () => nameSortForFirstRoute.click())
      expect(names(entries[1])).toEqual(['Alpha', 'Alpha', 'Beta'])
      expect(names(entries[0])).toEqual(['Alpha', 'Alpha', 'Beta'])
    } finally {
      await view.unmount()
    }
  })
})
