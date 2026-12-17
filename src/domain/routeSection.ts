import { cumulativeElevationGain } from './elevationGain'
import { coordinateAtDistance, estimatedMinutes, profileMetrics, type routeMetrics } from './routeMetrics'
import { getDisplayedRouteCoordinates, type Route } from './routeModel'

export type ProfileRange = { start: number; end: number }
type Metrics = ReturnType<typeof routeMetrics>

function interpolate(from: number, to: number, fraction: number) {
  return from + (to - from) * fraction
}

// Fill only gaps bracketed by recorded samples, never extrapolate a track's ends.
export function profileTimes(route: Route, distances: number[]) {
  if (!route.timestamps) return null
  const times = route.timestamps.map((stamp) => stamp ? Date.parse(stamp) : NaN)
  let previous = -1
  for (let i = 0; i < distances.length; i++) {
    if (!Number.isFinite(times[i])) continue
    if (previous >= 0 && times[i] >= times[previous] && distances[i] > distances[previous]) {
      for (let j = previous + 1; j < i; j++) {
        const fraction = (distances[j] - distances[previous]) / (distances[i] - distances[previous])
        times[j] = interpolate(times[previous], times[i], fraction)
      }
    }
    previous = i
  }
  return times
}

export function analyzeSection(
  route: Route,
  full: Metrics,
  range: ProfileRange,
  times = profileTimes(route, full.distances),
) {
  const { start, end } = range
  if (!(0 <= start && start < end && end <= full.length)) throw new RangeError('Invalid profile range')
  const geometry = getDisplayedRouteCoordinates(route)
  const positions = full.distances
  const whole = start === 0 && end === full.length
  // At a stationary stop, leave at the last sample and arrive at the first.
  const first = whole ? 1 : positions.findIndex((distance) => distance > start)
  const last = whole ? positions.length - 1 : positions.findIndex((distance) => distance >= end)
  function clip(values: number[]) {
    if (whole) return values
    function at(index: number, distance: number) {
      if (distance === positions[index]) return values[index]
      if (distance === positions[index - 1]) return values[index - 1]
      const fraction = (distance - positions[index - 1]) / (positions[index] - positions[index - 1])
      return interpolate(values[index - 1], values[index], fraction)
    }
    return [at(first, start), ...values.slice(first, last), at(last, end)]
  }
  const coordinates = whole ? geometry : [
    coordinateAtDistance(geometry, positions, start),
    ...geometry.slice(first, last),
    coordinateAtDistance(geometry, positions, end),
  ]
  const distances = whole ? positions : [0, ...positions.slice(first, last).map((d) => d - start), end - start]
  const elevations = clip(full.elevations)
  const stamps = times && clip(times)
  const recorded = stamps && stamps.length === distances.length &&
    stamps.every((time, i) => Number.isFinite(time) && (!i || time >= stamps[i - 1])) &&
    stamps[stamps.length - 1] > stamps[0] ? stamps : null
  const duration = recorded ? Math.max(1, Math.round((recorded[recorded.length - 1] - recorded[0]) / 60_000)) : null
  const gain = cumulativeElevationGain(elevations, distances)
  const metrics = whole ? full : profileMetrics(route.type, elevations, distances, duration, gain)

  function pointAt(index: number) {
    const distance = distances[index]
    const minutes = recorded
      ? Math.round((recorded[index] - recorded[0]) / 60_000)
      : estimatedMinutes(route.type, distance, gain.ascent[index])
    return {
      routeId: route.id,
      coordinate: coordinates[index],
      elevation: elevations[index],
      distance,
      profileFraction: distance / metrics.length,
      elapsedMinutes: index === distances.length - 1 ? metrics.durationMinutes : minutes,
    }
  }
  return { range, coordinates, metrics, pointAt }
}
