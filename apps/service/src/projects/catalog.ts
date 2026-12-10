import { randomUUID } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { basename,isAbsolute } from 'node:path'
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
  const git=(...args:string[])=>execFileSync(nativeTools().git,['-C',path,...args],{encoding:'utf8',
    stdio:['ignore','pipe','pipe']}).trimEnd()
  let top=''
  try { top=git('rev-parse','--show-toplevel') } catch { throw Error('Não é um repositório Git') }
  if(realpathSync(top)!==path)throw Error('Informe a raiz do clone Git')
  const names=git('for-each-ref','--format=%(refname)%00%(symref)','refs/heads','refs/remotes')
    .split(/\r?\n/).filter(Boolean).map(line=>line.split('\0')).filter(([,symref])=>!symref).map(([ref])=>ref)
  const short=(ref:string)=>ref.replace(/^refs\/(heads|remotes)\//,'')
  const unique=new Set<string>(),ambiguous=new Set<string>()
  for(const name of names){if(unique.has(short(name)))ambiguous.add(short(name));unique.add(short(name))}
  const branches=names.map(name=>ambiguous.has(short(name))?name:short(name)).sort()
  const remote=git('for-each-ref','--format=%(symref:short)','refs/remotes/origin/HEAD')
  const head=git('branch','--show-current')
  const preferred=[remote,head].find(branch=>branches.includes(branch)) ?? ''
  return {path,name:basename(path),branches,defaultBranch:preferred}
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

export function removeProject(store: Store, request: Command) {
  initCatalog(store)
  return store.once(request,()=>{
    const id=textField(request.payload.projectId,'Projeto')
    if(!store.sql.prepare('SELECT id FROM projects WHERE id=?').get(id))throw Error('Projeto desconhecido')
    const used=store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='inclusions'").get() &&
      store.sql.prepare('SELECT COUNT(DISTINCT workspace_id) AS n FROM inclusions WHERE project_id=?').get(id)!.n
    if(used)throw Error('Projeto em uso por '+used+(Number(used)>1?' atividades':' atividade'))
    store.sql.prepare('DELETE FROM projects WHERE id=?').run(id)
    return {removed:true}
  })
}
