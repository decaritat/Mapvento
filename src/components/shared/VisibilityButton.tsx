import type { Visibility } from '../../domain/visibility'

const routeActions = {
  visible: 'Route grau darstellen',
  muted: 'Route ausblenden',
  hidden: 'Route vollständig einblenden',
}

const routeDescriptions = {
  visible: 'Aktuell vollständig sichtbar',
  muted: 'Aktuell grau dargestellt',
  hidden: 'Aktuell ausgeblendet',
}

const poiActions = {
  visible: 'POI abblenden',
  muted: 'POI ausblenden',
  hidden: 'POI einblenden',
}

const poiStates = {
  visible: 'sichtbar',
  muted: 'abgeblendet',
  hidden: 'ausgeblendet',
}

export function VisibilityButton({
  kind, name, visibility = 'visible', effectiveVisibility = visibility, onClick,
}: {
  kind: 'route' | 'poi'
  name: string
  visibility?: Visibility
  effectiveVisibility?: Visibility
  onClick: () => void
}) {
  const action = (kind === 'route' ? routeActions : poiActions)[visibility]
  const tourEffect = kind === 'poi' && effectiveVisibility !== visibility
    ? `Auf der Karte ${poiStates[effectiveVisibility]} (durch Tourzuordnung).`
    : ''
  const description = kind === 'route' ? routeDescriptions[visibility]
    : `Individuell ${poiStates[visibility]}.${tourEffect ? ` ${tourEffect}` : ''}`

  return (
    <button
      type="button"
      className="route-action-button"
      aria-label={`${name}: ${action}`}
      aria-description={description}
      title={tourEffect ? `${action} – ${tourEffect}` : action}
      onClick={onClick}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        {visibility === 'muted' && (
          <path d="M2 10c2-3.3 4.7-5 8-5v10c-3.3 0-6-1.7-8-5Z" fill="currentColor" fillOpacity="0.7" stroke="none" />
        )}
        <path d="M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5Z" />
        <circle cx="10" cy="10" r="2.5" />
        {visibility === 'hidden' && <path d="M3 3l14 14" strokeWidth="2" />}
      </svg>
    </button>
  )
}
