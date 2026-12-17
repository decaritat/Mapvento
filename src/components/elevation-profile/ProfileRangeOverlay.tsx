import type { ProfileRange } from '../../domain/routeSection'
import { distanceInKm, distanceInUnit, type Units } from '../../domain/settings'
import { limits, rangeDistance, type Boundary, type useProfileRange } from './useProfileRange'

type Props = {
  range: ProfileRange
  length: number
  unit: Units['distance']
  controls?: ReturnType<typeof useProfileRange>
}

export function ProfileRangeOverlay({ range, length, unit, controls }: Props) {
  const percent = (km: number) => `${km / length * 100}%`
  function handle(boundary: Boundary) {
    if (!controls) return null
    const { min, max } = limits(range, boundary, length)
    const value = range[boundary]
    const label = boundary === 'start' ? 'Start der Teilstrecke' : 'Ende der Teilstrecke'
    const text = `${rangeDistance(value, unit, range.end - range.start)} ${unit}`
    return (
      <div
        className={`profile-grip ${boundary}`}
        style={{ left: percent(value) }}
        role="slider"
        tabIndex={0}
        title={`${label}: ${text}`}
        aria-label={label}
        aria-valuemin={distanceInUnit(min, unit)}
        aria-valuemax={distanceInUnit(max, unit)}
        aria-valuenow={distanceInUnit(value, unit)}
        aria-valuetext={text}
        onKeyDown={(event) => {
          const step = distanceInKm(event.shiftKey ? 0.1 : 0.01, unit)
          let next: number
          switch (event.key) {
            case 'Home': next = min; break
            case 'End': next = max; break
            case 'ArrowLeft': case 'ArrowDown': next = value - step; break
            case 'ArrowRight': case 'ArrowUp': next = value + step; break
            default: return
          }
          event.preventDefault()
          controls.moveBoundary(boundary, next)
        }}
        onPointerDown={(event) => {
          event.currentTarget.focus()
          controls.startDrag(event, value, event.currentTarget.parentElement!.getBoundingClientRect().width, boundary)
        }}
        {...controls.dragEvents}
      />
    )
  }
  return (
    <div className="profile-range-track">
      <div className="profile-range-fill" style={{ left: percent(range.start), right: percent(length - range.end) }} />
      {handle('start')}
      {handle('end')}
    </div>
  )
}
