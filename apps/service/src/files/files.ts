import { requireActivityFolder } from '../workspaces/folder'
import { appError } from "@mirai/contracts"
import { lstat, open, readdir, realpath, rename, unlink } from 'node:fs/promises'
import { dirname, isAbsolute, join } from 'node:path'
import { holdFile } from './use'
import { randomUUID } from 'node:crypto'
import { constants, type Dirent } from 'node:fs'
import { fileNameIssue, type Command, type Target } from '@mirai/contracts'
import type { Store } from '../storage/database'

/** The editor loads a whole file into memory; larger files open only where a viewer streams them. */
const TEXT_LIMIT = 50 * 2 ** 20
/** Images travel to the window whole, in base64. */
const BINARY_LIMIT = 30 * 2 ** 20

export function readyCheckout(store: Store, target: Target) {
  const row = store.sql.prepare(`SELECT w.path,w.commit_id FROM worktrees w
    JOIN inclusions i USING(workspace_id,project_id) WHERE w.id=? AND w.workspace_id=?
    AND w.project_id=? AND i.state='Pronta'`).get(target.worktreeId ?? '', target.workspaceId ?? '', target.projectId ?? '')
  if (!row?.path || !row.commit_id) throw appError('checkoutUnavailableInThisActivity')
  return {path: String(row.path), commit: String(row.commit_id)}
}

export async function activityFiles(store:Store,req:Command,sessionRoot?:string) {
  if(req.target.workspaceId && ['files.create','files.replace','files.save'].includes(req.action)){
    if(store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='archived_workspaces'").get() &&
      store.sql.prepare('SELECT 1 FROM archived_workspaces WHERE workspace_id=?').get(req.target.workspaceId)) throw appError('activityArchived')
    await requireActivityFolder(store,req.target.workspaceId)
  }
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
  if (typeof root !== 'string') throw appError('activityUnavailable')
  return {project, base: await realpath(root)}
}

/**
 * A relative path inside an area, refused when it climbs out, names `.git` or (at the activity's root) `worktrees`,
 * or crosses a symbolic link. `leaf: 'new'` allows the last part not to exist yet.
 */
export async function resolveInside(area: {project: boolean; base: string}, path: unknown, leaf: 'existing' | 'new' = 'existing') {
  if (typeof path !== 'string' || isAbsolute(path) || path.includes('\\') || path.includes('\0')) throw appError('invalidPath')
  const parts = path ? path.split('/') : []
  const reserved = (name: string, index: number) =>
    name.toLowerCase() === '.git' || (!area.project && index === 0 && name.toLowerCase() === 'worktrees')
  if (parts.some((name, index) => !name || name === '.' || name === '..' || reserved(name, index)))
    throw appError('pathOutsideTheSelectedArea')
  let full = area.base
  for (const [index, part] of parts.entries()) {
    full = join(full, part)
    if (leaf === 'new' && index === parts.length - 1) break
    if ((await lstat(full)).isSymbolicLink()) throw appError('linkOutsideTheFileTree')
  }
  return {full, parts, reserved}
}

export async function entryIdentity(full:string){
  const stat=await lstat(full,{bigint:true})
  if(!stat.isDirectory()&&!stat.isFile())throw appError('treeItemChanged')
  return [stat.dev,stat.ino,stat.birthtimeNs].join(':')
}

