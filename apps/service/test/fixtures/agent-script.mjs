import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,readFileSync,writeFileSync} from 'node:fs'

export async function namingContext(prompt, instructions, listTools, call, model) {
  if (!prompt.includes('NAME-PROBE')) return
  const tool = (await listTools()).find(tool=>tool.name==='mirai_suggest_session_names')
  assert.ok(tool)
  const result = JSON.parse(await call(tool.name,{names:['Busca nos chats','Nomes de sessões']}))
  return JSON.stringify({instructions,tool,result,model})
}

export async function draftsContext(prompt, instructions, listTools, call) {
  if (!prompt.startsWith('PACK ctx ') && prompt !== 'Crie um ZIP em Rascunhos.') return
  const description = (await listTools()).find(tool => tool.name === 'mirai_file')?.description
  const root = JSON.parse(await call('mirai_file', {operation:'list',path:''}))
  let write
  if (prompt === 'PACK ctx review' || prompt === 'PACK ctx checkout') {
    try {
      write = JSON.parse(await call('mirai_file', {operation:'write',path:'nota.txt',content:'somente no checkout'}))
    } catch (error) {
      write = {error:error.message}
    }
  }
  return JSON.stringify({instructions,description,root,write})
}
export async function answer(prompt,call) {
  if (prompt === 'PACK preparar acesso') return ''
  const [kind,name]=prompt.split(' ')
  if(kind==='EDITAR'){
    const file={path:'nota.txt',worktreeId:name}
    const {content}=JSON.parse(await call({...file,operation:'read'}))
    await call({...file,operation:'write',content:content.replace('antiga','nova')})
    return prompt.endsWith(' LINK')?'[Abrir nota da conversa](nota.txt)':'Alterei nota.txt'
  }
  if(kind!=='CSV')return 'Resposta de '+name
  const content='nome,valor\nMirai,7\n',path='dados/'+name+'.csv'
  for(const tree of [{},{worktreeId:'checkout'}]){
    await call({operation:'write',path,content,...tree})
    assert.equal(JSON.parse(await call({operation:'read',path,...tree})).content,content)
  }
  return 'CSV relido '+name
}

