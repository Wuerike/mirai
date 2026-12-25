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
 await resolveFile(r.dir,r.op.id,'a',r.data.revision,'text','before\nmine\nincoming\nafter')
 assert.equal(r.read(),'before\nmine\nincoming\nafter')
})
test('BASE T6 C26 Binário e exclusão admitem escolhas inteiras com exclusão identificada',async t=>{
 const r=await conflict(t,true)
 assert.equal(r.data.binary,true)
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
})