async function accessFile(store: Store, {action, target, payload}: Pick<Command,'action'|'target'|'payload'>,sessionRoot?:string) {
  const area = await areaOf(store, target, sessionRoot)
  const create = action === 'files.create' || action === 'files.replace'
  if (action === 'files.create' && typeof payload.path === 'string') {
    const parts = payload.path.split('/'), error = fileNameIssue(parts.at(-1) ?? '', !area.project && parts.length === 1)
    if (error) throw error
  }
  const {full, parts, reserved} = await resolveInside(area, payload.path ?? '', create ? 'new' : 'existing')
  const path = (payload.path ?? '') as string
  if (action === 'files.list' && payload.recursive === true) {
    // The first 5.000 files, breadth first, without .git, node_modules and the activity's worktrees: the "@" menu and the explorer's search.
    const files: string[] = [], pending = [{dir: full, rel: path}]
    // Truncated only when a 5.001st file exists, not when the walk merely has folders left.
    let truncated = false, inaccessible = 0
    walk: for(let i=0;i<pending.length;i++){
      const next=pending[i]
      let entries:Dirent[]
      try{
        // A folder queued earlier can have been replaced by a link.
        if(i && await realpath(next.dir)!==next.dir)throw appError('linkOutsideTheFileTree')
        entries=await readdir(next.dir,{withFileTypes:true})
      }catch(error){
        if(i===0){
          const code=(error as NodeJS.ErrnoException).code
          if(code==='EACCES'||code==='EPERM')throw appError('treeReadDenied')
          if(code==='ENOENT'||code==='ENOTDIR')throw appError('treeFolderMissing')
          throw appError('treeSearchUnavailable')
        }
        inaccessible++
        continue
      }
      for (const e of entries) {
        const rel = next.rel ? `${next.rel}/${e.name}` : e.name
        if (reserved(e.name, rel.split('/').length - 1) || e.name === 'node_modules') continue
        if(e.name.includes('\\')||/^[a-z]:/i.test(rel)){
          inaccessible++
          continue
        }
        if (e.isDirectory()) pending.push({dir: join(next.dir, e.name), rel})
        else if (e.isFile()) {
          if (files.length === 5000) { truncated = true; break walk }
          files.push(rel)
        }
      }
    }
    return {files,path:full,truncated,...inaccessible>0&&{partial:true,inaccessible}}
  }
  if (action === 'files.list') {
    const directoryIdentity=payload.directoryIdentity===true?await entryIdentity(full):undefined
    const children = await readdir(full, {withFileTypes: true})
    const entries = children.filter(e => (e.isFile() || e.isDirectory()) && !reserved(e.name, parts.length))
      .map(e => ({name: e.name, directory: e.isDirectory()}))
      .sort((a,b) => Number(b.directory) - Number(a.directory) || a.name.localeCompare(b.name))
    if(payload.identities===true){
      for(let i=0;i<entries.length;i+=32){
        await Promise.all(entries.slice(i,i+32).map(async entry=>{
          try{Object.assign(entry,{identity:await entryIdentity(join(full,entry.name))})}
          catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}
        }))
      }
    }
    if(directoryIdentity&&await entryIdentity(full)!==directoryIdentity)throw appError('treeItemChanged')
    return {entries,path:full,...directoryIdentity&&{directoryIdentity}}
  }
  if (!parts.length || await realpath(dirname(full)) !== dirname(full)) throw appError('invalidFile')
  if (action === 'files.replace'||action==='files.save') {
    if (typeof payload.content!=='string') throw appError('invalidContent')
    const existing=await lstat(full).catch(err=>{if(err.code!=='ENOENT') throw err})
    if (existing && !existing.isFile()) throw appError('selectARegularFile')
    if(action==='files.save'){
      // Keep the existing-file and write-access requirements without truncating the original.
      if(!existing)throw appError('fileReadMissing')
      const original=await open(full,constants.O_WRONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0))
      await original.close()
    }
    const temp=join(dirname(full),'.mirai-write-'+randomUUID())
    const file=await open(temp,'wx',existing ? existing.mode & 0o777 : 0o644)
    try {
      try {await file.writeFile(payload.content,'utf8')} finally {await file.close()}
      if (typeof payload.expectedContent==='string') {
        const latest=await accessFile(store,{action:'files.read',target,payload:{path}},sessionRoot)
        if (latest.content!==payload.expectedContent) throw appError('theFileChangedOnDiskYourDraftWas')
      }
      if(action==='files.save'&&existing){
        const latest=await lstat(full)
        if(latest.dev!==existing.dev||latest.ino!==existing.ino||latest.ctimeMs!==existing.ctimeMs||latest.size!==existing.size)
          throw appError('theFileChangedOnDiskYourDraftWas')
      }
      await rename(temp,full)
    } finally {await unlink(temp).catch(err=>{if(err.code!=='ENOENT') throw err})}
    return {path:full,...action==='files.replace'&&payload.inspectPrevious===true&&{replaced:!!existing}}
  }
  if(action==='files.create'&&payload.directoryIdentity!==undefined&&
    payload.directoryIdentity!==await entryIdentity(dirname(full)))throw appError('treeItemChanged')
  const flags = action === 'files.create' ? constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY :
    action === 'files.read' || action === 'files.readBinary' ? constants.O_RDONLY : constants.O_WRONLY
  const file = await open(full, flags | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0), 0o644)
  try {
    const stat = await file.stat()
    if (!stat.isFile()) throw appError('selectARegularFile')
    if (action === 'files.create' && typeof payload.content==='string') {
      try {await file.writeFile(payload.content,'utf8')}
      catch(error) {
        await file.close()
        const remaining=await lstat(full).catch(()=>undefined)
        if(remaining?.dev===stat.dev && remaining.ino===stat.ino)await unlink(full).catch(()=>{})
        throw error
      }
    }
    if (action === 'files.readBinary') {
      if (stat.size > BINARY_LIMIT) throw appError('fileTooLargeToPreviewMb', Math.round(stat.size / 2 ** 20))
      // A file may grow or be replaced between stat and the final read.
      const bytes=Buffer.alloc(stat.size)
      let offset=0
      while(offset<bytes.length){
        const part=await file.read(bytes,offset,bytes.length-offset,offset)
        if(!part.bytesRead)throw appError('treeItemChanged')
        offset+=part.bytesRead
      }
      const latest=await lstat(full)
      if(latest.dev!==stat.dev||latest.ino!==stat.ino||latest.ctimeMs!==stat.ctimeMs||latest.size!==stat.size)
        throw appError('treeItemChanged')
      return {path:full,size:stat.size,base64:bytes.toString('base64')}
    }
    if (action === 'files.read') {
      if (stat.size > TEXT_LIMIT) throw appError('fileTooLargeForTheEditorMb', Math.round(stat.size / 2 ** 20))
      const bytes = await file.readFile()
      let content: string
      try {
        content = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(bytes)
      } catch (error) {
        if (error instanceof TypeError && (error as NodeJS.ErrnoException).code==='ERR_ENCODING_INVALID_ENCODED_DATA')
          throw appError('binaryFile')
        throw error
      }
      if (content.includes('\0')) throw appError('binaryFile')
      return {path: full, content}
    }
    return {path: full}
  } finally { await file.close() }
}
