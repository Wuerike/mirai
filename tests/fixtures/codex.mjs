#!/usr/bin/env node
import { createInterface } from 'node:readline'
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

const write = message => process.stdout.write(JSON.stringify(message) + '\n')
const note = (method, params) => write({ method, params })
let initialized = false
let thread
let file
let hiddenTurn
let replyTo
for await (const line of createInterface({ input: process.stdin })) {
  const { method, id, params, result } = JSON.parse(line)
  const reply = value => write({ id, result: value })
  if (result && replyTo) { const callback = replyTo; replyTo = undefined; callback(result); continue }
  if (method === 'initialize' && params.capabilities.experimentalApi && params.clientInfo.version) {
    reply({ userAgent: 'codex/1.0.0', platformOs: 'linux' }); continue
  }
  if (method === 'initialized') { initialized = true; continue }
  if (!initialized) process.exit(2)
  if (method === 'config/read') { reply({config:{mcp_servers:{external:{enabled:true}}}});continue }
  if (method === 'mcpServerStatus/list') {
    reply({data:[{tools:thread.policy?.config?.mcp_servers?.external?.enabled===false ? {} : {write:{}}}],nextCursor:null});continue
  }
  if (method === 'thread/start' || method === 'thread/resume') {
    const key = params.threadId ?? randomUUID()
    file = join(process.env.MIRAI_FIXTURE_THREADS || params.cwd, key + '.json')
    if (method === 'thread/resume' && !existsSync(file)) {
      write({id,error:{code:-32600,message:'no rollout found for thread id '+key}}); continue
    }
    thread = method === 'thread/resume' ? JSON.parse(readFileSync(file, 'utf8')) :
      { id: key, cwd: params.cwd, tools: params.dynamicTools ?? [], turns: [] }
    thread.developerInstructions=params.developerInstructions
    thread.policy={sandbox:params.sandbox,approvalPolicy:params.approvalPolicy,config:params.config,environments:params.environments}
    writeFileSync(file, JSON.stringify(thread)); reply({ thread, approvalPolicy:params.approvalPolicy,sandbox:{type:params.sandbox==='danger-full-access' && !existsSync(join(params.cwd,'.wrong-policy')) ? 'dangerFullAccess' : 'readOnly',networkAccess:false} }); continue
  }
  if (params.threadId !== thread.id) process.exit(3)
  if (method === 'thread/compact/start') {
    reply({}); note('item/completed',{ threadId:thread.id, turnId:randomUUID(), item:{type:'contextCompaction',id:randomUUID()} }); continue
  }
  if (method==='thread/read' && thread.turns.length===0) {
    write({id,error:{code:-32600,message:'thread '+thread.id+' is not materialized yet; includeTurns is unavailable before first user message'}});continue
  }
  if (method === 'thread/read') { reply({ thread: {...thread, turns: thread.turns.filter(t => t.id !== hiddenTurn)} }); continue }
  if (method !== 'turn/start') process.exit(4)
  const input = params.input[0].text
  if (input === 'encerrar processo') process.exit(33)
  if (input.startsWith('[Mirai · resultado') && existsSync(join(thread.cwd,'lose-confirmation'))) {
    unlinkSync(join(thread.cwd,'lose-confirmation'))
    write({ id, error: { code: -32000, message: 'Confirmação perdida' } }); continue
  }
  const turn = { id: randomUUID(), status: 'inProgress', items: [{ type: 'userMessage', id: params.clientUserMessageId, content: params.input }] }
  const dest = { threadId: thread.id, turnId: turn.id }
  thread.turns.push(turn); writeFileSync(file, JSON.stringify(thread))
  const delayed = input.startsWith('[Mirai · resultado') && existsSync(join(thread.cwd,'late-history'))
  if (delayed) { hiddenTurn = turn.id; write({id,error:{code:-32000,message:'Confirmação perdida'}}) }
  else reply({ turn })
  note('turn/started', { threadId: thread.id, turn })
  const finish = text => {
    hiddenTurn = undefined
    const item = { type: 'agentMessage', id: randomUUID(), text }
    turn.items.push(item); turn.status = 'completed'; writeFileSync(file, JSON.stringify(thread))
    note('item/completed', { ...dest, item }); note('turn/completed', { threadId: thread.id, turn })
  }
  if (input==='Crie numeros.csv com a coluna numero e o valor 1953.') {
    write({id:'csv',method:'item/tool/call',params:{...dest,callId:randomUUID(),tool:'mirai_file',
      arguments:{operation:'write',path:'numeros.csv',content:'numero\n1953\n'}}})
    replyTo=response=>finish(response.success ? 'Criei [numeros.csv](numeros.csv).' : response.contentItems[0].text)
  } else if (input.startsWith('native-write ')) {
    const {path,content}=JSON.parse(input.slice('native-write '.length))
    if (thread.policy.sandbox==='danger-full-access') writeFileSync(join(thread.cwd,path),content)
    finish('fim')
  } else if (input.startsWith('arquivo ') || input.startsWith('concluir ')) {
    const file=input.startsWith('arquivo ')
    const tool=file ? 'mirai_file' : 'mirai_result'
    const args=file ? JSON.parse(input.slice(8)) : {result:input.slice(9)}
    write({id:'task',method:'item/tool/call',params:{...dest,callId:randomUUID(),tool,arguments:args}})
    replyTo=result=>finish(result.contentItems[0].text)
  } else if (input.startsWith('encaminhar ')) {
    const tool=thread.tools.find(t=>t.name==='mirai_forward')
    write({id:'forward',method:'item/tool/call',params:{...dest,callId:randomUUID(),tool:tool?.name,arguments:JSON.parse(input.slice(11))}})
    replyTo=result=>finish(result.contentItems[0].text)
  } else if (input==='consultar catálogo de atividades') {
    const tool=thread.tools.find(t=>t.name==='mirai_catalog')
    if(!tool) throw Error('Ferramenta mirai_catalog ausente')
    write({id:'catalog',method:'item/tool/call',params:{...dest,callId:randomUUID(),tool:tool.name,arguments:{}}})
    replyTo=result=>finish(result.contentItems[0].text)
  } else if (input.startsWith('criar atividade ')) {
    const tool = thread.tools.find(t=>t.name==='mirai_create_workspace')
    write({id:'create',method:'item/tool/call',params:{...dest,callId:randomUUID(),tool:tool?.name,arguments:JSON.parse(input.slice(16))}})
    replyTo = result => finish(result.contentItems[0].text)
  } else if (input.startsWith('Consultar transporte ')) {
    finish('Codex RPC · '+thread.id+' · '+input)
  } else if (input === 'identificar ambiente de execução') {
    finish(JSON.stringify({cwd:process.cwd(),platform:process.platform,distribution:process.env.WSL_DISTRO_NAME}))
  } else if (input === 'consultar histórico pelo agente') {
    if (!thread.tools.some(t=>t.name==='mirai_history')) throw Error('Ferramenta de histórico ausente')
    write({id:'history',method:'item/tool/call',params:{...dest,callId:randomUUID(),tool:'mirai_history',arguments:{}}})
    replyTo = response => finish(response.contentItems[0].text)
  } else if (input === 'pergunta do contrato') {
    write({ id: 'question', method: 'item/tool/requestUserInput', params: { ...dest, questions: [{ id: 'token', question: 'Qual o dado?' }] } })
    replyTo = result => {
      const answer = result.answers.token.answers[0]
      if (!thread.tools.some(t => t.name === 'mirai_result')) { finish(answer); return }
      write({ id: 'result', method: 'item/tool/call', params: { ...dest, callId: randomUUID(), tool: 'mirai_result', arguments: { result: answer } } })
      replyTo = response => finish(response.success ? 'Concluí com ' + answer : response.contentItems[0].text)
    }
  } else if (input.startsWith('delegar')) {
    const tool = thread.tools.find(t => t.name === 'mirai_delegate')
    if (!tool) throw Error('Ferramenta mirai_delegate ausente')
    const args = input.startsWith('delegar {') ? JSON.parse(input.slice(8)) : { instruction: 'pergunta do contrato', title: 'Pesquisa' }
    if (input === 'delegar alheio') args.workspaceId = 'alheio'
    write({ id: 'delegate', method: 'item/tool/call', params: { ...dest, callId: randomUUID(), tool: tool.name, arguments: args } })
    replyTo = result => finish(result.success ? 'Delegação enviada' : result.contentItems[0].text)
  } else if (delayed) setTimeout(() => finish('Recebi ' + input.split('\n')[1]),250)
  else if (input.startsWith('[Mirai · resultado')) finish('Recebi ' + input.split('\n').slice(1).join('\n'))
  else if (input === 'aguardar liberação') {
    const wait = setInterval(() => { if (existsSync(join(thread.cwd,'release-turn'))) { clearInterval(wait); finish('Resposta tardia da principal') } }, 50)
  } else finish(input)
}
