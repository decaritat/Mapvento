import { useEffect } from 'react'
import type { HistoryDirection } from '../../domain/projectHistory'

type Props = {
  undoLabel?: string
  redoLabel?: string
  blocked: boolean
  onNavigate: (direction: HistoryDirection) => void
}

export function HistoryControls({ undoLabel, redoLabel, blocked, onNavigate }: Props) {
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (blocked || event.defaultPrevented || event.isComposing || !event.ctrlKey || event.altKey || event.metaKey) return
      if (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest('input, textarea, select, [contenteditable]'))) return
      const key = event.key.toLowerCase()
      if (key !== 'z' && (key !== 'y' || event.shiftKey)) return
      event.preventDefault()
      if (!event.repeat) onNavigate(key === 'y' || event.shiftKey ? 'redo' : 'undo')
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [blocked, onNavigate])

  return (
    <div className="history-controls" role="toolbar" aria-label="Änderungsverlauf">
      {(['undo', 'redo'] as const).map((direction) => {
        const undo = direction === 'undo'
        const label = undo ? undoLabel : redoLabel
        const action = undo ? 'Rückgängig' : 'Wiederholen'
        const preview = label ? `${action}: ${label}` : action
        return (
          <button key={direction} className="icon-button" type="button"
            aria-label={preview} aria-keyshortcuts={undo ? 'Control+Z' : 'Control+Y Control+Shift+Z'}
            disabled={blocked || !label} onClick={() => onNavigate(direction)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path transform={undo ? undefined : 'translate(24 0) scale(-1 1)'} d="M9 4 3 10l6 6M3 10h11a7 7 0 0 1 7 7v2" />
            </svg>
            <span aria-hidden="true">{preview} ({undo ? 'Strg+Z' : 'Strg+Y'})</span>
          </button>
        )
      })}
    </div>
  )
}
