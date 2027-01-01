import { useCallback, useEffect, useLayoutEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import type { ProjectFile, Route } from '../../domain/routeModel'
import { combineSegments, fallbackSegment, routeSegments, straightSegment, type SegmentResult } from '../../domain/routeSegments'
import type { RoutingAdapter } from '../../domain/routing'
import { recordApplicationIssue } from '../../integrations/desktop/applicationLogging'

type SegmentJob = {
  key: string
  controller: AbortController
  result?: SegmentResult
}

type CompletedRoute = {
  key: string
  geometry: Route['geometry']
  state: 'loading' | 'ready' | 'fallback'
  error?: string
  notified: boolean
}

type RoutingCallbacks = {
  onSuccess: (routeId: string) => void
  onFailure: (routeId: string, message: string) => void
}

function routeKey(route: Route): string {
  return JSON.stringify(routeSegments(route).map((segment) => segment.key))
}

function canRoute(route: Route): boolean {
  return route.editable && route.nodes.length >= 2
}

export function useRouteRouting(
  project: ProjectFile,
  setProject: Dispatch<SetStateAction<ProjectFile>>,
  requestRouteGeometry: RoutingAdapter,
  callbacks: RoutingCallbacks,
  projectGeneration = 0,
  restoration?: { routeId: string },
) {
  const jobs = useRef(new Map<string, Map<string, SegmentJob>>())
  const completed = useRef(new Map<string, CompletedRoute>())
  const finishers = useRef(new Map<string, () => void>())
  const callbacksRef = useRef(callbacks)

  useLayoutEffect(() => {
    for (const routeJobs of jobs.current.values()) {
      for (const job of routeJobs.values()) job.controller.abort()
    }
    jobs.current.clear()
    completed.current.clear()
    finishers.current.clear()
  }, [projectGeneration, requestRouteGeometry])

  useLayoutEffect(() => {
    if (!restoration) return
    const { routeId } = restoration
    jobs.current.get(routeId)?.forEach((job) => job.controller.abort())
    jobs.current.delete(routeId)
    completed.current.delete(routeId)
    finishers.current.delete(routeId)
  }, [restoration])

  useEffect(() => {
    callbacksRef.current = callbacks
  }, [callbacks])

  useEffect(() => {
    const activeRoutes = new Map(project.routes.map((route) => [route.id, route]))
    for (const [routeId, routeJobs] of jobs.current) {
      const current = activeRoutes.get(routeId)
      if (!current || !canRoute(current) || (current.routingState === 'ready' && [...routeJobs.values()].some((job) => !job.result))) {
        for (const job of routeJobs.values()) job.controller.abort()
        jobs.current.delete(routeId)
        completed.current.delete(routeId)
        finishers.current.delete(routeId)
        continue
      }
      const segments = new Map(routeSegments(current).map((segment) => [segment.to.id, segment]))
      for (const [nodeId, job] of routeJobs) {
        if (segments.get(nodeId)?.key !== job.key) {
          job.controller.abort()
          routeJobs.delete(nodeId)
        }
      }
    }

    for (const route of project.routes) {
      if (!canRoute(route) || route.routingState === 'ready') continue
      const segments = routeSegments(route)
      const key = routeKey(route)
      let routeJobs = jobs.current.get(route.id)
      if (!routeJobs) {
        routeJobs = new Map()
        for (const segment of segments) {
          const cached = route.routingSegments?.find((item) => item.nodeId === segment.to.id && item.key === segment.key)
          if (cached) {
            routeJobs.set(segment.to.id, {
              key: cached.key,
              controller: new AbortController(),
              result: { coordinates: cached.coordinates, elevations: cached.elevations, error: cached.error },
            })
          }
        }
        jobs.current.set(route.id, routeJobs)
        // A restored fallback already includes the displayed track and may
        // carry split heights and times. Keep it intact until an explicit retry.
        if (route.routingState === 'fallback' && route.geometry && routeJobs.size === segments.length &&
            route.routingSegments?.some((segment) => segment.error)) {
          completed.current.set(route.id, {
            key, geometry: route.geometry, state: 'fallback', error: route.routingError, notified: false,
          })
        }
      }
      const currentJobs = routeJobs
      const previous = completed.current.get(route.id)
      if (previous?.key !== key) completed.current.delete(route.id)

      const finish = () => {
        if (jobs.current.get(route.id) !== currentJobs) return
        const results = segments.map((segment) => currentJobs.get(segment.to.id)?.result)
        const pending = results.some((result) => !result)
        const combined = combineSegments(results.map((result, index): SegmentResult =>
          result ?? { coordinates: straightSegment(segments[index].from.coordinate, segments[index].to.coordinate) },
        ))
        const failures = results.flatMap((result, index) =>
          result?.error ? [{ nodeId: segments[index].to.id, message: result.error }] : [],
        )
        const state = pending ? 'loading' : failures.length ? 'fallback' : 'ready'
        const error = failures[0]?.message
        const completion: CompletedRoute = { key, geometry: combined.coordinates, state, error, notified: false }
        completed.current.set(route.id, completion)
        setProject((current) => ({
          ...current,
          routes: current.routes.map((item) =>
            item.id === route.id &&
            canRoute(item) &&
            routeKey(item) === key &&
            item.routingState !== 'ready' &&
            jobs.current.get(item.id) === currentJobs &&
            completed.current.get(item.id) === completion
              ? {
                  ...item,
                  geometry: combined.coordinates,
                  elevations: combined.elevations,
                  timestamps: undefined,
                  routingState: state,
                  routingError: error,
                  routingFailures: failures.length ? failures : undefined,
                  routingSegments: segments.flatMap((segment, index) => {
                    const result = results[index]
                    return result ? [{
                      nodeId: segment.to.id,
                      key: segment.key,
                      coordinates: result.coordinates,
                      elevations: result.elevations,
                      error: result.error,
                    }] : []
                  }),
                }
              : item,
          ),
        }))
      }
      finishers.current.set(route.id, finish)

      let pending = false
      for (const segment of segments) {
        let job = currentJobs.get(segment.to.id)
        if (!job) {
          job = { key: segment.key, controller: new AbortController() }
          currentJobs.set(segment.to.id, job)
          if (segment.mode === 'straight') {
            job.result = { coordinates: straightSegment(segment.from.coordinate, segment.to.coordinate) }
          } else {
            const currentJob = job
            requestRouteGeometry(route.type, [segment.from.coordinate, segment.to.coordinate], job.controller.signal).then(
              (result) => {
                if (currentJob.controller.signal.aborted || currentJobs.get(segment.to.id) !== currentJob) return
                currentJob.result = result
                finishers.current.get(route.id)?.()
              },
              (error: unknown) => {
                if (currentJob.controller.signal.aborted || currentJobs.get(segment.to.id) !== currentJob) return
                const message = error instanceof Error && error.message.trim() ? error.message : 'Unbekannter Fehler beim Routing.'
                recordApplicationIssue(message, 'route-routing')
                currentJob.result = {
                  coordinates: fallbackSegment(route, segment),
                  error: message,
                }
                finishers.current.get(route.id)?.()
              },
            )
          }
        }
        if (!job.result) pending = true
      }
      if (pending) {
        if (route.routingState !== 'loading' || previous?.key !== key) {
          if (segments.some((segment) => currentJobs.get(segment.to.id)?.result)) {
            finish()
          } else if (route.routingState !== 'loading') {
            setProject((current) => ({
              ...current,
              routes: current.routes.map((item) =>
                item.id === route.id && canRoute(item) && routeKey(item) === key && item.routingState !== 'ready'
                  ? { ...item, routingState: 'loading', routingError: undefined, routingFailures: undefined }
                  : item,
              ),
            }))
          }
        }
      } else if (!previous || previous.key !== key || previous.state === 'loading') {
        finish()
      }
    }
  }, [project.routes, projectGeneration, requestRouteGeometry, restoration, setProject])

  useEffect(() => {
    for (const route of project.routes) {
      const result = completed.current.get(route.id)
      if (!result || result.state === 'loading' || result.notified || routeKey(route) !== result.key ||
          route.geometry !== result.geometry || route.routingState !== result.state) continue
      result.notified = true
      if (result.state === 'fallback' && result.error) callbacksRef.current.onFailure(route.id, result.error)
      else callbacksRef.current.onSuccess(route.id)
    }
  }, [project.routes])

  useEffect(() => () => {
    for (const routeJobs of jobs.current.values()) {
      for (const job of routeJobs.values()) job.controller.abort()
    }
    jobs.current.clear()
    completed.current.clear()
    finishers.current.clear()
  }, [])

  return useCallback((routeId: string, nodeId?: string) => {
    const routeJobs = jobs.current.get(routeId)
    if (routeJobs) {
      const hasFailures = [...routeJobs.values()].some((entry) => entry.result?.error)
      for (const [id, job] of routeJobs) {
        if (nodeId ? id === nodeId : !job.result || job.result.error || !hasFailures) {
          job.controller.abort()
          routeJobs.delete(id)
        }
      }
    }
    completed.current.delete(routeId)
    setProject((current) => ({
      ...current,
      routes: current.routes.map((route) =>
        route.id === routeId && canRoute(route)
          ? { ...route, routingState: 'idle', routingError: undefined, routingFailures: undefined }
          : route,
      ),
    }))
  }, [setProject])
}
