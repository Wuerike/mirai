import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createInterface} from 'node:readline'

const [source,command,thread,flag]=process.argv.slice(2)
const snapshot=()=>JSON.parse(readFileSync(source,'utf8'))
if(command==='export'){
  assert.equal(thread,snapshot().info.id)
  assert.equal(flag,'--pure')
  process.stdout.write(JSON.stringify(snapshot()))
}else{
  for await(const line of createInterface({input:process.stdin})){
    const {id,method,params}=JSON.parse(line)
    if(id===undefined)continue
    let result={}
    if(method==='initialize')result={protocolVersion:1,agentInfo:{name:'OpenCode',version:'1.19.6'},agentCapabilities:{loadSession:true}}
    if(method==='session/new'||method==='session/load'){
      assert.equal(params.cwd,process.cwd())
      result={sessionId:snapshot().info.id}
    }
    if(method==='session/set_mode')assert.equal(params.modeId,'mirai_approval')
    process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,result})+'\n')
  }
}
