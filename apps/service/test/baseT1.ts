import {command,type Target,type Data} from '@mirai/contracts'
import {Store} from '../src/storage/database'
import {dispatch,chatsFor} from '../src/commands'
import {tmpdir} from 'node:os'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {setTimeout as pause} from 'node:timers/promises'
import {checkBase} from '../src/worktrees/checkBase'

async function prepared(t:import('node:test').TestContext,clone:string,reference:string){
 const home={dir:mkdtempSync(join(tmpdir(),'mirai-prepared-'))}
 const previous=process.env.MIRAI_WORKSPACE_ROOT
 process.env.MIRAI_WORKSPACE_ROOT=join(home.dir,'ws')
 const store=new Store(join(home.dir,'test.sqlite'),'test')
 t.after(async()=>{
  await chatsFor(store).close()
  store.close()
  rmSync(home.dir,{recursive:true,force:true,maxRetries:4})
  if(previous===undefined)delete process.env.MIRAI_WORKSPACE_ROOT
  else process.env.MIRAI_WORKSPACE_ROOT=previous
 })
 const env={environmentId:'test'}
 const call=(action:string,target:Target,payload:Data={})=>dispatch(store,command(action,target,payload))
 if(reference==='missing'){
  const result=await call('workspace.create',env,{title:'Invalid',selection:[],accessMode:'full-access'})
  const saved=await call('project.save',env,{path:clone,reference:'develop'})
  await assert.rejects(call('workspace.addProjects',result.target as Target,{selection:[{projectId:saved.id,reference}]}))
  const projects=await call('workspace.projects',result.target as Target)
  assert.deepEqual(projects.projects,[])
  return {current:{} as Data,retry:async(_action:string,_payload:Data)=>({} as Data)}
 }
 const {id}=await call('project.save',env,{path:clone,reference})
 const {target}=await call('workspace.create',env,{title:'Base',selection:[{projectId:id,reference}],accessMode:'full-access'})
 const scope=target as Target
 async function state(){
  for(let i=0;i<400;i++){
   const projects=(await call('workspace.projects',scope)).projects as Data[]
   const p=projects[0]
   if(p&&!['Preparando','pending'].includes(String(p.state)))return p
   await pause(50)
  }
  throw Error('Preparation did not finish')
 }
 const current=await state()
 const retry=async(action:string,payload:Data)=>{
  await call(action,{...scope,projectId:String(id),worktreeId:String(current.worktreeId)},payload)
  return state()
 }
 return {current,retry}
}
import test from 'node:test'
import assert from 'node:assert/strict'
import {repo} from './fixtures/baseRepo'
import {resolveBase} from '../src/worktrees/resolveBase'
test('BASE T1 C1 Preparação local usa o commit escolhido sem rede ou confirmação',async t=>{
 const r=repo(t)
 r.git('branch','origin/local')
 assert.deepEqual(await resolveBase(r.dir,'origin/local','one'),{commit:r.head})
 const {current}=await prepared(t,r.dir,'origin/local')
 assert.equal(current.state,'Pronta')
 assert.equal(current.commit,r.head)
 assert.equal(execFileSync('git',['-C',String(current.path),'rev-parse','HEAD'],{encoding:'utf8'}).trim(),r.head)

})
test('BASE T1 C2 Falha remota com base local oferece repetir ou usar o commit exibido',async t=>{
 const r=repo(t)
 r.git('remote','add','origin',r.dir+'/missing')
 assert.equal((await resolveBase(r.dir,'develop','two')).localCommit,r.head)
 const {current,retry}=await prepared(t,r.dir,'develop')
 assert.equal(current.state,'AguardaEscolha')
 assert.equal(current.localCommit,r.head)
 assert.equal((await retry('worktree.retry',{})).state,'AguardaEscolha')
 const ready=await retry('worktree.useLocal',{commit:r.head})
 assert.equal(ready.state,'Pronta')
 assert.equal(ready.commit,r.head)

})
test('BASE T1 C3 Referência ausente não cria checkout de outra base',async t=>{
 const r=repo(t)
 await assert.rejects(resolveBase(r.dir,'missing','three'),/missing/)
 await prepared(t,r.dir,'missing')

})
test('BASE T1 C5 Dois remotos ambíguos exigem escolha antes da busca e preservam a seleção válida',async t=>{
 const r=repo(t)
 for(const name of ['a','b'])r.git('remote','add',name,r.dir)
 assert.deepEqual((await resolveBase(r.dir,'develop','four')).choices,['a','b'])
 const qualified='refs/remotes/b/develop'
 assert.equal((await resolveBase(r.dir,qualified,'five')).commit,r.head)
 assert.equal((await resolveBase(r.dir,qualified,'six')).commit,r.head)
 const {current,retry}=await prepared(t,r.dir,'develop')
 assert.equal(current.state,'AguardaEscolha')
 assert.equal(current.path,null)
 const ready=await retry('worktree.retry',{remote:'b'})
 assert.equal(ready.state,'Pronta')
 assert.equal(ready.reference,qualified)
 assert.equal((await checkBase(String(ready.path),String(ready.reference))).label,'b/develop')

})
