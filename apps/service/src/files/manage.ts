import { appError, errorFields } from "@mirai/contracts"
import {ensureNoDrafts,transferFailure} from './transferVersions'
import { constants } from 'node:fs'
import { copyFile, cp, lstat, mkdir, mkdtemp, readdir, realpath, rename, rm } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, sep } from 'node:path'
import { copyName, fileNameIssue, isInside, type Command, type Target } from '@mirai/contracts'
import { platform } from '../environment/native'
import type { Store } from '../storage/database'
import { areaOf, entryIdentity, resolveInside } from './files'

/** Refuses a change to the files of an archived activity. */
export function assertWritable(store: Store, target: Target) {
  if (target.workspaceId && store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='archived_workspaces'").get() &&
    store.sql.prepare('SELECT 1 FROM archived_workspaces WHERE workspace_id=?').get(target.workspaceId)) throw appError('activityArchived')
}

const exists = (path: string) => lstat(path).then(() => true, (err: NodeJS.ErrnoException) => {
  if (err.code === 'ENOENT') return false
  throw err
})
const parentOf = (path: string) => path.split('/').slice(0, -1).join('/')
const nameOf = (path: string) => path.split('/').at(-1) ?? ''
const joinRel = (folder: string, name: string) => folder ? `${folder}/${name}` : name
const taken = appError('anItemWithThatNameAlreadyExists')

function paths(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.some(p => typeof p !== 'string' || !p)) throw appError('selectAtLeastOneItem')
  return value as string[]
}

export async function revealDirectory(store:Store,target:Target,path:unknown) {
  const area=await areaOf(store,target)
  const {full}=await resolveInside(area,String(path ?? ''))
  return (await lstat(full)).isDirectory() ? full : dirname(full)
}

