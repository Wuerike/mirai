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
 await assert.rejects(start(r.dir,'develop',r.p,true))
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
 r.git('branch','untouched',r.p.head)
 await r.begin()
 assert.equal(r.git('rev-parse','develop'),r.p.commit)
 assert.equal(r.git('rev-parse','untouched'),r.p.head)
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
})
test('BASE T5 C44 Operação incompatível ou duplicada bloqueia a segunda integração e identifica a primeira',async t=>{
 const r=await setup(t)
 const op=await r.begin()
 await assert.rejects(r.begin())
 assert.equal((await pendingOperation(r.dir))?.id,op?.id)
})
