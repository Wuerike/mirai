import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test, { type TestContext } from 'node:test'
import { appError, command } from '@mirai/contracts'
import { chatsFor } from '../src/commands'
import { sessionStatus } from '../src/sessions/sessionStatus'
import { Store } from '../src/storage/database'
import { env, fixture, fixtureProviders } from './fixtures/sessions'

async function emptyCodex(t:TestContext){
  const providers=fixtureProviders()
  const opens:(string|undefined)[]=[]
  let failure:Error=appError('codexHistoryUnavailable')
  let beforeReplace=()=>{}
  providers.codex=(...args)=>{
    const app=providers.claude!(...args)
    Object.assign(app,{historyRecovery:{confirmMissing:async()=>true}})
    app.open=async id=>{
      opens.push(id)
      if(id)throw failure
      if(opens.length>1)beforeReplace()
      return randomUUID()
    }
    return app
  }
  const f=await fixture(t,{providers})
  const target=await f.create({provider:'codex',accessMode:'full-access',title:'Teste'})
  const row=()=>f.chats.session(target,true)
  const reconnect=()=>f.call('chat.reconnect',target)
  await reconnect()
  const original=row().thread_id
  assert.ok(original)
  await f.chats.disconnectSession(target.sessionId!)
  return {...f,providers,target,row,reconnect,opens,original,fail:(error:Error)=>{failure=error},race:(change:()=>void)=>{beforeReplace=change}}
}

test('Reconexão Codex mantém uso independente de conexão e encerramento',async t=>{
  const {call,chats,target,row,store,reconnect,opens,original}=await emptyCodex(t)
  const status=()=>sessionStatus(store,row())
  const connection=()=>chats.connectedProvider(target.sessionId!)
  assert.equal(connection(),undefined)
  await call('session.rename',target,{title:'Personalizado'})
  assert.equal(status(),'created')
  await call('session.end',target)
  assert.equal(status(),'ended')
  await assert.rejects(reconnect())
  await call('session.resume',target)
  assert.equal(status(),'created')
  await Promise.all([reconnect(),reconnect()])
  assert.deepEqual(opens,[undefined,original,undefined])
  assert.ok(await connection())
  assert.notEqual(row().thread_id,original)
  assert.equal(row().title,'Personalizado')
  assert.equal(status(),'created')
  assert.deepEqual(store.sql.prepare('SELECT thread FROM native_session_tool_catalogs WHERE conversation=?').all(target.conversationId!).map(x=>x.thread),[row().thread_id])
  await call('chat.send',target,{text:'oi'})
  assert.equal(status(),'in_use')
  await call('session.end',target)
  assert.equal(status(),'ended')
  await call('session.resume',target)
  assert.equal(status(),'in_use')
  await assert.rejects(reconnect())
  assert.equal(connection(),undefined)
  assert.equal(store.events(0).at(-1)?.kind,'provider.intervention')
  assert.equal(opens.length,4)
})

test('Reconexão Codex protege histórico, entrega incerta, fila e retomada estrita',async t=>{
  const {store,target,reconnect,chats,original,row,opens,fail}=await emptyCodex(t)
  for(const error of [Error('Internal error'),appError('codexRequiresSignInRunCodexLoginIn'),appError('codexAdapterStartup','test','ACP_INITIALIZE')]){
    fail(error)
    await assert.rejects(reconnect(),error)
  }
  fail(appError('codexHistoryUnavailable'))
  await assert.rejects(chats.connect(row(),{strictResume:true}))
  store.sql.prepare("INSERT INTO chat_queue VALUES('id',?,?,'op','texto','[]',0,0,1)").run(target.sessionId!,target.conversationId!)
  await assert.rejects(reconnect())
  store.sql.prepare("DELETE FROM chat_queue WHERE id='id'").run()
  store.sql.prepare('UPDATE native_conversations SET last_sequence=1 WHERE conversation=?').run(target.conversationId!)
  await assert.rejects(reconnect())
  store.sql.prepare('UPDATE native_conversations SET last_sequence=0 WHERE conversation=?').run(target.conversationId!)
  store.append(command('chat.send',target),'chat.messageDelivery',{state:'uncertain'})
  await assert.rejects(reconnect())
  assert.equal(row().thread_id,original)
  assert.equal(opens.filter(id=>!id).length,1)
})

test('Reconexão Codex descarta a abertura provisória se o contexto mudar ou a abertura falhar',async t=>{
  const {store,target,row,reconnect,original,race}=await emptyCodex(t)
  race(()=>{throw appError('connectionClosed')})
  await assert.rejects(reconnect())
  assert.equal(row().thread_id,original)
  race(()=>{store.sql.prepare("UPDATE chat_sessions SET provider='claude' WHERE id=?").run(target.sessionId!)})
  await assert.rejects(reconnect())
  assert.equal(row().thread_id,original)
  assert.equal(row().provider,'claude')
  assert.equal(store.events(0).filter(e=>e.kind==='provider.restored').length,0)
})

test('Reconexão Codex comprova o estado vazio após reiniciar o serviço',async t=>{
  const {store,db,chats,target,providers,opens,original}=await emptyCodex(t)
  await chats.close()
  store.close()
  const reopened=new Store(db,env.environmentId)
  const restored=chatsFor(reopened,providers)
  try{
    await restored.reconnect(target)
    assert.deepEqual(opens,[undefined,original,undefined])
    const current=restored.session(target)
    assert.notEqual(current.thread_id,original)
    assert.equal(sessionStatus(reopened,current),'created')
  }finally{
    await restored.close()
    reopened.close()
  }
})

test('Reconexão Codex bloqueia catálogo legado e atividade arquivada',async t=>{
  const {store,target,original,reconnect,call,scope,opens,row}=await emptyCodex(t)
  store.sql.prepare('DELETE FROM native_session_tool_catalogs WHERE conversation=?').run(target.conversationId!)
  await assert.rejects(reconnect())
  assert.equal(row().thread_id,original)
  assert.deepEqual(opens,[undefined,original])
  await call('workspace.archive',scope)
  await assert.rejects(reconnect(),/arquivada/i)
  assert.deepEqual(opens,[undefined,original])
})

test('Reconexão Codex reverte a troca inteira se a gravação do catálogo falhar',async t=>{
  const {store,target,original,reconnect,opens,row}=await emptyCodex(t)
  store.sql.exec(`CREATE TRIGGER reject_catalog BEFORE INSERT ON native_session_tool_catalogs
    BEGIN SELECT RAISE(ABORT,'catalog failed'); END;`)
  await assert.rejects(reconnect(),/catalog failed/)
  assert.deepEqual(opens,[undefined,original,undefined])
  assert.equal(row().thread_id,original)
  for(const table of ['native_session_tool_catalogs','native_conversations']){
    const key=table==='native_conversations'?'thread_id':'thread'
    assert.equal(store.sql.prepare(`SELECT ${key} AS id FROM ${table} WHERE conversation=?`).get(target.conversationId!)?.id,original)
  }
  assert.equal(store.events(0).filter(e=>e.kind==='provider.restored').length,0)
})

test('Reconexão Codex preserva a referência se surgir histórico durante a abertura substituta',async t=>{
  const {store,target,reconnect,row,original,race}=await emptyCodex(t)
  race(()=>{store.append(command('provider.event',target),'chat.item',{text:'histórico recuperado'})})
  await assert.rejects(reconnect(),{issue:{code:'nativeConversationUnverified',args:[]}})
  assert.equal(row().thread_id,original)
  assert.equal(store.events(0).some(event=>event.kind==='provider.restored'),false)
})
