import { invoke, isTauri } from '@tauri-apps/api/core'
import type { ExportContext } from '../project-files/dialogHistory'

export type ImageExportFile = { filename: string; blob: Blob }

type WritableHandle = {
  write: (data: Blob) => Promise<void>
  close: () => Promise<void>
}

type BrowserFileHandle = {
  name: string
  getFile: () => Promise<File>
  createWritable: () => Promise<WritableHandle>
}

type BrowserDirectoryHandle = {
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<BrowserFileHandle>
}

type ExportPickerWindow = {
  showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<BrowserDirectoryHandle>
  showSaveFilePicker?: (options: {
    suggestedName: string
    types: Array<{ description: string; accept: Record<string, string[]> }>
  }) => Promise<BrowserFileHandle>
}

export function uniqueExportName(filename: string, suffix: number) {
  if (suffix <= 1) return filename
  const dot = filename.lastIndexOf('.')
  const stem = dot > 0 ? filename.slice(0, dot) : filename
  const extension = dot > 0 ? filename.slice(dot) : ''
  return `${stem}_${suffix}${extension}`
}

function isNotFound(error: unknown) {
  return error instanceof DOMException && error.name === 'NotFoundError'
}

async function findAvailableName(directory: BrowserDirectoryHandle, filename: string) {
  for (let suffix = 1; suffix <= 10_000; suffix += 1) {
    const candidate = uniqueExportName(filename, suffix)
    try {
      await directory.getFileHandle(candidate)
    } catch (error) {
      if (isNotFound(error)) return candidate
      throw error
    }
  }
  throw new Error(`Could not find an unused filename for ${filename}`)
}

async function writeDirectoryFiles(directory: BrowserDirectoryHandle, files: ImageExportFile[]) {
  for (const file of files) {
    const filename = await findAvailableName(directory, file.filename)
    const handle = await directory.getFileHandle(filename, { create: true })
    const writable = await handle.createWritable()
    await writable.write(file.blob)
    await writable.close()
  }
}

function fileType(filename: string) {
  return filename.toLowerCase().endsWith('.jpg') || filename.toLowerCase().endsWith('.jpeg')
    ? { description: 'JPEG-Bild', mime: 'image/jpeg' }
    : { description: 'PNG-Bild', mime: 'image/png' }
}

async function chooseSaveAsHandles(filenames: string[]) {
  const picker = (window as unknown as ExportPickerWindow).showSaveFilePicker
  if (!picker) return null
  const handles: BrowserFileHandle[] = []
  for (const suggestedName of filenames) {
    const type = fileType(suggestedName)
    handles.push(await picker({
      suggestedName,
      types: [{
        description: type.description,
        accept: { [type.mime]: [suggestedName.slice(suggestedName.lastIndexOf('.'))] },
      }],
    }))
  }
  return handles
}

async function writeSaveAsFiles(handles: BrowserFileHandle[], files: ImageExportFile[]) {
  for (const [index, file] of files.entries()) {
    const writable = await handles[index].createWritable()
    await writable.write(file.blob)
    await writable.close()
  }
  return true
}

function downloadFiles(files: ImageExportFile[]) {
  for (const file of files) {
    const url = URL.createObjectURL(file.blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = file.filename
    document.body.append(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

function blobToBase64(blob: Blob) {
  return blob.arrayBuffer().then((buffer) => {
    const bytes = new Uint8Array(buffer)
    let binary = ''
    const chunkSize = 0x8000
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
    }
    return btoa(binary)
  })
}

export async function saveImageExports(
  filenames: string[],
  createFiles: () => Promise<ImageExportFile[]>,
  context?: ExportContext,
) {
  if (isTauri()) {
    const files = await createFiles()
    const directory = await invoke<string | null>('save_image_exports', {
      files: await Promise.all(files.map(async ({ filename, blob }) => ({
        filename,
        data: await blobToBase64(blob),
      }))),
      directory: context?.directory ?? null,
      projectPath: context?.projectPath ?? null,
    })
    if (!directory) throw new DOMException('Save cancelled', 'AbortError')
    context?.remember(directory)
    return 'folder' as const
  }

  const pickerWindow = window as unknown as ExportPickerWindow
  if (pickerWindow.showDirectoryPicker) {
    const directory = await pickerWindow.showDirectoryPicker({ mode: 'readwrite' })
    await writeDirectoryFiles(directory, await createFiles())
    return 'folder' as const
  }

  if (pickerWindow.showSaveFilePicker) {
    const handles = await chooseSaveAsHandles(filenames)
    if (!handles) throw new Error('Save-As is not available in this browser')
    await writeSaveAsFiles(handles, await createFiles())
    return 'save-as' as const
  }

  downloadFiles(await createFiles())
  return 'download' as const
}