/** The explorer's file management: create a folder, rename, move, duplicate, copy, move to the trash and reveal. */
export async function manageFiles(store: Store, {action, target, payload}: Command) {
  if (action === 'files.reveal') {
    await platform.reveal(await revealDirectory(store,target,payload.path))
    return {}
  }
  assertWritable(store, target)
  const area = await areaOf(store, target)
  const nameError = (name: string, folder: string) => fileNameIssue(name, !area.project && folder === '')

  if (action === 'files.mkdir') {
    const path = String(payload.path ?? '')
    const error = nameError(nameOf(path), parentOf(path))
    if (error) throw error
    await resolveInside(area, parentOf(path))
    const {full} = await resolveInside(area, path, 'new')
    try { await mkdir(full) }
    catch (err) { throw (err as NodeJS.ErrnoException).code === 'EEXIST' ? taken : err }
    return {path}
  }

  if (action === 'files.rename') {
    const path = String(payload.path ?? ''), name = String(payload.name ?? '')
    if (!path) throw appError('invalidPath')
    const folder = parentOf(path), error = nameError(name, folder)
    if (error) throw error
    const from = await resolveInside(area, path)
    const next = joinRel(folder, name)
    if (next === path) return {path}
    const to = await resolveInside(area, next, 'new')
    // On a case-insensitive disk "a.md" -> "A.md" finds the same entry at the destination; any other entry there is taken.
    const there = await lstat(to.full).catch((err: NodeJS.ErrnoException) => { if (err.code === 'ENOENT') return undefined; throw err })
    if (there) {
      const here = await lstat(from.full)
      if (there.ino !== here.ino || there.dev !== here.dev || (await readdir(dirname(from.full))).includes(name)) throw taken
    }
    if(payload.expectedIdentity!==undefined && payload.expectedIdentity!==await entryIdentity(from.full))
      throw appError('treeItemChanged')
    ensureNoDrafts(store,target,[path,next])
    await rename(from.full, to.full)
    return {path: next}
  }

  if (action === 'files.move') {
    // A folder moves with everything inside it, so a selected item inside another selected folder is already moving.
    const picked = paths(payload.paths)
    const items = picked.filter(item => !picked.some(other => other !== item && isInside(item, other)))
    const to = String(payload.to ?? '')
    const folder = await resolveInside(area, to)
    if (!(await lstat(folder.full)).isDirectory()) throw appError('chooseADestinationFolder')
    const moves: {from: string; to: string; path: string}[] = []
    for (const item of items) {
      if (isInside(to, item)) throw appError('cannotMoveAFolderIntoItself')
      const destination = joinRel(to, nameOf(item))
      if (destination === item) continue
      const error = nameError(nameOf(item), to)
      if (error) throw error
      const source = await resolveInside(area, item), target = await resolveInside(area, destination, 'new')
      if (await exists(target.full) || moves.some(m => m.path === destination)) throw taken
      moves.push({from: source.full, to: target.full, path: destination})
    }
    ensureNoDrafts(store,target,[...items,...moves.map(move=>move.path)])
    const done:string[]=[]
    for (const move of moves) {
      try{
        if(await exists(move.to))throw taken
        await rename(move.from,move.to)
        done.push(move.path)
      }catch(error){
        if(!done.length||!payload.treeTransfer)throw error
        return {paths:done,...errorFields(transferFailure(error))}
      }
    }
    return {paths:done}
  }

  if (action === 'files.duplicate') {
    const path = String(payload.path ?? '')
    const source = await resolveInside(area, path)
    if (!(await lstat(source.full)).isFile()) throw appError('onlyFilesCanBeDuplicated')
    const folder = dirname(source.full), used = new Set<string>()
    let name = nameOf(path)
    for (;;) {
      name = copyName(nameOf(path), candidate => used.has(candidate))
      if (!(await exists(join(folder, name)))) break
      used.add(name)
    }
    await copyFile(source.full, join(folder, name), constants.COPYFILE_EXCL)
    return {path: joinRel(parentOf(path), name)}
  }

  if (action === 'files.copy') {
    // Copies items given by absolute path (another scope, or the system's file manager) into a folder of this area.
    // A name already taken there gets " copy", so pasting into the item's own folder duplicates it.
    const sources = paths(payload.sources)
    if (sources.some(source => !isAbsolute(source) || source.includes('\0'))) throw appError('invalidPath')
    const to = String(payload.to ?? '')
    const folder = await resolveInside(area, to)
    if (!(await lstat(folder.full)).isDirectory()) throw appError('chooseADestinationFolder')
    const destination = await realpath(folder.full)
    const used = new Set<string>(), copies: {from: string; to: string; path: string}[] = []
    for (const source of sources) {
      const info = await lstat(source).catch((err: NodeJS.ErrnoException) => {
        throw err.code === 'ENOENT' ? appError('noLongerExists', basename(source)) : err
      })
      if (info.isSymbolicLink()) throw appError('isALinkAndCannotBePasted', basename(source))
      if (!info.isFile() && !info.isDirectory()) throw appError('isNeitherAFileNorAFolder', basename(source))
      const real = await realpath(source)
      if (info.isDirectory() && (destination === real || destination.startsWith(`${real}${sep}`)))
        throw appError('cannotCopyAFolderIntoItself')
      let name = basename(source)
      const error = nameError(name, to)
      if (error) throw error
      const taken = async (candidate: string) => used.has(candidate) || await exists(join(folder.full, candidate))
      if (await taken(name)) {
        const tried = new Set<string>()
        for (;;) {
          name = copyName(basename(source), candidate => tried.has(candidate), info.isDirectory())
          if (!(await taken(name))) break
          tried.add(name)
        }
      }
      used.add(name)
      copies.push({from: real, to: join(folder.full, name), path: joinRel(to, name)})
    }
    const done: string[] = []
    for (const copy of copies) {
      try {
        // Publish a directory only after its last child has copied successfully.
        if((await lstat(copy.from)).isDirectory()){
          const staging=await mkdtemp(join(folder.full,'.mirai-copy-'))
          try{
            const item=join(staging,'item')
            await cp(copy.from,item,{recursive:true,errorOnExist:true,force:false,verbatimSymlinks:true})
            if(await exists(copy.to))throw taken
            await rename(item,copy.to)
          }finally{await rm(staging,{recursive:true,force:true}).catch(()=>{})}
        }else await copyFile(copy.from,copy.to,constants.COPYFILE_EXCL)
      }
      catch (err) {
        if (!done.length) throw err
        return {paths:done,...errorFields(transferFailure(err))}
      }
      done.push(copy.path)
    }
    return {paths: done}
  }

  if (action === 'files.trash') {
    const items = paths(payload.paths)
    const full: string[] = []
    for (const item of items) full.push((await resolveInside(area, item)).full)
    // The trash takes one item at a time: when one fails, the ones before it are already there and the rest stay.
    if(payload.treeTransfer)ensureNoDrafts(store,target,items)
    const moved = await platform.trash(full)
    const trashed = items.slice(0, moved.count)
    return moved.error ? {trashed, failed: items[moved.count], error: moved.error,issue:moved.issue} : {trashed}
  }

  throw appError('unknownFileAction')
}
