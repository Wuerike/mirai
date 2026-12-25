import {chooseChunk} from '../../../packages/contracts/src/conflictModel'
import test from 'node:test'
import assert from 'node:assert/strict'
import {repo} from './fixtures/baseRepo'
import {readConflict,resolveFile} from '../src/git/baseConflict'
import {advance,start} from '../src/git/baseIntegration'
import {preview} from '../src/git/basePreview'
async function conflict(t:import('node:test').TestContext,binary=false){
 const r=repo(t)
 r.git('checkout','-b','feature')
 r.write(binary?Buffer.from([0,1]):'mine')
 r.git('commit','-am','mine')
 r.git('checkout','develop')
 r.write(binary?Buffer.from([0,2]):'incoming')
 r.git('commit','-am','incoming')
 r.git('checkout','feature')
 r.git('remote','add','origin',r.dir)
 const op=await start(r.dir,'develop',await preview(r.dir,'develop'))
 const data=await readConflict(r.dir,op!.id,'a')
 return {...r,op:op!,data}
}
test('BASE T6 C23 Conflito textual expõe lados identificados, ancestral disponível e resultado editável',async t=>{
 const {data}=await conflict(t)
 assert.equal(data.mine,'mine')
 assert.equal(data.incoming,'incoming')
 assert.equal(data.ancestor,'base\n')
 assert.ok(data.result?.includes('mine'))
})
test('BASE T6 C25 Escolha de lado, combinação e edição preservam trechos vizinhos',async t=>{
 const r=await conflict(t)
 const withContext='before\n'+r.data.result!.replaceAll('\r\n','\n')+'after'
 assert.equal(chooseChunk(withContext,0,'mine'),'before\nmine\nafter')
 const combined=chooseChunk(withContext,0,'both')
 await resolveFile(r.dir,r.op.id,'a',r.data.revision,'text',combined)
 assert.equal(r.read(),'before\nmine\nincoming\nafter')
})
test('BASE T6 C26 Binário e exclusão admitem escolhas inteiras com exclusão identificada',async t=>{
 const r=await conflict(t,true)
 assert.equal(r.data.binary,true)
 for(const side of ['mine','incoming'] as const){
  const x=repo(t)
  x.git('checkout','-b','feature')
  if(side==='mine')x.git('rm','a')
  else x.write('mine')
  x.git('commit','-am','feature')
  x.git('checkout','develop')
  if(side==='incoming')x.git('rm','a')
  else x.write('incoming')
  x.git('commit','-am','remote')
  x.git('checkout','feature')
  x.git('remote','add','origin',x.dir)
  const op=await start(x.dir,'develop',await preview(x.dir,'develop'))
  const d=await readConflict(x.dir,op!.id,'a')
  assert.equal(d[side],null)
  await resolveFile(x.dir,op!.id,'a',d.revision,side)
  assert.equal(x.git('ls-files','a'),'')
 }
 await resolveFile(r.dir,r.op.id,'a',r.data.revision,'incoming')
 assert.equal(r.read(),'\0\x02')
})
test('BASE T6 C27 Marcar resolvido registra o resultado e atualiza pendências pelo índice',async t=>{
 const r=await conflict(t)
 await resolveFile(r.dir,r.op.id,'a',r.data.revision,'mine')
 assert.equal(r.git('show',':a'),'mine')
 assert.equal(r.git('ls-files','-u'),'')
})
test('BASE T6 C28 Índice ainda em conflito impede conclusão',async t=>{
 const r=await conflict(t)
 await assert.rejects(advance(r.dir,r.op.id,'finish'))
 assert.equal(r.git('rev-parse','HEAD'),r.op.head)
})
test('BASE T6 C45 Alteração externa impede gravação obsoleta e permite revisão',async t=>{
 const r=await conflict(t)
 r.write('external')
 await assert.rejects(resolveFile(r.dir,r.op.id,'a',r.data.revision,'mine'))
 assert.equal(r.read(),'external')
 const fresh=await readConflict(r.dir,r.op.id,'a')
 assert.notEqual(fresh.revision,r.data.revision)
 await resolveFile(r.dir,r.op.id,'a',fresh.revision,'text','reviewed')
 assert.equal(r.read(),'reviewed')
})
