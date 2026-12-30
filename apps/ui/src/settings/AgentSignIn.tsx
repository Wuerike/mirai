import {Terminal} from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import {appError,command,type AgentLoginView,type ProviderName,type Target} from '@mirai/contracts'
import {useEffect,useEffectEvent,useImperativeHandle,useRef,useState,type Ref} from 'react'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Notice,Recovery,DialogFooter,Button} from '../ui'
import {checkAgents} from './agentDetection'
import {colorOf} from './appearance'
import {closeLogin,loginView,terminalFailure} from './loginTerminal'
import {rememberLoginClose} from './useAgentLogin'
import {t} from './text'

function guidance(issue:ActionReport){
  if(issue.operation==='providers.loginClose')return issue.outcome==='unknown'?'loginCloseUnknown':'loginClosePending'
  if(issue.operation==='providers.loginWrite')return 'loginInputUnknown'
  if(issue.outcome==='unavailable')return 'loginClientFailed'
  if(issue.cause==='invalidCursor')return 'loginCursorFailed'
  if(issue.cause==='invalidAccess')return 'loginReadAccess'
  return 'loginReadFailed'
}

export function LoginTerminalIssue({issue,recover,busy}:{issue:ActionReport;recover:()=>void;busy?:boolean}){
  const [details,show]=useState(false)
  const action=issue.operation==='providers.loginClose'?(issue.outcome==='unknown'?'loginVerifyClose':'loginRetryClose'):
    issue.outcome==='unavailable'?'loginCloseTerminal':'loginResume'
  return <Recovery><div className="agent-terminal-issue" data-operation={issue.operation} data-outcome={issue.outcome}>
    <Notice tone="warn" actions={<>
      <Button size="sm" loading={busy} onClick={recover}>{t(action)}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(guidance(issue))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

export type AgentSignInHandle={close:()=>void}
type Props={target:Target;provider:ProviderName;operationId:string;back:()=>void;ref?:Ref<AgentSignInHandle>}

export function AgentSignIn({target,provider,operationId,back,ref}:Props){
  const host=useRef<HTMLDivElement>(null)
  const controls=useRef<{close:()=>void;resume:()=>void;leave:()=>void}>(undefined)
  useImperativeHandle(ref,()=>({close:()=>controls.current?.close()}),[])
  const [status,setStatus]=useState<AgentLoginView['status']>('running')
  const [issue,setIssue]=useState<ActionReport>()
  const [busy,setBusy]=useState(false)
  const [delivery,setDelivery]=useState<'loginInputAccepted'|'loginInputCheck'>()
  const [truncated,setTruncated]=useState(false)
  const finish=useEffectEvent(back)
  const {environmentId,workspaceId}=target
  useEffect(()=>{
    if(!host.current)return
    const terminal=new Terminal({cols:78,rows:14,fontSize:12,screenReaderMode:true,disableStdin:true,
      theme:{background:colorOf('--terminal-bg'),foreground:colorOf('--terminal-fg')}})
    terminal.open(host.current)
    // Keep dialog controls reachable from xterm, including while input is paused.
    terminal.attachCustomKeyEventHandler(event=>{
      if(event.key==='Tab'&&event.type==='keydown'&&!event.shiftKey){
        const action=host.current?.closest('dialog')?.querySelector<HTMLButtonElement>('.recovery-list:not([hidden]) .agent-terminal-issue button:enabled')
        if(action){
          event.preventDefault()
          action.focus({preventScroll:true})
        }
      }
      return event.key!=='Tab'&&!(event.key==='Escape'&&terminal.options.disableStdin)
    })
    terminal.focus()
    const scope={environmentId,...workspaceId&&{workspaceId}}
    const call=(request:ReturnType<typeof command>)=>window.mirai!.command(request)
    let active=true,cursor=0,epoch=0,timer:ReturnType<typeof setTimeout>|undefined
    let pending:ActionReport|undefined,uncertainInput:string|undefined
    let closing=false,resuming=false,done=false,writing=false
    const queue:string[]=[]
    function pause(){
      epoch++
      clearTimeout(timer)
      writing=false
      queue.length=0
      terminal.options.disableStdin=true
    }
    function fail(report:ActionReport){
      pause()
      pending=report
      setIssue(report)
      setDelivery(undefined)
      setBusy(false)
      resuming=false
    }
    async function close(){
      if(closing||done||!active)return
      closing=true
      pause()
      setBusy(true)
      const problem=await closeLogin(call,scope,provider,operationId,pending)
      if(!active){
        if(problem)rememberLoginClose(scope,provider,operationId,problem)
        return
      }
      closing=false
      if(problem)fail(problem)
      else{done=true;finish()}
    }
    async function write(){
      const generation=epoch
      writing=true
      while(queue.length&&active&&epoch===generation){
        const request=command('providers.loginWrite',scope,{operationId,input:queue.shift()})
        uncertainInput=request.operationId
        try{
          const reply=await checkAgents(call(request),10000)
          if(reply.accepted!==true)throw appError('invalidResponse')
          if(generation===epoch)uncertainInput=undefined
        }catch(error){
          if(active&&epoch===generation){
            fail(terminalFailure(provider,'providers.loginWrite',error))
          }
        }
      }
      if(generation===epoch)writing=false
    }
    const input=terminal.onData(text=>{
      if(!active||terminal.options.disableStdin||pending||closing)return
      setDelivery(undefined)
      queue.push(text)
      if(!writing)void write()
    })
    async function read(){
      const generation=epoch
      const reset=pending?.cause==='invalidCursor'
      const after=reset?0:cursor
      try{
        const request=command('providers.loginRead',scope,{operationId,after})
        const result=loginView(await checkAgents(call(request),10000),after)
        if(!active||generation!==epoch)return
        if(reset||result.truncated)terminal.reset()
        if(result.truncated)setTruncated(true)
        if(result.output)terminal.write(result.output)
        cursor=result.cursor
        setStatus(result.status)
        if(result.status==='failed'){
          fail({...terminalFailure(provider,'providers.loginRead',appError('agentLoginFailed'),pending),outcome:'unavailable'})
          return
        }
        if(resuming&&uncertainInput&&result.status==='running'){
          setDelivery(result.lastInputId===uncertainInput?'loginInputAccepted':'loginInputCheck')
          uncertainInput=undefined
        }
        if(resuming&&result.status==='running')terminal.focus()
        resuming=false
        pending=undefined
        setIssue(undefined)
        setBusy(false)
        terminal.options.disableStdin=!result.inputReady||result.status!=='running'
        if(result.status==='running')timer=setTimeout(()=>void read(),250)
        else pause()
      }catch(error){
        if(active&&generation===epoch)fail(terminalFailure(provider,'providers.loginRead',error,pending))
      }
    }
    controls.current={
      close:()=>void close(),
      resume:()=>{
        if(!pending||resuming||closing)return
        if(pending.operation==='providers.loginClose'||pending.outcome==='unavailable'){void close();return}
        resuming=true
        setBusy(true)
        void read()
      },
      leave:()=>{
        if(!pending||closing||pending.operation!=='providers.loginClose')return
        rememberLoginClose(scope,provider,operationId,pending)
        done=true
        finish()
      },
    }
    void read()
    return ()=>{
      controls.current=undefined
      active=false
      pause()
      input.dispose()
      terminal.dispose()
      if(!done&&!closing){
        if(pending?.operation==='providers.loginClose')rememberLoginClose(scope,provider,operationId,pending)
        else void closeLogin(call,scope,provider,operationId).then(problem=>{
          if(problem)rememberLoginClose(scope,provider,operationId,problem)
        })
      }
    }
  },[environmentId,workspaceId,provider,operationId])
  const leaving=issue?.operation==='providers.loginClose'
  return <>
    <p>{t('agentSetupSignInHint')}</p>
    <div className="agent-setup-terminal" ref={host}/>
    {truncated&&<p role="status">{t('loginTruncated')}</p>}
    {status==='complete'?<p role="status">{t('agentSetupSignedIn')}</p>:delivery&&<p role="status">{t(delivery)}</p>}
    {issue&&<LoginTerminalIssue issue={issue} busy={busy} recover={()=>controls.current?.resume()}/>}
    {issue?.outcome!=='unavailable'&&<DialogFooter>
      <Button disabled={busy} onClick={()=>leaving?controls.current?.leave():controls.current?.close()}>
        {t(leaving?'loginHide':status==='running'?'cancel':'close')}
      </Button>
    </DialogFooter>}
  </>
}
