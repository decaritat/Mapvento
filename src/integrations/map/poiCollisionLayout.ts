export type PoiLabelSide = 'left' | 'right' | 'top' | 'bottom'

export type PoiPlacement = {
  rotation: 0 | 90 | 180 | 270
  labelSide: PoiLabelSide
}

export type ScreenPoint = { x: number; y: number }

export type PoiLayoutPoint = {
  id: string
  x: number
  y: number
  labelWidth: number
  labelHeight: number
  previous?: PoiPlacement
}

export type PoiRoutePath = {
  points: ScreenPoint[]
  width: number
}

type Bounds = { left: number; top: number; right: number; bottom: number }
export type PoiMarkerGeometry = {
  bounds: Bounds
  center: ScreenPoint
}
type Candidate = {
  placement: PoiPlacement
  shapes: ScreenPoint[][]
  bounds: Bounds
  routeCoverage: number
  selfOverlap: number
  preference: number
}

const rotations = [0, 90, 180, 270] as const
const labelSides: PoiLabelSide[] = ['right', 'left', 'top', 'bottom']
const epsilon = 1e-6

function polygonArea(polygon: ScreenPoint[]) {
  let area = 0
  for (let index = 0; index < polygon.length; index += 1) {
    const current = polygon[index]
    const next = polygon[(index + 1) % polygon.length]
    area += current.x * next.y - next.x * current.y
  }
  return area / 2
}

function rotateAroundAnchor(point: ScreenPoint, anchor: ScreenPoint, degrees: number): ScreenPoint {
  const radians = (degrees * Math.PI) / 180
  const x = point.x - anchor.x
  const y = point.y - anchor.y
  return {
    x: anchor.x + x * Math.cos(radians) - y * Math.sin(radians),
    y: anchor.y + x * Math.sin(radians) + y * Math.cos(radians),
  }
}

function iconPolygon(anchor: ScreenPoint, rotation: number): ScreenPoint[] {
  const base = [
    { x: -14, y: -36 },
    { x: 14, y: -36 },
    { x: 14, y: -8 },
    { x: 7, y: -8 },
    { x: 0, y: 0 },
    { x: -7, y: -8 },
    { x: -14, y: -8 },
  ]
  return base.map((point) =>
    rotateAroundAnchor({ x: anchor.x + point.x, y: anchor.y + point.y }, anchor, rotation),
  )
}

export function poiMarkerGeometry(rotation: PoiPlacement['rotation']): PoiMarkerGeometry {
  const polygon = iconPolygon({ x: 0, y: 0 }, rotation)
  return {
    bounds: boundsFor([polygon]),
    center: rotateAroundAnchor({ x: 0, y: -22 }, { x: 0, y: 0 }, rotation),
  }
}

function labelPolygon(point: PoiLayoutPoint, rotation: PoiPlacement['rotation'], side: PoiLabelSide): ScreenPoint[] {
  const geometry = poiMarkerGeometry(rotation)
  let left: number
  let top: number
  if (side === 'right') {
    left = point.x + geometry.bounds.right + 6
    top = point.y + geometry.center.y - point.labelHeight / 2
  } else if (side === 'left') {
    left = point.x + geometry.bounds.left - 6 - point.labelWidth
    top = point.y + geometry.center.y - point.labelHeight / 2
  } else if (side === 'top') {
    left = point.x + geometry.center.x - point.labelWidth / 2
    top = point.y + geometry.bounds.top - 6 - point.labelHeight
  } else {
    left = point.x + geometry.center.x - point.labelWidth / 2
    top = point.y + geometry.bounds.bottom + 6
  }
  return [
    { x: left, y: top },
    { x: left + point.labelWidth, y: top },
    { x: left + point.labelWidth, y: top + point.labelHeight },
    { x: left, y: top + point.labelHeight },
  ]
}

function boundsFor(shapes: ScreenPoint[][]): Bounds {
  const points = shapes.flat()
  return {
    left: Math.min(...points.map((point) => point.x)),
    top: Math.min(...points.map((point) => point.y)),
    right: Math.max(...points.map((point) => point.x)),
    bottom: Math.max(...points.map((point) => point.y)),
  }
}

function boundsOverlap(a: Bounds, b: Bounds) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

