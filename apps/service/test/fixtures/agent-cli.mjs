import {createInterface} from 'node:readline'
import {randomUUID} from 'node:crypto'
import {spawn} from 'node:child_process'
import {answer} from './agent-script.mjs'
const name=process.argv[2],thread=randomUUID(),turnId=randomUUID(),pending=new Map()
let server,seq=100
const send=packet=>process.stdout.write(JSON.stringify(packet)+'\n')
const reply=(id,result)=>send({id,result}),notify=(method,params)=>send({method,params})
async function file(args){
  if(name==='codex'){
    const id=++seq
    return new Promise(resolve=>{pending.set(id,resolve);send({id,method:'item/tool/call',params:{threadId:thread,turnId,tool:'mirai_file',callId:String(id),arguments:args}})})
  }
  const child=spawn(server.command,server.args,{stdio:'pipe'}),lines=createInterface({input:child.stdout})[Symbol.asyncIterator]()
  try{child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'tools/call',id:1,params:{name:'mirai_file',arguments:args}})+'\n')
    const res=JSON.parse((await lines.next()).value).result
    if(res.isError)throw Error(res.content[0].text)
    return res.content[0].text
  }finally{child.kill()}
}
async function handle({method,params,id,result}){
  if(!method && pending.has(id)){if(!result.success)throw Error(result.contentItems[0].text);pending.get(id)(result.contentItems[0].text);pending.delete(id);return}
  if(method==='initialize')reply(id,name==='codex'?{}:{protocolVersion:1,agentInfo:{version:'1.19.6'},agentCapabilities:{loadSession:true}})
  if(method==='account/read')reply(id,{account:{type:'chatgpt'}})
  if(method==='thread/start'||method==='thread/resume')reply(id,{thread:{id:params.threadId??thread}})
  if(method==='session/new'||method==='session/load'){server=params.mcpServers[0];reply(id,{sessionId:params.sessionId??thread})}
  if(method==='turn/start'){
    notify('turn/started',{threadId:thread,turn:{id:turnId}})
    reply(id,{turn:{id:turnId}})
    const text=await answer(params.input[0].text,file)
    notify('item/completed',{threadId:thread,turnId,item:{id:randomUUID(),type:'agentMessage',text}})
    notify('turn/completed',{threadId:thread,turn:{id:turnId,status:'completed'}})
  }
  if(method==='session/prompt'){
    const text=await answer(params.prompt.at(-1).text,file)
    notify('session/update',{sessionId:thread,update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text}}})
    reply(id,{stopReason:'end_turn'})
  }
}
createInterface({input:process.stdin}).on('line',line=>{void handle(JSON.parse(line))})
