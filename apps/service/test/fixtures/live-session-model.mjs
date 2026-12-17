import { createServer } from 'node:http'
import { once } from 'node:events'
import { join } from 'node:path'

export const prompts={
  short:'MIRAI_NATIVE_CHAT_SHORT',
  long:'MIRAI_NATIVE_CHAT_LONG',
  policy:'MIRAI_NATIVE_TERMINAL_POLICY',
  restricted:'MIRAI_NATIVE_TERMINAL_RESTRICTED',
  second:'MIRAI_NATIVE_TERMINAL_SECOND',
  restore:'MIRAI_CHAT_RESTORED_APPROVAL',
  command:'MIRAI_NATIVE_COMMAND_SEED',
  expanded:'MIRAI_EXPANSION FLAG-WALK',
}
export const replyFor=key=>'MIRAI_REPLY_'+key.toUpperCase()
export const firstTerminalPrompt=prompts.short+'_FIRST_TURN_IN_TERMINAL'
export const allowedName='mirai-native-policy.txt'
export const allowedText='NATIVE_PROFILE_APPROVAL'
export const restrictedDir='mirai-native-restricted'
export const restrictedName='probe.txt'
export const restrictedMarker='RESTRICTED_PROFILE_MARKER'
export const deniedName='mirai-denied-by-chat.txt'
export const deniedCommand='echo blocked > '+deniedName
const restoredId='mirai_verify_restore'
const terminalId='mirai_verify_native'
const restrictedId='mirai_verify_native_restricted'
const rejected=/negad|negou|denied|refus|recus|autoriz/i

function requestMode(raw){
  let latest=-1
  let selected='command'
  for(const [mode,marker] of Object.entries(prompts)){
    const position=raw.lastIndexOf(marker)
    if(position>latest){latest=position;selected=mode}
  }
  return selected
}

function requestTools(data){
  return (data.tools??[]).flatMap(tool=>tool.type==='namespace'?
    (tool.tools??[]).map(member=>({...member,namespace:tool.name})):[tool.function??tool]).filter(tool=>tool?.name)
}

function chooseTool(provider,state,data,mode){
  const tools=requestTools(data)
  if(mode==='restore'){
    const tool=tools.find(candidate=>/mirai[_-]exec$/.test(candidate.name)||
      candidate.namespace==='mcp__mirai'&&candidate.name==='exec')
    return tool&&{name:tool.name,namespace:tool.namespace,args:{command:deniedCommand},id:restoredId}
  }
  if(mode!=='policy'&&mode!=='restricted')return
  const name={claude:'Write',codex:'exec_command',opencode:'bash',copilot:'create'}[provider]
  if(!tools.some(tool=>tool.name===name))return
  const restricted=mode==='restricted'
  const text=restricted?restrictedMarker:allowedText
  const destination=restricted?restrictedDir+'/'+restrictedName:allowedName
  const command='echo '+text+' > '+destination
  const path=restricted?state.restrictedPath:join(state.cwd,allowedName)
  const args={
    claude:{file_path:path,content:text},
    codex:{cmd:command,workdir:state.cwd,...restricted&&{
      sandbox_permissions:'require_escalated',justification:'Write the disposable policy marker',
    }},
    opencode:{command,timeout:10000,workdir:state.cwd,description:'Write disposable policy marker'},
    copilot:{path,file_text:text},
  }[provider]
  return {name,args,id:restricted?restrictedId:terminalId}
}

function readToolResults(data,provider,id){
  if(provider==='claude'){
    return data.messages?.flatMap(message=>Array.isArray(message.content)?message.content:[])
      .filter(part=>part.type==='tool_result'&&part.tool_use_id==='toolu_'+id)??[]
  }
  if(provider==='codex')return data.input?.filter(item=>item.type==='function_call_output'&&item.call_id==='call_'+id)??[]
  return data.messages?.filter(message=>message.role==='tool'&&message.tool_call_id==='call_'+id)??[]
}

function sse(events){
  return events.map(([type,data])=>'event: '+type+'\ndata: '+JSON.stringify({type,...data})+'\n\n').join('')
}

function anthropic(data,serial,text,tool){
  const message={id:'msg_mirai_'+serial,type:'message',role:'assistant',content:[],model:data.model,
    stop_reason:null,stop_sequence:null,usage:{input_tokens:20,output_tokens:1}}
  const block=tool ? {type:'tool_use',id:'toolu_'+tool.id,name:tool.name,input:{}} : {type:'text',text:''}
  const delta=tool ? {type:'input_json_delta',partial_json:JSON.stringify(tool.args)} : {type:'text_delta',text}
  return sse([
    ['message_start',{message}],['content_block_start',{index:0,content_block:block}],
    ['content_block_delta',{index:0,delta}],['content_block_stop',{index:0}],
    ['message_delta',{delta:{stop_reason:tool?'tool_use':'end_turn',stop_sequence:null},usage:{output_tokens:5}}],
    ['message_stop',{}],
  ])
}

