import test from 'node:test'
import assert from 'node:assert/strict'
import {boundProject} from './fixtures/boundProject'
import {selectPreview} from '../../ui/src/explorer/previewChoices'
import {repo} from './fixtures/baseRepo'
import {preview,forecast} from '../src/git/basePreview'
import {previewChoices} from '../../ui/src/explorer/previewChoices'
function diverge(t:import('node:test').TestContext){
 const r=repo(t)
 r.git('checkout','-b','feature')
 r.write('mine');r.git('commit','-am','mine')
 r.git('checkout','develop')
 r.write('theirs');r.git('commit','-am','incoming')
 r.git('checkout','feature')
 r.git('remote','add','origin',r.dir)
 return r
}
test('BASE T3 C13 Prévia apresenta origem, destino, commits, arquivos e previsão sem alterar a worktree',async t=>{
 const r=diverge(t)
 const head=r.git('rev-parse','HEAD')
 const p=await preview(r.dir,'develop')
 assert.equal(p.head,head)
 assert.equal(p.label,'origin/develop')
 assert.equal(p.branch,'feature')
 assert.deepEqual(p.files,['a'])
 assert.match(p.commits[0],/incoming/)
 assert.deepEqual(p.conflicts,['a'])
 assert.equal(r.git('rev-parse','HEAD'),head)
 assert.equal(r.git('status','--porcelain'),'')
 assert.equal(r.read(),'mine')
})
test('BASE T3 C14 Cancelar fecha a prévia sem iniciar integração ou stash',async t=>{
 const r=diverge(t)
 r.write('pending')
 const p=await preview(r.dir,'develop')
 assert.equal(previewChoices(p.dirty)[0],'cancel')
 let dismissed=false
 selectPreview('cancel',()=>{dismissed=true},()=>assert.fail(),()=>assert.fail())
 assert.equal(dismissed,true)
 assert.equal(r.git('stash','list'),'')
 assert.equal(r.read(),'pending')
 assert.equal(r.git('rev-parse','HEAD'),p.head)
})
test('BASE T3 C15 Mudanças preparadas, não preparadas ou novas oferecem commit, stash e cancelamento',async t=>{
 const r=diverge(t)
 for(const [file,stage] of [['a',false],['a',true],['new',false],['new',true]] as const){
  r.write('dirty',file)
  if(stage)r.git('add',file)
  assert.deepEqual(previewChoices((await preview(r.dir,'develop')).dirty),['cancel','commit','stash'])
  if(stage)r.git('restore','--staged',file)
  if(file==='a')r.git('restore',file)
 }
})
test('BASE T3 C16 Commit abre o fluxo existente e exige nova prévia limpa',async t=>{
 const r=diverge(t)
 r.write('dirty')
 const old=await preview(r.dir,'develop')
 assert.ok(previewChoices(old.dirty).includes('commit'))
 const project=await boundProject(t,r)
 const steps:string[]=[]
 selectPreview('commit',()=>{steps.push('dismiss')},()=>{steps.push('focus')},()=>assert.fail())
 assert.deepEqual(steps,['dismiss','focus'])
 await project.call('git.commit',{message:'save',all:true})
 await assert.rejects(project.call('base.start',{preview:old}),(e:any)=>e.issue.code==='baseStale')
 const fresh=await preview(r.dir,'develop')
 assert.notEqual(old.head,fresh.head)
 assert.deepEqual(previewChoices(fresh.dirty),['cancel','update'])
})
test('BASE T3 C46 Previsão indisponível é distinta de zero conflitos',async t=>{
 const r=repo(t)
 assert.equal(await forecast(r.dir,'missing','HEAD'),null)
 assert.deepEqual(await forecast(r.dir,r.head,r.head),[])
})

test('Base · prévia obsoleta não inicia operação e consulta posterior não grava',async t=>{
 const r=diverge(t)
 const project=await boundProject(t,r)
 const p=await preview(r.dir,'develop')
 const payload={preview:p,operationId:'outdated'}
 r.write('local')
 await assert.rejects(project.call('base.start',payload))
 assert.deepEqual(await project.call('base.pending',payload),{status:'changed',op:null})
 assert.equal(r.git('rev-parse','HEAD'),p.head)
 assert.equal(r.read(),'local')
 assert.equal(r.git('stash','list'),'')
})

test('Base · recibo confirma avanço perdido e nova edição não é enviada outra vez',async t=>{
 const r=repo(t)
 r.git('branch','feature')
 r.write('incoming')
 r.git('commit','-am','incoming')
 r.git('checkout','feature')
 r.git('remote','add','origin',r.dir)
 const project=await boundProject(t,r)
 const p=await preview(r.dir,'develop')
 const payload={preview:p,operationId:'advance'}
 assert.equal((await project.call('base.pending',payload)).status,'unknown')
 assert.deepEqual(await project.call('base.start',payload),{op:null})
 r.write('new draft')
 assert.deepEqual(await project.call('base.pending',payload),{status:'completed',op:null})
 assert.equal((await project.call('base.pending',{...payload,preview:{...p,branch:'other'}})).status,'unknown')
 await assert.rejects(project.call('base.start',payload))
 assert.equal(r.git('rev-parse','HEAD'),p.commit)
 assert.equal(r.read(),'new draft')
})

test('Base · consulta encaminha para conflito pendente sem iniciar outra integração',async t=>{
 const r=diverge(t)
 const project=await boundProject(t,r)
 const payload={preview:await preview(r.dir,'develop'),operationId:'conflict'}
 const {op}=await project.call('base.start',payload)
 assert.ok(op)
 assert.deepEqual(await project.call('base.pending',payload),{status:'pending',op})
})

test('Base · troca do remoto para o mesmo commit exige uma nova prévia',async t=>{
 const r=diverge(t)
 const project=await boundProject(t,r)
 const p=await preview(r.dir,'develop')
 r.git('remote','set-url','origin',r.dir+'/.git')
 await assert.rejects(project.call('base.start',{preview:p,operationId:'remote-changed'}),(e:any)=>e.issue.code==='baseStale')
 assert.equal(r.git('rev-parse','HEAD'),p.head)
 assert.equal(r.git('stash','list'),'')
})
