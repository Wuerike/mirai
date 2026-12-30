import { fileURLToPath } from 'node:url'

/**
 * The absolute paths in a clipboard's file list. `gnome` is the `x-special/gnome-copied-files` text ("copy" or "cut",
 * then one URI per line); `uriList` is `text/uri-list` (one URI per line, "#" lines are comments). Only `file://` URIs count.
 */
export function parseClipboardFiles(gnome: string, uriList: string): string[] {
  const lines = (gnome.trim() ? gnome.split(/\r?\n/).slice(1) : uriList.split(/\r?\n/)).map(line => line.trim())
  const paths: string[] = []
  for (const line of lines) {
    if (!line.startsWith('file://')) continue
    try { paths.push(fileURLToPath(line)) } catch { /* A URI of another host is not a local file. */ }
  }
  return [...new Set(paths)]
}

type Item={types:readonly string[];getType:(type:string)=>Promise<unknown>}
export async function readClipboardFiles(getItems:()=>Promise<Item[]>){
  try{
    // PLATFORM(linux): GNOME's file manager puts `x-special/gnome-copied-files`; KDE and others put `text/uri-list`.
    // Windows: the `CF_HDROP` format (`FileNameW`). macOS: `public.file-url` (NSFilenamesPboardType).
    // A platform format with no MIME mapping comes as `electron application/osclipboard;format="<name>"`.
    const items = await getItems()
    const read = async (format: string) => {
      for (const item of items) {
        const type = item.types.find(t => t === format || t === `electron application/osclipboard;format="${format}"`)
        if (type) return (await item.getType(type) as Blob).text()
      }
      return ''
    }
    const gnome=await read('x-special/gnome-copied-files')
    return parseClipboardFiles(gnome,gnome.trim()?'':await read('text/uri-list'))
  }catch{
    throw new Error('clipboardUnavailable')
  }
}
