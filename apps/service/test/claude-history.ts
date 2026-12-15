import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import type { Data } from '@mirai/contracts'
import { getClaudeSession, listClaudeSessions } from '../src/providers/claudeHistory'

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

test('PACK Claude recusa históricos alheios mesmo quando o nome da pasta coincide',async t=>{
  const {cwd,outside,write,folder,env}=await profile(t)
  const alien=randomUUID(),mismatch=randomUUID(),link=randomUUID()
  await write(alien,[entry(outside,alien,'Conteúdo alheio')])
  await write(mismatch,[entry(cwd,alien,'Identidade alheia')])
  if(process.platform!=='win32')await symlink(join(folder,alien+'.jsonl'),join(folder,link+'.jsonl'))
  assert.equal(await getClaudeSession(cwd,alien,env),undefined)
  assert.equal(await getClaudeSession(cwd,mismatch,env),undefined)
  assert.equal(await getClaudeSession(cwd,link,env),undefined)
  assert.equal(await getClaudeSession(cwd,'../other-project',env),undefined)
  assert.deepEqual(await listClaudeSessions(cwd,env),[])
})
