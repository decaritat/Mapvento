import { useState } from 'react'
import type { SplitOptions } from '../../domain/routeSplit'
import { useModalFocus } from '../shared/useModalFocus'

export function RouteSplitDialog({ name, position, restoreFocus, onClose, onConfirm }: {
  name: string
  position: string
  restoreFocus: HTMLElement | null
  onClose: () => void
  onConfirm: (options: SplitOptions) => void
}) {
  const [keep, setKeep] = useState(false)
  const [assignment, setAssignment] = useState<SplitOptions['assignment']>('auto')
  const { dialogRef, onKeyDown } = useModalFocus<HTMLElement>(onClose, { initialFocus: 'input:checked', restoreFocus })
  return (
    <>
      <div className="route-editor-backdrop" aria-hidden="true" />
      <section ref={dialogRef} className="route-creation-dialog gpx-export-dialog"
        role="dialog" aria-modal="true" aria-labelledby="split-title" tabIndex={-1} onKeyDown={onKeyDown}>
        <h2 id="split-title">Route trennen</h2>
        <form onSubmit={(event) => { event.preventDefault(); onConfirm({ keep, assignment }) }}>
          <p>„{name}“ bei {position} ab Start trennen.</p>
          <fieldset className="route-creation-options">
            <legend>Ausgangsroute</legend>
            <label className="route-creation-option">
              <input type="radio" name="source" checked={!keep} onChange={() => setKeep(false)} />
              Durch beide Teile ersetzen
            </label>
            <label className="route-creation-option">
              <input type="radio" name="source" checked={keep} onChange={() => setKeep(true)} />
              Mit ihren POIs behalten
            </label>
          </fieldset>
          <fieldset className="route-creation-options">
            <legend>POIs den neuen Routen zuordnen</legend>
            {(['auto', 'first', 'second'] as const).map((value, i) => (
              <label className="route-creation-option" key={value}>
                <input type="radio" name="assignment" checked={assignment === value} onChange={() => setAssignment(value)} />
                {['Automatisch nach Position entlang der Route', 'Alle zu Teil 1', 'Alle zu Teil 2'][i]}
              </label>
            ))}
          </fieldset>
          <div className="route-editor-actions">
            <button className="route-editor-action cancel" type="button" onClick={onClose}>Abbrechen</button>
            <button className="route-editor-action save" type="submit">Route trennen</button>
          </div>
        </form>
      </section>
    </>
  )
}
