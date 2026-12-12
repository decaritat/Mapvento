import { afterEach, describe, expect, it, vi } from 'vitest'
import { invoke } from '@tauri-apps/api/core'
import { saveImageExports, uniqueExportName } from '../src/features/image-export/imageExportAdapter'

const desktop = vi.hoisted(() => ({ active: false }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: () => desktop.active }))

afterEach(() => {
  desktop.active = false
  vi.resetAllMocks()
})

describe('image export filenames', () => {
  it('adds numbered suffixes before the extension', () => {
    expect(uniqueExportName('Route_20261127.png', 2)).toBe('Route_20261127_2.png')
    expect(uniqueExportName('Route_Stats.jpg', 3)).toBe('Route_Stats_3.jpg')
  })
})

describe('desktop image export', () => {
  it('remembers the selected folder only after a successful export', async () => {
    desktop.active = true
    const remember = vi.fn()
    const context = { directory: '/old', projectPath: '/projects/a.json', remember }
    const blob = new Blob(['image'])
    Object.defineProperty(blob, 'arrayBuffer', { value: async () => new TextEncoder().encode('image').buffer })
    const createFiles = async () => [{ filename: 'map.png', blob }]
    vi.mocked(invoke).mockResolvedValueOnce(null).mockResolvedValueOnce('/new')
    await expect(saveImageExports(['map.png'], createFiles, context)).rejects.toMatchObject({ name: 'AbortError' })
    expect(remember).not.toHaveBeenCalled()
    await expect(saveImageExports(['map.png'], createFiles, context)).resolves.toBe('folder')
    expect(invoke).toHaveBeenLastCalledWith('save_image_exports', {
      files: [{ filename: 'map.png', data: 'aW1hZ2U=' }],
      directory: '/old',
      projectPath: '/projects/a.json',
    })
    expect(remember).toHaveBeenCalledOnce()
    expect(remember).toHaveBeenCalledWith('/new')
  })
})
