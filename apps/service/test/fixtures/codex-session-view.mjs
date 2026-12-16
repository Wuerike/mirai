import {createInterface} from 'node:readline'
import {appendFileSync,existsSync,writeFileSync} from 'node:fs'

const [thread,trace,persisted,flavor,context]=process.argv.slice(2)
const cwd=context??process.cwd()
const send=frame=>process.stdout.write(JSON.stringify(frame)+'\n')
const record=(id,status,user,answer,at)=>({id,status,startedAt:at,completedAt:at+1,itemsView:'full',
  items:[{type:'userMessage',id:id+'-user',content:[{type:'text',text:user}]},
    {type:'agentMessage',id:id+'-answer',text:answer}]})
const earlier=record('before','completed','Anterior','Resposta anterior',1)
for await(const line of createInterface({input:process.stdin})){
  const {id,method,params}=JSON.parse(line)
  appendFileSync(trace,JSON.stringify({method,params})+'\n')
  if(id===undefined)continue
  let value={}
  switch(method){
    case 'initialize': value={codexHome:flavor==='foreign-profile'?cwd+'-other':cwd,
      ...(['empty','native-profile','native-policy-failure'].includes(flavor)&&{userAgent:'mirai/0.177.4 (Windows 10.0.26300; x86_64) unknown (mirai; 0.5.1)'})};break
    case 'account/read': value={requiresOpenaiAuth:false};break
    case 'thread/start':
      if(params.ephemeral&&!params.dynamicTools){
        value={thread:{id:thread+'-ephemeral',cwd,ephemeral:flavor!=='native-policy-failure'},
          approvalPolicy:flavor==='native-profile'?'on-request':'never',approvalsReviewer:'user',
          activePermissionProfile:flavor==='native-profile'?{id:'native-workspace'}:null,
          sandbox:{type:'dangerFullAccess'}}
        break
      }
      value={thread:{id:thread,cwd}}
      break
    case 'thread/resume': value={thread:{id:thread,cwd}};break
    case 'thread/name/set': writeFileSync(persisted,'named');break
    case 'thread/read':
      value={thread:{id:flavor==='foreign-thread'?'other':thread,cwd:flavor==='foreign-cwd'?cwd+'-other':cwd,
        historyMode:'paginated'}}
      break
    case 'thread/turns/list':
      if(flavor==='empty'&&!existsSync(persisted)){
        send({id,error:{code:-32600,message:'no rollout'}}); continue
      }
      value=flavor==='empty'?{data:[]}:params.cursor?
        {data:[record('interrupted','interrupted','Com interrupção','Rascunho do agente',2),
          record('terminal','completed','Do terminal','Resposta do terminal',3)]}:{data:[earlier],nextCursor:'second'}
      break
  }
  send({id,result:value})
}
