import { lstat, open, readdir, realpath, rename, unlink } from 'node:fs/promises'
import { dirname, isAbsolute, join } from 'node:path'
import { holdFile } from './use'
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { fileNameError, type Command, type Target } from '@mirai/contracts'
import type { Store } from '../storage/database'

/** The editor loads a whole file into memory; larger files open only where a viewer streams them. */
const TEXT_LIMIT = 50 * 2 ** 20
/** Images travel to the window whole, in base64. */
const BINARY_LIMIT = 30 * 2 ** 20

export function readyCheckout(store: Store, target: Target) {
  const row = store.sql.prepare(`SELECT w.path,w.commit_id FROM worktrees w
    JOIN inclusions i USING(workspace_id,project_id) WHERE w.id=? AND w.workspace_id=?
    AND w.project_id=? AND i.state='Pronta'`).get(target.worktreeId ?? '', target.workspaceId ?? '', target.projectId ?? '')
  if (!row?.path || !row.commit_id) throw Error('Checkout indisponível nesta atividade')
  return {path: String(row.path), commit: String(row.commit_id)}
}

export async function activityFiles(store:Store,req:Command,sessionRoot?:string) {
  if(req.target.workspaceId && ['files.create','files.replace','files.save'].includes(req.action) &&
    store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='archived_workspaces'").get() &&
    store.sql.prepare('SELECT 1 FROM archived_workspaces WHERE workspace_id=?').get(req.target.workspaceId)) throw Error('Atividade arquivada')
  if (!req.target.worktreeId) return accessFile(store,req,sessionRoot)
  const editorId=randomUUID()
  const payload={editorId,path:req.payload.path ?? ''}
  holdFile(store,{...req,action:'files.hold',payload},req)
  try {return await accessFile(store,req)}
  finally {holdFile(store,{...req,action:'files.release',payload},req)}
}

/** The folder a target's files live in: a project's checkout, the session's folder, or the activity's own folder. */
export async function areaOf(store: Store, target: Target, sessionRoot?: string) {
  const project = target.projectId !== undefined || target.worktreeId !== undefined
  const root = project ? readyCheckout(store, target).path : sessionRoot ??
    store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(target.workspaceId ?? '')?.path
  if (typeof root !== 'string') throw Error('Atividade indisponível')
  return {project, base: await realpath(root)}
}

/**
 * A relative path inside an area, refused when it climbs out, names `.git` or (at the activity's root) `worktrees`,
 * or crosses a symbolic link. `leaf: 'new'` allows the last part not to exist yet.
 */
export async function resolveInside(area: {project: boolean; base: string}, path: unknown, leaf: 'existing' | 'new' = 'existing') {
  if (typeof path !== 'string' || isAbsolute(path) || path.includes('\\') || path.includes('\0')) throw Error('Caminho inválido')
  const parts = path ? path.split('/') : []
  const reserved = (name: string, index: number) =>
    name.toLowerCase() === '.git' || (!area.project && index === 0 && name.toLowerCase() === 'worktrees')
  if (parts.some((name, index) => !name || name === '.' || name === '..' || reserved(name, index)))
    throw Error('Caminho fora da área selecionada')
  let full = area.base
  for (const [index, part] of parts.entries()) {
    full = join(full, part)
    if (leaf === 'new' && index === parts.length - 1) break
    if ((await lstat(full)).isSymbolicLink()) throw Error('Link fora da árvore de arquivos')
  }
  return {full, parts, reserved}
}

async function accessFile(store: Store, {action, target, payload}: Command,sessionRoot?:string) {
  const area = await areaOf(store, target, sessionRoot)
  const create = action === 'files.create' || action === 'files.replace'
  if (action === 'files.create' && typeof payload.path === 'string') {
    const parts = payload.path.split('/'), error = fileNameError(parts.at(-1) ?? '', !area.project && parts.length === 1)
    if (error) throw Error(error)
  }
  const {full, parts, reserved} = await resolveInside(area, payload.path ?? '', create ? 'new' : 'existing')
  const path = (payload.path ?? '') as string
  if (action === 'files.list' && payload.recursive === true) {
    // The first 5.000 files, breadth first, without .git, node_modules and the activity's worktrees: the "@" menu and the explorer's search.
    const files: string[] = [], pending = [{dir: full, rel: path}]
    // Truncated only when a 5.001st file exists, not when the walk merely has folders left.
    let truncated = false
    walk: for (let next = pending.shift(); next; next = pending.shift()) {
      for (const e of await readdir(next.dir, {withFileTypes: true}).catch(() => [])) {
        const rel = next.rel ? `${next.rel}/${e.name}` : e.name
        if (reserved(e.name, rel.split('/').length - 1) || e.name === 'node_modules') continue
        if (e.isDirectory()) pending.push({dir: join(next.dir, e.name), rel})
        else if (e.isFile()) {
          if (files.length === 5000) { truncated = true; break walk }
          files.push(rel)
        }
      }
    }
    return {files, path: full, truncated}
  }
  if (action === 'files.list') {
    const children = await readdir(full, {withFileTypes: true})
    const entries = children.filter(e => (e.isFile() || e.isDirectory()) && !reserved(e.name, parts.length))
      .map(e => ({name: e.name, directory: e.isDirectory()}))
      .sort((a,b) => Number(b.directory) - Number(a.directory) || a.name.localeCompare(b.name))
    return {entries, path: full}
  }
  if (!parts.length || await realpath(dirname(full)) !== dirname(full)) throw Error('Arquivo inválido')
  if (action === 'files.replace') {
    if (typeof payload.content!=='string') throw Error('Conteúdo inválido')
    const existing=await lstat(full).catch(err=>{if(err.code!=='ENOENT') throw err})
    if (existing && !existing.isFile()) throw Error('Selecione um arquivo regular')
    const temp=join(dirname(full),'.mirai-write-'+randomUUID())
    const file=await open(temp,'wx',existing ? existing.mode & 0o777 : 0o644)
    try {
      try {await file.writeFile(payload.content,'utf8')} finally {await file.close()}
      await rename(temp,full)
    } finally {await unlink(temp).catch(err=>{if(err.code!=='ENOENT') throw err})}
    return {path:full}
  }
  const flags = action === 'files.create' ? constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY :
    action === 'files.read' || action === 'files.readBinary' ? constants.O_RDONLY : constants.O_WRONLY
  const file = await open(full, flags | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0), 0o644)
  try {
    const stat = await file.stat()
    if (!stat.isFile()) throw Error('Selecione um arquivo regular')
    if (action === 'files.save') {
      if (typeof payload.content !== 'string') throw Error('Conteúdo inválido')
      await file.truncate(0)
      await file.writeFile(payload.content, 'utf8')
    }
    if (action === 'files.readBinary') {
      if (stat.size > BINARY_LIMIT) throw Error(`Arquivo grande demais para visualizar (${Math.round(stat.size / 2 ** 20)} MB)`)
      return {path: full, size: stat.size, base64: (await file.readFile()).toString('base64')}
    }
    if (action === 'files.read') {
      if (stat.size > TEXT_LIMIT) throw Error(`Arquivo grande demais para o editor (${Math.round(stat.size / 2 ** 20)} MB)`)
      const content = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(await file.readFile())
      if (content.includes('\0')) throw Error('Arquivo binário')
      return {path: full, content}
    }
    return {path: full}
  } finally { await file.close() }
}
