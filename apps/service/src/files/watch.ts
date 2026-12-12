import { appError } from "@mirai/contracts"
import { type FSWatcher, watch } from 'node:fs'
import { lstat } from 'node:fs/promises'
import type { Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { areaOf, resolveInside } from './files'

/**
 * One window's view of the disk (AD-005): a non-recursive `fs.watch` per folder it shows, and the folders that changed
 * since the cursor it last read. Nothing here goes to the event log; a watcher nobody polled for 10 s is closed.
 */
interface Watcher { scope: string; folders: Map<string, FSWatcher>; changed: Map<string, number>; sequence: number; polled: number }

export const watchLimit = 256
export const idleMs = 10_000
const watchers = new WeakMap<Store, Map<string, Watcher>>()

function close(watcher: Watcher) {
  for (const handle of watcher.folders.values()) handle.close()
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

export async function watchFiles(store: Store, {target, payload}: Command, now = Date.now()) {
  const id = payload.watcherId
  if (typeof id !== 'string' || !id || id.length > 128) throw appError('invalidWatcher')
  if (!Array.isArray(payload.dirs) || payload.dirs.some(dir => typeof dir !== 'string')) throw appError('invalidFolders')
  const cursor = typeof payload.cursor === 'number' ? payload.cursor : 0
  sweepWatchers(store, now)
  const all = watchers.get(store) ?? new Map<string, Watcher>()
  watchers.set(store, all)
  const scope = JSON.stringify([target.workspaceId, target.projectId, target.worktreeId])
  let watcher = all.get(id)
  if (watcher && watcher.scope !== scope) { close(watcher); watcher = undefined }
  if (!watcher) {
    watcher = { scope, folders: new Map(), changed: new Map(), sequence: 0, polled: now }
    all.set(id, watcher)
  }
  watcher.polled = now
  const current = watcher
  const area = await areaOf(store, target)
  const wanted = [...new Set(payload.dirs as string[])].slice(0, watchLimit)
  for (const [dir, handle] of current.folders) if (!wanted.includes(dir)) { handle.close(); current.folders.delete(dir) }
  const mark = (dir: string) => current.changed.set(dir, ++current.sequence)
  for (const dir of wanted) {
    if (current.folders.has(dir)) continue
    try {
      const {full} = await resolveInside(area, dir)
      if (!(await lstat(full)).isDirectory()) continue
      const handle = watch(full, { persistent: false }, (event, name) => {
        // Windows reports a directory timestamp change to its parent when a child is renamed.
        // Refresh the watched directory itself. Its entry in the parent has the same name and type.
        const child = name && (dir ? dir + '/' + name : name)
        mark(event === 'change' && child && current.folders.has(child) ? child : dir)
      })
      // A folder that disappears ends its watch; its parent's watch reports the removal.
      handle.on('error', () => { handle.close(); current.folders.delete(dir); mark(dir) })
      current.folders.set(dir, handle)
    } catch { /* The tree shows the folder's read error; watching it again waits for the next poll. */ }
  }
  // A cursor ahead of this watcher means it was created again (idle sweep, service restart): every folder is news.
  if (cursor > current.sequence) return { changed: [...current.folders.keys()], cursor: current.sequence, watching: current.folders.size, reset: true }
  const changed = [...current.changed].filter(([, seq]) => seq > cursor).map(([dir]) => dir)
  for (const [dir, seq] of current.changed) if (seq <= cursor) current.changed.delete(dir)
  return { changed, cursor: current.sequence, watching: current.folders.size }
}
