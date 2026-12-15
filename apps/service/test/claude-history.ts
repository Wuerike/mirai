import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import type { Data } from '@mirai/contracts'
import { forkClaudeHistory, getClaudeSession, listClaudeSessions } from '../src/providers/claudeHistory'

async function profile(t:TestContext){
  const root=await mkdtemp(join(tmpdir(),'mirai-claude-history-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const config=join(root,'profile'),cwd=join(root,'project a'),outside=join(root,'project-a')
  const folder=join(config,'projects',cwd.replace(/[^A-Za-z0-9]/g,'-'))
  for(const path of [folder,cwd,outside])await mkdir(path,{recursive:true})
  const write=async (id:string,rows:Data[])=>writeFile(join(folder,id+'.jsonl'),rows.map(r=>JSON.stringify(r)).join('\n')+'\n')
  return {config,cwd,outside,folder,write,env:{CLAUDE_CONFIG_DIR:config}}
}
function entry(cwd:string,sessionId:string,text:string){
  return {cwd,sessionId,type:'user',uuid:randomUUID(),parentUuid:null,isSidechain:false,message:{role:'user',content:text}}
}

test('PACK Claude lê o histórico e a identidade do projeto no perfil do cliente',async t=>{
  const {cwd,env,write}=await profile(t),id=randomUUID()
  const prompt=entry(cwd,id,'Pedido autorizado')
  const response={cwd,sessionId:id,type:'assistant',uuid:randomUUID(),parentUuid:prompt.uuid,
    message:{role:'assistant',id:'msg_fixture',content:[{type:'text',text:'Resposta autorizada'}]}}
  await write(id,[prompt,response,{type:'custom-title',sessionId:id,customTitle:'Título da conversa'}])
  const result=await getClaudeSession(cwd,id,env)
  assert.equal(result?.sessionId,id)
  assert.equal(result?.customTitle,'Título da conversa')
  assert.deepEqual(result?.messages.map(m=>[m.uuid,m.session_id,m.message]),[[prompt.uuid,id,prompt.message],[response.uuid,id,response.message]])
  assert.deepEqual((await listClaudeSessions(cwd,env)).map(info=>info.sessionId),[id])
})

test('Claude lê, lista e ramifica o histórico depois de mudar para subdiretórios da atividade',async t=>{
  const {cwd,env,write}=await profile(t),id=randomUUID()
  const first=entry(cwd,id,'Na raiz')
  const reply={cwd:join(cwd,'worktrees','projeto','apps'),sessionId:id,type:'assistant',uuid:randomUUID(),
    parentUuid:first.uuid,message:{role:'assistant',id:'msg_fixture',content:[{type:'text',text:'No worktree'}]}}
  const later={...entry(cwd,id,'De volta à raiz'),parentUuid:reply.uuid}
  const hidden={...entry(join(cwd,'..','outside'),id,'Sidechain'),isSidechain:true}
  await write(id,[first,reply,later,hidden])
  assert.deepEqual((await getClaudeSession(cwd,id,env))?.messages.map(message=>message.uuid),[first.uuid,reply.uuid,later.uuid])
  assert.deepEqual((await listClaudeSessions(cwd,env)).map(history=>history.sessionId),[id])
  const branch=await forkClaudeHistory(cwd,id,reply.uuid,env)
  assert.equal((await getClaudeSession(cwd,branch,env))?.messages.length,2)
})

test('PACK Claude recusa históricos alheios mesmo quando o nome da pasta coincide',async t=>{
  const {cwd,outside,write,folder,env}=await profile(t)
  const alien=randomUUID(),mismatch=randomUUID(),link=randomUUID()
  await write(alien,[entry(outside,alien,'Conteúdo alheio')])
  await write(mismatch,[entry(cwd,alien,'Identidade alheia')])
  if(process.platform!=='win32')await symlink(join(folder,alien+'.jsonl'),join(folder,link+'.jsonl'))
  const log=t.mock.method(console,'warn',()=>{})
  assert.equal(await getClaudeSession(cwd,alien,env),undefined)
  assert.deepEqual(log.mock.calls[0]?.arguments,['Claude history %s: %s',alien,'message is outside the project directory'])
  assert.equal(await getClaudeSession(cwd,mismatch,env),undefined)
  assert.equal(await getClaudeSession(cwd,link,env),undefined)
  assert.equal(await getClaudeSession(cwd,'../other-project',env),undefined)
  assert.deepEqual(await listClaudeSessions(cwd,env),[])
})

test('PACK Claude ramifica até a mensagem solicitada sem reescrever a conversa original',async t=>{
  const {cwd,env,write,folder}=await profile(t),id=randomUUID()
  const user=entry(cwd,id,'Pedido original')
  const reply={cwd,sessionId:id,type:'assistant',uuid:randomUUID(),parentUuid:user.uuid,
    message:{role:'assistant',id:'msg_fixture',content:[{type:'text',text:'Resposta autorizada'}]}}
  const later={...entry(cwd,id,'Turno excluído'),parentUuid:reply.uuid}
  const attachment={cwd,sessionId:id,type:'attachment',uuid:randomUUID(),parentUuid:user.uuid,
    attachment:{type:'date',date:'2026-12-14'}}
  await write(id,[user,attachment,{...reply,parentUuid:attachment.uuid},later,{type:'api-request-route',provider:'unrecorded',credential:'unrecorded',sessionId:id}])
  const original=await readFile(join(folder,id+'.jsonl'),'utf8')
  const branch=await forkClaudeHistory(cwd,id,reply.uuid,env)
  assert.notEqual(branch,id)
  const history=await getClaudeSession(cwd,branch,env)
  assert.deepEqual(history?.messages.map(m=>m.message),[user.message,reply.message])
  assert.ok(history?.messages.every(m=>m.session_id===branch&&m.uuid!==user.uuid&&m.uuid!==reply.uuid))
  assert.equal(await readFile(join(folder,id+'.jsonl'),'utf8'),original)
})

test('PACK Claude recusa ramificação com contexto nativo incompatível',async t=>{
  const {cwd,env,write,folder}=await profile(t),id=randomUUID()
  const user=entry(cwd,id,'Pedido original')
  const reply={cwd,sessionId:id,type:'assistant',uuid:randomUUID(),parentUuid:user.uuid,
    message:{role:'assistant',id:'msg_fixture',content:[{type:'text',text:'Resposta autorizada'}]}}
  await write(id,[user,reply,{sessionId:id,type:'session-owner',restricted:true}])
  await assert.rejects(forkClaudeHistory(cwd,id,reply.uuid,env),/ramifica/)
  assert.deepEqual(await readdir(folder),[id+'.jsonl'])
})
