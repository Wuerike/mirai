import {useRef,useState} from 'react'
import {appError,command,type CodexMcpServer} from '@mirai/contracts'
import type {Session} from '../../navigation'
import {detailCall} from '../../projects/projectDetails'
import {classify,type ActionReport} from '../../tabs/tabRecovery'
import {loginOutcome,serverKey} from './mcpState'
import {checkMcpContext,mcpAccessFailure,mcpLoginUrl,mcpResourceText,mcpToggleOutcome} from './mcpAccess'
import type {useMcpCatalog} from './useMcpCatalog'

type Entry={
  issue?:ActionReport
  before?:CodexMcpServer
  link?:{url:string;after:number}
  resource?:{uri:string;text?:string;issue?:ActionReport}
}

export function useMcpAccess(session:Session,snapshot:ReturnType<typeof useMcpCatalog>,selected?:string){
  const [entries,setEntries]=useState<Record<string,Entry>>({})
  const lock=useRef(false)
  const [working,setWorking]=useState(false)
  const {catalog,revision,busy,loadError}=snapshot
  const managed=catalog?.mode==='manage'?catalog:undefined
  const context=managed?.context
  const server=managed?.servers.find(item=>serverKey(item)===selected)
  const entry=selected?entries[selected]:undefined
  const outcome=entry?.link&&server&&context?loginOutcome(session.events,context,entry.link.after,server):undefined
  const issue=entry?.issue??(outcome==='failed'?mcpAccessFailure('mcp.login','agentLoginFailed','unchanged'):undefined)
  function update(key:string,patch:Partial<Entry>){
    setEntries(old=>({...old,[key]:{...old[key],...patch}}))
  }
  async function verify(before:CodexMcpServer,original:ActionReport){
    const key=serverKey(before)
    const operation=original.operation==='mcp.login'?'mcp.login':'mcp.toggle'
    try{
      const latest=await snapshot.inspect(value=>{
        if(value.mode!=='manage'||value.partial||!context)throw appError('invalidResponse')
        checkMcpContext(value,context)
      })
      if(latest.mode!=='manage')throw appError('invalidResponse')
      const current=latest.servers.find(item=>serverKey(item)===key)
      const result=operation==='mcp.toggle'?mcpToggleOutcome(before,current):
        current&&(current.auth==='notLoggedIn'||current.state==='authenticationRequired')?'unchanged':'changed'
      if(result==='applied'&&original.cause!=='mcpReloadRequired'){
        update(key,{issue:undefined,before:undefined})
      }else{
        update(key,{issue:mcpAccessFailure(operation,original.cause,result==='unchanged'?'unchanged':'changed',original),before:undefined})
      }
    }catch{
      update(key,{issue:mcpAccessFailure(operation,original.cause,'unknown',original),before})
    }
  }
  async function run(action:'mcp.login'|'mcp.toggle'|'mcp.resource'|'verify',uri?:string){
    if(lock.current||!server||!context||busy||loadError||managed?.partial||issue&&action!=='verify')return
    const key=serverKey(server)
    lock.current=true
    setWorking(true)
    try{
      if(action==='verify'){
        if(issue?.outcome==='unknown'&&entry?.before)await verify(entry.before,issue)
        else if(entry?.link&&!outcome){
          update(key,{link:undefined})
          await verify(server,mcpAccessFailure('mcp.login','unknown','unknown'))
        }else update(key,{issue:undefined,before:undefined,link:undefined})
        return
      }
      if(action==='mcp.toggle'&&(!server.editable||typeof server.enabled!=='boolean'||!server.version))return
      if(action==='mcp.resource'&&(!uri||!server.resources.some(item=>item.uri===uri)))return
      const request=command('chat.codexComposer',session.target,{action,name:server.name,environmentId:server.environmentId,
        connectionId:context.connectionId,...(action==='mcp.toggle'&&{enabled:!server.enabled,expectedEnabled:server.enabled,expectedVersion:server.version}),
        ...(action==='mcp.resource'&&{uri})})
      const result=await detailCall(req=>window.mirai!.command(req),request)
      checkMcpContext(result,context)
      if(action==='mcp.login'){
        update(key,{link:{url:mcpLoginUrl(result.url),after:revision??0}})
      }else if(action==='mcp.resource'&&uri){
        update(key,{resource:{uri,text:mcpResourceText(result,uri)}})
      }else{
        if(result.enabled!==!server.enabled||typeof result.reloaded!=='boolean')throw appError('invalidResponse')
        update(key,{link:undefined,resource:undefined})
        if(!result.reloaded)await verify(server,mcpAccessFailure('mcp.toggle','mcpReloadRequired','unknown'))
        else await snapshot.refresh()
      }
    }catch(error){
      const cause=classify(error)
      if(action==='mcp.toggle')await verify(server,mcpAccessFailure(action,cause,'unknown'))
      else if(action==='mcp.resource'&&uri)update(key,{resource:{uri,issue:mcpAccessFailure(action,cause,'unavailable')}})
      else if(action==='mcp.login'){
        const refused=['EACCES','agentLoginFailed','sessionUnavailable'].includes(cause)
        update(key,{issue:mcpAccessFailure(action,cause,refused?'unchanged':'unknown'),before:server,link:undefined})
      }
    }finally{
      lock.current=false
      setWorking(false)
    }
  }
  return {working,run,issue,resource:entry?.resource,loginUrl:!outcome?entry?.link?.url:undefined,loginComplete:outcome==='complete'}
}
