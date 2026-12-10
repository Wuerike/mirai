import { expect, test } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { command, type Target } from '@mirai/contracts'
import { Chats } from '../../apps/service/src/sessions/delegate'
import { Store } from '../../apps/service/src/storage/database'
import { createWorkspace } from '../../apps/service/src/workspaces/create'
import { openGlobal } from '../../apps/service/src/globals/sessions'
import { createFromGlobal } from '../../apps/service/src/globals/createWorkspace'
import { claudeTransport } from '../fixtures/claudeTransport'

const environment = {environmentId:'teste'}
function setup() {
  const root = mkdtempSync(join(tmpdir(),'mirai-modos-'))
  const previous = process.env.MIRAI_WORKSPACE_ROOT
  process.env.MIRAI_WORKSPACE_ROOT = join(root,'atividades')
  const store = new Store(join(root,'db'),'teste'), sdk = claudeTransport()
  const connect = () => new Chats(store,resolve('tests/fixtures/codex.mjs'),sdk)
  let chats = connect()
  return {root,store,sdk,get chats(){return chats},restart(){chats.close(); chats=connect()},close(){
    chats.close(); store.close()
    if (previous===undefined) delete process.env.MIRAI_WORKSPACE_ROOT
    else process.env.MIRAI_WORKSPACE_ROOT=previous
    rmSync(root,{recursive:true,force:true})
  }}
}

test('WT1 criação direta e pela global conservam o modo após reset e reabertura', async()=>{
  const a=setup()
  try {
    const direct=await a.chats.open(command('chat.open',environment,{cwd:a.root,accessMode:'read-only'}))
    const global=await openGlobal(a.chats,command('global.open',environment,{accessMode:'full-access'}))
    const req=command('global.create',global.target,{title:'CSV',selection:[],accessMode:'workspace-write'})
    const created=await createFromGlobal(a.chats,req)
    expect((await createFromGlobal(a.chats,req)).target).toEqual(created.target)
    const next=(await a.chats.send(command('chat.send',created.target,{text:'/new'}))).target as Target
    a.restart()
    expect([direct.target,global.target,next].map(target=>a.chats.session(target).accessMode))
      .toEqual(['read-only','full-access','workspace-write'])
  } finally {a.close()}
})

test('WT1 migra principal legada para leitura e rejeita modo desconhecido antes de criar atividade',async()=>{
  const a=setup()
  try {
    const old=await a.chats.open(command('chat.open',environment,{cwd:a.root}))
    a.chats.close()
    a.store.sql.exec('ALTER TABLE chat_sessions DROP COLUMN accessMode')
    a.restart()
    expect(a.chats.session(old.target).accessMode).toBe('read-only')
    await expect(createWorkspace(a.chats,command('workspace.create',environment,{title:'Inválida',selection:[],accessMode:'outro'}))).rejects.toThrow(/modo/i)
    expect(a.store.sql.prepare('SELECT * FROM workspaces').all()).toHaveLength(0)
    const fresh=await createWorkspace(a.chats,command('workspace.create',environment,{title:'Nova',selection:[]}))
    expect(a.chats.session(fresh.target).accessMode).toBe('workspace-write')
  } finally {a.close()}
})

async function say(a:ReturnType<typeof setup>,target:Target,text:string) {
  const after=a.store.events(0).at(-1)!.sequence
  await a.chats.send(command('chat.send',target,{text}))
  await expect.poll(()=>a.store.events(after).some(event=>event.kind==='turn.completed' && event.target.sessionId===target.sessionId)).toBe(true)
  return a.store.events(after).findLast(event=>event.kind==='chat.message' && event.payload.role==='assistant' && event.target.sessionId===target.sessionId)?.payload.text
}

test('WT2 Codex restringe escrita à raiz e nega escrita em leitura',async()=>{
  const a=setup()
  try {
    for (const accessMode of ['workspace-write','read-only']) {
      const {path,target}=await createWorkspace(a.chats,command('workspace.create',environment,{title:accessMode,accessMode,selection:[]}))
      const file=join(path,'modos.csv')
      writeFileSync(file,'original')
      const write=(path:string)=>say(a,target,'arquivo '+JSON.stringify({operation:'write',path,content:'alterado'}))
      await write('modos.csv')
      expect(readFileSync(file,'utf8')).toBe(accessMode==='read-only'?'original':'alterado')
      expect(JSON.parse(String(await say(a,target,'arquivo '+JSON.stringify({operation:'read',path:'modos.csv'})))).content).toBe(readFileSync(file,'utf8'))
      await write('../fora.csv')
      expect(existsSync(join(path,'..','fora.csv'))).toBe(false)
    }
  } finally {a.close()}
})

test('WT2 Codex negocia YOLO no início e na retomada e rejeita resposta divergente',async()=>{
  const a=setup()
  try {
    const {target,path}=await createWorkspace(a.chats,command('workspace.create',environment,{title:'YOLO',accessMode:'full-access',selection:[]}))
    const original=a.chats.session(target).thread_id!
    for(const content of ['início','retomada']) {
      if(content==='retomada') a.restart()
      await say(a,target,'native-write '+JSON.stringify({path:'../externo.csv',content}))
      expect(readFileSync(join(path,'..','externo.csv'),'utf8')).toBe(content)
      expect(a.chats.session(target).thread_id).toBe(original)
    }
    a.restart()
    writeFileSync(join(path,'.wrong-policy'),'')
    await expect(a.chats.reconnect(target)).rejects.toThrow(/isolamento|modo/)
  } finally {a.close()}
})
