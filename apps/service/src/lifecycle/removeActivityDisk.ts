import { basename, dirname, isAbsolute, join, posix, relative, resolve, sep } from 'node:path'
import { lstatSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync } from 'node:fs'
import type { Store } from '../storage/database'
import { archiveState } from './archive'
import { checkoutRegistration, localGit, type Candidate } from './eligibility'
import { hasWorkspaceProcess } from '../environment/terminal'

export function initDeletion(store:Store){
  store.sql.exec(`CREATE TABLE IF NOT EXISTS workspace_ownership(workspace TEXT PRIMARY KEY, identity TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS workspace_deletions(workspace TEXT PRIMARY KEY, generation TEXT NOT NULL, step TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS deleted_checkouts(workspace TEXT NOT NULL, tree TEXT NOT NULL, PRIMARY KEY(workspace,tree))`)
}

function identity(path:string) {
  const stat=lstatSync(path,{bigint:true})
  if(!stat.isDirectory() || realpathSync(path)!==resolve(path))throw Error('O caminho da atividade mudou')
  return [stat.dev,stat.ino,stat.birthtimeNs].join('/')
}
export function recordOwnership(store:Store,id:string,path:string) {
  initDeletion(store)
  store.sql.prepare('INSERT OR IGNORE INTO workspace_ownership VALUES(?,?)').run(id,identity(path))
}
// Older Mirai versions removed the reservation marker after publishing workspace.created.
export function adoptLegacyFolder(store:Store,id:string) {
  initDeletion(store)
  if(store.sql.prepare('SELECT 1 FROM workspace_ownership WHERE workspace=?').get(id))return
  const row=store.sql.prepare(`SELECT w.path,w.root FROM workspaces w JOIN chat_sessions s ON s.workspace=w.id
    JOIN events e ON e.operation_id=w.operation AND e.kind='workspace.created'
     WHERE w.id=? AND w.ready=1 AND s.cwd=w.path AND s.role='independent'
     AND s.id=json_extract(e.target,'$.sessionId')
    AND json_extract(e.target,'$.workspaceId')=w.id AND json_extract(e.payload,'$.path')=w.path`).get(id)
  if(!row || dirname(String(row.path))!==realpathSync(String(row.root)))throw Error('Origem da pasta indisponível')
  const path=String(row.path)
  assertInventory(store,id,path)
  const prior=store.sql.prepare(`SELECT MIN(json_extract(payload,'$.time')) AS time FROM events
    WHERE json_extract(target,'$.workspaceId')=? AND kind IN ('workspace.archived','navigation.selected')`).get(id)?.time
  if(prior && lstatSync(path).birthtimeMs>Number(prior)+1)throw Error('A pasta original foi substituída')
  recordOwnership(store,id,path)
}
function contains(parent:string,child:string){
  const r=relative(parent,child)
  return !isAbsolute(r) && r!=='..' && !r.startsWith('..'+sep)
}
function assertInventory(store:Store,id:string,path:string) {
  for(const row of store.sql.prepare('SELECT path FROM projects UNION SELECT path FROM workspaces WHERE id<>? AND path IS NOT NULL').all(id)){
    const original=resolve(String(row.path))
    const canonical=lstatSync(original,{throwIfNoEntry:false}) ? realpathSync(original) : original
    if([original,canonical].some(p=>contains(path,p) || contains(p,path)))throw Error('A remoção atingiria outro clone ou atividade')
  }
}
// Bind mounts on Linux can share the parent device number while exposing files elsewhere.
export function assertNoLinuxMounts(root:string, mountinfo:string) {
  for (const line of mountinfo.trimEnd().split('\n')) {
    const field=line.split(' ')[4]
    if (!field) throw Error('Não foi possível verificar as montagens da atividade')
    const mounted=field.replace(/\\([0-7]{3})/g,(_,octal:string)=>String.fromCharCode(Number.parseInt(octal,8)))
    const child=posix.relative(root,mounted)
    if (!child || (child!=='..' && !child.startsWith('../') && !posix.isAbsolute(child)))
      throw Error('Volume independente na atividade: '+mounted)
  }
}
function checkMounts(root:string) {
  if (process.platform==='linux') assertNoLinuxMounts(root,readFileSync('/proc/self/mountinfo','utf8'))
}
function inspectContents(dir:string,trees:Set<string>,device:bigint){
  const entries=readdirSync(dir)
  if(entries.includes('HEAD') && entries.includes('objects') && entries.includes('refs'))throw Error('Repositório independente na atividade: '+dir)
  for(const name of entries){
    const path=join(dir,name),stat=lstatSync(path,{bigint:true})
    if(name.toLowerCase()==='.git' && !(trees.has(dir) && stat.isFile()))throw Error('Repositório independente na atividade: '+dir)
    if(stat.dev!==device)throw Error('Volume independente na atividade: '+path)
    if(stat.isDirectory())inspectContents(path,trees,device)
  }
}
export function removeActivityDisk(store:Store,id:string,generation:string) {
  initDeletion(store)
  if(archiveState(store,id)?.generation!==generation)throw Error('O estado do arquivamento mudou')
  const root=store.sql.prepare('SELECT root,path FROM workspaces WHERE id=?').get(id)
  if(!root || !root.path || dirname(String(root.path))!==resolve(String(root.root)) || realpathSync(String(root.root))!==resolve(String(root.root)))
    throw Error('Pasta da atividade indisponível')
  const path=String(root.path),trash=join(String(root.root),'.mirai-excluir-'+id)
  const owner=store.sql.prepare('SELECT identity FROM workspace_ownership WHERE workspace=?').get(id)
  if(!owner)throw Error('Identidade da pasta indisponível')
  const job=store.sql.prepare('SELECT generation,step FROM workspace_deletions WHERE workspace=?').get(id)
  if(job && job.generation!==generation)throw Error('Exclusão de outro arquivamento')
  let step=String(job?.step ?? 'inspect')
  if(step==='disk-done')return
  if(hasWorkspaceProcess(store,id) || store.sql.prepare("SELECT 1 FROM inclusions WHERE workspace_id=? AND state IN ('pending','Preparando')").get(id))
    throw Error('A atividade ainda tem processos em execução')
  const exists=(name:string)=>!!lstatSync(name,{throwIfNoEntry:false})
  const checkOwner=(name:string)=>{if(identity(name)!==owner.identity)throw Error('A identidade da pasta da atividade mudou')}
  const save=(value:string)=>{store.sql.prepare('INSERT INTO workspace_deletions VALUES(?,?,?) ON CONFLICT(workspace) DO UPDATE SET step=excluded.step').run(id,generation,value);step=value}
  checkMounts(path)
  checkMounts(trash)
  assertInventory(store,id,path)
  assertInventory(store,id,trash)
  const items=store.sql.prepare(`SELECT w.id,w.project_id AS projectId,w.workspace_id AS workspace,w.path,w.branch,
    p.path AS clone,p.name,a.path AS root,i.state FROM worktrees w JOIN inclusions i USING(workspace_id,project_id)
    JOIN projects p ON p.id=w.project_id JOIN workspaces a ON a.id=w.workspace_id WHERE w.workspace_id=?`).all(id) as unknown as Candidate[]
  if(step==='inspect' || step==='trees'){
    checkOwner(path)
    if(exists(trash))throw Error('O destino da remoção está ocupado')
    const managed=new Set<string>()
    for(const item of items){
      if(!item.path && !item.branch)continue
      if(!item.path || dirname(item.path)!==join(path,'worktrees') || !basename(item.path).endsWith('-'+item.id) ||
         item.branch!=='mirai/'+item.id)throw Error('Identidade de worktree inválida')
      const registration=checkoutRegistration(item)
      if(!exists(item.path)){
        const started=store.sql.prepare('SELECT 1 FROM deleted_checkouts WHERE workspace=? AND tree=?').get(id,item.id)
        if(registration || (!started && item.state==='Pronta'))throw Error('Worktree mudou de lugar')
        continue
      }
      if(realpathSync(item.path)!==item.path || !registration?.includes('branch refs/heads/'+item.branch) ||
          !lstatSync(join(item.path,'.git')).isFile() ||
          localGit(item.path,'symbolic-ref','HEAD').trim()!=='refs/heads/'+item.branch ||
          realpathSync(localGit(item.path,'rev-parse','--show-toplevel').trim())!==item.path ||
          realpathSync(localGit(item.path,'rev-parse','--path-format=absolute','--git-common-dir').trim())!==
            realpathSync(localGit(item.clone,'rev-parse','--path-format=absolute','--git-common-dir').trim()))
        throw Error('Identidade de worktree inválida')
      managed.add(item.path)
    }
    inspectContents(path,managed,lstatSync(path,{bigint:true}).dev)
    save('trees')
    for(const item of items)if(item.path && managed.has(item.path)){
      store.sql.prepare('INSERT OR IGNORE INTO deleted_checkouts VALUES(?,?)').run(id,item.id)
      localGit(item.clone,'worktree','remove','--force','--',item.path)
    }
    save('moving')
  }
  if(step==='moving'){
    if(exists(path)){checkOwner(path);if(exists(trash))throw Error('O destino da remoção está ocupado');renameSync(path,trash)}
    checkOwner(trash)
    save('removing')
  }
  if(step==='removing'){
    if(exists(trash)){
      checkOwner(trash)
      checkMounts(trash)
      inspectContents(trash,new Set(),lstatSync(trash,{bigint:true}).dev)
      rmSync(trash,{recursive:true})
    }
    save('disk-done')
  }
}
