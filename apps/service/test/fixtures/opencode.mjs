import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
const send=frame=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...frame})+'\n')
const sessionId='ses_opencode'
const result=(id,result)=>send({id,result})
let server,waiting,turn
async function file(args){
  const child=spawn(server.command,server.args,{stdio:'pipe'})
  const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]()
  try{
    child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'mirai_file',arguments:args}})+'\n')
    const {value}=await lines.next()
    return JSON.parse(value).result
  }finally{child.kill()}
}
for await(const line of createInterface({input:process.stdin})){
  const {method,params,id,result:reply}=JSON.parse(line)
  if(method==='initialize')result(id,{protocolVersion:1,agentInfo:{name:'opencode',version:'1.19.6'},agentCapabilities:{loadSession:true}})
  if(method==='session/new'||method==='session/load'){
    assert.equal(params.cwd,process.cwd())
    if(method==='session/load')assert.equal(params.sessionId,sessionId)
    server=params.mcpServers[0]
    result(id,{sessionId})
  }
  if(method==='session/set_mode'){assert.equal(params.modeId,'mirai_approval');result(id,{})}
  if(method==='session/prompt'){
    assert.equal(params.sessionId,sessionId)
    turn=id
    if(params.prompt.at(-1).text==='aguarde')continue
    const data='nome,valor\nMirai,1\n'
    const write=await file({operation:'write',path:'resultado.csv',content:data})
    assert.ok(!write.isError)
    const read=await file({operation:'read',path:'resultado.csv'})
    assert.equal(JSON.parse(read.content[0].text).content,data)
    const update={sessionUpdate:'agent_message_chunk',content:{type:'text',text:'intruso'}}
    send({method:'session/update',params:{sessionId:'outra',update}})
    waiting=700
    send({id:waiting,method:'session/request_permission',params:{sessionId,toolCall:{kind:'execute',title:'echo teste',rawInput:{command:'echo teste'}},options:[{kind:'allow_once',optionId:'y'},{kind:'reject_once',optionId:'n'}]}})
  }
  if(id===waiting && reply){
    assert.equal(reply.outcome.optionId,'n')
    send({method:'session/update',params:{sessionId,update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'Mirai,1'}}}})
    result(turn,{stopReason:'end_turn'})
  }
  if(method==='session/cancel')result(turn,{stopReason:'cancelled'})
}
