#!/usr/bin/env node
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { join } from 'node:path'

const send = event => process.stdout.write(JSON.stringify(event) + '\n')
const session = process.argv.find(arg => arg.startsWith('--session-id=') || arg.startsWith('--resume='))?.split('=')[1]
if (!session) throw Error('Identidade da sessão Claude ausente')
const pending = new Map()
let mode = 'default', handshake, catalog, asked = false, turns = Promise.resolve()
const option = name => { const at = process.argv.indexOf(name); return at < 0 ? undefined : process.argv[at + 1] }
const thread = { id: session, cwd: process.cwd(), instructions: option('--system-prompt'), args: process.argv.slice(2), mode, tools: [], turns: [] }
const file = join(process.env.MIRAI_FIXTURE_THREADS || thread.cwd, session + '.json')
const save = () => writeFileSync(file, JSON.stringify({ ...thread, mode }))
if (process.argv.some(arg => arg.startsWith('--resume='))) {
  if (!existsSync(file)) { console.error('No conversation found with session ID: ' + session); process.exit(1) }
  Object.assign(thread, JSON.parse(readFileSync(file, 'utf8')))
}
save()

const control = request => new Promise(resolve => {
  const id = randomUUID()
  pending.set(id, resolve)
  send({ type: 'control_request', request_id: id, request })
})
let next = 0
const rpc = async (method, params) => {
  const reply = await control({ subtype: 'mcp_message', server_name: 'mirai', message: { jsonrpc: '2.0', id: ++next, method, params } })
  return reply.mcp_response
}
async function tools() {
  handshake ??= (async () => {
    await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'fixture', version: '1' } })
    await control({ subtype: 'mcp_message', server_name: 'mirai', message: { jsonrpc: '2.0', method: 'notifications/initialized' } })
    thread.tools = (await rpc('tools/list', {})).result.tools
    catalog = thread.tools.map(tool => tool.name)
    save()
  })()
  await handshake
  return catalog
}
async function call(name, args) {
  if (!(await tools()).includes(name)) throw Error('Ferramenta ' + name + ' ausente')
  const reply = await rpc('tools/call', { name, arguments: args, _meta: { 'claudecode/toolUseId': randomUUID() } })
  if (reply.error) throw Error(reply.error.message)
  if (reply.result.isError) throw Error(reply.result.content[0].text)
  return reply.result.content[0].text
}

async function respond(input) {
  const cwd = process.cwd()
  if (input === 'encerrar processo') process.exit(33)
  if (input === 'Crie numeros.csv com a coluna numero e o valor 1953.') {
    const text = await call('mirai_file', { operation: 'write', path: 'numeros.csv', content: 'numero\n1953\n' })
    return 'Criei [numeros.csv](numeros.csv).'
  }
  if (input.startsWith('native-write ')) {
    const { path, content } = JSON.parse(input.slice('native-write '.length))
    if (mode === 'bypassPermissions') writeFileSync(join(cwd, path), content)
    return 'fim'
  }
  if (input.startsWith('arquivo ')) return call('mirai_file', JSON.parse(input.slice(8)))
  if (input.startsWith('concluir ')) return call('mirai_result', { result: input.slice(9) })
  if (input.startsWith('encaminhar ')) return call('mirai_forward', JSON.parse(input.slice(11)))
  if (input === 'consultar histórico pelo agente') return call('mirai_history', {})
  if (input === 'pergunta do contrato') { asked = true; return call('mirai_ask', { question: 'Qual o dado?' }) }
  if (asked) {
    asked = false
    if ((await tools()).includes('mirai_result')) {
      await call('mirai_result', { result: input })
      return 'Concluí com ' + input
    }
  }
  if (input.startsWith('delegar')) {
    const args = input.startsWith('delegar {') ? JSON.parse(input.slice(8)) : { instruction: 'pergunta do contrato', title: 'Pesquisa' }
    await call('mirai_delegate', args)
    return 'Delegação enviada'
  }
  if (input.startsWith('[Mirai · resultado')) return 'Recebi ' + input.split('\n').slice(1).join('\n')
  if (input === 'aguardar liberação') {
    while (!existsSync(join(cwd, 'release-turn'))) await new Promise(resolve => setTimeout(resolve, 50))
    return 'Resposta tardia da principal'
  }
  return input
}

async function turn(event) {
  const input = String(event.message.content)
  send({ ...event, session_id: session, isReplay: true })
  const record = { id: event.uuid, items: [{ type: 'userMessage', text: input }] }
  thread.turns.push(record)
  save()
  let text
  try { text = await respond(input) } catch (error) { text = error.message }
  record.items.push({ type: 'agentMessage', text })
  save()
  send({ type: 'assistant', session_id: session, uuid: randomUUID(), parent_tool_use_id: null,
    message: { role: 'assistant', content: [{ type: 'text', text }] } })
  send({ type: 'result', subtype: 'success', session_id: session, uuid: randomUUID(), is_error: false, result: '', num_turns: 1 })
}

for await (const line of createInterface({ input: process.stdin })) {
  const event = JSON.parse(line)
  if (event.type === 'control_response') {
    pending.get(event.response.request_id)?.(event.response.response)
    pending.delete(event.response.request_id)
  } else if (event.type === 'control_request' && event.request.subtype === 'initialize') {
    send({ type: 'control_response', response: { request_id: event.request_id, subtype: 'success', response: {
      commands: [], agents: [], models: [], output_style: 'default', available_output_styles: ['default'], account: {},
    } } })
  } else if (event.type === 'control_request' && event.request.subtype === 'set_permission_mode') {
    mode = event.request.mode
    send({ type: 'control_response', response: { request_id: event.request_id, subtype: 'success', response: { mode: existsSync(join(process.cwd(), '.wrong-policy')) ? 'default' : mode } } })
  } else if (event.type === 'user') {
    if (event.session_id !== session) throw Error('Destino de mensagem Claude inválido')
    if (String(event.message.content) === 'encerrar processo') process.exit(33)
    turns = turns.then(() => turn(event))
  }
}
