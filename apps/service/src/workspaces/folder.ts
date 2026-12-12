import { appError } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import { closeSync, lstatSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

export function workspaceRoot() {
  return process.env.MIRAI_WORKSPACE_ROOT ? resolve(process.env.MIRAI_WORKSPACE_ROOT) : join(homedir(),'mirai','workspaces')
}

export function activityFolder(root: string, title: string, reserve = false, claimed?: (path: string) => boolean) {
  const slug = title.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'workspace'
  if (reserve) mkdirSync(root,{recursive:true,mode:0o700})
  for (let n=1; ; n++) {
    const suffix = n===1 ? '' : '-'+n
    const path = join(root,slug.slice(0,64-suffix.length).replace(/-$/,'')+suffix)
    if (claimed?.(path)) continue
    if (!reserve) {
      if (!lstatSync(path,{throwIfNoEntry:false})) return path
      continue
    }
    try { mkdirSync(path,{mode:0o700}); return path }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error }
  }
}

export function verifyDirectoryWrite(directory:string) {
  const file=join(directory,'.mirai-write-'+randomUUID())
  const token=randomUUID()
  let created=false
  let failure:Error|undefined
  let stage:'createProbeFailed'|'writeProbeFailed'|'rereadProbeFailed'='createProbeFailed'
  try {
    const fd=openSync(file,'wx',0o600)
    created=true
    try {
      stage='writeProbeFailed'
      writeFileSync(fd,token)
    } finally { closeSync(fd) }
    stage='rereadProbeFailed'
    if(readFileSync(file,'utf8')!==token) throw appError('contentsDifferFromTheWrittenData')
  } catch(error) {
    failure=Object.assign(appError(stage,directory,String(error)),{cause:error})
  } finally {
    if(created) {
      try { unlinkSync(file) }
      catch(error) {
        const removal=appError('removeProbeFailed',directory,String(error))
        failure=failure ? Object.assign(Error(failure.message+'. '+removal.message),{cause:error}) : removal
      }
    }
  }
  if(failure) throw failure
}

export function prepareWorkspaceRoot(path=workspaceRoot()) {
  mkdirSync(path,{recursive:true,mode:0o700})
  verifyDirectoryWrite(path)
  return path
}
