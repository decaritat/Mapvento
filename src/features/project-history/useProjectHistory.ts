import { useCallback, useRef, useState, type SetStateAction } from 'react'
import { recordEdit, replay, startHistory, type HistoryDirection } from '../../domain/projectHistory'
import type { ProjectFile } from '../../domain/routeModel'
import { recordApplicationIssue } from '../../integrations/desktop/applicationLogging'

export type EditProject = (label: string, update: (project: ProjectFile) => ProjectFile) => boolean

export function useProjectHistory(initial: ProjectFile) {
  const [history, setHistory] = useState(() => startHistory(initial))
  const [restoration, setRestoration] = useState<{ routeId: string }>()
  // Leaflet events and provider completions can arrive in the same React batch.
  // Serialize them here; never prompt or generate IDs inside a React updater.
  const current = useRef(history)
  const publish = useCallback((next: typeof history) => {
    current.current = next
    setHistory(next)
  }, [])

  const setProject = useCallback((update: SetStateAction<ProjectFile>) => {
    const previous = current.current
    const project = typeof update === 'function' ? update(previous.project) : update
    publish({ ...previous, project })
  }, [publish])

  const replaceProject = useCallback((project: ProjectFile) => {
    setRestoration(undefined)
    publish(startHistory(project))
  }, [publish])

  const applyProjectEdit = useCallback((update: (project: ProjectFile) => {
    project: ProjectFile; label: string; onBudgetExceeded?: () => void
  } | undefined) => {
    const previous = current.current
    const edit = update(previous.project)
    if (!edit) return false
    const { project, label } = edit
    const next = recordEdit(previous, project, label)
    if (!next) {
      if (edit.onBudgetExceeded) {
        edit.onBudgetExceeded()
        return false
      }
      if (!window.confirm('Diese Änderung ist zu groß für den Verlauf (32 MiB). Wenn du fortfährst, wird der bisherige Verlauf gelöscht. Die Änderung lässt sich nicht rückgängig machen. Trotzdem fortfahren?')) return false
      recordApplicationIssue('Einzelne Änderung überschreitet das Speicherbudget. Verlauf geleert.', 'project-history', 'WARN')
    }
    publish(next ?? startHistory(project))
    return true
  }, [publish])

  const editProject = useCallback<EditProject>((label, update) =>
    applyProjectEdit((project) => ({ project: update(project), label })), [applyProjectEdit])

  const navigate = useCallback((direction: HistoryDirection) => {
    const previous = current.current
    const step = (direction === 'undo' ? previous.past : previous.future).at(-1)
    if (!step) return
    const next = replay(previous, direction)
    const restored = step.change.routes?.items[0]
    if (restored) setRestoration({ routeId: restored.id })
    publish(next)
    return step.label
  }, [publish])

  return {
    project: history.project, setProject, replaceProject, editProject, applyProjectEdit, navigate, restoration,
    undoLabel: history.past.at(-1)?.label, redoLabel: history.future.at(-1)?.label,
  }
}
