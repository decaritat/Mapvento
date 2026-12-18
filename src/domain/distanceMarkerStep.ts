export const DISTANCE_MARKER_MIN_STEP_KM = 0.1
export const DISTANCE_MARKER_MAX_STEP_KM = 1000

export function isValidDistanceMarkerStepKm(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) &&
    value >= DISTANCE_MARKER_MIN_STEP_KM && value <= DISTANCE_MARKER_MAX_STEP_KM
}