function inflatePolygon(polygon: ScreenPoint[], distance: number): ScreenPoint[] {
  if (distance <= 0) return polygon
  const orientation = Math.sign(polygonArea(polygon)) || 1
  const shiftedEdges = polygon.map((start, index) => {
    const end = polygon[(index + 1) % polygon.length]
    const dx = end.x - start.x
    const dy = end.y - start.y
    const length = Math.hypot(dx, dy) || 1
    const nx = (orientation * dy) / length
    const ny = (-orientation * dx) / length
    return {
      start: { x: start.x + nx * distance, y: start.y + ny * distance },
      direction: { x: dx, y: dy },
    }
  })
  return shiftedEdges.map((edge, index) => {
    const previous = shiftedEdges[(index + shiftedEdges.length - 1) % shiftedEdges.length]
    const cross = previous.direction.x * edge.direction.y - previous.direction.y * edge.direction.x
    if (Math.abs(cross) < epsilon) return edge.start
    const dx = edge.start.x - previous.start.x
    const dy = edge.start.y - previous.start.y
    const t = (dx * edge.direction.y - dy * edge.direction.x) / cross
    return {
      x: previous.start.x + t * previous.direction.x,
      y: previous.start.y + t * previous.direction.y,
    }
  })
}

function segmentIntervalInsidePolygon(
  start: ScreenPoint,
  end: ScreenPoint,
  polygon: ScreenPoint[],
): [number, number] | null {
  const orientation = Math.sign(polygonArea(polygon)) || 1
  let startRatio = 0
  let endRatio = 1
  for (let index = 0; index < polygon.length; index += 1) {
    const edgeStart = polygon[index]
    const edgeEnd = polygon[(index + 1) % polygon.length]
    const edgeX = edgeEnd.x - edgeStart.x
    const edgeY = edgeEnd.y - edgeStart.y
    const startX = start.x - edgeStart.x
    const startY = start.y - edgeStart.y
    const directionX = end.x - start.x
    const directionY = end.y - start.y
    const valueAtStart = orientation * (edgeX * startY - edgeY * startX)
    const valueAlong = orientation * (edgeX * directionY - edgeY * directionX)
    if (Math.abs(valueAlong) < epsilon) {
      if (valueAtStart < 0) return null
      continue
    }
    const crossing = -valueAtStart / valueAlong
    if (valueAlong > 0) startRatio = Math.max(startRatio, crossing)
    else endRatio = Math.min(endRatio, crossing)
    if (startRatio >= endRatio) return null
  }
  return [Math.max(0, startRatio), Math.min(1, endRatio)]
}

function routeCoverage(shapes: ScreenPoint[][], routes: PoiRoutePath[]) {
  let coverage = 0
  for (const route of routes) {
    const halfWidth = Math.max(0, route.width) / 2
    const expandedShapes = shapes.map((shape) => inflatePolygon(shape, halfWidth))
    const shapeBounds = expandedShapes.map((shape) => boundsFor([shape]))
    for (let index = 1; index < route.points.length; index += 1) {
      const start = route.points[index - 1]
      const end = route.points[index]
      const segmentBounds = {
        left: Math.min(start.x, end.x),
        top: Math.min(start.y, end.y),
        right: Math.max(start.x, end.x),
        bottom: Math.max(start.y, end.y),
      }
      const ranges: Array<[number, number]> = []
      for (let shapeIndex = 0; shapeIndex < expandedShapes.length; shapeIndex += 1) {
        if (boundsOverlap(shapeBounds[shapeIndex], segmentBounds)) {
          const range = segmentIntervalInsidePolygon(start, end, expandedShapes[shapeIndex])
          if (range) ranges.push(range)
        }
      }
      ranges.sort((a, b) => a[0] - b[0])
      let coveredEnd = -1
      let coveredLength = 0
      for (const [rangeStart, rangeEnd] of ranges) {
        if (rangeEnd <= coveredEnd) continue
        coveredLength += rangeEnd - Math.max(rangeStart, coveredEnd)
        coveredEnd = rangeEnd
      }
      coverage += coveredLength * Math.hypot(end.x - start.x, end.y - start.y) * route.width
    }
  }
  return coverage
}

