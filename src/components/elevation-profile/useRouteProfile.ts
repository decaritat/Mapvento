import { useCallback, useMemo, useState } from 'react'
import { routeMetrics } from '../../domain/routeMetrics'
import type { Route } from '../../domain/routeModel'
import { analyzeSection, profileTimes, type ProfileRange } from '../../domain/routeSection'

export function useRouteProfile(route: Route | undefined, expanded: boolean) {
  const full = useMemo(() => route && routeMetrics(route), [route])
  const times = useMemo(() => route && full && expanded ? profileTimes(route, full.distances) : null,
    [route, full, expanded])
  const [selection, setSelection] = useState<{ route: Route; range: ProfileRange } | null>(null)
  const range = selection && expanded && route && selection.route.id === route.id &&
    selection.route.geometry === route.geometry && selection.route.nodes === route.nodes
    ? selection.range : null
  if (selection && !range) setSelection(null)

  const section = useMemo(() => route && full && range ? analyzeSection(route, full, range, times) : null,
    [route, full, range, times])
  const setRange = useCallback((next: ProfileRange | null) => {
    setSelection(route && next ? { route, range: next } : null)
  }, [route])
  return { full, section, range, setRange }
}

export type RouteProfile = ReturnType<typeof useRouteProfile>
