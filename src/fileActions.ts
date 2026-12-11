interface PickerWindow extends Window {
  showSaveFilePicker?: (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>
  showOpenFilePicker?: (options: { multiple: boolean; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle[]>
}

const types = [{ description: 'JSON-Datei', accept: { 'application/json': ['.json'] } }]
const pickerWindow: PickerWindow = window

export function canPickOpen(): boolean {
  return typeof pickerWindow.showOpenFilePicker === 'function'
}

export async function openJson(): Promise<{ text: string; handle: FileSystemFileHandle }> {
  if (!pickerWindow.showOpenFilePicker) throw new Error('Die Dateiauswahl wird nicht unterstützt.')
  const [handle] = await pickerWindow.showOpenFilePicker({ multiple: false, types })
  return { text: await readJsonFile(await handle.getFile()), handle }
}

export async function readJsonFile(file: File): Promise<string> {
  if (file.size > 1024 * 1024) throw new Error('Die Datei ist größer als 1 MB.')
  return file.text()
}

export async function saveJson(content: string, name: string, previous: FileSystemFileHandle | null): Promise<FileSystemFileHandle | null> {
  let handle = previous
  if (!handle && pickerWindow.showSaveFilePicker) handle = await pickerWindow.showSaveFilePicker({ suggestedName: name, types })
  if (handle) {
    const stream = await handle.createWritable()
    await stream.write(content)
    await stream.close()
    return handle
  }
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return null
}

export function isCancelled(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}
