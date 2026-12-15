import assert from 'node:assert/strict'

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

export async function communication(prompt, call, rejectNative, requestNative) {
  if(prompt==='PACK REGISTRY primeiro'){
    await call('mirai_file',{operation:'write',path:'retomada.txt',content:'primeiro'})
    return 'Gravação autorizada'
  }
  if(prompt==='PACK REGISTRY segundo'){
    await assert.rejects(call('mirai_file',{operation:'write',path:'retomada.txt',content:'segundo'}),/modo desta sessão/i)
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
  if (prompt === 'Altere o acesso de Revisora para somente leitura.') {
    const result = JSON.parse(await call('mirai_set_access', { name: 'Revisora', accessMode: 'read-only' }))
    assert.equal(result.accessMode, 'read-only')
    return 'Acesso alterado na delegada'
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
    assert.equal(id(session),list.destination.id)
    const status=JSON.parse(await call('mirai_session_status',{id:id(session)}))
    assert.equal(status.title,'Destino PACK')
    assert.equal(status.untrusted,true)
    const output=JSON.parse(await call('mirai_terminal',{id:id(terminal),operation:'read',limit:32}))
    assert.equal(output.untrusted,true)
    assert.equal(typeof output.output,'string')
    const text = 'Comprovante ' + provider
    const result = JSON.parse(await call('mirai_send_message', { id: list.destination.id, operationId: text, text }))
    assert.equal(result.accepted, true)
    assert.equal(result.sessionId, list.destination.id)
    return 'Mensagem aceita no destino'
  }
}
