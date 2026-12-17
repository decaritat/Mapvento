import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { formatNumber } from '../../domain/numberFormat'
import type { ProfileRange } from '../../domain/routeSection'
import { distanceInUnit, type Units } from '../../domain/settings'
import type { RouteProfile } from './useRouteProfile'

export type Boundary = keyof ProfileRange

export function rangeDistance(km: number, unit: Units['distance'], span: number) {
  const precision = Math.min(8, Math.max(2, Math.ceil(-Math.log10(distanceInUnit(span, unit)))))
  return formatNumber(distanceInUnit(km, unit), 0, precision)
}

type Drag = {
  distances: number[]
  pointerId: number
  x: number
  origin: number
  kmPerPixel: number
  previous: RouteProfile['section']
  boundary?: Boundary
  detail: boolean
}

export function limits(range: ProfileRange, boundary: Boundary, length: number) {
  const gap = Math.min(0.001, range.end - range.start)
  return boundary === 'start'
    ? { min: 0, max: range.end - gap }
    : { min: range.start + gap, max: length }
}

export function useProfileRange(profile: RouteProfile, clearPoint: () => void) {
  const { full, range, section, setRange } = profile
  const length = full?.length ?? 0
  const [detail, setDetail] = useState(false)
  const [drag, setDrag] = useState<Drag | null>(null)
  const moved = useRef(false)
  const detailSection = detail && section ? (drag?.detail ? drag.previous : section) : null

  if (!section && detail) setDetail(false)
  if (drag && drag.distances !== full?.distances) setDrag(null)

  function changeRange(next: ProfileRange | null) {
    clearPoint()
    setRange(next)
    if (!next) setDetail(false)
  }

  function moveBoundary(boundary: Boundary, distance: number) {
    const current = range ?? { start: 0, end: length }
    const { min, max } = limits(current, boundary, length)
    changeRange({ ...current, [boundary]: Math.max(min, Math.min(max, distance)) })
  }

  function startDrag(event: PointerEvent, origin: number, width: number, boundary?: Boundary) {
    if (event.button !== 0 || drag || width <= 0 || !full?.hasRoute) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    moved.current = false
    const inDetail = Boolean(detailSection && !boundary)
    setDrag({
      distances: full.distances,
      pointerId: event.pointerId, x: event.clientX, previous: section, origin: Math.min(length, origin), boundary,
      detail: inDetail, kmPerPixel: (inDetail && detailSection ? detailSection.metrics.length : length) / width,
    })
  }

  function updateDrag(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return
    const dx = event.clientX - drag.x
    if (!moved.current && Math.abs(dx) < (drag.boundary ? 1 : 4)) return
    moved.current = true
    const position = drag.origin + dx * drag.kmPerPixel
    if (drag.boundary) {
      moveBoundary(drag.boundary, position)
    } else {
      const bounds = drag.detail ? drag.previous?.range : null
      const target = Math.min(bounds?.end ?? length, Math.max(bounds?.start ?? 0, position))
      if (Math.abs(target - drag.origin) >= 0.000001) {
        changeRange({ start: Math.min(drag.origin, target), end: Math.max(drag.origin, target) })
      } else {
        changeRange(drag.previous?.range ?? null)
      }
    }
  }

  const cancelDrag = useCallback(() => {
    if (!drag) return
    if (moved.current) setRange(drag.previous?.range ?? null)
    moved.current = true
    setDrag(null)
  }, [drag, setRange])

  useEffect(() => {
    if (!drag) return
    window.addEventListener('blur', cancelDrag)
    return () => window.removeEventListener('blur', cancelDrag)
  }, [drag, cancelDrag])

  return {
    detailSection, changeRange, moveBoundary, startDrag, cancelDrag, drag,
    toggleDetail() {
      clearPoint()
      setDetail(!detail)
    },
    suppressClick: () => moved.current,
    dragEvents: {
      onPointerMove: updateDrag,
      onPointerUp(event: PointerEvent) {
        if (!drag || event.pointerId !== drag.pointerId) return
        updateDrag(event)
        setDrag(null)
      },
      onPointerCancel: cancelDrag,
      onLostPointerCapture: cancelDrag,
    },
  }
}
