import test from 'node:test'
import assert from 'node:assert/strict'
import {askRestricted,parseAdvice,allowedProvider} from '../src/sessions/baseGuidance'
import type {ProviderFactory,ChatProvider} from '../src/providers/provider'
function fixture(){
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
   emit({kind:'item',threadId,item:{kind:'text',itemId:'1',text:'response'}} as Parameters<typeof emit>[0])
   emit({kind:'completed',threadId,status:'completed'} as Parameters<typeof emit>[0])
   return 'turn'
  },
  toolResult(id,_message,success){if(!success)denied.push(String(id))},
  close(){}
 } as ChatProvider)
 return {denied,ask:async()=>{await askRestricted(factory,'.',{stage:'merge',ancestor:'root',mine:'one',incoming:'two',commits:['a'],files:['b']});return {received,restricted}}}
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
