import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'

const [behavior,...args]=process.argv.slice(2)
const value=flag=>args[args.indexOf(flag)+1]
for(const flag of ['--print','--verbose','--await-initialize','--replay-user-messages'])assert.ok(args.includes(flag),flag)
assert.equal(value('--input-format'),'stream-json')
assert.equal(value('--output-format'),'stream-json')
assert.equal(value('--permission-mode'),'default')
const sessionId=value('--session-id')
const pending=new Map()
let sequence=0
let interrupted=false
const send=frame=>process.stdout.write(JSON.stringify(frame)+'\n')
const reply=(id,data)=>send({type:'control_response',response:{subtype:'success',request_id:id,response:data}})
const request=request=>{
  const id='fixture-'+(++sequence)
  return new Promise(resolve=>{
    pending.set(id,resolve)
    send({type:'control_request',request_id:id,request})
  })
}
async function mcp(){
  const {command,args}=JSON.parse(value('--mcp-config')).mcpServers.mirai
  const child=spawn(command,args,{stdio:'pipe'})
  const output=createInterface({input:child.stdout})[Symbol.asyncIterator]()
  try{
    const call=async (method,params)=>{
      child.stdin.write(JSON.stringify({jsonrpc:'2.0',method,params,id:1})+'\n')
      return JSON.parse((await output.next()).value).result
    }
    assert.equal((await call('initialize',{protocolVersion:'2024-11-05'})).serverInfo.name,'mirai')
    assert.equal((await call('tools/list',{})).tools[0].name,'mirai_file')
    const response=await call('tools/call',{name:'mirai_file',arguments:{operation:'read'},_meta:{'claudecode/toolUseId':'fixture-tool'}})
    assert.equal(response.isError,false)
    assert.equal(response.content[0].text,'Resposta MCP')
  }finally{child.kill()}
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
      assert.equal(hooks.PreToolUse[0].onFailure,'block')
      reply(frame.request_id,{hooks_applied:behavior!=='no-hook',hook_on_failure_supported:true,models:[],commands:[]})
    }else if(subtype==='set_permission_mode')reply(frame.request_id,{mode})
    else if(subtype==='interrupt'){
      interrupted=true
      reply(frame.request_id,{})
    }
    return
  }
  assert.equal(frame.type,'user')
  assert.equal(frame.session_id,sessionId)
  assert.equal(frame.message.content,'TRANSPORT')
  const hook=await request({subtype:'hook_callback',callback_id:'mirai-pre-tool',
    input:{hook_event_name:'PreToolUse',tool_name:'Bash',tool_input:{command:'fixture'}}})
  assert.equal(hook.response.hookSpecificOutput.permissionDecision,'ask')
  const approval=await request({subtype:'can_use_tool',tool_name:'Bash',input:{command:'fixture'}})
  assert.equal(approval.response.behavior,'deny')
  await mcp()
  send({type:'system',subtype:'task_started',task_id:'fixture-task',session_id:sessionId})
  send({type:'assistant',parent_tool_use_id:'agent-tool',session_id:sessionId,message:{content:[{type:'text',text:'Trabalho atribuído'}]}})
  assert.equal(interrupted,true)
  send({type:'result',terminal_reason:'aborted_streaming',session_id:sessionId})
}
for await(const line of createInterface({input:process.stdin}))void handle(JSON.parse(line)).catch(error=>{
  console.error(error)
  process.exitCode=1
  process.stdin.destroy()
})
