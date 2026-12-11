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
