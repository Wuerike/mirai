import { createInterface } from 'node:readline'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { appendFileSync,existsSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const sessionId = process.env.MIRAI_FIXTURE_ACPX_ID ?? 'native-fixture-session'
const profile = process.env.MIRAI_FIXTURE_ACPX_LOG
const lines = createInterface({ input: process.stdin })
const send = message => process.stdout.write(`${JSON.stringify({ jsonrpc:'2.0', ...message })}\n`)
const event = update => send({ method:'session/update', params:{ sessionId, update } })
const commands=()=>event({sessionUpdate:'available_commands_update',availableCommands:[{name:'inspect',description:'Inspect',input:{hint:'path'}}]})
const say = text => event({ sessionUpdate:'agent_message_chunk', content:{type:'text',text} })
const finish = (id,stopReason='end_turn') => send({ id, result:{ stopReason } })
const option=(category,values)=>({id:category,category,name:category,type:'select',currentValue:values[0],
  options:values.map(value=>({value,name:value}))})
const configs=[option('model',['model-a','model-b']),option('thought_level',['low','high'])]
let held
let mcp
let pending
let background

async function withMcp(run){
  const child=spawn(mcp.command,mcp.args,{stdio:['pipe','pipe','ignore']})
  try {
    const replies=createInterface({input:child.stdout})
    const invoke=async(name,id,meta,args={path:'./note.txt'})=>{
      const next=once(replies,'line')
      child.stdin.write(`${JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:args,_meta:meta}})}\n`)
      const [line]=await next
      return JSON.parse(line)
    }
    return await run(invoke)
  } finally {child.kill()}
}

for await (const line of lines) {
  const { id, method, params, result } = JSON.parse(line)
  if(method==='session/cancel'&&held!==undefined){finish(held,'cancelled');held=undefined}
  if (id === undefined) continue
  if(!method&&pending&&id===pending.request){
    const {kind,turn}=pending
    pending=undefined
    if(kind.startsWith('form'))say(JSON.stringify(result))
    else{
      const allowed=result?.outcome?.optionId==='allow'
      if(allowed)writeFileSync(join(process.cwd(),kind),kind)
      say(allowed?'allowed':'denied')
    }
    finish(turn)
    continue
  }
  if(!method&&id==='claude-background-permission'){
    if(result?.outcome?.optionId!=='deny')throw Error('O subagente recebeu uma aprovação inesperada')
    event({sessionUpdate:'session_info_update',_meta:{miraiQuestion:{id:'background-question',agentId:'task-a',
      questions:[{question:'Qual formato?',options:[{label:'JSON'},{label:'Texto'}]}]}}})
    continue
  }
  if (method === 'initialize') {
    if(process.env.MIRAI_FIXTURE_REPLAY&&process.argv.at(-1)!=='acp')throw Error('Expected agy acp')
    send({ id, result:{ protocolVersion:1, authMethods:[], agentInfo:{ name:'fixture', version:'1' },
      agentCapabilities:{ loadSession:true, promptCapabilities:{ image:true },sessionCapabilities:{close:{},...(process.env.MIRAI_FIXTURE_REPLAY?{resume:{}}:{})} },
      _meta:{steering:{supported:true}} } })
  } else if (method === 'session/new') {
    if(profile)appendFileSync(profile,'')
    mcp=params.mcpServers[0]
    commands()
    send({ id, result:{ sessionId,configOptions:configs } })
  } else if (method === 'session/load' && params.sessionId === sessionId && (!profile||existsSync(profile))) {
    if(process.env.MIRAI_FIXTURE_REPLAY)event({sessionUpdate:'user_message_chunk',content:{type:'text',text:'previous'}})
    mcp=params.mcpServers[0]
    send({ id, result:{configOptions:configs} })
    setTimeout(commands,20)
  } else if(method==='session/set_mode'&&params.sessionId===sessionId){
    send({id,result:{}})
  } else if(method==='session/close'&&params.sessionId===sessionId){
    send({id,result:{}})
    lines.close()
    process.stdin.pause()
  } else if(method==='session/set_config_option'){
    const entry=configs.find(item=>item.id===params.configId)
    if(entry)entry.currentValue=params.value
    send({id,result:{configOptions:configs}})
  } else if(method==='_mirai/answer'&&params.id==='background-question'&&background){
    const answer=params.answers?.['Qual formato?']
    const childUpdate=update=>send({method:'session/update',params:{sessionId:'task-a',update}})
    childUpdate({sessionUpdate:'tool_call',toolCallId:'background-file',title:'mirai_file',kind:'read',status:'in_progress'})
    const file=await withMcp(invoke=>invoke('mirai_file',3,{'claudecode/toolUseId':'background-file'}))
    if(file.result?.content[0]?.text!=='Arquivo da atividade')throw Error('O subagente não recebeu o resultado do Mirai')
    childUpdate({sessionUpdate:'tool_call_update',toolCallId:'background-file',status:'completed'})
    childUpdate({sessionUpdate:'agent_message_chunk',content:{type:'text',text:'Subagente recebeu '+answer}})
    event({sessionUpdate:'session_info_update',_meta:{miraiTask:{taskId:'task-a',state:'completed',summary:'Respondido'}}})
    background=false
    send({id,result:{}})
  } else if(method==='_session/steering'&&held!==undefined){
    say(`steered: ${params.prompt[0].text}`)
    send({id,result:{outcome:'injected'}})
    finish(held)
    held=undefined
  } else if (method === 'session/prompt' && params.sessionId === sessionId) {
    const text = params.prompt.filter(block=>block.type==='text'&&!block.annotations?.audience?.includes('assistant')).map(block=>block.text).join('\n')
    if(profile)appendFileSync(profile,`${JSON.stringify(text)}\n`)
    if(text.startsWith('cost-fixture ')){
      const amount=Number(text.split(' ')[1])
      if(Number.isFinite(amount))event({sessionUpdate:'usage_update',used:70,size:1000,cost:{currency:'USD',amount}})
      send({id,result:{stopReason:'end_turn',usage:{inputTokens:50,cachedReadTokens:10,outputTokens:10,totalTokens:70}}})
      continue
    }
    if(text==='/inspect NAME-NATIVE'){
      if(params.prompt[0]?.text!==text)throw Error('A instrução deslocou o comando nativo')
      say('Resposta: '+text);finish(id);continue
    }
    if(['NAME-WAIT','NAME-READY','NAME-CLOSED'].includes(text)){
      const guidance=params.prompt.filter(block=>block.type==='text'&&block.annotations?.audience?.includes('assistant'))
        .map(block=>block.text).join('\n')
      const reminder=guidance.includes('Mirai session naming: this session is still eligible')
      if(text==='NAME-CLOSED'?reminder:!reminder||!guidance.includes('must call mirai_suggest_session_names'))
        throw Error('Instrução de nomeação incorreta para '+text)
      if(text==='NAME-READY'){
        const result=await withMcp(invoke=>invoke('mirai_suggest_session_names',1,undefined,{names:['Correção da autenticação OAuth','Revisão de autenticação']}))
        if(result.result?.isError||JSON.parse(result.result?.content[0]?.text??'{}').accepted!==true)
          throw Error('O serviço não aceitou a proposta de nome')
      }
      say('Resposta: '+text);finish(id);continue
    }
    if(text==='claude-background'){
      background=true
      event({sessionUpdate:'tool_call',toolCallId:'launch-task-a',title:'Agent',kind:'other',status:'in_progress'})
      event({sessionUpdate:'session_info_update',_meta:{miraiTask:{taskId:'task-a',toolUseId:'launch-task-a',
        description:'Prova de subagente',background:true,state:'running'}}})
      event({sessionUpdate:'tool_call_update',toolCallId:'launch-task-a',status:'completed'})
      finish(id)
      void (async()=>{
        while(!existsSync(join(process.cwd(),'background-ready')))await delay(20,undefined,{ref:false})
        send({id:'claude-background-permission',method:'session/request_permission',params:{sessionId,
          options:[{optionId:'allow',name:'Allow',kind:'allow_once'},{optionId:'deny',name:'Deny',kind:'reject_once'}],
          toolCall:{toolCallId:'background-bash',name:'Bash',title:'Bash',kind:'execute',rawInput:{command:'echo example'},
            _meta:{miraiAgentId:'task-a'}}}})
      })()
      continue
    }
    if(text.endsWith('lost-receipt'))process.exit(9)
    const operation=text.split('\n').at(-1)
    if(operation==='write'||operation==='execute'){
      const request=`approval-${id}`
      pending={turn:id,request,kind:operation}
      const kind=operation==='execute'?'execute':'edit'
      send({id:request,method:'session/request_permission',params:{sessionId,
        options:[{optionId:'allow',name:'Allow',kind:'allow_once'},{optionId:'deny',name:'Deny',kind:'reject_once'}],
        toolCall:{toolCallId:`tool-${id}`,title:operation,kind,rawInput:{path:operation}}}})
      continue
    }
    if(operation==='form'){
      const request=`form-${id}`
      pending={turn:id,request,kind:operation}
      send({id:request,method:'elicitation/create',params:{sessionId,mode:'form',message:'Choose output',
        requestedSchema:{type:'object',required:['level','formats'],properties:{
          level:{type:'integer'},formats:{type:'array',items:{type:'string',enum:['text','a, b']}},
        }}}})
      continue
    }
    if(operation==='form-optional'){
      const request=`form-${id}`
      pending={turn:id,request,kind:operation}
      send({id:request,method:'elicitation/create',params:{sessionId,mode:'form',message:'Choose format',
        requestedSchema:{type:'object',required:['format'],properties:{
          format:{type:'string',enum:['json','text']},suffix:{type:'string'},
        }}}})
      continue
    }
    if(operation==='mcp'){
      await withMcp(async invoke=>{
        const outside=await invoke('outside_activity',1)
        const inside=await invoke('mirai_file',2)
        say(JSON.stringify({outside:outside.error?.code,inside:inside.result}))
      })
      finish(id)
      continue
    }
    if(operation?.startsWith('scoped-file ')){
      const [local,foreign]=operation.slice('scoped-file '.length).split(' ')
      await withMcp(async invoke=>{
        const write=(id,worktreeId)=>invoke('mirai_file',id,undefined,
          {operation:'write',path:'proof.txt',worktreeId,content:'escrita autorizada'})
        const outside=await write(1,foreign)
        const inside=await write(2,local)
        say(JSON.stringify({outside:outside.result,inside:inside.result}))
      })
      finish(id)
      continue
    }
    if(operation==='hold'){held=id;say('held');continue}
    if(text==='trace'){
      say('fixture: ')
      event({sessionUpdate:'tool_call',toolCallId:'tool-1',title:'Read file',kind:'read',status:'in_progress',rawInput:{file_path:'note.txt'}})
      while(!existsSync(join(process.cwd(),'release-trace')))await delay(20)
      event({sessionUpdate:'tool_call_update',toolCallId:'tool-1',status:'completed',
        content:[{type:'content',content:{type:'text',text:'file body'}}]})
      say('trace')
      finish(id)
      continue
    }
    if(text==='image'){
      const images=params.prompt.filter(block=>block.type==='image')
      say(JSON.stringify(images.map(({mimeType,data})=>[mimeType,data])))
    }else if(text==='foreign-update'){
      const stale=update=>send({method:'session/update',params:{sessionId:'previous-session',update}})
      stale({sessionUpdate:'available_commands_update',availableCommands:[{name:'stale',description:'Previous session'}]})
      stale({sessionUpdate:'agent_message_chunk',content:{type:'text',text:'previous text'}})
      stale({sessionUpdate:'tool_call',toolCallId:'stale-tool',title:'Previous tool',kind:'read',status:'in_progress'})
      say('active text')
    }else if(operation==='choices')say(configs.map(item=>item.currentValue).join(' '))
    else say(`fixture: ${text}`)
    finish(id)
  } else {
    send({ id, error:{ code:-32601, message:`Unsupported fixture method: ${method}` } })
  }
}
