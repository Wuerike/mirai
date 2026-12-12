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
  let stage='criar'
  try {
    const fd=openSync(file,'wx',0o600)
    created=true
    try {
      stage='gravar'
      writeFileSync(fd,token)
    } finally { closeSync(fd) }
    stage='reler'
    if(readFileSync(file,'utf8')!==token) throw Error('conteúdo diferente do gravado')
  } catch(error) {
    failure=Error(`Falha ao ${stage} arquivo de verificação em ${directory}: ${String(error)}`,{cause:error})
  } finally {
    if(created) {
      try { unlinkSync(file) }
      catch(error) {
        const message=`Falha ao remover arquivo de verificação em ${directory}: ${String(error)}`
        failure=Error(failure ? failure.message+'. '+message : message,{cause:error})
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
