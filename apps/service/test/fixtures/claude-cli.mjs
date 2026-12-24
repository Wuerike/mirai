import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {appendFileSync,existsSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import {answer,communication,draftsContext,namingContext,nativeAccess} from './agent-script.mjs'

const [behavior,...args]=process.argv.slice(2)
const value=flag=>args.includes(flag)?args[args.indexOf(flag)+1]:args.find(arg=>arg.startsWith(flag+'='))?.slice(flag.length+1)
const sdk=args.some(arg=>arg.startsWith('--permission-mode='))
for(const flag of [...sdk?[]:['--print'],'--verbose','--await-initialize','--replay-user-messages'])assert.ok(args.includes(flag),flag)
assert.equal(value('--input-format'),'stream-json')
assert.equal(value('--output-format'),'stream-json')
assert.ok(['default','bypassPermissions'].includes(value('--permission-mode')))
const sessionId=value('--resume')??value('--session-id')
const installed=behavior==='installed'
const cwd=process.cwd()
const transcript=installed?join(process.env.CLAUDE_CONFIG_DIR,'projects',cwd.replace(/[^A-Za-z0-9]/g,'-'),sessionId+'.jsonl'):undefined
function remember(row){
  if(!transcript)return
  const {type,uuid,message}=row
  appendFileSync(transcript,JSON.stringify({type,uuid,message,cwd,sessionId,timestamp:new Date().toISOString(),isSidechain:false})+'\n')
}
const pending=new Map()
let sequence=0
let interrupted=false, instructions, hookId='mirai-pre-tool',effectiveMode=value('--permission-mode')
const send=frame=>process.stdout.write(JSON.stringify(frame)+'\n')
const event=frame=>send({session_id:sessionId,uuid:randomUUID(),...frame})
const reply=(id,data)=>send({type:'control_response',response:{subtype:'success',request_id:id,response:data}})
const request=request=>{
  const id='fixture-'+(++sequence)
  return new Promise(resolve=>{
    pending.set(id,resolve)
    send({type:'control_request',request_id:id,request})
  })
}
async function mcp(run){
  const {command,args}=JSON.parse(value('--mcp-config')).mcpServers.mirai
  const child=spawn(command,args,{stdio:'pipe'})
  const output=createInterface({input:child.stdout})[Symbol.asyncIterator]()
  try{
    const call=async (method,params)=>{
      child.stdin.write(JSON.stringify({jsonrpc:'2.0',method,params,id:1})+'\n')
      return JSON.parse((await output.next()).value).result
    }
    assert.equal((await call('initialize',{protocolVersion:'2024-11-05'})).serverInfo.name,'mirai')
    return await run(call)
  }finally{child.kill()}
}

function decide(tool,input={}){
  return request({subtype:'hook_callback',callback_id:hookId,...(sdk&&{tool_use_id:randomUUID()}),
    input:{hook_event_name:'PreToolUse',tool_name:tool,tool_input:input,...(sdk&&{session_id:sessionId})}})
}
const approve=(tool,input={})=>request({subtype:'can_use_tool',tool_name:tool,input,...(sdk&&{tool_use_id:randomUUID()})})
function assistant(content){
  event({type:'assistant',message:{id:randomUUID(),role:'assistant',content}})
}
function complete(){
  event({type:'result',subtype:'success',is_error:false,duration_ms:1,
    usage:{input_tokens:1,output_tokens:1,cache_read_input_tokens:0,cache_creation_input_tokens:0},modelUsage:{}})
}
async function agent(frame){
  send({...frame,isReplay:true})
  remember(frame)
  const prompt=Array.isArray(frame.message.content)?frame.message.content.at(-1).text:frame.message.content
  if(prompt.startsWith('MIRAI AUTH ')){
    const probe=JSON.parse(prompt.slice('MIRAI AUTH '.length))
    assert.equal(effectiveMode,probe.mode==='full'?'bypassPermissions':'default')
    const tools={read:'Read',search:'Grep',edit:'Write',terminal:'Bash',network:'WebFetch',external:'mcp__notes__save'}
    await nativeAccess(probe,async(tool,input)=>{
      const response=await decide(tools[tool],input)
      return response.response.hookSpecificOutput.permissionDecision==='allow'
    })
    assistant([{type:'text',text:'Permissões conferidas'}])
    complete()
    return
  }
  const scoped=async(tool,args)=>mcp(async call=>{
    const id=randomUUID(),mcpName='mcp__mirai__'+tool
    const response=await call('tools/call',{name:tool,arguments:args,_meta:{'claudecode/toolUseId':id}})
    if(response.isError)throw Error(response.content[0].text)
    return response.content[0].text
  })
  const deny=async tool=>{
    assert.ok(value('--disallowedTools').split(',').includes(tool),tool)
    const hook=await decide(tool),approval=await approve(tool)
    return hook.response.hookSpecificOutput.permissionDecision==='deny'&&approval.response.behavior==='deny'
  }
  const native=async()=>{
    const approval=await approve('Bash',{command:'printf fixture'})
    return approval.response.behavior==='allow'
  }
  const text=await namingContext(prompt,instructions,()=>mcp(async call=>(await call('tools/list',{})).tools),scoped,value('--model'))??await draftsContext(prompt,[instructions,...(Array.isArray(frame.message.content)?frame.message.content.slice(0,-1).filter(block=>block.type==='text').map(block=>block.text):[])].filter(Boolean).join('\n'),()=>mcp(async call=>(await call('tools/list',{})).tools),scoped)??
    await communication(prompt,scoped,deny,native)??await answer(prompt,async args=>mcp(async call=>{
    const id=randomUUID()
    assistant([{type:'tool_use',id,name:'mcp__mirai__mirai_file',input:args}])
    const response=await call('tools/call',{name:'mirai_file',arguments:args,_meta:{'claudecode/toolUseId':id}})
    const text=response.content[0].text
    event({type:'user',message:{role:'user',content:[{type:'tool_result',tool_use_id:id,content:text,is_error:response.isError}]}})
    if(response.isError)throw Error(text)
    return text
  }))
  assistant([{type:'text',text}])
  complete()
}
async function handle(frame){
  if(frame.type==='control_response'){
    pending.get(frame.response.request_id)?.(frame.response)
    pending.delete(frame.response.request_id)
    return
  }
  if(frame.type==='control_request'){
    const {subtype,mode,hooks}=frame.request
    if(subtype==='initialize'){
      instructions=frame.request.appendSystemPrompt
      if(installed){
        const resume=Boolean(value('--resume'))
        if(resume)assert.ok(existsSync(transcript))
        else mkdirSync(join(process.env.CLAUDE_CONFIG_DIR,'projects',cwd.replace(/[^A-Za-z0-9]/g,'-')),{recursive:true})
        appendFileSync(process.env.MIRAI_TEST_AGENT_TRACE,JSON.stringify({provider:'claude',kind:'open',cwd,resume})+'\n')
      }
      if(behavior==='catalog'){
        assert.ok(args.includes('--no-session-persistence'))
        assert.ok(args.includes('--strict-mcp-config'))
      }else if(behavior==='summary'){
        assert.deepEqual(frame.request.systemPrompt,['Resumo isolado'])
        assert.equal(value('--tools'),'')
        assert.ok(args.includes('--no-session-persistence'))
        assert.ok(args.includes('--strict-mcp-config'))
        assert.equal(value('--permission-prompts'),'none')
        assert.equal(value('--mcp-config'),undefined)
        assert.equal(hooks,undefined)
      }else{
        assert.equal(hooks.PreToolUse[0].onFailure,'block')
        assert.equal(hooks.PreSkillShellCommand[0].onFailure,'block')
        if(sdk)hookId=hooks.PreToolUse[0].hookCallbackIds[0]
        if(behavior==='resume'){
          assert.equal(frame.request.appendSystemPrompt,'Instruções do Mirai')
          assert.equal(value('--resume'),sessionId)
          assert.equal(value('--session-id'),undefined)
          assert.equal(value('--model'),'fixture-model')
        }
      }
      if(behavior==='effort-resume'){
        assert.equal(value('--resume'),sessionId)
        assert.equal(value('--effort'),'high')
      }
      const models=behavior==='catalog'?[
        {value:'default',displayName:'Default',description:'',supportsEffort:false},
        {value:'fixture-model',displayName:'Modelo Fixture',description:'',supportsEffort:true,supportedEffortLevels:['low','high']},
        {value:'quick',displayName:'Quick',description:'',supportsEffort:false},
      ]:behavior.startsWith('effort')?[
        {value:'fixture-model',displayName:'Modelo Fixture',description:'',supportedEffortLevels:['low','high']},
        {value:'quick',displayName:'Rápido',description:''},
      ]:[{value:'fixture-model',displayName:'Modelo Fixture',description:''}]
      reply(frame.request_id,{hooks_applied:behavior!=='no-hook',hook_on_failure_supported:true,
        models,commands:[{name:'compact',description:'Compactar',argumentHint:''}]})
    }else if(subtype==='set_permission_mode'){
      effectiveMode=mode
      reply(frame.request_id,{mode:behavior==='wrong-mode'?'acceptEdits':mode})
    }else if(subtype==='set_model'){
      assert.equal(frame.request.model,'second-model')
      reply(frame.request_id,{})
    }else if(subtype==='reload_skills'&&behavior==='commands'){
      reply(frame.request_id,{skills:['review']})
      event({type:'system',subtype:'commands_changed',session_id:'another-session',commands:[{name:'foreign'}]})
      event({type:'system',subtype:'commands_changed',commands:[
        {name:'review',description:'Revisão nativa',argumentHint:'arquivo'},{name:'clear',description:'Limpar contexto'},
      ]})
    }else if(subtype==='apply_flag_settings'&&behavior==='effort'){
      assert.deepEqual(frame.request.settings,{effortLevel:'low'})
      reply(frame.request_id,{})
    }else if(subtype==='interrupt'){
      interrupted=true
      reply(frame.request_id,{})
    }else if(sdk&&subtype==='get_context_usage')reply(frame.request_id,{rawMaxTokens:200000})
    else if(sdk)reply(frame.request_id,{})
    return
  }
  assert.equal(frame.type,'user')
  assert.ok(frame.session_id===sessionId||sdk&&frame.session_id==='')
  if(sdk)frame.session_id=sessionId
  if(behavior==='agent'||installed)return agent(frame)
  if(behavior==='handoff'){
    const prompt=frame.message.content
    send({...frame,isReplay:true})
    if(prompt==='desconectar'){process.exit(0)}
    if(prompt==='cota'){
      event({type:'assistant',error:'rate_limit',message:{id:randomUUID(),role:'assistant',content:[]}})
      event({type:'result',subtype:'success',is_error:true,result:'Rate limit',duration_ms:1,usage:{input_tokens:1,output_tokens:0}})
    }else{
      assert.deepEqual(prompt,[{type:'image',source:{type:'base64',media_type:'image/png',data:'eA=='}},{type:'text',text:'histórico'}])
      complete()
    }
    return
  }
  if(behavior==='resume'||behavior==='summary'){
    if(behavior==='resume')assert.deepEqual(frame.message.content,[{type:'text',text:'Nova permissão'},
      {type:'image',source:{type:'base64',media_type:'image/png',data:'eA=='}},{type:'text',text:'/compact'}])
    else assert.equal(frame.message.content,'Resuma')
    send({...frame,isReplay:true})
    assistant([{type:'text',text:'Resumido'}])
    complete()
    return
  }
  if(behavior==='commands'){
    event({type:'system',subtype:'init',user_message_uuids:[frame.uuid]})
    if(frame.message.content==='/review   "arquivo de teste.md"'){
      const decision=await request({subtype:'hook_callback',callback_id:'mirai-skill-shell',
        input:{hook_event_name:'PreSkillShellCommand',session_id:sessionId,tool_name:'Bash',tool_input:{command:'echo fixture'}}})
      assert.equal(decision.response.hookSpecificOutput.permissionDecision,'deny')
      event({type:'user',isReplay:true,message:{content:'<local-command-stdout>Validação nativa</local-command-stdout>'}})
      send({...frame,isReplay:true})
      event({type:'result',subtype:'success',is_error:false,result:'',num_turns:0,duration_ms:5,usage:{input_tokens:0,output_tokens:0}})
    }else{
      assert.equal(frame.message.content,'/review/arquivo comum')
      send({...frame,isReplay:true})
      assistant([{type:'text',text:'Resposta de texto comum'}])
      complete()
    }
    return
  }
  assert.equal(frame.message.content,'TRANSPORT')
  const hook=await decide('Bash',{command:'fixture'})
  assert.equal(hook.response.hookSpecificOutput.permissionDecision,'ask')
  const approval=await approve('Bash',{command:'fixture'})
  assert.equal(approval.response.behavior,'deny')
  await mcp(async call=>{
    assert.equal((await call('tools/list',{})).tools[0].name,'mirai_file')
    const response=await call('tools/call',{name:'mirai_file',arguments:{operation:'read'},_meta:{'claudecode/toolUseId':'fixture-tool'}})
    assert.equal(response.isError,false)
    assert.equal(response.content[0].text,'Resposta MCP')
  })
  event({type:'system',subtype:'task_started',task_id:'fixture-task'})
  event({type:'assistant',parent_tool_use_id:'agent-tool',message:{content:[{type:'text',text:'Trabalho atribuído'}]}})
  assert.equal(interrupted,true)
  event({type:'result',terminal_reason:'aborted_streaming'})
}
for await(const line of createInterface({input:process.stdin}))void handle(JSON.parse(line)).catch(error=>{
  console.error(error)
  process.exitCode=1
  process.stdin.destroy()
})