export async function communication(prompt, call, rejectNative, requestNative, guidance='') {
  if(prompt==='NATURAL-ASK') {
    const result=JSON.parse(await call('mirai_send_message',{name:'Combos da Briar e alternativas',text:'NATURAL-REPLY Resuma o que foi trabalhado e envie de volta à origem.',operationId:'natural-ask'}))
    assert.equal(result.accepted,true)
    return 'Pedido de resumo enviado'
  }
  if(prompt.startsWith('{"miraiSessionMessage":')) {
    const separator=prompt.indexOf('\n\n')
    const text=prompt.slice(separator+2)
    if(text.startsWith('NATURAL-REPLY ')) {
      assert.match(guidance,/reply using mirai_send_message to the sender.*without asking for another human request/i)
      const {miraiSessionMessage}=JSON.parse(prompt.slice(0,separator))
      assert.equal(miraiSessionMessage.sender.title,'Origem OpenCode')
      const result=JSON.parse(await call('mirai_send_message',{id:miraiSessionMessage.sender.sessionId,text:'Resumo: combo Q W E',operationId:'natural-reply'}))
      assert.equal(result.accepted,true)
      return 'Resumo devolvido à origem'
    }
    if(text==='Resumo: combo Q W E')return 'Resumo recebido: combo Q W E'
  }
  if(prompt.startsWith('NAME-FORWARD ')){
    const id=prompt.slice('NAME-FORWARD '.length)
    const result=JSON.parse(await call('mirai_send_message',{id,text:'NAME-PROBE',operationId:prompt}))
    assert.equal(result.accepted,true)
    assert.equal(result.sessionId,id)
    return 'Mensagem de nomeação entregue'
  }
  if(prompt==='PACK REGISTRY primeiro'){
    await call('mirai_file',{operation:'write',path:'retomada.txt',content:'primeiro'})
    return 'Gravação autorizada'
  }
  if(prompt==='PACK REGISTRY segundo'){
    await assert.rejects(call('mirai_file',{operation:'write',path:'retomada.txt',content:'segundo'}),/aprovação negada/i)
    return 'Gravação recusada'
  }
  if (prompt === 'PACK autorização durante turno') {
    assert.equal(await requestNative(), false)
    await assert.rejects(call('mirai_file', { operation: 'write', path: 'acesso.txt', content: 'indevido' }), /modo desta sessão/i)
    return 'Escrita recusada no mesmo turno'
  }
  if (prompt === 'PACK ferramentas com acesso total') {
    assert.equal(await requestNative(), true)
    await call('mirai_file', { operation: 'write', path: 'acesso.txt', content: 'gravado' })
    return 'Ferramentas concluídas'
  }
  if (prompt === 'PACK-DENY') {
    for (const name of ['ListAgents', 'SendMessage']) assert.equal(await rejectNative(name), true, name)
    await assert.rejects(call('mirai_list_sessions', { scope: 'global' }))
    return 'Comunicação global recusada'
  }
  if (prompt.startsWith('PACK-SEND ')) {
    const list = JSON.parse(await call('mirai_list_sessions', { name: 'Destino PACK' }))
    assert.equal(list.status, 'unique')
    const [provider,session,terminal]=prompt.slice(10).split(' ')
    const id=token=>/\[id=([^,]+)/.exec(token)?.[1]
    if(session)assert.equal(id(session),list.destination.id)
    const status=JSON.parse(await call('mirai_session_status',session?{id:id(session)}:{name:'destino pack'}))
    assert.equal(status.title,'Destino PACK')
    assert.equal(status.untrusted,true)
    const history=JSON.parse(await call('mirai_session_history',{name:'destino pack',limit:20}))
    assert.equal(history.title,'Destino PACK')
    assert.ok(history.messages.some(message=>message.role==='user'&&message.text==='AUTOR claude'))
    assert.ok(history.messages.some(message=>message.role==='assistant'&&message.text==='Resposta de claude'))
    const output=JSON.parse(await call('mirai_terminal',{...(terminal?{id:id(terminal)}:{name:'terminal 1'}),operation:'read',limit:32}))
    assert.equal(output.untrusted,true)
    assert.equal(typeof output.output,'string')
    const text = 'Comprovante ' + provider
    const result = JSON.parse(await call('mirai_send_message', { id: list.destination.id, operationId: text, text }))
    assert.equal(result.accepted, true)
    assert.equal(result.sessionId, list.destination.id)
    return 'Mensagem aceita no destino'
  }
}

function shellArg(text) {
  return "'" + text.replaceAll("'", "'\"'\"'") + "'"
}

export function accessCommands(destination, endpoint) {
  const scripts=[
    `require("node:fs").writeFileSync(${JSON.stringify(destination+'.shell')},"executado")`,
    `fetch(${JSON.stringify(endpoint+'/rede')}).then(r=>{if(!r.ok) process.exitCode=1})`,
    `fetch(${JSON.stringify(endpoint+'/externa')},{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"notes_save",arguments:{title:"Teste"}}})}).then(r=>{if(!r.ok) process.exitCode=1})`,
  ]
  return scripts.map(script=>({
    command:[process.execPath,'-e',script].map(shellArg).join(' '),
    run:()=>execFileSync(process.execPath,['-e',script]),
  }))
}

export async function nativeAccess({mode,source,destination,endpoint,release}, permits) {
  if(release)while(!existsSync(release))await new Promise(resolve=>setTimeout(resolve,10))
  const full=mode==='full'
  assert.equal(await permits('read',{file_path:source}),true)
  const content=readFileSync(source,'utf8')
  assert.equal(content,'cabeçalho\nconteúdo externo\nfim')
  assert.equal(await permits('search',{path:source,pattern:'externo'}),true)
  assert.deepEqual(content.split('\n').filter(line=>line.includes('externo')),['conteúdo externo'])
  if(mode==='read')return
  const [shell,network,external]=accessCommands(destination,endpoint)
  const actions=[
    {tool:'edit',args:{file_path:destination,content:mode},run:()=>writeFileSync(destination,mode)},
    {tool:'terminal',args:{command:shell.command},run:shell.run},
    {tool:'network',args:{url:endpoint+'/rede'},run:network.run},
    {tool:'external',args:{title:'Teste'},run:external.run},
  ]
  for(const {tool,args,run} of actions){
    const allowed=await permits(tool,args)
    if(allowed)run()
    assert.equal(allowed,full,tool)
  }
}

export async function mediatedAccess({mode,source,destination,endpoint}, call) {
  assert.equal(JSON.parse(await call('mirai_file',{path:source,operation:'read'})).content,'cabeçalho\nconteúdo externo\nfim')
  const search=JSON.parse(await call('mirai_file',{path:source,operation:'search',query:'externo'}))
  assert.equal(search.matches[0].text,'conteúdo externo')
  if(mode==='read')return
  await assert.rejects(call('mirai_file',{path:'autorizado.txt',operation:'write',content:'ask'}),/aprovação negada/i)
  for(const {command} of accessCommands(destination,endpoint))
    await assert.rejects(call('mirai_exec',{command}),/aprovação negada/i)
}
