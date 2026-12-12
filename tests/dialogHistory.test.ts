import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DialogHistory } from '../src/features/project-files/dialogHistory'

beforeEach(() => localStorage.clear())

describe('desktop dialog history', () => {
  it('keeps project and export types separate across restarts and Save As', () => {
    const history = new DialogHistory(vi.fn())
    history.rememberProject('/projects')
    history.rememberImport('/imports')
    history.rememberExport('gpx', null, '/unsaved-gpx')
    history.rememberExport('image', null, '/unsaved-images')
    history.savedProject(null, '/projects/a.json', '/projects')
    history.savedProject('/projects/a.json', '/projects/b.json', '/projects')
    history.rememberExport('gpx', '/projects/b.json', '/other-gpx')

    const reopened = new DialogHistory(vi.fn())
    expect(reopened.projectDirectory()).toBe('/projects')
    expect(reopened.importDirectory()).toBe('/imports')
    expect(reopened.exportDirectory('gpx', '/projects/a.json')).toBe('/unsaved-gpx')
    expect(reopened.exportDirectory('image', '/projects/a.json')).toBe('/unsaved-images')
    expect(reopened.exportDirectory('gpx', '/projects/b.json')).toBe('/other-gpx')
    expect(reopened.exportDirectory('image', '/projects/b.json')).toBe('/unsaved-images')
    expect(reopened.exportDirectory('gpx', '/projects/new.json')).toBeNull()
    expect(reopened.exportDirectory('gpx', null)).toBeNull()
  })

  it('clears unsaved project history on replacement', () => {
    const history = new DialogHistory(vi.fn())
    history.rememberExport('gpx', null, '/export')
    history.resetUnsaved()
    expect(history.exportDirectory('gpx', null)).toBeNull()
  })

  it('reports invalid persisted history and recovers without accepting malformed data', () => {
    localStorage.setItem('mapvento-desktop-dialog-history', '{"projectDirectory":42}')
    const report = vi.fn()
    const history = new DialogHistory(report)
    expect(history.projectDirectory()).toBeNull()
    expect(report).toHaveBeenCalledOnce()
  })
})
