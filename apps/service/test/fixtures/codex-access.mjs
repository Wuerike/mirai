// A controlled Codex app-server. Mirai handles the dynamic tool and the
// approval card. Only a native edit approved by the real adapter writes here.
import { createInterface } from 'node:readline'
import { randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const threadId=randomUUID()
const send=frame=>process.stdout.write(JSON.stringify(frame)+'\n')
const notify=(method,params)=>send({method,params:{threadId,...params}})
const reply=(id,result)=>send({id,result})
const pending=new Map()
let next=100
for await (const line of createInterface({input:process.stdin})) {
  const {method,id,params,result}=JSON.parse(line)
  if(method==='initialize')reply(id,{})
  if(method==='account/read')reply(id,{account:{type:'chatgpt'}})
  if(method==='thread/start')reply(id,{thread:{id:threadId}})
  if(method==='turn/start'){
    const input=params.input[0].text,turnId=randomUUID()
    notify('turn/started',{turn:{id:turnId}})
    reply(id,{turn:{id:turnId}})
    const finish=()=>notify('turn/completed',{turn:{id:turnId,status:'completed'}})
    if(input==='escrita mediada'){
      const call=++next
      pending.set(call,finish)
      send({id:call,method:'item/tool/call',params:{threadId,turnId,callId:String(call),tool:'mirai_file',
        arguments:{operation:'write',path:'relatorio.csv',content:'escrita mediada'}}})
    }else if(input==='edição nativa'){
      const call=++next,path=resolve('relatorio.csv')
      pending.set(call,answer=>{
        if(answer.decision==='accept')writeFileSync(path,'edição autorizada')
        notify('item/completed',{turnId,item:{id:randomUUID(),type:'agentMessage',text:answer.decision}})
        finish()
      })
      send({id:call,method:'item/fileChange/requestApproval',params:{threadId,turnId,path}})
    }else finish()
  }
  if(!method && pending.has(id)){
    pending.get(id)(result)
    pending.delete(id)
  }
}
