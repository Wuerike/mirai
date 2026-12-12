import { t } from '../settings/text'
import { appError } from "@mirai/contracts"
import type { Data } from '@mirai/contracts'
import { undoCreatedFile, type Operation } from './rules'
import { baseName, parentPath } from './tree'

/** A service call already bound to the tree's target. */
export type Call = (action: string, payload?: Data) => Promise<Data>
/** Moves open tabs from one path to another after a rename or a move. */
export type Retarget = (from: string, to: string) => void

const trash = (call: Call, path: string) => call('files.trash', { paths: [path] }).then(r => { if (r.error) throw Error(String(r.error)) })

/** Undo removes a created file only while it is still empty. */
export function createdFile(call: Call, path: string, closed: (path: string) => void = () => {}): Operation {
  return { label: t("Novo arquivo"),
    undo: () => undoCreatedFile(async () => String((await call('files.read', { path })).content), async () => { await trash(call, path); closed(path) }),
    redo: () => call('files.create', { path }).then(() => {}) }
}

/** Undo removes a created folder only while it is still empty. */
export function createdFolder(call: Call, path: string): Operation {
  return { label: t("Nova pasta"),
    undo: async () => {
      if (((await call('files.list', { path })).entries as unknown[]).length) throw appError('theFolderChangedAfterCreationUndoWasCancelled')
      await trash(call, path)
    },
    redo: () => call('files.mkdir', { path }).then(() => {}) }
}

/** Undo removes the copy only while it still matches its source; redo copies again. */
export function duplicated(call: Call, source: string, copy: string): Operation {
  let current = copy
  return { label: t("Duplicar"),
    undo: async () => {
      const [a, b] = await Promise.all([call('files.read', { path: source }), call('files.read', { path: current })])
      if (a.content !== b.content) throw appError('theCopyChangedAfterCreationUndoWasCancelled')
      await trash(call, current)
    },
    redo: async () => { current = String((await call('files.duplicate', { path: source })).path) } }
}

/** Undo gives the old name back, and the tabs follow both ways. */
export function renamed(call: Call, from: string, to: string, retarget: Retarget): Operation {
  return { label: t("Renomear"),
    undo: async () => { await call('files.rename', { path: to, name: baseName(from) }); retarget(to, from) },
    redo: async () => { await call('files.rename', { path: from, name: baseName(to) }); retarget(from, to) } }
}

/** Undo sends the pasted copies to the trash; redo copies the sources again, with the names free at that moment. */
export function pasted(call: Call, sources: string[], to: string, copies: string[], closed: (paths: string[]) => void = () => {}): Operation {
  let current = copies
  return { label: t("Colar"),
    undo: async () => {
      const result = await call('files.trash', { paths: current })
      closed(result.trashed as string[])
      if (result.error) throw Error(String(result.error))
    },
    redo: async () => { current = (await call('files.copy', { sources, to })).paths as string[] } }
}

/** Undo moves each item back to the folder it came from, and the tabs follow both ways. */
export function moved(call: Call, items: string[], destinations: string[], to: string, retarget: Retarget): Operation {
  return { label: t("Mover"),
    undo: async () => {
      for (const [i, path] of destinations.entries()) { await call('files.move', { paths: [path], to: parentPath(items[i]) }); retarget(path, items[i]) }
    },
    redo: async () => {
      await call('files.move', { paths: items, to })
      for (const [i, from] of items.entries()) retarget(from, destinations[i])
    } }
}