function polygonIntersectionArea(subject: ScreenPoint[], clip: ScreenPoint[]) {
  const orientation = Math.sign(polygonArea(clip)) || 1
  let output = subject
  for (let index = 0; index < clip.length; index += 1) {
    const edgeStart = clip[index]
    const edgeEnd = clip[(index + 1) % clip.length]
    const edgeX = edgeEnd.x - edgeStart.x
    const edgeY = edgeEnd.y - edgeStart.y
    const input = output
    output = []
    if (input.length === 0) break
    let previous = input[input.length - 1]
    let previousValue = orientation * (
      edgeX * (previous.y - edgeStart.y) - edgeY * (previous.x - edgeStart.x)
    )
    for (const current of input) {
      const currentValue = orientation * (
        edgeX * (current.y - edgeStart.y) - edgeY * (current.x - edgeStart.x)
      )
      if ((currentValue >= 0) !== (previousValue >= 0)) {
        const ratio = previousValue / (previousValue - currentValue)
        output.push({
          x: previous.x + ratio * (current.x - previous.x),
          y: previous.y + ratio * (current.y - previous.y),
        })
      }
      if (currentValue >= 0) output.push(current)
      previous = current
      previousValue = currentValue
    }
  }
  return output.length < 3 ? 0 : Math.abs(polygonArea(output))
}

function overlapArea(a: Candidate, b: Candidate) {
  if (!boundsOverlap(a.bounds, b.bounds)) return 0
  let area = 0
  for (const shapeA of a.shapes) {
    for (const shapeB of b.shapes) area += polygonIntersectionArea(shapeA, shapeB)
  }
  return area
}

function samePlacement(a: PoiPlacement | undefined, b: PoiPlacement) {
  return a?.rotation === b.rotation && a.labelSide === b.labelSide
}

function candidatesFor(point: PoiLayoutPoint, routes: PoiRoutePath[]): Candidate[] {
  const candidates: Candidate[] = []
  for (const rotation of rotations) {
    for (const labelSide of labelSides) {
      const placement = { rotation, labelSide }
      const shapes = [
        iconPolygon({ x: point.x, y: point.y }, rotation),
        labelPolygon(point, rotation, labelSide),
      ]
      candidates.push({
        placement,
        shapes,
        bounds: boundsFor(shapes),
        routeCoverage: routeCoverage(shapes, routes),
        selfOverlap: polygonIntersectionArea(shapes[0], shapes[1]),
        preference: point.previous
          ? Number(!samePlacement(point.previous, placement)) * 2 +
            Number(!samePlacement({ rotation: 0, labelSide: 'right' }, placement))
          : Number(!samePlacement({ rotation: 0, labelSide: 'right' }, placement)),
      })
    }
  }
  return candidates
}

function connectedGroups(candidates: Candidate[][]) {
  const groups: number[][] = []
  const visited = new Set<number>()
  for (let start = 0; start < candidates.length; start += 1) {
    if (visited.has(start)) continue
    const group: number[] = []
    const queue = [start]
    visited.add(start)
    while (queue.length) {
      const current = queue.pop()!
      group.push(current)
      for (let other = 0; other < candidates.length; other += 1) {
        if (visited.has(other)) continue
        if (candidates[current].some((a) => candidates[other].some((b) => boundsOverlap(a.bounds, b.bounds)))) {
          visited.add(other)
          queue.push(other)
        }
      }
    }
    groups.push(group)
  }
  return groups
}

