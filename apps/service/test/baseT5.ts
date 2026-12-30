import {boundProject} from './fixtures/boundProject'
import {rmSync} from 'node:fs'
import {join} from 'node:path'
import {writeFileSync,mkdirSync} from 'node:fs'
import {protect} from '../src/git/baseStash'
import {readConflict} from '../src/git/baseConflict'
import test from 'node:test'
import assert from 'node:assert/strict'
import {repo} from './fixtures/baseRepo'
import {preview} from '../src/git/basePreview'
import {start,advance,pendingOperation} from '../src/git/baseIntegration'
async function setup(t:import('node:test').TestContext,mode='conflict',dirty=false){
 const r=repo(t)
 r.git('checkout','-b','feature')
 if(mode!=='ff'){r.write('mine',mode==='clean'?'other':'a');r.git('add','.');r.git('commit','-m','mine')}
 r.git('checkout','develop')
 r.write('incoming');r.git('commit','-am','theirs')
 r.git('checkout','feature')
 r.git('remote','add','origin',r.dir)
 if(dirty)r.write('pending',mode==='ff'?'a':'new')
 const p=await preview(r.dir,'develop')
 const begin=()=>start(r.dir,'develop',p)
 return {...r,p,begin}
}
test('BASE T5 C18 Edição não salva, proteção falha ou prévia obsoleta bloqueiam a execução e indicam revisão',async t=>{
 const r=await setup(t)
 await assert.rejects(start(r.dir,'develop',r.p,true),{issue:{code:'baseStale',args:[]}})
 const changed=await setup(t,'ff')
 changed.git('update-ref','refs/heads/develop',changed.head)
 await assert.rejects(changed.begin(),{issue:{code:'baseStale',args:[]}})
 const blocked=await setup(t,'ff',true)
 writeFileSync(join(blocked.dir,'.git','refs','stash.lock'),'busy')
 await assert.rejects(blocked.begin())
 assert.equal(blocked.read(),'pending')
 assert.equal(blocked.git('rev-parse','HEAD'),blocked.p.head)
 r.write('changed')
 await assert.rejects(r.begin())
 assert.equal(r.read(),'changed')
 assert.equal(r.git('rev-parse','HEAD'),r.p.head)
})
test('BASE T5 C19 Avanço direto termina no commit revisado sem commit extra',async t=>{
 const r=await setup(t,'ff')
 await r.begin()
 assert.equal(r.git('rev-parse','HEAD'),r.p.commit)
 assert.equal(await pendingOperation(r.dir),null)
})
test('BASE T5 C20 Divergência limpa gera um commit com os dois pais esperados',async t=>{
 const r=await setup(t,'clean')
 await r.begin()
 assert.equal(r.git('log','-1','--format=%P'),r.p.head+' '+r.p.commit)
})
test('BASE T5 C21 Conflito abre resolução pendente sem conclusão automática',async t=>{
 const r=await setup(t)
 assert.equal((await r.begin())?.stage,'merge')
 assert.equal(r.git('rev-parse','HEAD'),r.p.head)
 assert.equal(r.git('rev-parse','MERGE_HEAD'),r.p.commit)
})
test('BASE T5 C22 Integração preserva remoto, clone principal e outra worktree',async t=>{
 const r=await setup(t,'clean')
 const separate=repo(t)
 separate.git('fetch',r.dir,'develop')
 separate.git('update-ref','refs/heads/develop',r.p.commit)
 r.git('remote','set-url','origin',separate.dir)
 const path=join(r.dir,'.git','other-tree')
 r.git('worktree','add','-b','untouched',path,r.p.head)
 const before=separate.git('show-ref')
 await assert.rejects(r.begin(),{issue:{code:'baseStale',args:[]}})
 await start(r.dir,'develop',await preview(r.dir,'develop'))
 assert.equal(r.git('rev-parse','develop'),r.p.commit)
 assert.equal(r.git('rev-parse','untouched'),r.p.head)
 assert.equal(r.git('-C',path,'status','--porcelain'),'')
 assert.equal(separate.git('show-ref'),before)
})
test('BASE T5 C29 Confirmação após última resolução cria merge com a árvore revisada',async t=>{
 const r=await setup(t)
 const op=await r.begin()
 r.write('chosen');r.git('add','a')
 await advance(r.dir,op!.id,'finish')
 assert.equal(r.git('show','HEAD:a'),'chosen')
 assert.equal(r.git('log','-1','--format=%P'),r.p.head+' '+r.p.commit)
})
test('BASE T5 C30 Aborto confirmado restaura o estado inicial e recupera o stash',async t=>{
 const r=await setup(t,'conflict',true)
 const op=await r.begin()
 await advance(r.dir,op!.id,'abort')
 assert.equal(r.git('rev-parse','HEAD'),r.p.head)
 assert.equal(r.read('new'),'pending')
 assert.equal(r.read(),'mine')
})
test('BASE T5 C33 Concluir restauração mantém trabalho local sem commit extra e libera só o stash recuperado',async t=>{
 const r=await setup(t,'ff',true)
 const op=await r.begin()
 assert.equal(op?.stage,'restoreConflict')
 const sides=await readConflict(r.dir,op!.id,'a')
 assert.equal(sides.mine,'incoming')
 assert.equal(sides.incoming,'pending')
 r.write('combined');r.git('add','a')
 await advance(r.dir,op!.id,'finish')
 assert.equal(r.git('rev-parse','HEAD'),r.p.commit)
 assert.equal(r.git('stash','list'),'')
 assert.equal(r.read(),'combined')
})
test('BASE T5 C35 Reabertura retoma a etapa salva sem duplicar commit ou restauração',async t=>{
 const r=await setup(t,'conflict',true)
 const op=await r.begin()
 r.write('saved');r.git('add','a')
 assert.equal((await advance(r.dir,op!.id,'resume'))?.stage,'merge')
 await advance(r.dir,op!.id,'finish')
 await assert.rejects(advance(r.dir,op!.id,'finish'))
 assert.equal(r.read('new'),'pending')
 assert.equal(r.git('rev-list','--count','HEAD'),'4')
 for(const applied of [false,true]){
  const local=repo(t)
  local.write('saved')
  const stash=await protect(local.dir,'resume')
  const log=join(local.dir,'.git','mirai-integration.json')
  writeFileSync(log,JSON.stringify({stage:'applying',id:'resume',branch:'develop',integrated:local.head,stash}))
  if(applied)local.git('stash','apply','--index',stash)
  assert.equal((await advance(local.dir,'resume','resume'))?.stage,'recovery')
  await advance(local.dir,'resume','preserve')
  assert.equal(local.read(),applied?'saved':'base\n')
  assert.equal(local.git('rev-parse','stash'),stash)
  assert.equal(await pendingOperation(local.dir),null)
 }
})
test('BASE T5 C44 Operação incompatível ou duplicada bloqueia a segunda integração e identifica a primeira',async t=>{
 const r=await setup(t)
 const op=await r.begin()
 await assert.rejects(r.begin(),{issue:{code:'baseInProgress',args:[]}})
 const external=await setup(t)
 mkdirSync(join(external.dir,'.git','rebase-merge'))
 await assert.rejects(external.begin(),{issue:{code:'baseInProgress',args:[]}})
 assert.equal(await pendingOperation(external.dir),null)
 assert.equal((await pendingOperation(r.dir))?.id,op?.id)
})
test('BASE T5 recuperação preserva o terceiro pai em colisões simples e mistas',async t=>{
 for(const mixed of [false,true]){
  const r=repo(t)
  r.git('branch','feature')
  r.write('remote','b')
  r.write('incoming')
  r.git('add','.')
  r.git('commit','-m','upstream')
  r.git('checkout','feature')
  r.git('remote','add','origin',r.dir)
  r.write('unrelated')
  r.git('stash','push','-m','other')
  const unrelated=r.git('rev-parse','stash')
  if(mixed)r.write('local')
  r.write('precious','b')
  const p=await preview(r.dir,'develop')
  const op=await start(r.dir,'develop',p)
  assert.equal(op?.stage,'recovery')
  assert.equal(r.read('b'),'remote')
  assert.equal(r.git('show',op!.stash+'^3:b'),'precious')
  await advance(r.dir,op!.id,'preserve')
  assert.equal(await pendingOperation(r.dir),null)
  assert.equal(r.git('show','stash^3:b'),'precious')
  assert.equal(r.git('rev-parse','stash@{1}'),unrelated)
  if(mixed)assert.equal(r.git('show','stash:a'),'local')
 }
})