function responses(data,serial,text,tool){
  const response={id:'resp_'+serial,object:'response',created_at:1781622900,status:'completed',model:data.model??'gpt-5.4',output:[],
    usage:{input_tokens:11,output_tokens:5,total_tokens:16,input_tokens_details:{cached_tokens:0},output_tokens_details:{reasoning_tokens:0}}}
  const part={type:'output_text',text,annotations:[]}
  const item=tool ? {id:'fc_'+serial,type:'function_call',call_id:'call_'+tool.id,name:tool.name,
    ...(tool.namespace&&{namespace:tool.namespace}),arguments:JSON.stringify(tool.args),status:'completed'} :
    {id:'msg_'+serial,type:'message',role:'assistant',status:'completed',content:[part]}
  const itemProps={output_index:0,item_id:item.id}
  const partProps={...itemProps,content_index:0}
  const intermediate=tool ?
    [['response.output_item.added',{output_index:0,item:{...item,status:'in_progress',arguments:''}}],
      ['response.function_call_arguments.delta',{...itemProps,delta:item.arguments}],
      ['response.function_call_arguments.done',{...itemProps,arguments:item.arguments}]]
    :[['response.output_item.added',{output_index:0,item:{...item,status:'in_progress',content:[]}}],
      ['response.content_part.added',{...partProps,part:{...part,text:''}}],
      ['response.output_text.delta',{...partProps,delta:text}],
      ['response.output_text.done',{...partProps,text}],
      ['response.content_part.done',{...partProps,part}]]
  const events=[['response.created',{response:{...response,status:'in_progress'}}],...intermediate,
    ['response.output_item.done',{output_index:0,item}],['response.completed',{response:{...response,output:[item]}}]]
  return sse(events.map(([type,payload],sequence_number)=>[type,{...payload,sequence_number}]))+'data: [DONE]\n\n'
}

function completions(data,serial,text,tool){
  const chunk={id:'chatcmpl_local_'+serial,object:'chat.completion.chunk',created:1781622900,model:data.model??'probe'}
  const respond=(choices,extra={})=>'data: '+JSON.stringify({...chunk,choices,...extra})+'\n\n'
  const delta=tool ? {role:'assistant',tool_calls:[{index:0,id:'call_'+tool.id,type:'function',
    function:{name:tool.name,arguments:JSON.stringify(tool.args)}}]} : {role:'assistant',content:text}
  return respond([{index:0,delta,finish_reason:null}])+
    respond([{index:0,delta:{},finish_reason:tool?'tool_calls':'stop'}])+
    (tool?'':respond([],{usage:{prompt_tokens:12,completion_tokens:5,total_tokens:17}}))+'data: [DONE]\n\n'
}

export async function sessionModel(provider){
  const state={cwd:'',calls:0,refused:false,expanded:false,nativeResult:false}
  const server=createServer(async(req,res)=>{
    try{
      const body=Buffer.concat(await Array.fromAsync(req)).toString()
      if(req.url.includes('/count_tokens'))return res.end('{"input_tokens":10}')
      if(!req.url.includes('/messages')&&!req.url.includes('/responses')&&!req.url.includes('/chat/completions')){
        res.writeHead(404);res.end('{}');return
      }
      const data=JSON.parse(body||'{}')
      const mode=requestMode(body)
      if(mode==='restore'&&provider==='codex')state.restoreTools={
        attached:requestTools(data).map(tool=>[tool.namespace,tool.name].filter(Boolean).join('/')),
        additional:data.input?.filter(item=>item.type==='additional_tools').flatMap(item=>
          (item.tools??[]).map(tool=>tool.function?.name??tool.name??tool.type)),
      }
      if(!state.firstTerminalSelection&&body.includes(firstTerminalPrompt)){
        // Title requests can include the prompt. Codex can put turn tools in input instead of tools.
        const hasTurnTools=requestTools(data).length||provider==='codex'&&data.input?.some(item=>item.type==='additional_tools')
        if(hasTurnTools)state.firstTerminalSelection={
          model:data.model,
          effort:data.reasoning?.effort??data.reasoning_effort??data.output_config?.effort,
        }
      }
      if(mode==='expanded')state.expanded=true
      const toolId={restore:restoredId,policy:terminalId,restricted:restrictedId}[mode]
      const results=toolId?readToolResults(data,provider,toolId):[]
      if(mode==='policy'&&results.length)state.nativeResult=true
      if(mode==='restricted'&&results.length)state.restrictedResult=results
      if(mode==='restore'&&results.length){
        state.restoreResult=results
        state.refused=rejected.test(JSON.stringify(results))&&
          (provider!=='claude'||results.some(result=>result.is_error===true))
      }
      const tool=toolId&&!results.length ? chooseTool(provider,state,data,mode) : undefined
      if(mode==='restore'&&tool)state.restoreInvocation=[tool.namespace,tool.name].filter(Boolean).join('/')
      const send=provider==='claude'?anthropic:provider==='codex'?responses:completions
      // Native clients can ask for a title with the prompt text and no tools.
      const text=toolId&&!tool&&!results.length ? 'MIRAI_SYNTHETIC_METADATA' : replyFor(mode)
      res.writeHead(200,{'Content-Type':'text/event-stream'})
      res.end(send(data,++state.calls,text,tool))
    } catch (error) {
      state.error=error
      if(!res.headersSent)res.writeHead(500)
      res.end('{}')
    }
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  return {state,url:'http://127.0.0.1:'+server.address().port,
    close:()=>{server.closeAllConnections();server.close()}}
}
