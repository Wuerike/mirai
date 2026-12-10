import { randomUUID } from 'node:crypto'
import {homedir} from 'node:os'
import {readdir,realpath} from 'node:fs/promises'
import { realpathSync } from 'node:fs'
import { basename,dirname,join,isAbsolute } from 'node:path'
import { nativeTools } from '../environment/native'
import { execFileSync } from 'node:child_process'
import type { Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { textField } from '../sessions/delegate'

const initialized=new WeakSet<Store>()
export function initCatalog(store: Store) {
  if(initialized.has(store))return
  store.sql.exec(`CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL UNIQUE, reference TEXT NOT NULL
  )`)
  const rename=store.sql.prepare('UPDATE projects SET name=? WHERE id=?')
  for(const row of store.sql.prepare('SELECT id,path,name FROM projects').all()){
    const name=basename(String(row.path))
    if(name && name!==row.name)rename.run(name,row.id)
  }
  initialized.add(store)
}

export function catalog(store: Store) {
  initCatalog(store)
  return {projects:store.sql.prepare('SELECT *, ? AS environmentId FROM projects ORDER BY name,id').all(store.environmentId)}
}

export function cloneBranches(raw:unknown) {
  const requested=textField(raw,'Caminho')
  if(!isAbsolute(requested))throw Error('Informe o caminho absoluto do clone')
  const path=realpathSync(requested)
  const git=(...args:string[])=>execFileSync(nativeTools().git,['-C',path,...args],{encoding:'utf8',windowsHide:true,
    stdio:['ignore','pipe','pipe']}).trimEnd()
  if(realpathSync(git('rev-parse','--show-toplevel'))!==path)throw Error('Informe a raiz do clone Git')
  const names=git('for-each-ref','--format=%(refname)%00%(symref)','refs/heads','refs/remotes')
    .split(/\r?\n/).filter(Boolean).map(line=>line.split('\0')).filter(([,symref])=>!symref).map(([ref])=>ref)
  const short=(ref:string)=>ref.replace(/^refs\/(heads|remotes)\//,'')
  const unique=new Set<string>(),ambiguous=new Set<string>()
  for(const name of names){if(unique.has(short(name)))ambiguous.add(short(name));unique.add(short(name))}
  const branches=names.map(name=>ambiguous.has(short(name))?name:short(name)).sort()
  return {path,name:basename(path),branches}
}

export function saveProject(store: Store, request: Command) {
  initCatalog(store)
  return store.once(request,()=>{
    const reference=textField(request.payload.reference,'Referência')
    const {path,name,branches}=cloneBranches(request.payload.path)
    if(!branches.includes(reference))throw Error('Selecione uma branch disponível no clone')
    const existing=store.sql.prepare('SELECT id FROM projects WHERE path=?').get(path)
    const id=String(existing?.id ?? randomUUID())
    store.sql.prepare(`INSERT INTO projects VALUES (?,?,?,?) ON CONFLICT(path)
      DO UPDATE SET name=excluded.name, reference=excluded.reference`).run(id,name,path,reference)
    return {id}
  })
}

export async function cloneFolders(raw:unknown){
  const requested=raw==='' || raw===undefined?homedir():textField(raw,'Caminho')
  if(!isAbsolute(requested))throw Error('Informe o caminho absoluto da pasta')
  const path=await realpath(requested)
  const entries=await readdir(path,{withFileTypes:true})
  const directories=entries.filter(entry=>entry.isDirectory() && entry.name!=='.git')
    .map(entry=>({name:entry.name,path:join(path,entry.name)})).sort((a,b)=>a.name.localeCompare(b.name))
  return {path,parent:dirname(path),directories}
}
