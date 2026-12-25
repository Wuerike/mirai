import test from 'node:test'
import assert from 'node:assert/strict'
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
 assert.equal(r.git('stash','list'),'')
 assert.equal(r.read(),'pending')
 assert.equal(r.git('rev-parse','HEAD'),p.head)
})
test('BASE T3 C15 Mudanças preparadas, não preparadas ou novas oferecem commit, stash e cancelamento',async t=>{
 const r=diverge(t)
 for(const file of ['new','a']){
 r.write('dirty',file)
 for(const stage of [false,true]){
 if(stage)r.git('add',file)
 assert.deepEqual(previewChoices((await preview(r.dir,'develop')).dirty),['cancel','commit','stash'])
 }
 }
})
test('BASE T3 C16 Commit abre o fluxo existente e exige nova prévia limpa',async t=>{
 const r=diverge(t)
 r.write('dirty')
 const old=await preview(r.dir,'develop')
 assert.ok(previewChoices(old.dirty).includes('commit'))
 r.git('commit','-am','save')
 const fresh=await preview(r.dir,'develop')
 assert.notEqual(old.head,fresh.head)
 assert.deepEqual(previewChoices(fresh.dirty),['cancel','update'])
})
test('BASE T3 C46 Previsão indisponível é distinta de zero conflitos',async t=>{
 const r=repo(t)
 assert.equal(await forecast(r.dir,'missing','HEAD'),null)
 assert.deepEqual(await forecast(r.dir,r.head,r.head),[])
})
