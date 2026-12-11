import { lstat, open, readdir, realpath, rename, unlink } from 'node:fs/promises'
import { dirname, isAbsolute, join } from 'node:path'
import { holdFile } from './use'
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import type { Command, Target } from '@mirai/contracts'
import type { Store } from '../storage/database'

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

async function accessFile(store: Store, {action, target, payload}: Command,sessionRoot?:string) {
  const project = target.projectId !== undefined || target.worktreeId !== undefined
  const root = project ? readyCheckout(store, target).path : sessionRoot ??
    store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(target.workspaceId ?? '')?.path
  if (typeof root !== 'string') throw Error('Atividade indisponível')
  const path = payload.path ?? ''
  if (typeof path !== 'string' || isAbsolute(path) || path.includes('\\') || path.includes('\0')) throw Error('Caminho inválido')
  const parts = path ? path.split('/') : []
  const reserved = (name: string, index: number) =>
    name.toLowerCase() === '.git' || (!project && index === 0 && name.toLowerCase() === 'worktrees')
  if (parts.some((name, index) => !name || name === '.' || name === '..' || reserved(name, index)))
    throw Error('Caminho fora da área selecionada')

  const base = await realpath(root)
  let full = base
  for (const part of parts) {
    full = join(full, part)
    if ((action === 'files.create' || action === 'files.replace') && full === join(base, ...parts)) break
    if ((await lstat(full)).isSymbolicLink()) throw Error('Link fora da árvore de arquivos')
  }
  if (action === 'files.list' && payload.recursive === true) {
    // ponytail: the first 5.000 files, breadth first, without .git, node_modules and the activity's worktrees; enough for the "@" menu.
    const files: string[] = [], pending = [{dir: full, rel: path}]
    for (let next = pending.shift(); next && files.length < 5000; next = pending.shift()) {
      for (const e of await readdir(next.dir, {withFileTypes: true}).catch(() => [])) {
        const rel = next.rel ? `${next.rel}/${e.name}` : e.name
        if (reserved(e.name, rel.split('/').length - 1) || e.name === 'node_modules') continue
        if (e.isDirectory()) pending.push({dir: join(next.dir, e.name), rel})
        else if (e.isFile()) files.push(rel)
      }
    }
    return {files, path: full}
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
    action === 'files.read' ? constants.O_RDONLY : constants.O_WRONLY
  const file = await open(full, flags | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0), 0o644)
  try {
    if (!(await file.stat()).isFile()) throw Error('Selecione um arquivo regular')
    if (action === 'files.save') {
      if (typeof payload.content !== 'string') throw Error('Conteúdo inválido')
      await file.truncate(0)
      await file.writeFile(payload.content, 'utf8')
    }
    if (action === 'files.read') {
      const content = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(await file.readFile())
      if (content.includes('\0')) throw Error('Arquivo binário')
      return {path: full, content}
    }
    return {path: full}
  } finally { await file.close() }
}
