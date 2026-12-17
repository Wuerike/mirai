import { createInterface } from 'node:readline'

const sessionId = 'native-fixture-session'
const lines = createInterface({ input: process.stdin })
const send = message => process.stdout.write(JSON.stringify({ jsonrpc:'2.0', ...message })+'\n')

for await (const line of lines) {
  const { id, method, params } = JSON.parse(line)
  if (id === undefined) continue
  if (method === 'initialize') {
    send({ id, result:{ protocolVersion:1, authMethods:[], agentInfo:{ name:'fixture', version:'1' },
      agentCapabilities:{ loadSession:true, promptCapabilities:{ image:true } } } })
  } else if (method === 'session/new') {
    send({ id, result:{ sessionId } })
  } else if (method === 'session/load' && params.sessionId === sessionId) {
    send({ id, result:{} })
  } else if (method === 'session/prompt' && params.sessionId === sessionId) {
    const text = params.prompt.filter(block=>block.type==='text').map(block=>block.text).join('\n')
    send({ method:'session/update', params:{ sessionId, update:{ sessionUpdate:'agent_message_chunk',
      content:{ type:'text', text:'fixture: '+text } } } })
    send({ id, result:{ stopReason:'end_turn' } })
  } else {
    send({ id, error:{ code:-32601, message:'Unsupported fixture method: '+method } })
  }
}