async function resolution(t:import('node:test').TestContext){
 const r=await setup(t)
 const op=await r.begin()
 assert.ok(op)
 const {call}=await boundProject(t,r)
 const {version,data}=await call('base.read',{id:op.id})
 const payload={id:op.id,version,file:'a',revision:(data as {revision:string}).revision,choice:'text',result:'manual'}
 const action='base.resolve',operationId='manual'
 const resolve=()=>call(action,{...payload,operationId})
 const check=()=>call('base.pending',{action,operationId,payload})
 return {...r,op,resolve,check,call}
}

test('Conflito · falha no índice após escrita preserva o texto e exige nova leitura',async t=>{
 const r=await resolution(t)
 const lock=join(r.dir,'.git','index.lock')
 writeFileSync(lock,'busy')
 try{await assert.rejects(r.resolve())}finally{rmSync(lock)}
 assert.equal(r.read(),'manual')
 assert.ok(r.git('ls-files','-u'))
 assert.equal((await r.check()).status,'changed')
 await assert.rejects(r.resolve())
 assert.ok(r.git('ls-files','-u'))
})

test('Conflito · resolução e conclusão sem resposta são verificadas sem outro merge',async t=>{
 const r=await resolution(t)
 const result=await r.resolve()
 assert.deepEqual(result.files,[])
 assert.equal((await r.check()).status,'confirmed')
 const action='base.finish',operationId='finish',payload={id:r.op.id,version:result.version}
 const finish=()=>r.call(action,{...payload,operationId})
 assert.equal((await finish()).op,null)
 const head=r.git('rev-parse','HEAD')
 assert.deepEqual(await r.call('base.pending',{action,operationId,payload}),{op:null,status:'confirmed'})
 await assert.rejects(finish())
 assert.equal(r.git('rev-parse','HEAD'),head)
 assert.equal(r.read(),'manual')
})

