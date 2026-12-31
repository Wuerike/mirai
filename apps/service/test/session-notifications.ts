import assert from 'node:assert/strict'
import test from 'node:test'
import {sessionKey,splitTab,tabKey,type Event,type WorkspaceTab} from '@mirai/contracts'
import {projectSessions} from '../../ui/src/navigation'
import {notificationMode,notificationModes} from '../../../packages/contracts/src/catalog'
import {stripKey} from '../../ui/src/tabs/useTabStrips'
import {sessionNotices,shouldNotifySystem,visibleChats,type SessionNotice} from '../../ui/src/sessions/notifications'

const target={environmentId:'local',workspaceId:'work',sessionId:'one',conversationId:'c'}
const activity={id:'work',path:'',title:'Busca',target}
const key=sessionKey(target)

test('Avisos · a preferência do sistema distingue janela, atividade e sessão',()=>{
  assert.equal(notificationMode(undefined),'app')
  assert.equal(notificationMode('invalid'),'app')
  const same=stripKey(target)
  const other=stripKey({...target,workspaceId:'other'})
  const remote=stripKey({...target,environmentId:'remote'})
  const enabled=(focused:boolean,current?:string)=>notificationModes.filter(mode=>shouldNotifySystem(mode,focused,current,target))
  assert.deepEqual(enabled(false,same),['app','activity','session'])
  assert.deepEqual(enabled(true,same),['session'])
  for(const current of [other,remote,undefined])assert.deepEqual(enabled(true,current),['activity','session'])
})

function stream(){
  const events:Event[]=[]
  const cursors=new Map<string,number>()
  let notices=new Map<string,SessionNotice>()
  function append(kind:string,payload:Event['payload']={}){
    events.push({kind,payload,target,operationId:'test',sequence:events.length+1})
  }
  append('session.opened',{title:'Revisar'})
  function refresh(visible=false,historyThrough=0,archived=false){
    const {next,fresh}=sessionNotices(notices,cursors,[{id:'local',events,historyThrough}],projectSessions(events,'pt-BR'),
      [{...activity,archived}],new Set(visible?[key]:[]))
    notices=next
    return [next.get(key)?.reason,fresh.length]
  }
  return {append,refresh}
}

test('Avisos · histórico, troca de aba e reprocessamento não repetem o aviso',()=>{
  const {append,refresh}=stream()
  append('turn.completed',{status:'completed'})
  assert.deepEqual(refresh(false,2),[undefined,0])
  append('turn.completed',{status:'completed'})
  assert.deepEqual(refresh(true),[undefined,0])
  assert.deepEqual(refresh(),[undefined,0])
  append('turn.completed',{status:'completed'})
  assert.deepEqual(refresh(),['sessionReady',1])
  assert.deepEqual(refresh(),['sessionReady',0])
  assert.deepEqual(refresh(true),[undefined,0])
  assert.deepEqual(refresh(),[undefined,0])
})

test('Avisos · fila no fim do turno, interrupção, falha e recomeço',()=>{
  const {append,refresh}=stream()
  append('queue.updated',{items:[{id:'q'}]})
  append('turn.completed',{status:'completed'})
  append('queue.updated',{items:[]})
  assert.deepEqual(refresh(),[undefined,0])
  append('turn.completed',{status:'interrupted'})
  assert.deepEqual(refresh(),[undefined,0])
  append('queue.updated',{items:[{id:'q'}]})
  append('turn.completed',{status:'failed'})
  assert.deepEqual(refresh(),['turnFailed',1])
  append('turn.started')
  assert.deepEqual(refresh(),[undefined,0])
})

test('Avisos · perguntas e aprovações expiram, mesmo quando o turno termina no mesmo lote',()=>{
  const {append,refresh}=stream()
  for(const kind of ['question','approval']){
    append('chat.request',{requestId:kind,state:'pending',kind})
    append('turn.completed',{status:'completed'})
    assert.deepEqual(refresh(),[kind==='approval'?'approvalPending':'questionPending',1])
    append('chat.request',{requestId:kind,state:'expired',kind})
    assert.deepEqual(refresh(),[undefined,0])
  }
})

test('Avisos · ao expirar o último pedido, o anterior não lido volta sem nova notificação',()=>{
  for(const sameBatch of [true,false]){
    const {append,refresh}=stream()
    append('chat.request',{requestId:'a',kind:'approval',state:'pending'})
    if(!sameBatch)assert.deepEqual(refresh(),['approvalPending',1])
    append('chat.request',{requestId:'b',kind:'question',state:'pending'})
    assert.deepEqual(refresh(),['questionPending',1])
    append('chat.request',{requestId:'b',kind:'question',state:'expired'})
    assert.deepEqual(refresh(),['approvalPending',0])
    assert.deepEqual(refresh(true),[undefined,0])
    append('chat.request',{requestId:'c',kind:'question',state:'pending'})
    assert.deepEqual(refresh(),['questionPending',1])
    append('chat.request',{requestId:'c',kind:'question',state:'answered'})
    assert.deepEqual(refresh(),[undefined,0])
  }
})

test('Avisos · encerramento, nova conversa e arquivamento descartam avisos',()=>{
  for(const end of ['session.ended','session.reset','workspace.archived']){
    const {append,refresh}=stream()
    append('turn.completed',{status:'completed'})
    assert.deepEqual(refresh(),['sessionReady',1])
    append(end)
    assert.deepEqual(refresh(false,0,end==='workspace.archived'),[undefined,0])
    assert.deepEqual(refresh(),[undefined,0])
  }
})

test('Avisos · dois chats lado a lado ficam visíveis, mas só o selecionado no modo compacto',()=>{
  const tabs:WorkspaceTab[]=[{kind:'session',target},{kind:'session',target:{...target,sessionId:'two'}}]
  const strip=splitTab({tabs,selected:tabKey(tabs[0]),revision:0},tabKey(tabs[1]),'right')
  const second=sessionKey(tabs[1].target)
  assert.deepEqual(visibleChats(strip,true),new Set([key,second]))
  assert.deepEqual(visibleChats(strip,false),new Set([second]))
})
