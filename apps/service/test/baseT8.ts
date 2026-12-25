import test from 'node:test'
import assert from 'node:assert/strict'
import {askRestricted,parseAdvice,allowedProvider} from '../src/sessions/baseGuidance'
import type {ProviderFactory,ChatProvider} from '../src/providers/provider'
function fixture(reply="response"){
 const denied:string[]=[]
 let received='',restricted=false
 const factory:ProviderFactory=(_cwd,emit,permissions)=>({
  async open(_id,tools,_instructions,options){
   restricted=!!options?.summary&&tools?.length===0&&permissions.mode==='ask-for-approval'
   return 'isolated'
  },
  async send(threadId,content){
   received=content.text
   for(const tool of ['write','terminal','base.finish','base.abort'])emit({kind:'tool',tool,args:{},threadId,callId:tool,requestId:tool})
   emit({kind:'item',threadId,item:{kind:'text',itemId:'1',text:reply}} as Parameters<typeof emit>[0])
   emit({kind:'completed',threadId,status:'completed'} as Parameters<typeof emit>[0])
   return 'turn'
  },
  toolResult(id,_message,success){if(!success)denied.push(String(id))},
  close(){}
 } as ChatProvider)
 return {denied,factory,received:()=>received,ask:async()=>{await askRestricted(factory,'.',{stage:'merge',ancestor:'root',mine:'one',incoming:'two',commits:['a'],files:['b']});return {received,restricted}}}
}
test('BASE T8 C36 Agente escolhido recebe sessão dedicada com etapa, versões, ancestral, commits e pendências',async t=>{
 const {received,restricted}=await fixture().ask()
 assert.ok(restricted)
 assert.deepEqual(JSON.parse(received),{stage:'merge',ancestor:'root',mine:'one',incoming:'two',commits:['a'],files:['b']})
})
test('BASE T8 C38 Sessão sem aprovação não escreve em arquivos nem no índice',async t=>{
 const f=fixture();await f.ask()
 assert.deepEqual(f.denied.slice(0,2),['write','terminal'])
})
test('BASE T8 C42 Falha ou ausência de agente apto mantém resolução manual com explicação',async t=>{
 assert.throws(()=>allowedProvider('unsupported'))
 assert.throws(()=>parseAdvice('{"command":"write"}',1))
 await assert.rejects(askRestricted(()=>{throw Error('offline')},'.',{}),/offline/)
})
test('BASE T8 C43 Apenas o usuário pode concluir ou abortar a operação',async t=>{
 const f=fixture();await f.ask()
 assert.deepEqual(f.denied.slice(2),['base.finish','base.abort'])
})

import {boundProject} from './fixtures/boundProject'
import {repo} from './fixtures/baseRepo'
import {review,approve} from '../../ui/src/chat/baseAdvice'
import type {Advice} from '../../../packages/contracts/src/conflictModel'
import type {BaseOperation,ConflictFile} from '@mirai/contracts'

test('BASE T8 sessão no serviço preserva o conflito até a revisão do usuário',async t=>{
 const r=repo(t)
 r.git('checkout','-b','feature')
 r.write('mine');r.git('commit','-am','feature')
 r.git('checkout','develop')
 r.write('incoming');r.git('commit','-am','remote')
 r.git('checkout','feature')
 r.git('remote','add','origin',r.dir)
 const agent=fixture(JSON.stringify({message:'Review both',proposals:[{index:0,mine:'user',incoming:'remote',reason:'keep both',result:'combined\n'}]}))
 const {call}=await boundProject(t,r,{codex:agent.factory,claude:()=>{throw Error('offline')}})
 const {op}=await call('base.start',{preview:await call('base.preview')}) as {op:BaseOperation}
 const {data}=await call('base.read',{id:op.id}) as {data:ConflictFile}
 const payload={id:op.id,file:'a',revision:data.revision,text:data.result!,provider:'codex'}
 const snapshot=()=>[r.read(),r.git('ls-files','-s'),r.git('rev-parse','HEAD')]
 const before=snapshot()
 const answer=await call('base.guide',payload) as Advice
 const context=JSON.parse(agent.received())
 assert.equal(context.stage,'merge')
 assert.equal(context.operation,op.id)
 assert.deepEqual(context.files,['a'])
 assert.deepEqual([context.mine,context.incoming,context.ancestor],['mine','incoming','base\n'])
 assert.match(context.commits,/feature/)
 assert.match(context.commits,/remote/)
 assert.deepEqual(agent.denied,['write','terminal','base.finish','base.abort'])
 assert.deepEqual(snapshot(),before)
 const proposals=review(payload.text,answer)
 assert.deepEqual([proposals[0].mine,proposals[0].incoming,proposals[0].reason,proposals[0].result],['user','remote','keep both','combined\n'])
 const next=approve(payload.text,proposals)
 assert.equal(next.text,'combined\n')
 await assert.rejects(call('base.guide',{...payload,provider:'claude'}),/offline/)
 await assert.rejects(call('base.guide',{...payload,text:next.text+'manual edit'}))
 assert.equal(JSON.parse(agent.received()).blocks.length,0)
 assert.deepEqual(snapshot(),before)
 const finished=await call('base.resolve',{...payload,choice:'text',result:next.text+'manual edit'})
 assert.deepEqual(finished.files,[])
 assert.equal(r.read(),'combined\nmanual edit')
})