function solveGroup(group: number[], candidates: Candidate[][]) {
  const ordered = [...group].sort((a, b) => candidates[a].length - candidates[b].length || a - b)
  const assigned = new Map<number, Candidate>()
  const selected = new Map<number, Candidate>()
  let bestOverlap = Number.POSITIVE_INFINITY
  let bestPreference = Number.POSITIVE_INFINITY

  const pairCost = (left: Candidate[], right: Candidate[]) =>
    left.map((candidate) => right.map((other) => overlapArea(candidate, other)))

  const pairCosts = new Map<string, number[][]>()
  for (let i = 0; i < ordered.length; i += 1) {
    for (let j = i + 1; j < ordered.length; j += 1) {
      const first = Math.min(ordered[i], ordered[j])
      const second = Math.max(ordered[i], ordered[j])
      pairCosts.set(`${first}:${second}`, pairCost(candidates[first], candidates[second]))
    }
  }

  const getPairCost = (leftId: number, left: Candidate, rightId: number, right: Candidate) => {
    const reversed = leftId > rightId
    const firstId = reversed ? rightId : leftId
    const secondId = reversed ? leftId : rightId
    const matrix = pairCosts.get(`${firstId}:${secondId}`)!
    const firstCandidates = candidates[firstId]
    const secondCandidates = candidates[secondId]
    const firstIndex = firstCandidates.indexOf(reversed ? right : left)
    const secondIndex = secondCandidates.indexOf(reversed ? left : right)
    return matrix[firstIndex][secondIndex]
  }

  const search = (depth: number, overlap: number, preference: number) => {
    if (depth === ordered.length) {
      if (
        overlap < bestOverlap - epsilon ||
        (Math.abs(overlap - bestOverlap) <= epsilon && preference < bestPreference)
      ) {
        bestOverlap = overlap
        bestPreference = preference
        selected.clear()
        assigned.forEach((candidate, id) => selected.set(id, candidate))
      }
      return
    }

    let overlapLowerBound = overlap
    let preferenceLowerBound = preference
    const remaining = ordered.slice(depth)
    for (const id of remaining) {
      preferenceLowerBound += Math.min(...candidates[id].map((candidate) => candidate.preference))
      overlapLowerBound += Math.min(...candidates[id].map((candidate) => candidate.selfOverlap))
      for (const [assignedId, assignedCandidate] of assigned) {
        overlapLowerBound += Math.min(...candidates[id].map((candidate) =>
          getPairCost(assignedId, assignedCandidate, id, candidate),
        ))
      }
    }
    for (let i = 0; i < remaining.length; i += 1) {
      for (let j = i + 1; j < remaining.length; j += 1) {
        const left = remaining[i]
        const right = remaining[j]
        overlapLowerBound += Math.min(...pairCosts.get(`${Math.min(left, right)}:${Math.max(left, right)}`)!.flat())
      }
    }
    if (
      overlapLowerBound > bestOverlap + epsilon ||
      (Math.abs(overlapLowerBound - bestOverlap) <= epsilon && preferenceLowerBound >= bestPreference)
    ) return

    const id = ordered[depth]
    const choices = [...candidates[id]].sort((a, b) => {
      const addedA = a.selfOverlap + [...assigned].reduce((sum, [otherId, other]) => sum + getPairCost(id, a, otherId, other), 0)
      const addedB = b.selfOverlap + [...assigned].reduce((sum, [otherId, other]) => sum + getPairCost(id, b, otherId, other), 0)
      return addedA - addedB || a.preference - b.preference || a.placement.rotation - b.placement.rotation
    })
    for (const candidate of choices) {
      const addedOverlap = candidate.selfOverlap + [...assigned].reduce(
        (sum, [otherId, other]) => sum + getPairCost(id, candidate, otherId, other),
        0,
      )
      if (overlap + addedOverlap > bestOverlap + epsilon) continue
      assigned.set(id, candidate)
      search(depth + 1, overlap + addedOverlap, preference + candidate.preference)
      assigned.delete(id)
    }
  }

  search(0, 0, 0)
  return selected
}

export function choosePoiPlacements(points: PoiLayoutPoint[], routes: PoiRoutePath[]): Map<string, PoiPlacement> {
  if (points.length === 0) return new Map()
  const sortedPoints = [...points].sort((a, b) => a.id.localeCompare(b.id))
  const allCandidates = sortedPoints.map((point) => candidatesFor(point, routes))
  const defaultIndices = allCandidates.map((candidates) =>
    candidates.findIndex((candidate) => samePlacement(candidate.placement, { rotation: 0, labelSide: 'right' })),
  )
  const defaultRouteCoverage = defaultIndices.reduce(
    (sum, index, pointIndex) => sum + allCandidates[pointIndex][index].routeCoverage,
    0,
  )
  let defaultPoiOverlap = 0
  for (let left = 0; left < allCandidates.length; left += 1) {
    for (let right = left + 1; right < allCandidates.length; right += 1) {
      defaultPoiOverlap += overlapArea(
        allCandidates[left][defaultIndices[left]],
        allCandidates[right][defaultIndices[right]],
      )
    }
  }
  if (defaultRouteCoverage <= epsilon && defaultPoiOverlap <= epsilon) {
    return new Map(sortedPoints.map((point) => [point.id, { rotation: 0, labelSide: 'right' }]))
  }

  const candidates = allCandidates.map((pointCandidates) => {
    const minimumRouteCoverage = Math.min(...pointCandidates.map((candidate) => candidate.routeCoverage))
    return pointCandidates.filter((candidate) => candidate.routeCoverage <= minimumRouteCoverage + epsilon)
  })
  const selected = new Map<number, Candidate>()
  for (const group of connectedGroups(candidates)) {
    solveGroup(group, candidates).forEach((candidate, index) => selected.set(index, candidate))
  }
  return new Map(sortedPoints.map((point, index) => [
    point.id,
    selected.get(index)?.placement ?? { rotation: 0, labelSide: 'right' },
  ]))
}
