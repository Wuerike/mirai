import { appError } from './messages.ts'

export type FileVersions = {
  directories: [path:string, version:string][]
  files: [path:string, version:string][]
}

export type FileWatch = {
  changed: string[]
  cursor: number
  generation: string
  watching: number
  reset?: boolean
  versions?: FileVersions
}
/** Rules for names and paths in the activity's file tree, shared by the window (to answer as the person types) and the service (to refuse). */

/** The reason a name cannot be used in a folder, or undefined when it can. `activityRoot`: the folder is the activity's own root. */
export function fileNameIssue(name: string, activityRoot = false) {
  if (!name || name === '.' || name === '..' || /[/\\\0]/.test(name) || name.toLowerCase() === '.git') return appError('invalidName')
  if (activityRoot && name.toLowerCase() === 'worktrees') return appError('reservedFileName')
  return undefined
}

export function fileNameError(name: string, activityRoot = false) {
  return fileNameIssue(name, activityRoot)?.message
}

/** "a.ts" -> "a copy.ts", then "a copy 2.ts"…; a dotfile, a folder or a name with no extension takes the suffix at the end. */
export function copyName(name: string, taken: (candidate: string) => boolean, folder = false) {
  const dot = folder ? -1 : name.lastIndexOf('.')
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
  for (let n = 1; ; n++) {
    const candidate = `${stem} copy${n === 1 ? '' : ` ${n}`}${ext}`
    if (!taken(candidate)) return candidate
  }
}

/** "src/a.ts" inside "src" is true; "src2/a.ts" inside "src" is false; a folder is inside itself. */
export function isInside(path: string, folder: string) {
  return !folder || path === folder || path.startsWith(`${folder}/`)
}

/** Untitled buffers use the existing draft store with a key that cannot be a path inside any file area. */
export const untitledDraftPath=(id:string)=>'../untitled/'+id
export const isUntitledId=(id:unknown):id is string=>typeof id==='string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)
export const isUntitledDraftPath=(path:string)=>path.startsWith('../untitled/') && isUntitledId(path.slice('../untitled/'.length))

export function untitledContentTitle(content:string) {
  const first=content.split(/\r?\n/,1)[0].trim().replace(/\s+/g,' ')
  return /[\p{L}\p{N}]/u.test(first) ? Array.from(first).slice(0,40).join('') : ''
}
