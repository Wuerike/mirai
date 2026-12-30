import {command,isRecord,mcpToolResult,validMcpArguments,type Command,type Data,type McpServer,type SessionCommandContext,type Target} from '@mirai/contracts'
import {detailCall} from '../../projects/projectDetails'
import {classify,type ActionReport} from '../../tabs/tabRecovery'
import {checkMcpContext} from './mcpAccess'
import {serverKey} from './mcpState'

type Tool=McpServer['tools'][number]
type Entry={text:string;invalid?:'codexMcpInvalidArguments'|'mcpToolSchema';issue?:ActionReport;result?:string;stale?:boolean}
type State={entries:Map<string,Entry>;pending?:string}

export function readableTool(server:McpServer,tool:Tool){
  return server.state==='connected'&&!server.error&&tool.readOnly&&server.tools.includes(tool)&&
    server.tools.filter(item=>item.name===tool.name).length===1
}

export function toolFailure(cause:string):ActionReport{
  const changed=['deliveryStateChanged','agentNativeCommandContextChanged'].includes(cause)
  const refused=['EACCES','codexComposerUnavailable','sessionUnavailable','invalidContent'].includes(cause)
  return {intent:'mcpPanel',operation:'mcp.tool',cause,provider:'codex',outcome:changed?'changed':refused?'unchanged':'unknown',
    attempts:[{operation:'mcp.tool',result:'failed'}]}
}

export function mcpToolController(target:Target,send:(request:Command)=>Promise<Data>){
  let state:State={entries:new Map()}
  const listeners=new Set<()=>void>()
  function update(key:string,entry:Entry,pending=state.pending){
    state={entries:new Map(state.entries).set(key,entry),pending:pending||undefined}
    for(const listener of listeners)listener()
  }
  function bind(server:McpServer,tool:Tool,context:SessionCommandContext){
    const key=JSON.stringify([serverKey(server),context.threadId,context.connectionId,tool.name,tool.schema??null])
    const entry=():Entry=>state.entries.get(key)??{text:'{}'}
    async function execute(){
      if(state.pending||entry().issue||!readableTool(server,tool))return
      const {text}=entry()
      let input:unknown
      try{input=JSON.parse(text)}catch{input=undefined}
      if(!isRecord(input)){update(key,{text,invalid:'codexMcpInvalidArguments'});return}
      if(!validMcpArguments(input,tool.schema)){
        update(key,{text,invalid:'mcpToolSchema'})
        return
      }
      update(key,{text},key)
      try{
        const request=command('chat.codexComposer',target,{action:'mcp.tool',name:server.name,environmentId:server.environmentId,
          connectionId:context.connectionId,tool:tool.name,expectedSchema:tool.schema??null,arguments:input})
        const response=await detailCall(send,request)
        checkMcpContext(response,context)
        const result=mcpToolResult(response)
        update(key,entry().text===text?{text,result:JSON.stringify(result,null,2)}:{text:entry().text,stale:true},'')
      }catch(error){
        update(key,{text:entry().text,issue:toolFailure(classify(error))},'')
      }
    }
    return {...entry(),pending:state.pending===key,execute,
      edit:(text:string)=>update(key,{text,issue:entry().issue}),
      review:()=>update(key,{text:entry().text})}
  }
  return {bind,snapshot:()=>state,subscribe(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener)}}}
}
