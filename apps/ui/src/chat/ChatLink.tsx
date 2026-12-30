import {appError,command,isTarget,type Target,type WorkspaceTab} from '@mirai/contracts'
import {useLayoutEffect,useRef,useState} from 'react'
import {detailCall} from '../projects/projectDetails'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'

const operation='files.resolveLink'
export function useChatFile(target:Target,open:(item:WorkspaceTab)=>void){
  const scope=JSON.stringify([target.environmentId,target.workspaceId,target.sessionId,target.conversationId])
  const current=useRef<string|undefined>(undefined)
  useLayoutEffect(()=>{
    current.current=scope
    return ()=>{current.current=undefined}
  },[scope])
  return async (href:string,worktreeId?:string)=>{
    const result=await detailCall(request=>window.mirai!.command(request),command(operation,worktreeId?{...target,worktreeId}:target,{href}))
    if(current.current!==scope)return
    const {kind,target:root,path}=result
    if(kind!=='file'||!isTarget(root)||root.environmentId!==target.environmentId||root.workspaceId!==target.workspaceId||
      root.sessionId||root.conversationId||!!root.projectId!==!!root.worktreeId||worktreeId&&root.worktreeId!==worktreeId||
      typeof path!=='string'||/^(?:[a-z]:|[/\\])/i.test(path)||path.includes('\0')||path.split(/[/\\]/).some(part=>!part||part==='.'||part==='..'))
      throw appError('invalidResponse')
    open({kind,target:root,path})
  }
}

function guidance(cause:string){
  if(cause==='EACCES'||cause==='fileReadDenied')return 'chatLinkDenied'
  if(['invalidPath','fileOutsideTheActivity','selectARegularFile'].includes(cause))return 'chatLinkOutside'
  if(['fileReadMissing','ENOENT','checkoutUnavailableInThisActivity','fileUnavailableInThisConversation'].includes(cause))return 'chatLinkMissing'
  return 'chatLinkFailed'
}

export function useChatLink(onFile:(href:string,worktreeId?:string)=>Promise<void>){
  const [issue,setIssue]=useState<ActionReport>()
  const [details,show]=useState(false)
  const [busy,pending]=useState(false)
  const current=useRef(onFile)
  current.current=onFile
  const last=useRef<{href:string;worktreeId?:string;button:HTMLElement}|undefined>(undefined)
  const running=useRef(false)
  async function follow(href:string,button:HTMLElement,worktreeId?:string,retry?:ActionReport){
    if(running.current)return
    running.current=true
    pending(true)
    last.current={href,worktreeId,button}
    try{
      await current.current(href,worktreeId)
      setIssue(undefined)
      if(retry&&document.activeElement===document.body)button.focus({preventScroll:true})
    }catch(error){
      setIssue({operation,intent:'chatLink',cause:classify(error),outcome:'unavailable',
        attempts:[...retry?.attempts.slice(-7)??[],{operation,result:'failed'}]})
    }finally{running.current=false;pending(false)}
  }
  const notice=issue&&<Recovery><div className="chat-link-issue" data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" data-link-retry="" aria-busy={busy} aria-disabled={busy} onClick={()=>{
        const link=last.current
        if(link)void follow(link.href,link.button,link.worktreeId,issue)
      }}>{t('tryAgain')}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}><p role="status">{t(guidance(issue.cause))}</p></Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
  return {follow,notice}
}
