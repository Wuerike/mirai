import { expect, test } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { command, type Target } from '@mirai/contracts'
import { Chats } from '../../apps/service/src/sessions/delegate'
import { Store } from '../../apps/service/src/storage/database'
import { createWorkspace } from '../../apps/service/src/workspaces/create'
import { startAssignment } from '../../apps/service/src/delegations/assign'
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

test('WT3 AGENT-01.06 contrato da principal Claude cria relê e modifica CSV sem projetos', async () => {
  const a = setup()
  try {
    const {path, target} = await createWorkspace(a.chats, command('workspace.create', environment, {
      title: 'CSV', provider: 'claude', accessMode: 'workspace-write', selection: [],
    }))
    const filename = 'numeros.csv'
    const csv = 'numero\n1953\n'
    const updated = csv + '2026\n'
    const write = (content:string) => say(a, target, 'arquivo ' + JSON.stringify({operation:'write', path:filename, content}))
    const read = () => say(a, target, 'arquivo ' + JSON.stringify({operation:'read', path:filename}))
    await write(csv)
    expect(JSON.parse(String(await read())).content).toBe(csv)
    expect(readFileSync(join(path, filename), 'utf8')).toBe(csv)
    await write(updated)
    expect(JSON.parse(String(await read())).content).toBe(updated)
    expect(readFileSync(join(path, filename), 'utf8')).toBe(updated)
  } finally { a.close() }
})

test('WT3 AGENT-01.07 ambos os provedores preservam arquivo em leitura',async()=>{
  const a=setup()
  try {
    for(const provider of ['codex','claude']) {
      const {path,target}=await createWorkspace(a.chats,command('workspace.create',environment,{title:provider,provider,accessMode:'read-only',selection:[]}))
      const file=join(path,'numeros.csv')
      writeFileSync(file,'numero\n1953\n')
      expect(await say(a,target,'arquivo '+JSON.stringify({operation:'write',path:'numeros.csv',content:'mudança'}))).toMatch(/Somente leitura/)
      expect(readFileSync(file,'utf8')).toBe('numero\n1953\n')
      if (provider==='claude') expect(a.sdk.options.at(-1)).toMatchObject({tools:['Read','Glob','Grep'],permissionMode:'dontAsk',strictMcpConfig:true})
      else expect(JSON.parse(readFileSync(join(path,a.chats.session(target).thread_id+'.json'),'utf8')).policy).toMatchObject({
        sandbox:'read-only',config:{mcp_servers:{external:{enabled:false}},features:{shell_tool:false}}})
    }
  } finally {a.close()}
})

test('WT3 AGENT-01.08 os dois provedores reaplicam modo na retomada',async()=>{
  const a=setup()
  try {
    for(const provider of ['claude','codex']) for (const accessMode of ['workspace-write','read-only','full-access']) {
      const {path,target}=await createWorkspace(a.chats,command('workspace.create',environment,{title:provider+accessMode,provider,accessMode,selection:[]}))
      const thread=a.chats.session(target).thread_id!
      await say(a,target,'Primeiro turno')
      a.restart()
      await a.chats.reconnect(target)
      expect(a.chats.session(target).thread_id).toBe(thread)
      const limited=accessMode!=='full-access'
      if(provider==='claude') expect(a.sdk.options.at(-1)).toMatchObject({resume:thread,
        permissionMode:limited?'dontAsk':'bypassPermissions',tools:limited?['Read','Glob','Grep']:{type:'preset',preset:'claude_code'}})
      else expect(JSON.parse(readFileSync(join(path,thread+'.json'),'utf8')).policy.sandbox).toBe(limited?'read-only':'danger-full-access')
      const csv='numero\n1953\n', file=join(path,'numeros.csv')
      await say(a,target,'arquivo '+JSON.stringify({operation:'write',path:'numeros.csv',content:csv}))
      if(accessMode==='read-only') expect(existsSync(file)).toBe(false)
      else {
        expect(readFileSync(file,'utf8')).toBe(csv)
        expect(JSON.parse(String(await say(a,target,'arquivo '+JSON.stringify({operation:'read',path:'numeros.csv'})))).content).toBe(csv)
      }
      if(accessMode==='workspace-write') {
        await say(a,target,'arquivo '+JSON.stringify({operation:'write',path:'../externo.csv',content:'fora'}))
        expect(existsSync(join(path,'..','externo.csv'))).toBe(false)
      }
    }
  } finally {a.close()}
},30000)

test('WT4 Claude renegocia ferramentas na mesma delegada após a autorização',async()=>{
  const a=setup()
  try {
    const {target}=await createWorkspace(a.chats,command('workspace.create',environment,{title:'Reserva',selection:[]}))
    const start=async(title:string,intent:string)=>(await startAssignment(a.chats,command('assignment.start',target,
      {title,intent,provider:'claude',instruction:'Examinar arquivo',accessMode:'full-access'}))).target
    await start('Editora','edit')
    expect(a.sdk.options.at(-1)?.permissionMode).toBe('bypassPermissions')
    const child=await start('Revisora','read'), thread=a.chats.session(child).thread_id
    expect(a.sdk.options.at(-1)).toMatchObject({permissionMode:'dontAsk',tools:[]})
    await a.chats.access(command('assignment.promote',child))
    const edit='arquivo '+JSON.stringify({operation:'write',path:'nota',content:'autorizada'})
    expect(await say(a,child,edit)).toMatch(/Somente leitura/)
    const token=a.store.events(0).findLast(e=>e.kind==='assignment.conflict')!.payload.token
    await a.chats.access(command('assignment.decide',child,{decision:'allow',token}))
    await say(a,child,edit)
    expect(a.sdk.options.at(-1)).toMatchObject({permissionMode:'bypassPermissions',resume:thread})
    expect(readFileSync(join(a.chats.session(child).cwd,'nota'),'utf8')).toBe('autorizada')
  } finally {a.close()}
})

test('WT2 a principal informa ao Codex a autorização de mirai_file no início e na retomada',async()=>{
  const a=setup()
  try {
    for (const accessMode of ['workspace-write','read-only']) {
      const {target,path}=await createWorkspace(a.chats,command('workspace.create',environment,{title:'Arquivo',accessMode,selection:[]}))
      const id=a.chats.session(target).thread_id
      for(const resume of [false,true]) {
        if(resume) {a.restart(); await a.chats.reconnect(target)}
        const thread=JSON.parse(readFileSync(join(path,id+'.json'),'utf8'))
        const instructions=thread.developerInstructions
        expect(thread.tools.map((tool:{name:string})=>tool.name)).toContain('mirai_file')
        if(accessMode==='workspace-write') {
          expect(instructions).toMatch(/enabled editing/i)
          expect(instructions).toMatch(/mirai_file.*write/i)
        } else {
          expect(instructions).toMatch(/read[ -]only/i)
          expect(instructions).not.toMatch(/enabled editing/i)
        }
      }
    }
  } finally {a.close()}
})
