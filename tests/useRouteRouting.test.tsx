import { act, StrictMode, useLayoutEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initialProject, normalizeProject } from '../src/domain/project'
import { splitRoute } from '../src/domain/routeSplit'
import { withRoutingInputs } from '../src/domain/routeSegments'
import { hasRecordedElevations } from '../src/domain/elevation'
import { getRouteCoordinates, type Coordinate, type ProjectFile, type Route } from '../src/domain/routeModel'
import { useRouteRouting } from '../src/features/route-routing/useRouteRouting'
import type { RouteGeometry, RoutingAdapter } from '../src/domain/routing'
import { recordApplicationIssue } from '../src/integrations/desktop/applicationLogging'

vi.mock('../src/integrations/desktop/applicationLogging', () => ({ recordApplicationIssue: vi.fn() }))

type Request = {
  signal: AbortSignal
  resolve: (geometry: RouteGeometry) => void
  reject: (error: Error) => void
}

const route: Route = {
  ...initialProject.routes[0],
  nodes: [
    { id: 'one', coordinate: [13, 52] },
    { id: 'two', coordinate: [14, 53] },
  ],
  routingState: 'idle',
}

describe('routing lifecycle', () => {
  let requests: Request[]
  const adapter = vi.fn<RoutingAdapter>((_type, _coordinates, signal) =>
    new Promise((resolve, reject) => requests.push({ signal, resolve, reject })),
  )
  let root: Root
  let container: HTMLDivElement
  let project: ProjectFile
  let setProject: Dispatch<SetStateAction<ProjectFile>>
  let retry: (id: string, nodeId?: string) => void
  const onSuccess = vi.fn()
  const onFailure = vi.fn()

  function Harness({ initial, generation = 0 }: { initial: ProjectFile; generation?: number }) {
    const [current, setCurrent] = useState(initial)
    const retryCurrent = useRouteRouting(current, setCurrent, adapter, { onSuccess, onFailure }, generation)
    useLayoutEffect(() => {
      project = current
      setProject = setCurrent
      retry = retryCurrent
    }, [current, retryCurrent])
    return null
  }

  async function mount(routes: Route[], strict = false) {
    const initial = { ...initialProject, routes, activeRouteId: routes[0]?.id ?? '' }
    await act(async () => {
      root.render(strict ? <StrictMode><Harness initial={initial} /></StrictMode> : <Harness initial={initial} />)
    })
  }

  async function changeRoute(id: string, change: (item: Route) => Route) {
    await act(async () => {
      setProject((current) => ({
        ...current,
        routes: current.routes.map((item) => item.id === id ? change(item) : item),
      }))
    })
  }

  async function resolve(index: number, coordinates: Coordinate[] = [[13, 52], [14, 53]], elevations?: number[]) {
    await act(async () => requests[index].resolve({ coordinates, elevations }))
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    requests = []
    onSuccess.mockReset()
    onFailure.mockReset()
    adapter.mockClear()
    vi.mocked(recordApplicationIssue).mockClear()
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  it('keeps an active request through metadata changes and applies the result to the latest route', async () => {
    await mount([route])
    expect(project.routes[0].routingState).toBe('loading')
    await changeRoute(route.id, (item) => ({
      ...item,
      name: 'Updated',
      description: 'Edited while routing',
      color: '#123456',
      showDistanceMarkers: true,
      distanceMarkerMode: 'manual',
      distanceMarkerStepKm: 2,
    }))
    expect(requests).toHaveLength(1)
    expect(requests[0].signal.aborted).toBe(false)
    expect(adapter).toHaveBeenCalledWith('hiking', [[13, 52], [14, 53]], requests[0].signal)
    await resolve(0, [[13, 52], [14, 53]], [100, 200])
    expect(project.routes[0]).toMatchObject({
      name: 'Updated',
      color: '#123456',
      description: 'Edited while routing',
      showDistanceMarkers: true,
      routingState: 'ready',
      geometry: [[13, 52], [14, 53]],
      elevations: [100, 200],
    })
    expect(onSuccess).toHaveBeenCalledOnce()
  })

  it('replaces only the changed route and ignores a late stale response', async () => {
    const other = { ...route, id: 'other' }
    await mount([route, other])
    expect(requests).toHaveLength(2)
    await changeRoute(route.id, (item) => ({
      ...item,
      nodes: [{ id: 'one', coordinate: [10, 50] }, item.nodes[1]],
      routingState: 'idle',
    }))
    expect(requests).toHaveLength(3)
    expect(requests[0].signal.aborted).toBe(true)
    expect(requests[1].signal.aborted).toBe(false)
    await resolve(2, [[10, 50], [14, 53]], [25, 30])
    await resolve(0, [[13, 52], [14, 53]], [1, 2])
    expect(project.routes[0].geometry).toEqual([[10, 50], [14, 53]])
    expect(project.routes[0].elevations).toEqual([25, 30])
    expect(project.routes[1].routingState).toBe('loading')
    await resolve(1)
    expect(project.routes[1].routingState).toBe('ready')
    expect(onSuccess).toHaveBeenCalledTimes(2)
  })

  it('replaces a pending job when the route type changes', async () => {
    await mount([route])
    await changeRoute(route.id, (item) => ({ ...item, type: 'cycling', routingState: 'idle' }))
    expect(requests).toHaveLength(2)
    expect(requests[0].signal.aborted).toBe(true)
    await act(async () => requests[0].reject(new TypeError('obsolete request')))
    expect(recordApplicationIssue).not.toHaveBeenCalled()
    expect(onFailure).not.toHaveBeenCalled()
    await resolve(1)
    expect(project.routes[0]).toMatchObject({ type: 'cycling', routingState: 'ready' })
  })

  it('does not recalculate a restored ready route until explicitly retried', async () => {
    const restored: Route = {
      ...route,
      routingState: 'ready',
      geometry: [[13, 52], [14, 53]],
    }
    await mount([restored])
    await changeRoute(route.id, (item) => ({ ...item, description: 'Updated' }))
    expect(requests).toHaveLength(0)
    await act(async () => retry(route.id))
    expect(requests).toHaveLength(1)
    expect(project.routes[0].routingState).toBe('loading')
    await resolve(0)
    expect(project.routes[0].routingState).toBe('ready')
  })

  it('retries only the selected route even when its coordinates are unchanged', async () => {
    await mount([route, { ...route, id: 'other' }])
    await act(async () => retry(route.id))
    expect(requests).toHaveLength(3)
    expect(requests[0].signal.aborted).toBe(true)
    expect(requests[1].signal.aborted).toBe(false)
    await resolve(0, [[1, 1], [2, 2]])
    expect(project.routes[0].routingState).toBe('loading')
    await resolve(2)
    expect(project.routes[0].routingState).toBe('ready')
    expect(project.routes[1].routingState).toBe('loading')
  })

  it('uses the direct fallback and retries a failed job without restarting other routes', async () => {
    await mount([route, { ...route, id: 'other' }])
    await act(async () => requests[0].reject(new Error('Keine Verbindung')))
    expect(recordApplicationIssue).toHaveBeenCalledExactlyOnceWith('Keine Verbindung', 'route-routing')
    expect(project.routes[0]).toMatchObject({
      routingState: 'fallback',
      geometry: getRouteCoordinates(route),
      routingError: 'Keine Verbindung',
    })
    expect(onFailure).toHaveBeenCalledOnce()
    expect(onFailure.mock.calls[0][0]).toBe(route.id)
    await changeRoute(route.id, (item) => ({ ...item, color: '#fedcba' }))
    expect(requests).toHaveLength(2)
    await act(async () => retry(route.id))
    expect(requests).toHaveLength(3)
    expect(requests[1].signal.aborted).toBe(false)
    await resolve(2)
    expect(project.routes[0]).toMatchObject({ routingState: 'ready', color: '#fedcba' })
  })

  it('reports routing failures even when the original error has no message', async () => {
    await mount([route])
    await act(async () => requests[0].reject(new Error('')))
    expect(project.routes[0]).toMatchObject({
      routingState: 'fallback',
      routingError: 'Unbekannter Fehler beim Routing.',
    })
    expect(onFailure).toHaveBeenCalledOnce()
  })

  it('combines straight and routed segments and retries only a failed segment', async () => {
    await mount([{
      ...route,
      nodes: [
        { id: 'one', coordinate: [13, 52] },
        { id: 'two', coordinate: [14, 53] },
        { id: 'three', coordinate: [15, 54], segmentMode: 'straight' },
        { id: 'four', coordinate: [16, 55] },
      ],
    }])
    expect(requests).toHaveLength(2)
    await resolve(0, [[13, 52], [13.5, 52.7], [14, 53]], [50, 75, 100])
    await act(async () => requests[1].reject(new TypeError('network')))
    expect(project.routes[0].routingState).toBe('fallback')
    expect(project.routes[0].routingFailures).toEqual([
      { nodeId: 'four', message: 'network' },
    ])
    expect(project.routes[0].geometry).toContainEqual([13.5, 52.7])
    expect(project.routes[0].geometry).toContainEqual([15, 54])
    expect(project.routes[0].elevations).toBeUndefined()

    const restored = normalizeProject(JSON.parse(JSON.stringify(project)))
    await act(async () => root.unmount())
    root = createRoot(container)
    await act(async () => root.render(<Harness initial={restored} />))
    expect(requests).toHaveLength(2)

    await act(async () => retry(route.id, 'four'))
    expect(requests).toHaveLength(3)
    expect(project.routes[0].geometry).toContainEqual([13.5, 52.7])
    await resolve(2, [[15, 54], [16, 55]], [300, 350])
    expect(project.routes[0]).toMatchObject({ routingState: 'ready' })
    expect(project.routes[0].geometry).toContainEqual([13.5, 52.7])
    expect(project.routes[0].routingFailures).toBeUndefined()
  })

  it('publishes completed segments while other requests remain pending', async () => {
    await mount([{
      ...route,
      nodes: [...route.nodes, { id: 'three', coordinate: [15, 54] }],
    }])
    await resolve(0, [[13, 52], [13.5, 52.7], [14, 53]], [50, 75, 100])
    expect(project.routes[0].routingState).toBe('loading')
    expect(project.routes[0].geometry).toContainEqual([13.5, 52.7])
    expect(project.routes[0].geometry?.at(-1)).toEqual([15, 54])
    expect(project.routes[0].elevations).toBeUndefined()
    expect(project.routes[0].routingSegments?.map((segment) => segment.nodeId)).toEqual(['two'])
    expect(onSuccess).not.toHaveBeenCalled()
    await changeRoute(route.id, (item) => ({ ...item, name: 'Updated' }))
    expect(requests).toHaveLength(2)
    expect(requests[1].signal.aborted).toBe(false)
    await resolve(1, [[14, 53], [15, 54]], [100, 150])
    expect(project.routes[0]).toMatchObject({
      name: 'Updated',
      routingState: 'ready',
      geometry: [[13, 52], [13.5, 52.7], [14, 53], [15, 54]],
      elevations: [50, 75, 100, 150],
    })
    expect(onSuccess).toHaveBeenCalledOnce()
  })

  it('retains a failed segment while another is pending and retries only the failure', async () => {
    await mount([{
      ...route,
      nodes: [...route.nodes, { id: 'three', coordinate: [15, 54] }],
    }])
    await act(async () => requests[0].reject(new TypeError('network')))
    expect(project.routes[0].routingState).toBe('loading')
    expect(project.routes[0].routingFailures).toEqual([
      { nodeId: 'two', message: 'network' },
    ])
    expect(requests[1].signal.aborted).toBe(false)
    await resolve(1, [[14, 53], [14.5, 53.7], [15, 54]])
    expect(project.routes[0].routingState).toBe('fallback')
    expect(project.routes[0].geometry).toContainEqual([14.5, 53.7])
    expect(onFailure).toHaveBeenCalledOnce()
    await act(async () => retry(route.id, 'two'))
    expect(requests).toHaveLength(3)
    await resolve(2, [[13, 52], [13.5, 52.7], [14, 53]])
    expect(project.routes[0].routingState).toBe('ready')
    expect(project.routes[0].geometry).toContainEqual([14.5, 53.7])
  })

  it('keeps unchanged segment requests running when another segment changes', async () => {
    await mount([{
      ...route,
      nodes: [
        { id: 'one', coordinate: [13, 52] },
        { id: 'two', coordinate: [14, 53] },
        { id: 'three', coordinate: [15, 54] },
        { id: 'four', coordinate: [16, 55] },
      ],
    }])
    expect(requests).toHaveLength(3)
    await changeRoute(route.id, (item) => ({
      ...item,
      nodes: item.nodes.map((node) => node.id === 'four' ? { ...node, coordinate: [17, 55] } : node),
      routingState: 'idle',
    }))
    expect(requests).toHaveLength(4)
    expect(requests[0].signal.aborted).toBe(false)
    expect(requests[1].signal.aborted).toBe(false)
    expect(requests[2].signal.aborted).toBe(true)
    await resolve(0, [[13, 52], [14, 53]])
    await resolve(1, [[14, 53], [15, 54]])
    await resolve(3, [[15, 54], [17, 55]])
    expect(project.routes[0]).toMatchObject({ routingState: 'ready' })
    expect(project.routes[0].geometry?.at(-1)).toEqual([17, 55])
  })

  it('reopens split fallback and straight sections intact and only requests a new segment on edit', async () => {
    const source: Route = {
      ...route, routingState: 'fallback', routingError: 'Offline',
      routingFailures: [{ nodeId: 'two', message: 'Offline' }],
      nodes: [...route.nodes, { id: 'three', coordinate: [15, 54], segmentMode: 'straight' }],
      geometry: [[13, 52], [14, 53], [14.6, 53.6], [15, 54]],
      timestamps: ['2026-01-01T10:00Z', '2026-01-01T11:00Z', null, '2026-01-01T12:00Z'],
    }
    const parts = splitRoute({ ...initialProject, routes: [source] }, 50, { keep: false, assignment: 'auto' })
    await mount(normalizeProject(JSON.parse(JSON.stringify(parts))).routes)
    expect(requests).toHaveLength(0)
    const second = project.routes[1]
    expect(hasRecordedElevations(second)).toBe(false)
    expect(second.timestamps).toEqual(parts.routes[1].timestamps)
    expect(second.elevations).toEqual(parts.routes[1].elevations)
    await changeRoute(second.id, (item) => withRoutingInputs(item, [...item.nodes, { id: 'new', coordinate: [16, 55] }]))
    expect(requests).toHaveLength(1)
    await resolve(0, [[15, 54], [16, 55]])
    expect(project.routes[1].geometry).toEqual([...second.geometry!, [16, 55]])
  })

  it('builds a straight-only route without a routing request', async () => {
    await mount([{ ...route, nodes: [route.nodes[0], { ...route.nodes[1], segmentMode: 'straight' }] }])
    expect(requests).toHaveLength(0)
    expect(project.routes[0]).toMatchObject({ routingState: 'ready' })
    expect(project.routes[0].geometry).toHaveLength(13)
    expect(project.routes[0].geometry?.at(-1)).toEqual([14, 53])
  })

  it('clears old timestamps when a new route geometry is applied', async () => {
    await mount([{
      ...route,
      geometry: [[13, 52], [14, 53]],
      timestamps: ['2025-01-01T10:00:00Z', '2025-01-01T11:00:00Z'],
    }])
    await resolve(0, [[13, 52], [13.5, 52.5], [14, 53]], [1, 2, 3])
    expect(project.routes[0].geometry).toHaveLength(3)
    expect(project.routes[0].timestamps).toBeUndefined()
  })

  it('aborts removed and read-only routes and disregards their late results', async () => {
    await mount([route, { ...route, id: 'other' }])
    await act(async () => setProject((current) => ({
      ...current,
      routes: current.routes.filter((item) => item.id !== route.id)
        .map((item) => ({ ...item, editable: false })),
      activeRouteId: 'other',
    })))
    expect(requests[0].signal.aborted).toBe(true)
    expect(requests[1].signal.aborted).toBe(true)
    await resolve(0)
    await resolve(1)
    expect(project.routes).toHaveLength(1)
    expect(project.routes[0].geometry).toBeUndefined()
    expect(onSuccess).not.toHaveBeenCalled()
    expect(onFailure).not.toHaveBeenCalled()
  })

  it('aborts a job when fewer than two nodes remain', async () => {
    await mount([route])
    await changeRoute(route.id, (item) => ({ ...item, nodes: [item.nodes[0]], routingState: 'idle' }))
    expect(requests[0].signal.aborted).toBe(true)
    await resolve(0)
    expect(requests).toHaveLength(1)
    expect(project.routes[0].geometry).toBeUndefined()
    expect(onSuccess).not.toHaveBeenCalled()
  })

  it('does not replace a newly imported ready route with an older pending result', async () => {
    await mount([route])
    const importedGeometry: Coordinate[] = [[13, 52], [13.5, 52.5], [14, 53]]
    await changeRoute(route.id, (item) => ({
      ...item,
      name: 'Imported',
      geometry: importedGeometry,
      routingState: 'ready',
    }))
    expect(requests[0].signal.aborted).toBe(true)
    await resolve(0)
    expect(project.routes[0]).toMatchObject({ name: 'Imported', geometry: importedGeometry })
    expect(onSuccess).not.toHaveBeenCalled()
  })

  it('cancels work from a replaced project even when its route inputs match', async () => {
    await mount([route])
    await act(async () => {
      setProject((current) => ({
        ...current,
        name: 'Imported',
        routes: current.routes.map((item) => ({ ...item, name: 'Imported route' })),
      }))
      root.render(<Harness initial={initialProject} generation={1} />)
    })
    expect(requests).toHaveLength(2)
    expect(requests[0].signal.aborted).toBe(true)
    await resolve(0, [[1, 1], [2, 2]])
    expect(project.routes[0].routingState).toBe('loading')
    await resolve(1)
    expect(project.routes[0]).toMatchObject({ name: 'Imported route', routingState: 'ready' })
  })

  it('aborts pending work on unmount and tolerates late completion', async () => {
    await mount([route])
    await act(async () => root.unmount())
    expect(requests[0].signal.aborted).toBe(true)
    await resolve(0)
    expect(onSuccess).not.toHaveBeenCalled()
    expect(onFailure).not.toHaveBeenCalled()
  })

  it('recovers correctly after StrictMode effect cleanup', async () => {
    await mount([route], true)
    expect(requests).toHaveLength(2)
    expect(requests[0].signal.aborted).toBe(true)
    expect(requests[1].signal.aborted).toBe(false)
    await resolve(0, [[1, 1], [2, 2]])
    await resolve(1)
    expect(project.routes[0].geometry).toEqual([[13, 52], [14, 53]])
    expect(onSuccess).toHaveBeenCalledOnce()
  })
})
