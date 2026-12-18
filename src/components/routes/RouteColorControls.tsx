import { DEFAULT_ROUTE_COLOR, type Route } from '../../domain/routeModel'

const routeColors = [
  { value: DEFAULT_ROUTE_COLOR, name: 'Hellgrün (Standardfarbe)' },
  { value: '#ffb86c', name: 'Orange' },
  { value: '#72b7ff', name: 'Hellblau' },
  { value: '#d6a8ff', name: 'Hellviolett' },
  { value: '#ff7b72', name: 'Korallrot' },
  { value: '#f2cc60', name: 'Gelb' },
  { value: '#00c2a8', name: 'Türkis' },
  { value: '#a855f7', name: 'Violett' },
]

export function RouteColorControls({ color, customColor, onChange }: Pick<Route, 'color' | 'customColor'> & {
  onChange: (selection: { color: string; customColor?: string }) => void
}) {
  const currentColor = (color ?? DEFAULT_ROUTE_COLOR).toLowerCase()
  const selectedColor = routeColors.find(({ value }) => value === currentColor)
  const ownColor = customColor || (selectedColor ? undefined : color)

  return (
    <div className="route-editor-section route-color-section">
      <span className="route-editor-section-label">Routenfarbe</span>
      <div className="route-color-controls">
        <div className="color-swatches" role="group" aria-label="Schnellwahl Routenfarbe">
          {routeColors.map(({ value, name }) => (
            <button
              key={value}
              type="button"
              className={`color-swatch ${currentColor === value ? 'selected' : ''}`}
              style={{ backgroundColor: value }}
              aria-label={`${name}, ${value}`}
              aria-pressed={currentColor === value}
              title={`${name} (${value})`}
              onClick={() => onChange({ color: value, customColor: ownColor })}
            />
          ))}
        </div>
        <label className="sidebar-color-picker" title="Eigene Routenfarbe">
          <input
            type="color"
            value={ownColor ?? '#000000'}
            onChange={(event) => onChange({ color: event.target.value, customColor: event.target.value })}
            aria-label="Eigene Routenfarbe"
          />
          <span>Eigene Farbe</span>
        </label>
      </div>
      <span className="route-color-current">
        Aktuell: {selectedColor ? `${selectedColor.name} (${selectedColor.value})` : `Eigene Farbe (${color})`}
      </span>
    </div>
  )
}
