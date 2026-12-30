import {providerNames,sessionKey,type WorkspaceTab} from '@mirai/contracts'
import {useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react'
import type {Session} from '../navigation'
import {AgentSignIn,type AgentSignInHandle} from '../settings/AgentSignIn'
import {AgentLoginIssue} from '../settings/AgentLoginIssue'
import {useAgentLogin} from '../settings/useAgentLogin'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {creationMessage,useTabCreation} from '../tabs/useTabCreation'
import {Button,Dialog,Notice} from '../ui'
import {composerFieldId,composerKey} from './composerTarget'
import {connectionController,connectionHint} from './connectionRecovery'

type Props={
  session:Pick<Session,'target'|'provider'|'failureCode'|'failureRevision'>
  connected:boolean; canExecute:boolean; busy?:boolean; report?:ActionReport
  reconnect?:()=>void; open:(item:WorkspaceTab)=>void; configure?:()=>void; confirmed?:()=>void
}

const attempts=new Map<string,ReturnType<typeof connectionController>>()
export function settleConnection(conversation:string,provider:string){
  const key=conversation+provider
  attempts.get(key)?.confirm()
  attempts.delete(key)
}
export function ConnectionError({session,report,busy,connected,canExecute,reconnect,open,configure,confirmed}:Props){
  const [details,show]=useState<ActionReport>()
  const panel=useRef<HTMLDivElement>(null)
  const fieldId=composerFieldId(sessionKey(session.target))
  useLayoutEffect(()=>()=>{
    const owner=document.getElementById(fieldId)
    if(!owner||!panel.current?.contains(document.activeElement))return
    requestAnimationFrame(()=>{
      if(document.activeElement===document.body&&owner.isConnected)
        owner.focus({preventScroll:true})
    })
  },[fieldId])
  const terminal=useRef<AgentSignInHandle>(null)
  const {environmentId,workspaceId}=session.target
  const scope={environmentId,workspaceId}
  const creation=useTabCreation(scope,scope,open)
  const provider=session.provider??'claude'
  const agent=providerNames[provider]
  const key=composerKey(session.target)+provider
  const [controller]=useState(()=>attempts.get(key)??connectionController(session.target,provider,
    request=>window.mirai!.command(request),session.failureCode,session.failureRevision))
  const state=useSyncExternalStore(controller.subscribe,controller.get,controller.get)
  useLayoutEffect(()=>{
    controller.intervene(session.failureCode,session.failureRevision??0)
    if(state.confirmed&&controller.get().confirmed){
      attempts.delete(key)
      confirmed?.()
    }
  },[controller,key,session.failureCode,session.failureRevision,confirmed,state.confirmed])
  const problem=report??state.report
  const hint=connectionHint(problem.cause)
  const checking=problem.outcome==='unknown'
  const auth=hint==='connectionAuth'&&!checking
  const history=hint==='connectionHistory'||hint==='connectionMismatch'
  const login=useAgentLogin(scope)
  const issue=login.issue(provider)
  const running=busy||state.busy
  const disabled=!connected||running||creation.busy||login.busy
  const blocked=disabled||!checking&&!canExecute
  const extra=creation.issue?.intent==='createSession'?creation.issue:undefined
  function retry(){
    if(blocked)return
    if(reconnect)return reconnect()
    attempts.set(key,controller)
    void controller.recover().finally(()=>{
      if(controller.get().report.outcome!=='unknown'&&attempts.get(key)===controller)attempts.delete(key)
    })
  }
  return <div ref={panel} className="connection-recovery" data-cause={problem.cause} data-outcome={problem.outcome} data-density="compact">
    <Notice tone="warn" className="connection-error" label={t('connectionFailurePrefix')+agent} actions={<>
      {auth&&!issue&&<Button data-connection-login="" variant="primary" disabled={disabled} onClick={()=>void login.start(provider)}>{t('agentSetupSignIn',agent)}</Button>}
      {(checking||hint!=='connectionGone')&&<Button data-reconnect="" variant={auth?'ghost':'primary'} aria-busy={running} aria-disabled={blocked} onClick={retry}>
        {t(running?'reconnecting':checking?'creationCheck':'reconnect')}
      </Button>}
      {!checking&&history&&!extra&&<Button data-connection-new="" disabled={disabled} onClick={()=>void creation.create('session')}>{t('newSession')}</Button>}
      {!checking&&configure&&canExecute&&(hint==='connectionVersion'||hint==='connectionSetup')&&
        <Button disabled={disabled} onClick={configure}>{t('agentSetupTitle')}</Button>}
      <Button variant="ghost" data-connection-details="" size="sm" onClick={()=>show(problem)}>{t('tabDetails')}</Button>
    </>}>
      <h2 className="notice-title">{t('couldNotConnectPrefix')} {agent}</h2>
      <p role="alert">{t(checking?state.pending?'connectionWaiting':'connectionUnknown':hint)} {t('savedConversationHint')}</p>
    </Notice>
    {extra&&(history||extra.outcome==='unknown')&&<div className="connection-new-issue" data-outcome={extra.outcome}>
      <Notice tone="warn" actions={<>
        <Button size="sm" disabled={disabled} onClick={()=>void creation.create('session')}>{t(extra.outcome==='unknown'?'newTabCheck':'newSession')}</Button>
        <Button variant="ghost" size="sm" onClick={()=>show(extra)}>{t('tabDetails')}</Button>
      </>}><span role="status">{creationMessage(extra)}</span></Notice>
    </div>}
    {issue&&<AgentLoginIssue issue={issue} recover={()=>void login.start(provider)} dismiss={()=>login.dismiss(provider)} busy={disabled}/>}
    {login.signIn&&<Dialog label={t('agentSetupSignIn',agent)} className="agent-setup" onClose={()=>terminal.current?.close()}>
      <h2>{t('agentSetupSignIn',agent)}</h2>
      <AgentSignIn ref={terminal} target={scope} provider={login.signIn.provider} operationId={login.signIn.operationId} back={login.back}/>
    </Dialog>}
    {details&&<Details issue={details} close={()=>show(undefined)}/>}
  </div>
}
