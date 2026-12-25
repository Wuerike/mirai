import test from 'node:test'
import assert from 'node:assert/strict'
import {repo} from './fixtures/baseRepo'
import {protect,restore,release} from '../src/git/baseStash'
async function stored(t:import('node:test').TestContext){
 const r=repo(t)
 r.write('index');r.git('add','a')
 r.write('work');r.write('new','b')
 const stash=await protect(r.dir,'one')
 return {...r,stash}
}
test('BASE T4 C17 Stash próprio guarda índice, trabalho e arquivos novos não ignorados',async t=>{
 const r=await stored(t)
 assert.equal(r.git('status','--porcelain'),'')
 assert.equal(r.git('show',r.stash+'^2:a'),'index')
 assert.equal(r.git('show',r.stash+':a'),'work')
 assert.equal(r.git('show',r.stash+'^3:b'),'new')
})
test('BASE T4 C31 Restauração limpa preserva índice e arquivos e remove só o stash próprio',async t=>{
 const r=await stored(t)
 r.write('other')
 r.git('stash','push','-m','other')
 const other=r.git('rev-parse','refs/stash')
 assert.equal(await restore(r.dir,r.stash),'restored')
 await release(r.dir,r.stash,'one')
 assert.equal(r.read(),'work')
 assert.equal(r.git('show',':a'),'index')
 assert.equal(r.read('b'),'new')
 assert.equal(r.git('stash','list','--format=%H'),other)
})
test('BASE T4 C32 Conflito ao restaurar identifica lados no mesmo resolvedor e conserva integração e stash',async t=>{
 const r=repo(t)
 r.write('local')
 const id=await protect(r.dir,'two')
 r.write('incoming')
 r.git('commit','-am','incoming')
 const integrated=r.git('rev-parse','HEAD')
 assert.equal(await restore(r.dir,id),'restoreConflict')
 assert.equal(r.git('show',':2:a'),'incoming')
 assert.equal(r.git('show',':3:a'),'local')
 assert.equal(r.git('rev-parse','HEAD'),integrated)
 assert.equal(r.git('rev-parse','refs/stash'),id)
})
test('BASE T4 C34 Colisão sem conflito editável oferece recuperação identificada sem sobrescrita',async t=>{
 const r=await stored(t)
 r.write('collision','b')
 await assert.rejects(restore(r.dir,r.stash),new RegExp(r.stash))
 assert.equal(r.read('b'),'collision')
 assert.equal(r.git('rev-parse','refs/stash'),r.stash)
})
