import {createInterface} from 'node:readline'
import assert from 'node:assert/strict'
const threadId='thread-codex'
let turnId='turn-csv'
const send=frame=>process.stdout.write(JSON.stringify(frame)+'\n')
const notify=(method,params)=>send({method,params:{threadId,turnId,...params}})
const result=(id,value)=>send({id,result:value})
const tool=(id,args)=>send({id,method:'item/tool/call',params:{threadId,turnId,tool:'mirai_file',callId:String(id),arguments:{path:'resultado.csv',...args}}})
for await(const line of createInterface({input:process.stdin})){
  const {method,id,params,result:reply}=JSON.parse(line)
  switch(method){
    case 'initialize': result(id,{});break
    case 'account/read': result(id,{account:{type:'chatgpt'}});break
    case 'thread/start':
    case 'thread/resume':
      assert.equal(params.cwd,process.cwd())
      assert.equal(params.sandbox,'read-only')
      if(method==='thread/start')assert.ok(params.dynamicTools.some(tool=>tool.name==='mirai_file'))
      else assert.equal(params.threadId,threadId)
      result(id,{thread:{id:threadId}});break
    case 'thread/read': result(id,{thread:{id:threadId,turns:[{id:'turn-csv',status:'completed',items:[]}]}});break
    case 'turn/start':
      turnId=params.input[0].text==='aguarde'?'turn-wait':'turn-csv'
      notify('turn/started',{turn:{id:turnId}})
      result(id,{turn:{id:turnId}})
      if(turnId==='turn-csv')tool(910,{operation:'write',content:'nome,valor\nMirai,1\n'})
      break
    case 'turn/interrupt':
      assert.equal(params.turnId,'turn-wait')
      notify('turn/completed',{turn:{id:turnId,status:'interrupted'}});result(id,{});break
    case undefined:
      if(id===910){assert.equal(reply.success,true);tool(911,{operation:'read'})}
      if(id===911){
        assert.ok(reply.contentItems[0].text.includes('Mirai,1'))
        send({id:912,method:'item/commandExecution/requestApproval',params:{threadId,turnId,command:'echo teste'}})
      }
      if(id===912){
        assert.equal(reply.decision,'decline');notify('item/completed',{item:{type:'agentMessage',id:'answer',text:'Mirai,1 / declined'}})
        notify('turn/completed',{turn:{id:turnId,status:'completed'}})
      }
  }
}
