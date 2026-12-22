import { DialogFooter, Button } from '../ui'
import {Terminal} from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import {command,formatMessage,type AgentLoginView,type Target} from '@mirai/contracts'
import {useEffect,useRef,useState} from 'react'
import {errorText} from '../ui/useAction'
import {colorOf} from './appearance'
import {locale} from './locale'
import {t} from './text'

export function AgentSignIn({target,operationId,back}:{target:Target;operationId:string;back:()=>void}){
  const host=useRef<HTMLDivElement>(null)
  const [status,setStatus]=useState<AgentLoginView['status']>('running')
  const [error,setError]=useState('')
  const {environmentId,workspaceId}=target
  useEffect(()=>{
    if(!host.current)return
    const terminal=new Terminal({cols:78,rows:14,fontSize:12,screenReaderMode:true,
      theme:{background:colorOf('--terminal-bg'),foreground:colorOf('--terminal-fg')}})
    terminal.open(host.current)
    terminal.focus()
    const scope={environmentId,...workspaceId&&{workspaceId}}
    const request=(action:string,payload:Record<string,unknown>={})=>window.mirai!.command(command(action,scope,{operationId,...payload}))
    let active=true,cursor=0,timer:ReturnType<typeof setTimeout>
    const input=terminal.onData(input=>{void request('providers.loginWrite',{input}).catch(()=>{})})
    async function read(){
      try{
        const result=await request('providers.loginRead',{after:cursor}) as unknown as AgentLoginView
        if(!active)return
        terminal.write(result.output)
        cursor=result.cursor
        setStatus(result.status)
        if(result.issue)setError(formatMessage(result.issue,locale()))
        if(result.status==='running')timer=setTimeout(()=>void read(),250)
        else terminal.options.disableStdin=true
      }catch(error){if(active){setError(errorText(error));setStatus('failed')}}
    }
    void read()
    return ()=>{
      active=false
      clearTimeout(timer)
      input.dispose()
      terminal.dispose()
      void request('providers.loginClose').catch(()=>{})
    }
  },[environmentId,workspaceId,operationId])
  return <>
    <p>{t('agentSetupSignInHint')}</p>
    <div className="agent-setup-terminal" ref={host}/>
    {status==='complete'&&<p role="status">{t('agentSetupSignedIn')}</p>}
    {error&&<p role="alert">{error}</p>}
    <DialogFooter><Button onClick={back}>{t(status==='running'?'cancel':'close')}</Button></DialogFooter>
  </>
}