test('Conflito · edições externas impedem resolver e abortar a versão anterior',async t=>{
 const r=await resolution(t)
 const {version}=await r.call('base.read',{id:r.op.id})
 r.write('novo conteúdo')
 await assert.rejects(r.resolve())
 await assert.rejects(r.call('base.abort',{operationId:'cancel',id:r.op.id,version}))
 assert.equal((await r.check()).status,'changed')
 assert.equal(r.read(),'novo conteúdo')
 assert.ok(r.git('ls-files','-u'))
})

async function interrupted(t:import('node:test').TestContext){
 const r=repo(t)
 const id='interrupted'
 r.write('manual')
 const stash=await protect(r.dir,id)
 r.git('stash','apply','--index',stash)
 const journal=join(r.dir,'.git','mirai-integration.json')
 const op={stage:'applying',id,branch:'develop',integrated:r.head,head:r.head,commit:r.head,label:'origin/develop',stash}
 writeFileSync(journal,JSON.stringify(op))
 const {call}=await boundProject(t,r)
 const inspect=async()=> (await call('base.pending',{inspectRecovery:true})).op as import('@mirai/contracts').BaseOperation
 const attempt=async(action:string,operationId:string)=>{
  const payload={id,version:(await inspect()).version}
  return {
   send:()=>call(action,{...payload,operationId}),
   check:()=>call('base.pending',{action,operationId,payload}),
  }
 }
 return {...r,stash,inspect,attempt}
}

test('Restauração · retoma sem reaplicar e preserva o stash após resposta perdida',async t=>{
 const r=await interrupted(t)
 const resume=await r.attempt('base.resume','resume')
 await resume.send()
 assert.equal((await resume.check()).status,'confirmed')
 assert.equal((await r.inspect()).stage,'recovery')
 assert.equal((await r.inspect()).stashAvailable,true)
 const preserve=await r.attempt('base.preserve','close')
 assert.equal((await preserve.send()).op,null)
 assert.deepEqual(await preserve.check(),{op:null,status:'confirmed'})
 await assert.rejects(preserve.send())
 assert.equal(r.git('rev-parse','stash'),r.stash)
 assert.equal(r.read(),'manual')
 assert.equal(r.git('show','stash:a'),'manual')
})

test('Restauração · stash removido bloqueia encerramento sem perder registro',async t=>{
 const r=await interrupted(t)
 await (await r.attempt('base.resume','resume')).send()
 const preserve=await r.attempt('base.preserve','close')
 r.git('stash','drop')
 await assert.rejects(preserve.send())
 assert.equal((await preserve.check()).status,'changed')
 assert.equal((await r.inspect()).stashAvailable,false)
 await assert.rejects((await r.attempt('base.preserve','new')).send())
 assert.equal((await r.inspect()).stage,'recovery')
 assert.equal(r.read(),'manual')
})

test('Restauração · alteração posterior exige revisar antes de retomar',async t=>{
 const r=await interrupted(t)
 const resume=await r.attempt('base.resume','resume')
 r.write('posterior')
 await assert.rejects(resume.send())
 assert.equal((await resume.check()).status,'changed')
 assert.equal((await r.inspect()).stage,'applying')
 assert.equal(r.git('rev-parse','stash'),r.stash)
 assert.equal(r.read(),'posterior')
})
