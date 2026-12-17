import { createInterface } from 'node:readline'

const sessionId = 'native-fixture-session'
const lines = createInterface({ input: process.stdin })
const send = message => process.stdout.write(`${JSON.stringify({ jsonrpc:'2.0', ...message })}\n`)
const event = update => send({ method:'session/update', params:{ sessionId, update } })
const say = text => event({ sessionUpdate:'agent_message_chunk', content:{type:'text',text} })
const finish = (id,stopReason='end_turn') => send({ id, result:{ stopReason } })
const option=(category,values)=>({id:category,category,name:category,type:'select',currentValue:values[0],
  options:values.map(value=>({value,name:value}))})
const configs=[option('model',['model-a','model-b']),option('thought_level',['low','high'])]
let held

for await (const line of lines) {
  const { id, method, params } = JSON.parse(line)
  if(method==='session/cancel'&&held!==undefined){finish(held,'cancelled');held=undefined}
  if (id === undefined) continue
  if (method === 'initialize') {
    send({ id, result:{ protocolVersion:1, authMethods:[], agentInfo:{ name:'fixture', version:'1' },
      agentCapabilities:{ loadSession:true, promptCapabilities:{ image:true },sessionCapabilities:{close:{}} },
      _meta:{steering:{supported:true}} } })
  } else if (method === 'session/new') {
    event({sessionUpdate:'available_commands_update',availableCommands:[{name:'inspect',description:'Inspect',input:{hint:'path'}}]})
    send({ id, result:{ sessionId,configOptions:configs } })
  } else if (method === 'session/load' && params.sessionId === sessionId) {
    send({ id, result:{configOptions:configs} })
  } else if(method==='session/close'&&params.sessionId===sessionId){
    send({id,result:{}})
    lines.close()
    process.stdin.pause()
  } else if(method==='session/set_config_option'){
    const entry=configs.find(item=>item.id===params.configId)
    if(entry)entry.currentValue=params.value
    send({id,result:{configOptions:configs}})
  } else if(method==='_session/steering'&&held!==undefined){
    say(`steered: ${params.prompt[0].text}`)
    send({id,result:{outcome:'injected'}})
    finish(held)
    held=undefined
  } else if (method === 'session/prompt' && params.sessionId === sessionId) {
    const text = params.prompt.filter(block=>block.type==='text').map(block=>block.text).join('\n')
    if(text==='hold'){held=id;say('held');continue}
    if(text==='trace'){
      event({sessionUpdate:'tool_call',toolCallId:'tool-1',title:'Read file',kind:'read',status:'in_progress',rawInput:{file_path:'note.txt'}})
      event({sessionUpdate:'tool_call_update',toolCallId:'tool-1',status:'completed',
        content:[{type:'content',content:{type:'text',text:'file body'}}]})
    }
    if(text==='image'){
      const image=params.prompt.find(block=>block.type==='image')
      say(`image: ${image?.mimeType} ${image?.data}`)
    }else if(text==='choices')say(configs.map(item=>item.currentValue).join(' '))
    else say(`fixture: ${text}`)
    finish(id)
  } else {
    send({ id, error:{ code:-32601, message:`Unsupported fixture method: ${method}` } })
  }
}
