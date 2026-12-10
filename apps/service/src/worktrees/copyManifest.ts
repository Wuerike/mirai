import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { copyFile, lstat, mkdir, readFile, realpath, rename, stat, unlink } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, sep, win32 } from 'node:path'
import type { Store } from '../storage/database'
import { editedSinceCheckout } from './retry'
import { isRecord } from '@mirai/contracts'

function checkInside(root:string,path:string,entry:string) {
  const rest = relative(root,path)
  if (isAbsolute(rest) || rest.split(sep).some(p=>p==='..' || p.toLowerCase()==='.git')) throw Error('Caminho fora da área de arquivos: '+entry)
}

async function confined(root:string,entry:string,destination=false) {
  const parts = entry.split(/[\\/]/)
  if (!entry || isAbsolute(entry) || win32.parse(entry).root || parts.some(p=>!p || p==='.' || p==='..' || p.toLowerCase()==='.git')) {
    throw Error('Caminho de manifesto inválido: '+entry)
  }
  let path = root
  for (const [index,part] of parts.entries()) {
    path = join(path,part)
    const found = await lstat(path).catch(err=>{ if (err.code!=='ENOENT') throw err })
    if (found) path = await realpath(path)
    else if (destination && index<parts.length-1) await mkdir(path)
    checkInside(root,path,entry)
  }
  return path
}

export async function copyManifest(store:Store,id:string,clone:string,checkout:string,base:string,resuming:boolean) {
  const sourceRoot = await realpath(clone), destRoot = await realpath(checkout)
  const manifest = join(destRoot,'mirai.json')
  try { await lstat(manifest) } catch (err) { if ((err as NodeJS.ErrnoException).code==='ENOENT') return; throw err }
  const data:unknown = JSON.parse(await readFile(await confined(destRoot,'mirai.json'),'utf8'))
  if (!isRecord(data) || (data.worktree!==undefined && !isRecord(data.worktree))) throw Error('mirai.json inválido')
  const files = data.worktree?.copyFromLocalClone ?? []
  if (!Array.isArray(files) || files.some(p=>typeof p!=='string')) throw Error('Lista de arquivos inválida em mirai.json')
  const completed = store.sql.prepare('SELECT 1 FROM worktree_copies WHERE worktree_id=? AND entry=?')
  const record = store.sql.prepare('INSERT INTO worktree_copies(worktree_id,entry) VALUES(?,?)')
  for (const entry of new Set<string>(files)) {
    if (completed.get(id,entry)) continue
    try {
      const source = await confined(sourceRoot,entry)
      if (!(await stat(source)).isFile()) throw Error('A origem deve ser um arquivo')
      const dest = await confined(destRoot,entry,true)
      if (resuming && await editedSinceCheckout(destRoot,dest,base)) {
        record.run(id,entry)
        continue
      }
      const temporary = join(dirname(dest),'.mirai-copy-'+randomUUID())
      try {
        await copyFile(source,temporary,constants.COPYFILE_EXCL)
        await rename(temporary,dest)
        record.run(id,entry)
      } finally { await unlink(temporary).catch(err=>{ if (err.code!=='ENOENT') throw err }) }
    } catch (err) { throw Error('Falha ao copiar '+entry+' · '+(err instanceof Error ? err.message : String(err))) }
  }
}
