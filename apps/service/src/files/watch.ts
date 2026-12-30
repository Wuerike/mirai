import { appError } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import { type BigIntStats, type FSWatcher, watch } from 'node:fs'
import { lstat } from 'node:fs/promises'
import type { Command, FileWatch } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { areaOf, resolveInside } from './files'

/**
 * One window's view of the disk (AD-005): a non-recursive `fs.watch` per folder it shows, and the folders that changed
 * since the cursor it last read. Nothing here goes to the event log; a watcher nobody polled for 10 s is closed.
 */
interface FolderWatch { handle: FSWatcher; identity: string }
interface Watcher {
  scope: string; generation: string; folders: Map<string, FolderWatch>; changed: Map<string, number>
  sequence: number; polled: number; timeout?: NodeJS.Timeout
}

export const watchLimit = 256
export const idleMs = 10_000
const watchers = new WeakMap<Store, Map<string, Watcher>>()

function close(watcher: Watcher) {
  clearTimeout(watcher.timeout)
  for (const {handle} of watcher.folders.values()) handle.close()
  watcher.folders.clear()
}

/** Closes the watchers that stopped polling; `now` is injectable for tests. */
export function sweepWatchers(store: Store, now = Date.now()) {
  const all = watchers.get(store)
  if (!all) return
  for (const [id, watcher] of all) if (now - watcher.polled > idleMs) { close(watcher); all.delete(id) }
}

export function closeWatchers(store: Store) {
  for (const watcher of watchers.get(store)?.values() ?? []) close(watcher)
  watchers.delete(store)
}

function identity(stat: BigIntStats) {
  return `${stat.dev}:${stat.ino}:${stat.birthtimeNs}`
}

async function diskVersion(area: Awaited<ReturnType<typeof areaOf>>, path: string, directory: boolean): Promise<[string,string]> {
  try {
    const {full} = await resolveInside(area, path)
    const stat = await lstat(full, {bigint:true})
    return [path, (directory ? stat.isDirectory() : stat.isFile())
      ? `${identity(stat)}:${stat.ctimeNs}:${stat.mtimeNs}:${stat.size}:${stat.mode}` : 'error:type']
  } catch (error) {
    return [path, 'error:'+((error as NodeJS.ErrnoException).code ?? 'unavailable')]
  }
}

export async function watchFiles(store: Store, {target, payload}: Command, now = Date.now()): Promise<FileWatch> {
  const id = payload.watcherId
  if (typeof id !== 'string' || !id || id.length > 128) throw appError('invalidWatcher')
  if (!Array.isArray(payload.dirs) || payload.dirs.some(dir => typeof dir !== 'string')) throw appError('invalidFolders')
  if (payload.files!==undefined && (!Array.isArray(payload.files) || payload.files.some(file=>typeof file!=='string')))
    throw appError('invalidPath')
  const cursor = typeof payload.cursor === 'number' ? payload.cursor : 0
  sweepWatchers(store, now)
  const all = watchers.get(store) ?? new Map<string, Watcher>()
  watchers.set(store, all)
  const scope = JSON.stringify([target.workspaceId, target.projectId, target.worktreeId])
  let watcher = all.get(id)
  if (watcher && watcher.scope !== scope) { close(watcher); watcher = undefined }
  const dirs = [...new Set(payload.dirs as string[])]
  const files = payload.files===undefined ? undefined : [...new Set(payload.files as string[])]
  if (!dirs.length && !files?.length) {
    if (watcher) close(watcher)
    all.delete(id)
    return {changed:[],cursor:0,generation:watcher?.generation ?? '',watching:0}
  }
  if (!watcher) {
    watcher = { scope, generation:randomUUID(), folders: new Map(), changed: new Map(), sequence: 0, polled: now }
    all.set(id, watcher)
  }
  watcher.polled = now
  const current = watcher
  clearTimeout(current.timeout)
  current.timeout = setTimeout(()=>{
    if (all.get(id)===current) { close(current); all.delete(id) }
  },idleMs).unref()
  const reset = cursor > current.sequence || (typeof payload.generation==='string' && payload.generation!==current.generation)
  const reconcile = reset || payload.reconcile===true || (files!==undefined && payload.generation===undefined)
  const area = await areaOf(store, target)
  const parent = (path:string) => path.slice(0,Math.max(0,path.lastIndexOf('/')))
  const wanted = new Set([...new Set([...(files ?? []).map(parent), ...dirs])].slice(0, watchLimit))
  for (const [dir, {handle}] of current.folders) if (!wanted.has(dir)) { handle.close(); current.folders.delete(dir) }
  const added = new Set<string>()
  const mark = (dir: string) => current.changed.set(dir, ++current.sequence)
  for (const dir of wanted) {
    const existing = current.folders.get(dir)
    if (existing && !reconcile) continue
    try {
      const {full} = await resolveInside(area, dir)
      const stat = await lstat(full,{bigint:true})
      if (!stat.isDirectory()) throw appError('invalidPath')
      if (all.get(id)!==current || current.folders.get(dir)!==existing) continue
      const key = identity(stat)
      if (existing?.identity===key) continue
      existing?.handle.close()
      const handle = watch(full, { persistent: false }, (event, name) => {
        if (current.folders.get(dir)?.handle!==handle) return
        const child = name && (dir ? dir + '/' + name : name)
        // A timestamp-only change on a watched directory can be reported to its parent on Windows.
        if (child && current.folders.has(child)) {
          mark(child)
          if (event==='change') return
        }
        mark(dir)
      })
      handle.on('error', () => {
        if (current.folders.get(dir)?.handle===handle) {
          handle.close(); current.folders.delete(dir); mark(dir)
        }
      })
      current.folders.set(dir, {handle,identity:key})
      added.add(dir)
    } catch {
      // Keep trying when a directory disappears, becomes accessible or gets a new inode.
      if (existing && current.folders.get(dir)===existing) {
        existing.handle.close()
        current.folders.delete(dir)
        mark(dir)
      }
    }
  }
  const changed = reset ? [...current.folders.keys()] : [...current.changed].filter(([, seq]) => seq>cursor).map(([dir])=>dir)
  for (const [dir, seq] of current.changed) if (seq<=cursor || !wanted.has(dir)) current.changed.delete(dir)
  const result:FileWatch = {changed,cursor:current.sequence,generation:current.generation,watching:current.folders.size,...reset?{reset}:{}}
  if (files!==undefined) {
    // Without a native handle, compare versions on each poll until watch registration recovers.
    const notified = new Set([...changed,...added])
    for (const dir of wanted) if (!current.folders.has(dir)) notified.add(dir)
    const [directories,fileVersions] = await Promise.all([
      Promise.all(dirs.filter(dir=>reconcile || notified.has(dir)).map(dir=>diskVersion(area,dir,true))),
      Promise.all(files.filter(path=>reconcile || notified.has(parent(path))).map(path=>diskVersion(area,path,false))),
    ])
    result.versions = {directories,files:fileVersions}
  }
  return result
}
