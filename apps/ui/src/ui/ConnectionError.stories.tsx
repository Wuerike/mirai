import {appError,type Message} from '@mirai/contracts'
import {useState} from 'react'
import {ConnectionError} from '../chat/ConnectionError'
import {t} from '../settings/text'

export default {title:'Composições/Reconexão',parameters:{layout:'fullscreen'}}

function Example({issue}:{issue:Message}){
  const [done,setDone]=useState(false)
  return <div className="conversation-body" style={{height:'calc(100dvh - 2 * var(--space-6))',justifyContent:'end'}}>
    <div className="conversation-alert">
      {done?<p data-ready role="status">{t('startTheConversation')}</p>:<ConnectionError
        session={{provider:'codex',target:{environmentId:'demo',workspaceId:'demo',sessionId:'first',conversationId:'chat'},failureCode:issue.code}}
        busy={false} connected canExecute
        reconnect={()=>setDone(true)} open={()=>setDone(true)}/>}
    </div>
  </div>
}

function example(issue:Message){
  return {
    beforeEach(){
      const previous=window.mirai
      window.mirai={subscribe:()=>()=>{},pickFolders:async()=>[],command:async request=>
        request.action==='session.create'?{target:{...request.target,sessionId:'other',conversationId:'new'}}:
        request.action==='providers.loginRead'?{inputReady:false,status:'complete',cursor:0,output:''}:
        request.action==='providers.loginClose'?{closed:true}:{operationId:'demo'}}
      return ()=>{window.mirai=previous}
    },
    render:()=> <Example issue={issue}/>,
  }
}
export const Historico=example(appError('codexHistoryUnavailable').issue)
export const Login=example(appError('codexRequiresSignInRunCodexLoginIn').issue)
export const Inicializacao=example(appError('codexAdapterStartup','0.10.0','ACP_INITIALIZE').issue)
export const Falha=example(appError('codexOpenFailed','thread/resume',-32603).issue)
