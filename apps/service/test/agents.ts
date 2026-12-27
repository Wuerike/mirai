import './local-agent-registry'
import './acpx-runtime'
import './copilot-acp'
import './claude-history'
import './claude-cli'
import assert from 'node:assert/strict'
import test from 'node:test'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {delimiter,join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {ApplicationError,command,type Target} from '@mirai/contracts'
import {Store} from '../src/storage/database'
import {chatsFor,dispatch} from '../src/commands'
import {closeTerminals} from '../src/environment/terminal'
import {probeAgentProgram,resolveAgentProgram,startAgentProgram} from '../src/providers/program'
import {OpenCodeAcpx} from '../src/providers/opencode'
import {providerRegistry} from '../src/providers/registry'
import {prepareMessage} from '../src/sessions/commandRoute'
import {Codex,CodexAcpx} from '../src/providers/codex'
import {ClaudeAcpx} from '../src/providers/claudeAcpx'
import { acpxProgram,wslAcpPath } from '../src/providers/acpxProgram'
import { acpxAdapter } from '../src/providers/acpxAdapter'
import { AcpxConversation } from '../src/providers/acpx'
import {LineRpc,type AgentLaunch} from '../src/providers/rpc'
import {type Permissions,type ProviderEvent} from '../src/providers/provider'
import {controlledAgents,OpenCode} from './fixtures/agents'

test('T4 encerramentos paralelos do Codex aguardam a mesma saída',async t=>{
  const cwd=mkdtempSync(join(tmpdir(),'mirai-codex-exit-'))
  const trace=join(cwd,'trace.jsonl')
  const child=spawn(process.execPath,[resolve('apps/service/test/fixtures/agent-cli.mjs'),'codex','fixture','effort',trace],{cwd,stdio:'pipe'})
  const app=new Codex(cwd,()=>{}, {mode:'ask-for-approval',mediated:true,ask:async()=>({decision:'deny'})},
    (path:string)=>({cwd:path,child}))
  t.after(async()=>{await app.close();await rm(cwd,{recursive:true,force:true,maxRetries:8,retryDelay:100})})
  await app.open()
  const first=app.close()
  await app.close()
  assert.ok(child.exitCode!==null || child.signalCode!==null)
  await first
})

test('T4 fechar a saída do protocolo não confirma o encerramento', {timeout:10000}, async t=>{
  const script='process.stdin.resume(); process.stdin.on("end",()=>setTimeout(()=>process.exit(0),300))'
  const child=spawn(process.execPath,['-e',script],{stdio:'pipe'})
  t.after(()=>{if(child.exitCode===null && child.signalCode===null)child.kill()})
  const channels=Promise.all([once(child.stdout,'close'),once(child.stderr,'close')])
  const rpc=new LineRpc(child,'Fixture',async()=>{},()=>{})
  child.stdout.destroy()
  child.stderr.destroy()
  await channels
  assert.equal(child.exitCode,null)
  const kill=t.mock.method(child,'kill',()=>true)
  try {
    const result=await Promise.race([
      rpc.closeAndWait().then(()=>'exited'),
      new Promise(resolve=>setTimeout(()=>resolve('waiting'),30)),
    ])
    assert.equal(result,'waiting')
    assert.equal(child.exitCode,null)
    await rpc.closeAndWait()
    assert.equal(child.exitCode,0)
  } finally { kill.mock.restore() }
})

function codexEffort(t: import('node:test').TestContext, behavior='effort') {
  const cwd = mkdtempSync(join(tmpdir(), 'mirai-codex-effort-'))
  const trace = join(cwd, 'trace.jsonl')
  const events:ProviderEvent[]=[]
  const app = new Codex(cwd, event=>events.push(event), {mode:'ask-for-approval',mediated:true,
    ask:async()=>({decision:'deny'})}, (path:string)=>({cwd:path,child:spawn(process.execPath,
      [resolve('apps/service/test/fixtures/agent-cli.mjs'),'codex','fixture',behavior,trace],{cwd:path,stdio:'pipe'})}))
  t.after(async()=>{app.close();await rm(cwd,{recursive:true,force:true,maxRetries:8,retryDelay:100})})
  return {app,events,calls:()=>readFileSync(trace,'utf8').trim().split('\n').map(line=>JSON.parse(line))}
}

test('Codex ACP consulta modelos e esforços sem abrir thread e usa o ID da opção ACP',async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'mirai-codex-catalog-'))
  const trace=join(cwd,'catalog.jsonl')
  const app=new CodexAcpx(cwd,()=>{},{mode:'ask-for-approval',mediated:true,ask:async()=>({decision:'deny'})},async()=>({
    binary:process.execPath,command:process.execPath,cwd,processCwd:cwd,fromWindows:false,env:process.env,
    prefix:[resolve('apps/service/test/fixtures/agent-cli.mjs'),'codex','fixture','effort',trace],
  }))
  const probe=app.createCatalogProbe()
  t.after(async()=>{await probe.close();await rm(cwd,{recursive:true,force:true,maxRetries:8,retryDelay:100})})
  assert.deepEqual(await app.readModelCatalog(AbortSignal.timeout(5000)),[
    {value:'model-alpha',displayName:'Alpha',description:'',efforts:['low','high'],defaultEffort:'low'},
    {value:'model-beta',displayName:'Beta',description:'',efforts:['medium'],defaultEffort:'medium'},
  ])
  const methods=readFileSync(trace,'utf8').trim().split('\n').map(line=>JSON.parse(line).method)
  assert.ok(methods.includes('model/list'))
  assert.ok(!methods.some(method=>method?.startsWith('thread/')))
  await probe.open(undefined,[],undefined,{summary:true,catalogProbe:true})
  assert.deepEqual(probe.openedModel,{model:'model-beta',effort:'medium'})
  assert.equal((await probe.models())[1]?.value,probe.openedModel?.model)
  const start=readFileSync(trace,'utf8').trim().split('\n').map(line=>JSON.parse(line)).find(call=>call.method==='thread/start')
  assert.equal(start.params.ephemeral,true)
  assert.equal(start.params.sandbox,'read-only')
})

test('PKT03 Codex anuncia níveis e padrão diferentes por modelo', async t=>{
  const {app}=codexEffort(t)
  await app.open()
  assert.deepEqual(app.openedModel,{model:'beta',effort:'medium'})
  assert.deepEqual(await app.models(),[
    {value:'alpha',displayName:'Alpha',description:'',efforts:['low','high'],defaultEffort:'low'},
    {value:'beta',displayName:'Beta',description:'',efforts:['medium'],defaultEffort:'medium'},
  ])
})

test('PKT03 Codex envia effort com o modelo no primeiro turno retomado', async t=>{
  const {app,calls}=codexEffort(t)
  const thread=await app.open('destino',[],undefined,{model:'alpha',effort:'high'})
  await app.send(thread,{text:'Continue a conversa.'})
  const turn=calls().find(({method})=>method==='turn/start')
  assert.equal(turn.params.threadId,'destino')
  assert.equal(turn.params.model,'alpha')
  assert.equal(turn.params.effort,'high')
  assert.deepEqual(turn.params.sandboxPolicy,{type:'readOnly',networkAccess:false})
})

test('PKT12 Codex distingue início de turno do desfecho confirmado',async t=>{
  const {app,events}=codexEffort(t,'handoff-codex')
  const thread=await app.open()
  const turn=await app.send(thread,{text:'contexto'})
  assert.equal(events.some(event=>event.kind==='completed'),false)
  await t.waitFor(()=>assert.ok(events.some(event=>event.kind==='completed'&&event.turnId===turn&&event.status==='completed')))
})

test('PKT12 Codex transmite as rejeições estruturadas de contexto e cota',async t=>{
  const {app,events}=codexEffort(t,'handoff-codex')
  const thread=await app.open()
  const turn=await app.send(thread,{text:'rejeição'})
  await t.waitFor(()=>assert.equal(events.find(event=>event.kind==='completed'&&event.turnId===turn)?.rejection,'context'))
  await assert.rejects(app.send(thread,{text:'recusa-rpc'}),{rejection:'quota'})
})

test('PKT12 Codex desconectado antes do resultado não afirma rejeição',async t=>{
  const {app,events}=codexEffort(t,'handoff-codex')
  const thread=await app.open()
  await app.send(thread,{text:'desconexão'})
  await t.waitFor(()=>assert.ok(events.some(event=>event.kind==='disconnected')))
  assert.equal(events.some(event=>event.rejection||event.kind==='completed'),false)
})

test('T16 Codex compacta via RPC e confirma no turno original',async t=>{
  const {app,events,calls}=codexEffort(t,'compact-success')
  const thread=await app.open()
  assert.deepEqual((await app.commands()).map(c=>c.name),['compact'])
  const turn=await app.runCommand(thread,{text:'/compact'})
  await t.waitFor(()=>assert.ok(events.some(event=>event.kind==='completed'&&event.turnId===turn&&event.status==='completed')))
  assert.deepEqual(events.filter(e=>e.kind==='compacted').map(e=>[e.threadId,e.turnId]),[[thread,turn]])
  assert.deepEqual(calls().filter(frame=>frame.method.includes('/compact/')||frame.method==='turn/start'),
    [{method:'thread/compact/start',params:{threadId:thread}}])
})

test('T16 Codex publica a falha da compactação',async t=>{
  const {app,events}=codexEffort(t,'compact-failure')
  const thread=await app.open()
  const turn=await app.runCommand(thread,{text:'/compact'})
  const result=await awaitRecord(()=>events.find(e=>e.kind==='completed'&&e.turnId===turn))
  assert.ok(result.kind==='completed')
  assert.equal(result.status,'failed')
  assert.equal(result.text,'Compactação recusada')
  assert.equal(events.some(e=>e.kind==='compacted'),false)
})

test('T16 Codex exige a compactação concluída no mesmo ID',async t=>{
  const {app,events}=codexEffort(t,'compact-unconfirmed')
  const thread=await app.open()
  const turn=await app.runCommand(thread,{text:'/compact'})
  const result=await awaitRecord(()=>events.find(e=>e.kind==='completed'&&e.turnId===turn))
  assert.ok(result.kind==='completed')
  assert.equal(result.status,'failed')
  assert.match(result.text??'',/compact/)
  assert.equal(events.some(e=>e.kind==='compacted'),false)
})

test('T16 Codex preserva caminhos e não oferece um RPC indisponível',async t=>{
  const {app,calls}=codexEffort(t,'compact-old')
  const thread=await app.open()
  assert.deepEqual(await app.commands(),[])
  await assert.rejects(app.runCommand(thread,{text:'/compact'}),/comando|command/i)
  await app.send(thread,{text:'/compact/arquivo.log'})
  assert.equal(calls().find(frame=>frame.method==='turn/start')?.params.input[0].text,'/compact/arquivo.log')
  assert.equal(calls().some(frame=>frame.method==='thread/compact/start'),false)
})

test('T16 Codex retira o comando se o app-server rejeita o método',async t=>{
  const {app,events}=codexEffort(t,'compact-unavailable')
  const thread=await app.open()
  await assert.rejects(app.runCommand(thread,{text:'/compact'}),/comando|command/i)
  assert.deepEqual(await app.commands(),[])
  assert.deepEqual(events.filter(e=>e.kind==='commandsChanged').map(e=>e.threadId),[thread])
})

async function exercise(mode:'author'|'csv'|'diff'){
  const dir=mkdtempSync(join(tmpdir(),'mirai-agents-')),prev=process.env.MIRAI_WORKSPACE_ROOT
  process.env.MIRAI_WORKSPACE_ROOT=join(dir,'atividades')
  const store=new Store(join(dir,'db.sqlite'),'test'),chats=chatsFor(store,controlledAgents())
  try{
    const activity=await dispatch(store,command('workspace.create',{environmentId:'test'},{title:'CSV',selection:[],accessMode:'full-access'}))
    const scope=activity.target as Target,root=String(activity.path),checkout=join(root,'worktrees','checkout')
    mkdirSync(join(root,'dados'));mkdirSync(join(checkout,'dados'),{recursive:true})
    store.sql.prepare('INSERT INTO projects VALUES(?,?,?,?)').run('proj','checkout',join(dir,'repo'),'main')
    store.sql.prepare('INSERT INTO inclusions VALUES(?,?,?,?)').run(scope.workspaceId!,'proj','main','Pronta')
    store.sql.prepare('INSERT INTO worktrees(id,workspace_id,project_id,path,commit_id) VALUES(?,?,?,?,?)').run('checkout',scope.workspaceId!,'proj',checkout,'abc')
    for(const provider of ['claude','codex','opencode','copilot']){
      const {target}=await dispatch(store,command('session.create',scope,{provider}))
      const destination=target as Target
      if(mode==='diff')writeFileSync(join(checkout,'nota.txt'),'antiga\n')
      const prompt=mode==='csv'?'CSV '+provider:mode==='diff'?'EDITAR checkout':'AUTOR '+provider
      await dispatch(store,command('chat.send',destination,{text:prompt}))
      const events=()=>store.events(0).filter(e=>e.target.conversationId===destination.conversationId)
      for(let i=0;i<500&&!events().some(e=>e.kind==='turn.completed');i++)await new Promise(r=>setTimeout(r,10))
      const answer=events().findLast(e=>e.kind==='chat.item'&&e.payload.kind==='text')
      assert.equal(events().find(e=>e.kind==='turn.completed')?.payload.status,'completed',provider)
      assert.equal(answer?.payload.provider,provider)
      assert.equal(answer?.payload.text, mode==='csv'?'CSV relido '+provider:mode==='diff'?'Alterei nota.txt':'Resposta de '+provider)
      if(mode==='diff'){
        const writes=events().filter(e=>e.kind==='chat.item' && e.payload.kind==='tool' && (e.payload.input as {operation:string}).operation==='write')
        assert.deepEqual(writes.map(e=>[e.payload.provider,e.payload.state]),[[provider,'running'],[provider,'completed']])
        assert.equal(writes[0].payload.itemId,writes[1].payload.itemId)
        assert.ok(writes[0].target.turnId)
        assert.equal(writes[0].target.turnId,writes[1].target.turnId)
        assert.equal(writes[1].payload.before,'antiga\n')
        assert.equal((writes[1].payload.input as {content:string}).content,'nova\n')
        assert.equal(readFileSync(join(checkout,'nota.txt'),'utf8'),'nova\n')
        assert.equal(chats.replaced.size,0)
        const link=(worktreeId:string,href:string)=>dispatch(store,command('files.resolveLink',{...destination,worktreeId},{href}))
        assert.equal((await link('checkout','nota.txt')).path,'nota.txt')
        await assert.rejects(link('outro-checkout','nota.txt'),/Checkout indisponível/)
        await assert.rejects(link('checkout','../../dados/nota.txt'),/fora da atividade/)
      }
      if(mode==='csv')for(const folder of [root,checkout])assert.equal(readFileSync(join(folder,'dados',provider+'.csv'),'utf8'),'nome,valor\nMirai,7\n')
    }
  } finally {
    chats.close()
    store.close()
    if (prev === undefined) delete process.env.MIRAI_WORKSPACE_ROOT
    else process.env.MIRAI_WORKSPACE_ROOT = prev
    await rm(dir, {recursive:true, force:true, maxRetries:8, retryDelay:100})
  }
}
test('AGENT-02 quatro adaptadores entregam respostas de protocolo na sessão selecionada com identificação correta',()=>exercise('author'))
test('ACCESS-04 quatro adaptadores criam e releem CSV na raiz e no checkout via ferramentas autorizadas',()=>exercise('csv'))
test('DIFF-01 escrita pelos quatro adaptadores registra um cartão por chamada com versão anterior e autoria',()=>exercise('diff'))

async function scopedCommunication(deny: boolean) {
  const dir = mkdtempSync(join(tmpdir(), 'mirai-agents-scoped-')), previous = process.env.MIRAI_WORKSPACE_ROOT
  process.env.MIRAI_WORKSPACE_ROOT = join(dir, 'activities')
  const env = { environmentId: 'test' }
  const store = new Store(join(dir, 'db.sqlite'), env.environmentId), chats = chatsFor(store, controlledAgents())
  const call = (action: string, target: Target, payload = {}) => dispatch(store, command(action, target, payload))
  try {
    const scope = (await call('workspace.create', env, { title: 'Origem', selection: [] })).target as Target
    const outside = (await call('workspace.create', env, { title: 'Externa', selection: [] })).target as Target
    const destination = (await call('session.create', scope, { title: 'Destino' })).target as Target
    const external = (await call('session.create', outside, {})).target as Target
    for (const target of [destination, external]) await call('session.rename', target, { title: 'Destino PACK' })
    if(!deny)await call('terminal.create',scope)
    const records = () => store.events(0, 2048)
    if(!deny){
      await call('chat.send',destination,{text:'AUTOR claude'})
      await awaitRecord(()=>records().find(e=>e.target.sessionId===destination.sessionId&&e.kind==='turn.completed'))
    }
    for (const provider of ['claude', 'codex', 'opencode', 'copilot']) {
      const origin = (await call('session.create', scope, { provider, accessMode: 'full-access' })).target as Target
      if (!deny && provider === 'codex') {
        // A resumed conversation created by an older Mirai only has its old dynamic tools.
        store.sql.prepare('UPDATE chat_sessions SET thread_id=? WHERE id=?').run('codex-legado', origin.sessionId!)
      }
      await call('chat.send', origin, { text: deny ? 'PACK-DENY' : 'PACK-SEND ' + provider })
      const outcome = () => records().find(e => e.target.sessionId === origin.sessionId && e.kind === 'turn.completed')
      for (let i = 0; i < 100 && !outcome(); i++) await new Promise(resolve => setTimeout(resolve, 20))
      assert.equal(outcome()?.payload.status, 'completed', provider)
      assert.equal(records().findLast(e => e.target.sessionId === origin.sessionId && e.kind === 'chat.item')?.payload.text,
        deny ? 'Comunicação global recusada' : 'Mensagem aceita no destino', provider)
      assert.equal(records().filter(e => e.kind === 'chat.request' && e.target.sessionId === origin.sessionId).length, 0)
    }
    const deliveries = () => records().filter(e => e.kind === 'chat.message' && e.payload.role === 'session')
    if (!deny) for (let i = 0; i < 100 && deliveries().length < 4; i++) await new Promise(resolve => setTimeout(resolve, 20))
    assert.deepEqual(deliveries().map(e => [e.target.sessionId, e.payload.text]), deny ? [] :
      ['claude', 'codex', 'opencode', 'copilot'].map(provider => [destination.sessionId, 'Comprovante ' + provider]))
  } finally {
    chats.close()
    closeTerminals(store)
    store.close()
    if (previous === undefined) delete process.env.MIRAI_WORKSPACE_ROOT
    else process.env.MIRAI_WORKSPACE_ROOT = previous
    await rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 })
  }
}

test('PACK-011 Os quatro canais vedam comunicação global nativa', () => scopedCommunication(true))
test('PACK os quatro adaptadores publicam e encaminham as ferramentas da atividade', () => scopedCommunication(false))

async function awaitRecord<T>(read: () => T | undefined) {
  for (let i = 0; i < 100; i++) {
    const value = read()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  return assert.fail('Registro esperado não chegou')
}

async function exerciseDrafts(mode: 'context' | 'zip' | 'description' | 'activity') {
  const dir = mkdtempSync(join(tmpdir(), 'mirai-agents-drafts-')), previous = process.env.MIRAI_WORKSPACE_ROOT
  process.env.MIRAI_WORKSPACE_ROOT = join(dir, 'activities')
  const env = { environmentId: 'test' }
  const store = new Store(join(dir, 'db.sqlite'), env.environmentId), chats = chatsFor(store, controlledAgents())
  const call = (action: string, target: Target, payload = {}) => dispatch(store, command(action, target, payload))
  async function outcome(target: Target) {
    const events = () => store.events(0, 2048).filter(e => e.target.sessionId === target.sessionId)
    assert.equal((await awaitRecord(() => events().find(e => e.kind === 'turn.completed'))).payload.status,'completed')
    const text = events().findLast(e => e.kind === 'chat.item' && e.payload.kind === 'text')?.payload.text
    return JSON.parse(String(text)) as {
      instructions: string; description: string; root: {path: string; entries: unknown[]}; write?: {path?: string; error?: string}
    }
  }
  try {
    for (const provider of ['claude', 'codex', 'opencode', 'copilot']) {
      const activity = await call('workspace.create', env, {title:provider,selection:[],accessMode:'full-access'})
      const scope = activity.target as Target, root = realpathSync(String(activity.path))
      const origin = (await call('session.create', scope, {provider,accessMode:'full-access'})).target as Target
      await call('chat.send',origin,{text:mode==='zip'?'Crie um ZIP em Rascunhos.':'PACK ctx '+mode})
      const result = await outcome(origin)
      assert.deepEqual(result.root,{path:root,entries:[]},provider)
      if(mode==='activity') {
        assert.ok(result.instructions.includes('Activity root: '+JSON.stringify(root)),provider)
        assert.ok(result.instructions.includes('Activity worktrees: []'),provider)
      }
      if (mode === 'context' || mode === 'zip')
        assert.ok(result.instructions.includes(`"Rascunhos" ("Drafts") is the activity file root: ${JSON.stringify(root)}`),provider)
      if (mode === 'zip') {
        assert.match(result.instructions,/mirai_file .* UTF-8 .* ZIP/i,provider)
        assert.match(result.instructions,/ZIP .* authorized binary .* (permissions|scope)/i,provider)
      }
      if (mode === 'description') {
        const verifyDescription = (description: string) => {
          assert.match(description,/Rascunhos.*Drafts.*activity (file )?root/i,provider)
          assert.match(description,/without worktreeId.*session directory/i,provider)
          assert.match(description,/use worktreeId.*worktree in this activity/i,provider)
          assert.match(description,/do not create a .*Rascunhos/i,provider)
          assert.match(description,/UTF-8.*ZIP/i,provider)
        }
        verifyDescription(result.description)
        if(provider==='codex') {
          const legacy = (await call('session.create',scope,{provider})).target as Target
          store.sql.prepare('UPDATE chat_sessions SET thread_id=? WHERE id=?').run('codex-old-file-tool',legacy.sessionId!)
          store.sql.prepare('INSERT INTO native_session_tool_catalogs(conversation,provider,thread,version) VALUES(?,?,?,2)')
            .run(legacy.conversationId!,provider,'codex-old-file-tool')
          await call('chat.send',legacy,{text:'PACK ctx description'})
          verifyDescription((await outcome(legacy)).description)
        }
      }
    }
  } finally {
    chats.close()
    store.close()
    if (previous === undefined) delete process.env.MIRAI_WORKSPACE_ROOT
    else process.env.MIRAI_WORKSPACE_ROOT = previous
    await rm(dir, {recursive:true,force:true,maxRetries:8,retryDelay:100})
  }
}

test('PACK-040 Contexto aponta Rascunhos e Drafts para a raiz real',()=>exerciseDrafts('context'))

test('PACK-042 ZIP usa destino vazio e distingue escrita UTF-8',()=>exerciseDrafts('zip'))
test('PACK-053 Descrição de mirai_file diferencia raiz e árvore',()=>exerciseDrafts('description'))

test('PACK Resolução e sondagem de clientes priorizam o executável do ambiente', async t => {
  const root = mkdtempSync(join(tmpdir(), 'mirai-client-path-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const first = join(root, 'first bin'), second = join(root, 'second bin')
  mkdirSync(first); mkdirSync(second)
  const binary = (directory: string, name: string, value: string) => {
    const file = join(directory, name)
    writeFileSync(file, '#!'+process.execPath+'\nprocess.stdout.write('+JSON.stringify(value)+'+" "+process.argv[2])\n', {mode:0o700})
    return file
  }
  for (const id of ['codex', 'claude', 'copilot', 'opencode'] as const) {
    const name = process.platform === 'win32' ? id + '.exe' : id
    const install = process.platform === 'win32'
      ? (directory: string) => {
        const file = join(directory, name)
        copyFileSync(process.execPath, file)
        return file
      }
      : (directory: string) => binary(directory, name, directory)
    const expected = install(first)
    install(second)
    const env = { PATH: first + delimiter + second, WSL_DISTRO_NAME: process.platform === 'linux' ? 'Fixture' : undefined }
    const program = await resolveAgentProgram(id, root, env)
    assert.equal(program.binary, expected)
    const version = await probeAgentProgram(program)
    const argv = process.platform === 'win32' ? ['--version'] : ['session']
    const child = startAgentProgram(program, argv)
    const lines = []
    for await (const chunk of child.stdout) lines.push(String(chunk))
    assert.equal(lines.join('').trim(), process.platform === 'win32' ? version : first+' session')
    if(process.platform!=='win32')assert.equal(version, first+' --version')
    assert.equal((await resolveAgentProgram(id, root, {...env, ['MIRAI_'+id.toUpperCase()+'_PATH']:join(second, name)})).binary, join(second, name))
  }
})

test('PACK resolução de clientes respeita o perfil e não troca um caminho explícito ausente', async t => {
  const root = mkdtempSync(join(tmpdir(), 'mirai-client-profile-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const profile = join(root, 'profile'), working = join(root, 'activity')
  mkdirSync(join(profile,'.local','bin'), {recursive:true}); mkdirSync(working)
  const file = process.platform==='win32'?'claude.exe':'claude'
  const homeBinary = join(profile,'.local','bin',file)
  if(process.platform==='win32')copyFileSync(process.execPath,homeBinary)
  else writeFileSync(homeBinary,'#!/bin/sh\n', {mode:0o700})
  const env = { PATH: '.'+delimiter, HOME:profile, USERPROFILE:profile }
  assert.equal((await resolveAgentProgram('claude',working,env)).binary,homeBinary)
  await assert.rejects(resolveAgentProgram('claude',working,{...env,MIRAI_CLAUDE_PATH:join(root,'missing')}), /Claude Code/)
  await assert.rejects(resolveAgentProgram('copilot',working,env), /Copilot/)
})

function openCodeFixture(version:string, behavior:string, emit:(event:ProviderEvent)=>void=()=>{}) {
  let child:ReturnType<AgentLaunch>['child']
  const provider=new OpenCode(tmpdir(),emit,{
    mode:'ask-for-approval',mediated:true,ask:async()=>({decision:'deny'}),
  },cwd=>{
    child=spawn(process.execPath,[resolve('apps/service/test/fixtures/agent-cli.mjs'),'opencode',version,behavior],{cwd,stdio:'pipe'})
    return {cwd,child}
  })
  return {provider,get child(){return child}}
}

test('T14 OpenCode conserva a política ao descobrir comandos com templates arbitrários',async t=>{
  const {provider}=openCodeFixture('1.19.6','slash-early')
  t.after(()=>provider.close())
  const thread=await provider.open()
  assert.deepEqual(await provider.commands(),[])
  await assert.rejects(provider.runCommand(thread,{text:'/review argumento'}),/comando|command/i)
  await assert.rejects(provider.send(thread,{text:'/review argumento'}),/comando|command/i)
  assert.equal(provider.running,false)
})

test('PACK OpenCode negocia ACP e reabre o mesmo ID em versões compatíveis', async t => {
  for(const version of ['1.19.6','2.2.0']){
    const first=openCodeFixture(version,'config')
    t.after(()=>first.provider.close())
    const thread=await first.provider.open()
    await first.provider.close()
    const entries:ProviderEvent[]=[]
    const resumed=openCodeFixture(version,'config',event=>entries.push(event))
    try {
      assert.equal(await resumed.provider.open(thread,[],undefined,{model:'fixture/model'}),thread)
      assert.deepEqual(await resumed.provider.models(),[{value:'fixture/model',displayName:'Fixture Model',description:'Modelo de teste'}])
      assert.deepEqual((await resumed.provider.history(thread))[0]?.items,[{type:'userMessage',content:[{type:'text',text:'Conversa anterior '+thread}]}])
      const turn=await resumed.provider.send(thread,{text:'Continuar a conversa'})
      const done=await awaitRecord(()=>entries.find(event=>event.kind==='completed'))
      assert.equal(done.threadId,thread)
      assert.equal(done.turnId,turn)
      assert.equal(done.status,'completed')
    } finally { await resumed.provider.close() }
  }
})

test('PACK OpenCode rejeita protocolo, capacidade de retomada ou ID incompatíveis', async t => {
  for(const [behavior,message] of [['protocol',/ACP/],['no-resume',/retomada/],['wrong-id',/conversa/i]] as const){
    const fixture=openCodeFixture('2.2.0',behavior)
    const {provider}=fixture
    t.after(()=>provider.close())
    await assert.rejects(provider.open('saved-thread'),message)
    assert.equal(provider.running,false)
    await assert.rejects(provider.send('saved-thread',{text:'não enviar'}),/sessão|ocupada/i)
    assert.ok(fixture.child.killed,behavior)
  }
})

test('ACPX-AGENT opencode usa acpx pelo fluxo padrão e conserva o perfil',{timeout:65000},async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'mirai-acpx-opencode-'))
  const profile=join(cwd,'profile.jsonl')
  const thread='ses_cvpersistida'
  const produce=providerRegistry().opencode
  assert.ok(produce)
  const permissions:Permissions={mode:'ask-for-approval',mediated:false,ask:async()=>({decision:'deny'})}
  assert.ok(produce(cwd,()=>{},permissions) instanceof OpenCodeAcpx)
  const events:ProviderEvent[]=[]
  const create=()=>new OpenCodeAcpx(cwd,event=>events.push(event),permissions,async()=>({
    binary:process.execPath,command:process.execPath,prefix:[resolve('apps/service/test/fixtures/acpx-agent.mjs')],cwd,processCwd:cwd,
    env:{...process.env,MIRAI_FIXTURE_ACPX_ID:thread,MIRAI_FIXTURE_ACPX_LOG:profile},fromWindows:false,
  }))
  const restricted=create(), full=create()
  t.after(async()=>{
    await Promise.all([restricted.close(),full.close()])
    await rm(cwd,{recursive:true,force:true,maxRetries:8,retryDelay:100})
  })
  assert.equal(await restricted.open(),thread)
  assert.deepEqual(await restricted.commands(),[])
  await assert.rejects(restricted.runCommand(thread,{text:'/inspect file'}))
  const raw='/home/user/file.txt'
  const sent=await restricted.send(thread,{text:raw},{composed:true})
  await t.waitFor(()=>assert.ok(events.some(event=>event.kind==='completed'&&event.turnId===sent&&event.status==='completed')),
    {timeout:15000})
  assert.ok((await readFile(profile,'utf8')).includes(JSON.stringify('Literal user message:\n\n'+raw)))
  await restricted.close()
  permissions.mode='full-access'
  assert.equal(await full.open(thread,[],'',{strictResume:true}),thread)
  await t.waitFor(async()=>assert.equal((await full.commands())[0]?.name,'inspect'),{timeout:10000})
  const prepared=await prepareMessage('opencode',full,'/inspect file',0)
  assert.equal(prepared.kind,'native')
  // A catalog update after preparation must not change the route after persistence.
  const catalog=t.mock.method(full,'commands',async()=>[])
  permissions.mode='ask-for-approval'
  await assert.rejects(prepared.commands.execute(thread,{text:prepared.text}),{issue:{code:'agentNativeCommandUnavailable',args:[]}})
  permissions.mode='full-access'
  const command=await prepared.commands.execute(thread,{text:prepared.text})
  assert.equal(catalog.mock.callCount(),0)
  await t.waitFor(()=>assert.ok(events.some(event=>event.kind==='completed'&&event.turnId===command&&event.status==='completed')),
    {timeout:15000})
  const recorded=(await readFile(profile,'utf8')).trim().split('\n').map(line=>JSON.parse(line))
  assert.deepEqual(recorded,['Literal user message:\n\n'+raw,'/inspect file'])
})

test('ACPX-AGENT codex usa acpx pelo fluxo padrão e conserva o perfil',{timeout:55000},async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'mirai-acpx-codex-'))
  const log=join(cwd,'prompt.jsonl')
  const thread=randomUUID()
  const events:ProviderEvent[]=[]
  const permissions:Permissions={mode:'ask-for-approval',mediated:false,ask:async()=>({decision:'deny'})}
  const create=providerRegistry().codex
  assert.ok(create)
  assert.ok(create(cwd,()=>{},permissions) instanceof CodexAcpx)
  writeFileSync(log,'')
  const app=new CodexAcpx(cwd,event=>events.push(event),permissions,async()=>({
    command:process.execPath,binary:process.execPath,prefix:[resolve('apps/service/test/fixtures/acpx-agent.mjs')],cwd,processCwd:cwd,
    env:{...process.env,CODEX_HOME:cwd,MIRAI_FIXTURE_ACPX_LOG:log,MIRAI_FIXTURE_ACPX_ID:thread},fromWindows:false,
  }),async(program,filename,settings)=>{
    assert.equal(filename,'codex-acp.mjs')
    assert.equal(program.env.CODEX_HOME,cwd)
    assert.equal(program.processCwd,cwd)
    assert.equal(JSON.parse(settings.CODEX_CONFIG).sandbox_mode,'read-only')
    assert.equal(JSON.parse(settings.CODEX_CONFIG)['features.shell_tool'],false)
    return {...acpxProgram(program,[]),program}
  })
  t.after(async()=>{await app.close();await rm(cwd,{recursive:true,force:true,maxRetries:8,retryDelay:100})})
  assert.equal(await app.open(thread,[],'',{strictResume:true}),thread)
  const turn=await app.send(thread,{text:'Codex perfil recuperado'})
  await t.waitFor(()=>assert.ok(events.some(event=>event.kind==='completed'&&event.turnId===turn&&event.status==='completed')),
    {timeout:15000})
  assert.equal(JSON.parse(await readFile(log,'utf8')),'Codex perfil recuperado')
})

test('ACPX-AGENT claude usa acpx pelo fluxo padrão e conserva o perfil',{timeout:55000},async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'mirai-acpx-claude-')),profile=join(cwd,'profile')
  mkdirSync(profile)
  const log=join(cwd,'prompt.jsonl'),thread=randomUUID()
  const events:ProviderEvent[]=[]
  const app=claudeAcpxFixture(cwd,profile,thread,events,{mode:'ask-for-approval',mediated:false,
    ask:async()=>({decision:'deny'})},log)
  t.after(async()=>{await app.close();await rm(cwd,{recursive:true,force:true,maxRetries:5,retryDelay:100})})
  assert.equal(await app.open(),thread)
  const turn=await app.send(thread,{text:'Claude perfil confirmado'})
  await t.waitFor(()=>assert.ok(events.some(event=>event.kind==='completed'&&event.turnId===turn&&event.status==='completed')),
    {timeout:15000})
  assert.equal(JSON.parse(await readFile(log,'utf8')),'Claude perfil confirmado')
  const marker='[entrega-confirmada]'
  const project=join(profile,'projects',cwd.replace(/[^A-Za-z0-9]/g,'-'))
  mkdirSync(project,{recursive:true})
  const file=join(project,thread+'.jsonl')
  const prompt={type:'user',cwd,sessionId:thread,uuid:randomUUID(),message:{role:'user',content:marker+' Contexto'}}
  const answer={type:'assistant',cwd,sessionId:thread,uuid:randomUUID(),parentUuid:prompt.uuid,
    message:{id:'msg_recovered',role:'assistant',stop_reason:'end_turn',content:[{type:'text',text:'Recebido'}]}}
  writeFileSync(file,[prompt,answer].map(row=>JSON.stringify(row)).join('\n')+'\n')
  assert.equal((await app.history(thread))[0]?.id,prompt.uuid)
  assert.equal(await app.findHandoffReceipt(thread,marker),answer.uuid)
  writeFileSync(file,JSON.stringify({...prompt,uuid:randomUUID()})+'\n',{flag:'a'})
  assert.equal(await app.findHandoffReceipt(thread,marker),undefined)
})

test('ACPX-07 acompanha estado e histórico dos subagentes',{timeout:55000},async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'mirai-acpx-claude-task-'))
  const thread=randomUUID(),events:ProviderEvent[]=[],requests:Array<{turnId?:string;agentId?:string;tool:string}>=[]
  const app=claudeAcpxFixture(cwd,cwd,thread,events,{mode:'ask-for-approval',mediated:false,
    ask:async(turnId,request)=>{
      requests.push({turnId,agentId:request.agentId,tool:request.tool})
      return request.kind==='question'?{decision:'answer',answers:{'Qual formato?':'JSON'}}:{decision:'deny'}
    }})
  t.after(async()=>{await app.close();await rm(cwd,{recursive:true,force:true,maxRetries:5,retryDelay:100})})
  await app.open(undefined,[{name:'mirai_file',description:'Arquivo da atividade',inputSchema:{type:'object'}}])
  const turn=await app.send(thread,{text:'claude-background'})
  await t.waitFor(()=>assert.ok(events.some(event=>event.kind==='completed'&&event.turnId===turn)),{timeout:15000})
  writeFileSync(join(cwd,'background-ready'),'')
  const tool=()=>events.find(event=>event.kind==='tool'&&event.callId==='background-file')
  await t.waitFor(()=>assert.ok(tool()),{timeout:15000})
  const call=tool()
  assert.ok(call?.kind==='tool')
  assert.equal(call.turnId,undefined)
  assert.equal(call.tool,'mirai_file')
  app.toolResult(call.requestId,'Arquivo da atividade',true)
  await t.waitFor(()=>assert.ok(events.some(event=>event.kind==='task'&&event.task.state==='completed')),{timeout:15000})
  assert.deepEqual(requests,[
    {turnId:undefined,agentId:'task-a',tool:'Bash'},{turnId:undefined,agentId:'task-a',tool:'AskUserQuestion'},
  ])
  const active=events.findIndex(event=>event.kind==='task'&&event.task.background&&event.task.state==='running')
  const finished=events.findIndex(event=>event.kind==='completed'&&event.turnId===turn)
  const done=events.findIndex(event=>event.kind==='task'&&event.task.state==='completed')
  assert.ok(active>=0&&finished>active&&done>finished,JSON.stringify(events))
  assert.ok(events.some(event=>event.kind==='item'&&event.item.kind==='text'&&event.item.parentId==='launch-task-a'&&
    !event.item.streaming&&event.item.text==='Subagente recebeu JSON'))
  assert.ok(events.every(event=>event.kind!=='item'||event.item.kind!=='text'||!!event.item.parentId||
    !event.item.text.includes('Subagente recebeu')))
  assert.equal(events.filter(event=>event.kind==='task'&&event.task.taskId!=='task-a').length,0)
})

test('OpenCode ACP consulta esforços na mesma sessão isolada e a exclui ao fechar',async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'mirai-opencode-catalog-'))
  const trace=join(cwd,'catalog.jsonl')
  const app=new OpenCodeAcpx(cwd,()=>{},{mode:'ask-for-approval',mediated:true,ask:async()=>({decision:'deny'})},async()=>({
    binary:process.execPath,command:process.execPath,cwd,processCwd:cwd,fromWindows:false,
    env:{...process.env,MIRAI_FIXTURE_PICKER_CATALOG:'1',MIRAI_FIXTURE_ACP_DEFAULT:'accept'},
    prefix:[resolve('apps/service/test/fixtures/agent-cli.mjs'),'opencode','1.19.6','acp-effort',trace],
  })).createCatalogProbe()
  t.after(async()=>{await app.close();await rm(cwd,{recursive:true,force:true,maxRetries:5,retryDelay:100})})
  assert.equal(app.reusableCatalogProbe,true)
  await app.open(undefined,[],undefined,{summary:true,catalogProbe:true})
  assert.equal((await app.models()).find(row=>row.value==='enhanced')?.efforts,undefined)
  await app.setModel('enhanced')
  assert.deepEqual((await app.models()).find(row=>row.value==='enhanced')?.efforts,['medium','high','default'])
  await app.close()
  const methods=readFileSync(trace,'utf8').trim().split('\n').map(line=>JSON.parse(line).method)
  assert.deepEqual(methods.filter(method=>method.startsWith('session/')),['session/new','session/set_config_option','session/delete'])
})

test('ACPX-CLAUDE recebe o esforço de todos os modelos na abertura isolada',async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'mirai-claude-catalog-'))
  const app=new ClaudeAcpx(cwd,()=>{},{mode:'ask-for-approval',mediated:true,ask:async()=>({decision:'deny'})},async()=>({
    binary:process.execPath,command:process.execPath,cwd,processCwd:cwd,fromWindows:false,
    env:{...process.env,CLAUDE_CONFIG_DIR:cwd},prefix:[resolve('apps/service/test/fixtures/claude-cli.mjs'),'catalog'],
  })).createCatalogProbe()
  t.after(async()=>{await app.close();await rm(cwd,{recursive:true,force:true,maxRetries:5,retryDelay:100})})
  await app.open(undefined,[],undefined,{summary:true,catalogProbe:true})
  const models=await app.models()
  assert.deepEqual(models.find(row=>row.value==='fixture-model')?.efforts,['low','high'])
  assert.deepEqual(models.find(row=>row.value==='quick')?.efforts,[])
})

function claudeAcpxFixture(cwd:string,profile:string,thread:string,events:ProviderEvent[],permissions:Permissions,log?:string){
  const program={binary:process.execPath,command:process.execPath,prefix:[],cwd,processCwd:cwd,fromWindows:false,
    env:{...process.env,CLAUDE_CONFIG_DIR:profile,MIRAI_FIXTURE_ACPX_ID:thread,MIRAI_FIXTURE_ACPX_LOG:log}}
  return new ClaudeAcpx(cwd,event=>events.push(event),permissions,async()=>program,async source=>({
    ...acpxProgram(source,[resolve('apps/service/test/fixtures/acpx-agent.mjs')]),program:source,
  }))
}

for(const [behavior,title] of [
  ['no-hook','recusa a inicialização sem confirmação dos hooks'],
  ['wrong-mode','recusa um modo de permissão diferente do solicitado'],
]){
  test(`ACPX-CLAUDE ${title}`,{timeout:45000},async t=>{
    const cwd=await mkdtemp(join(tmpdir(),'mirai-acpx-claude-guard-'))
    const program={binary:process.execPath,command:process.execPath,
      prefix:[resolve('apps/service/test/fixtures/claude-cli.mjs'),behavior],cwd,processCwd:cwd,fromWindows:false,
      env:{...process.env,CLAUDE_CONFIG_DIR:cwd}}
    const events:ProviderEvent[]=[]
    const app=new ClaudeAcpx(cwd,event=>events.push(event),{mode:'ask-for-approval',mediated:false,
      ask:async()=>assert.fail('Não há turno autorizado para pedir uma ferramenta')},async()=>program)
    t.after(async()=>{await app.close();await rm(cwd,{recursive:true,force:true,maxRetries:5,retryDelay:100})})
    await assert.rejects(app.open(),(error:unknown)=>{
      assert.ok(error instanceof Error)
      const details='data' in error?JSON.stringify(error.data):error.message
      assert.match(details??error.message,behavior==='wrong-mode'?/Claude did not confirm the permission mode/i:
        /Claude did not confirm the Mirai permission hooks/i)
      return true
    })
    assert.equal(events.some(event=>event.kind==='started'),false)
  })
}

const wslAcpDistro=process.env.MIRAI_TEST_WSL_DISTRO
test('ACPX-WSL inicia o runtime do pacote e media ferramentas no host',
  {skip:!wslAcpDistro||process.platform!=='win32',timeout:55000},async t=>{
  if(!wslAcpDistro)return
  const cwd=await mkdtemp(join(tmpdir(),'mirai-acpx-wsl-'))
  const guest=await wslAcpPath(wslAcpDistro,cwd)
  const profile=join(cwd,'profile.jsonl')
  const program={binary:'/usr/bin/true',command:'wsl.exe',
    prefix:['--distribution',wslAcpDistro,'--cd',guest,'--exec','env','PATH=/usr/bin:/bin','/usr/bin/true'],
    cwd:guest,processCwd:cwd,fromWindows:false,distribution:wslAcpDistro,env:{...process.env}}
  const events:ProviderEvent[]=[]
  const thread=randomUUID()
  const app=new AcpxConversation(cwd,'codex',event=>events.push(event),()=>acpxAdapter(program,
    '../../apps/service/test/fixtures/acpx-agent.mjs',{
      MIRAI_FIXTURE_ACPX_ID:thread,MIRAI_FIXTURE_ACPX_LOG:guest+'/profile.jsonl',
    }),{mode:'ask-for-approval',mediated:false,ask:async()=>({decision:'deny'})})
  t.after(async()=>{await app.close();await rm(cwd,{recursive:true,force:true,maxRetries:5,retryDelay:100})})
  const opened=await app.open(undefined,[{name:'mirai_file',description:'Leitura na atividade',inputSchema:{type:'object'}}])
  assert.equal(opened,thread)
  const turn=await app.send(thread,{text:'mcp'})
  const pending=()=>events.find(event=>event.kind==='tool')
  await t.waitFor(()=>assert.ok(pending()),{timeout:15000})
  const tool=pending()
  assert.ok(tool?.kind==='tool')
  assert.equal(tool.threadId,thread)
  assert.equal(tool.turnId,turn)
  assert.equal(tool.tool,'mirai_file')
  app.toolResult(tool.requestId,'Resultado do host',true)
  await t.waitFor(()=>assert.ok(events.some(event=>event.kind==='completed'&&event.turnId===turn&&event.status==='completed')),
    {timeout:15000})
  assert.ok(events.some(event=>event.kind==='item'&&event.item.kind==='text'&&!event.item.streaming&&
    event.item.text.includes('Resultado do host')))
  assert.equal(JSON.parse((await readFile(profile,'utf8')).trim()),'mcp')
})

async function nameProviderJourney(t:import('node:test').TestContext, checkModels:boolean) {
  const dir=mkdtempSync(join(tmpdir(),'mirai-name-transport-')),previous=process.env.MIRAI_WORKSPACE_ROOT
  process.env.MIRAI_WORKSPACE_ROOT=join(dir,'activities')
  const env={environmentId:'test'}, store=new Store(join(dir,'db.sqlite'),env.environmentId)
  const base=controlledAgents(), providers:import('../src/providers/provider').ProviderRegistry={}
  const opens:{provider:string;summary?:boolean;model?:string}[]=[]
  const sent:{provider:string;text:string}[]=[]
  for(const provider of ['claude','codex','opencode','copilot'] as const){
    providers[provider]=(cwd,emit,permissions)=>{
      const app=base[provider]!(cwd,emit,permissions),open=app.open.bind(app),send=app.send.bind(app)
      app.open=(thread,tools,instructions,options)=>{
        opens.push({provider,summary:options?.summary,model:options?.model});return open(thread,tools,instructions,options)
      }
      app.send=(thread,content,options)=>{sent.push({provider,text:content.text});return send(thread,content,options)}
      return app
    }
  }
  const chats=chatsFor(store,providers)
  t.after(async()=>{
    await chats.close();store.close()
    if(previous===undefined)delete process.env.MIRAI_WORKSPACE_ROOT
    else process.env.MIRAI_WORKSPACE_ROOT=previous
    await rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:100})
  })
  const call=(action:string,target:Target,payload={})=>dispatch(store,command(action,target,payload))
  const {target:scope}=await call('workspace.create',env,{title:'Naming test',selection:[]}) as {target:Target}
  async function verify(target:Target,provider:string,model?:string){
    // Preserve the effective choice on a previously configured session, independently of provider model discovery.
    if(model)store.sql.prepare('UPDATE chat_sessions SET model=? WHERE id=?').run(model,target.sessionId!)
    await call('chat.send',target,{text:'NAME-PROBE'})
    return verifyResponse(target,provider,model)
  }
  async function verifyResponse(target:Target,provider:string,model?:string){
    const events=()=>store.events(0,2048).filter(e=>e.target.sessionId===target.sessionId)
    assert.equal((await awaitRecord(()=>events().find(e=>e.kind==='turn.completed'))).payload.status,'completed',provider)
    const response=JSON.parse(String(events().findLast(e=>e.kind==='chat.item'&&e.payload.kind==='text')?.payload.text))
    assert.equal(response.tool.name,'mirai_suggest_session_names',provider)
    assert.match(response.tool.description,/Only when there is enough context/)
    assert.match(response.tool.description,/wait for another turn/)
    assert.match(response.instructions,/evaluate the available conversation context in every normal chat turn, including native commands and messages from other sessions/)
    assert.deepEqual(response.result,{accepted:true},provider)
    assert.equal(response.tool.inputSchema.properties.names.maxItems,3)
    assert.equal(response.tool.inputSchema.properties.names.items.maxLength,50)
    if(model)assert.equal(response.model,model,provider)
    assert.equal(events().filter(e=>e.kind==='chat.request').length,0,provider)
  }
  const cases=[['claude','fixture-model'],['codex','fixture-codex'],['opencode','fixture-open'],['copilot','fixture-copilot']] as const
  for(const [provider,model] of cases){
    const target=(await call('session.create',scope,{provider,accessMode:'full-access'})).target as Target
    await verify(target,provider,checkModels?model:undefined)
  }
  const legacy=(await call('session.create',scope,{provider:'codex'})).target as Target
  store.sql.prepare('UPDATE chat_sessions SET thread_id=? WHERE id=?').run('previous-thread',legacy.sessionId!)
  store.sql.prepare('INSERT INTO native_session_tool_catalogs(conversation,provider,thread,version) VALUES(?,?,?,6)')
    .run(legacy.conversationId!,'codex','previous-thread')
  await verify(legacy,'codex',checkModels?'fixture-legacy':undefined)
  assert.equal(chats.session(legacy).thread_id,'previous-thread')
  assert.equal(opens.length,5)
  assert.ok(opens.every(open=>!open.summary))
  assert.deepEqual(sent.map(s=>s.provider),['claude','codex','opencode','copilot','codex'])
  assert.deepEqual(sent.map(s=>s.text),Array(5).fill('NAME-PROBE'))
  if(checkModels)assert.deepEqual(opens.map(o=>o.model),[...cases.map(c=>c[1]),'fixture-legacy'])
  else {
    // A session that receives its first prompt from another agent still receives the
    // catalog and contextual instructions in its first structured turn.
    const sender=(await call('session.create',scope,{provider:'claude',accessMode:'full-access',title:'Origem'})).target as Target
    for(const [provider] of cases){
      const recipient=(await call('session.create',scope,{provider,accessMode:'full-access'})).target as Target
      assert.equal(chats.session(recipient).thread_id,null)
      assert.equal(chats.session(recipient).title_suggestion,null)
      assert.equal(store.events(0,2048).filter(e=>e.target.sessionId===recipient.sessionId&&e.kind==='chat.message').length,0)
      await call('chat.send',sender,{text:'NAME-FORWARD '+recipient.sessionId})
      await verifyResponse(recipient,provider)
      const events=store.events(0,2048).filter(e=>e.target.sessionId===recipient.sessionId)
      const messages=events.filter(e=>e.kind==='chat.message')
      assert.equal(messages.length,1,provider)
      assert.equal(messages[0].payload.role,'session',provider)
      assert.equal(messages[0].payload.text,'NAME-PROBE',provider)
      assert.equal((messages[0].payload.sender as {sessionId:string}).sessionId,sender.sessionId)
      assert.equal(events.filter(e=>e.kind==='turn.started').length,1,provider)
      assert.deepEqual(JSON.parse(chats.session(recipient).title_suggestion!).names,['Busca nos chats','Nomes de sessões'])
      const forwarded=store.events(0,2048).findLast(e=>e.target.sessionId===sender.sessionId&&e.kind==='chat.message'&&
        e.payload.text==='NAME-FORWARD '+recipient.sessionId)!
      await awaitRecord(()=>store.events(0,2048).find(e=>e.target.sessionId===sender.sessionId&&
        e.kind==='turn.completed'&&e.sequence>forwarded.sequence&&e.payload.status==='completed'))
    }
  }
}

test('NAME-ACPX reforça nomeação em turnos seguintes e encerra a instrução após a oferta',{timeout:55000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'mirai-name-retry-')),previous=process.env.MIRAI_WORKSPACE_ROOT
  process.env.MIRAI_WORKSPACE_ROOT=join(dir,'activities')
  const log=join(dir,'prompt.jsonl'),thread=randomUUID()
  const store=new Store(join(dir,'db.sqlite'),'test')
  const chats=chatsFor(store,{codex:(cwd,emit,permissions)=>new CodexAcpx(cwd,emit,permissions,async()=>({
    command:process.execPath,binary:process.execPath,prefix:[resolve('apps/service/test/fixtures/acpx-agent.mjs')],cwd,processCwd:cwd,
    env:{...process.env,CODEX_HOME:dir,MIRAI_FIXTURE_ACPX_LOG:log,MIRAI_FIXTURE_ACPX_ID:thread},fromWindows:false,
  }),async program=>({...acpxProgram(program,[]),program}))})
  t.after(async()=>{
    await chats.close();store.close()
    if(previous===undefined)delete process.env.MIRAI_WORKSPACE_ROOT
    else process.env.MIRAI_WORKSPACE_ROOT=previous
    await rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:100})
  })
  const call=(action:string,target:Target,payload={})=>dispatch(store,command(action,target,payload))
  const scope=(await call('workspace.create',{environmentId:'test'},{title:'Naming retry',selection:[]})).target as Target
  const target=(await call('session.create',scope,{provider:'codex',accessMode:'full-access'})).target as Target
  const events=()=>store.events(0,2048).filter(event=>event.target.sessionId===target.sessionId)
  let count=0
  async function send(text:string,composed=false){
    const expected=++count
    await call('chat.send',target,{text,composed})
    await t.waitFor(()=>assert.equal(events().filter(event=>event.kind==='turn.completed').length,expected),{timeout:15000})
    assert.equal(events().findLast(event=>event.kind==='turn.completed')?.payload.status,'completed')
    assert.equal(events().findLast(event=>event.kind==='chat.item'&&event.payload.kind==='text')?.payload.text,'Resposta: '+text)
  }
  await send('NAME-WAIT')
  assert.equal(chats.session(target).title_suggestion,null)
  await send('NAME-WAIT',true)
  assert.equal(chats.session(target).title_suggestion,null)
  await send('/inspect NAME-NATIVE')
  assert.equal(chats.session(target).title_suggestion,null)
  await send('NAME-READY')
  const offer=JSON.parse(chats.session(target).title_suggestion!)
  assert.deepEqual(offer.names,['Correção da autenticação OAuth','Revisão de autenticação'])
  assert.equal(chats.session(target).title_is_default,1)
  assert.equal(events().filter(event=>event.kind==='session.titleSuggested').length,1)
  await send('NAME-CLOSED')
  assert.equal(chats.session(target).title_suggestion,'')
  assert.equal(events().filter(event=>event.kind==='session.titleSuggested').length,1)
  assert.deepEqual((await readFile(log,'utf8')).trim().split('\n').map(line=>JSON.parse(line)),['NAME-WAIT','NAME-WAIT','/inspect NAME-NATIVE','NAME-READY','NAME-CLOSED'])
  assert.equal(events().filter(event=>event.kind==='chat.message').length,5)
})

test('NAME-04 AC-03 quatro transportes recebem instruções e ferramenta para contexto suficiente',t=>nameProviderJourney(t,false))
test('NAME-04 AC-04 quatro agentes e modelos efetivos processam proposta no próprio turno',t=>nameProviderJourney(t,true))

test('NAME-PROVIDER comando nativo ACP recebe descrição da ferramenta e pode propor no primeiro turno',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'mirai-name-native-')),previous=process.env.MIRAI_WORKSPACE_ROOT
  process.env.MIRAI_WORKSPACE_ROOT=join(dir,'activities')
  const store=new Store(join(dir,'db.sqlite'),'test')
  const providers={opencode:(cwd:string,emit:(event:ProviderEvent)=>void,permissions:Permissions)=>new OpenCode(cwd,emit,permissions,
    path=>({cwd:path,child:spawn(process.execPath,[resolve('apps/service/test/fixtures/agent-cli.mjs'),'opencode','1.19.6','slash-early'],{cwd:path,stdio:'pipe'})}))}
  const chats=chatsFor(store,providers)
  t.after(async()=>{
    await chats.close();store.close()
    if(previous===undefined)delete process.env.MIRAI_WORKSPACE_ROOT
    else process.env.MIRAI_WORKSPACE_ROOT=previous
    await rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:100})
  })
  const call=(action:string,target:Target,payload={})=>dispatch(store,command(action,target,payload))
  const scope=(await call('workspace.create',{environmentId:'test'},{title:'Native',selection:[]})).target as Target
  const target=(await call('session.create',scope,{provider:'opencode',accessMode:'full-access'})).target as Target
  await call('chat.send',target,{text:'/review NAME-PROBE'})
  const events=()=>store.events(0,2048).filter(e=>e.target.sessionId===target.sessionId)
  assert.equal((await awaitRecord(()=>events().find(e=>e.kind==='turn.completed'))).payload.status,'completed')
  const response=JSON.parse(String(events().findLast(e=>e.kind==='chat.item'&&e.payload.kind==='text')?.payload.text))
  assert.match(response.tool.description,/Only when there is enough context/)
  assert.deepEqual(response.result,{accepted:true})
})

test('CTXMENT-CTX-01 contexto em quatro providers',()=>exerciseDrafts('activity'))


test('NATURAL-04 OpenCode solicita e Codex devolve um resumo sem nova intervenção humana',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'mirai-natural-reply-')),previous=process.env.MIRAI_WORKSPACE_ROOT
  process.env.MIRAI_WORKSPACE_ROOT=join(dir,'activities')
  const env={environmentId:'test'},store=new Store(join(dir,'db.sqlite'),env.environmentId),chats=chatsFor(store,controlledAgents())
  const call=(action:string,target:Target,payload={})=>dispatch(store,command(action,target,payload))
  try {
    const scope=(await call('workspace.create',env,{title:'Origem',selection:[],accessMode:'full-access'})).target as Target
    const origin=(await call('session.create',scope,{provider:'opencode',accessMode:'full-access'})).target as Target
    const peer=(await call('session.create',scope,{provider:'codex',accessMode:'full-access'})).target as Target
    await call('session.rename',origin,{title:'Origem OpenCode'})
    await call('session.rename',peer,{title:'Combos da Briar e alternativas'})
    await call('chat.send',origin,{text:'NATURAL-ASK'})
    const events=()=>store.events(0,2048)
    await awaitRecord(()=>events().find(e=>e.target.sessionId===origin.sessionId&&e.kind==='chat.item'&&e.payload.text==='Resumo recebido: combo Q W E'))
    assert.deepEqual(events().filter(e=>e.kind==='chat.message'&&e.payload.role==='session').map(e=>[e.target.sessionId,e.payload.text]),[
      [peer.sessionId,'NATURAL-REPLY Resuma o que foi trabalhado e envie de volta à origem.'],[origin.sessionId,'Resumo: combo Q W E'],
    ])
    assert.equal(events().filter(e=>e.kind==='chat.request').length,0)
  }finally{
    chats.close();store.close()
    if(previous===undefined)delete process.env.MIRAI_WORKSPACE_ROOT;else process.env.MIRAI_WORKSPACE_ROOT=previous
    await rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:100})
  }
})

test('Antigravity usa agy acp, recupera mensagens e bloqueia envios restritos',async t=>{
  const {AntigravityAcpx}=await import('../src/providers/antigravity')
  const {antigravityUsage}=await import('../src/providers/antigravityUsage')
  const cwd=await mkdtemp(join(tmpdir(),'mirai-agy-'))
  const events:ProviderEvent[]=[]
  const permissions:Permissions={mode:'full-access',mediated:false,ask:async()=>({decision:'deny'})}
  const app=new AntigravityAcpx(cwd,event=>events.push(event),permissions,async()=>({
    binary:process.execPath,command:process.execPath,prefix:[resolve('apps/service/test/fixtures/acpx-agent.mjs')],cwd,processCwd:cwd,
    env:{...process.env,MIRAI_FIXTURE_REPLAY:'1'},fromWindows:false,
  }))
  t.after(async()=>{await app.close();await rm(cwd,{recursive:true,force:true})})
  const thread=await app.open('native-fixture-session',[{name:'mirai_file',description:'Read file',inputSchema:{type:'object'}}])
  assert.equal((await app.history(thread)).length,1)
  assert.deepEqual((await app.models())[0].efforts,['low','high'])
  await app.setModel('model-b')
  await app.setEffort('high')
  assert.deepEqual(app.openedModel,{model:'model-b',effort:'high'})
  const id=await app.send(thread,{text:'mcp'})
  const pending=()=>events.find(e=>e.kind==='tool')
  await t.waitFor(()=>assert.ok(pending()),{timeout:10000})
  const tool=pending()
  assert.ok(tool?.kind==='tool'&&tool.tool==='mirai_file'&&tool.turnId===id)
  app.toolResult(tool.requestId,'host response',true)
  await t.waitFor(()=>assert.ok(events.some(e=>e.kind==='completed'&&e.turnId===id&&e.status==='completed')),{timeout:10000})
  assert.ok(events.some(e=>e.kind==='item'&&e.item.kind==='text'&&e.item.text.includes('host response')))
  const held=await app.send(thread,{text:'hold'})
  await t.waitFor(()=>assert.ok(events.some(e=>e.kind==='item'&&e.turnId===held)),{timeout:10000})
  await app.interrupt()
  await t.waitFor(()=>assert.ok(events.some(e=>e.kind==='completed'&&e.turnId===held&&e.status==='interrupted')),{timeout:10000})
  permissions.mode='ask-for-approval'
  await assert.rejects(app.send(thread,{text:'blocked'}),/Antigravity/)
  await assert.rejects(app.sendReviewed(thread,'blocked'),/Antigravity/)
  const quota=antigravityUsage({quota_buckets:[{group_name:'Gemini',remaining_fraction:0.25}]},'account')
  assert.deepEqual(quota.windows,[{label:'Gemini',percent:75}])
})
import './baseT8'
import './baseT9'

test('Codex ACP distingue histórico ausente, autenticação e falha de leitura sem vazar a resposta',async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'mirai-resume-'))
  t.after(()=>rm(cwd,{recursive:true,force:true,maxRetries:8}))
  for(const [failure,code] of [['catalog-401','codexCatalogAuth'],['signed-out','codexRequiresSignInRunCodexLoginIn'],['missing','codexHistoryUnavailable'],['Unauthorized','codexRequiresSignInRunCodexLoginIn'],['secret','codexOpenFailed']]){
    const app=new CodexAcpx(cwd,()=>{},{mode:'full-access',mediated:false,ask:async()=>({decision:'deny'})},async()=>({
      binary:process.execPath,command:process.execPath,cwd,processCwd:cwd,fromWindows:false,
      prefix:[resolve('apps/service/test/fixtures/agent-cli.mjs'),'codex','fixture','installed'],
      env:{...process.env,CODEX_HOME:cwd,MIRAI_TEST_AGENT_STATE:cwd,MIRAI_FIXTURE_MISSING_THREAD:failure,MIRAI_FIXTURE_ACCOUNT:failure},
    }))
    try{await assert.rejects(failure==='catalog-401'?app.readModelCatalog(AbortSignal.timeout(15000)):app.open(randomUUID()),(error:unknown)=>{
      assert.doesNotMatch(String(error),/secret/)
      assert.ok(error instanceof ApplicationError,String(error))
      assert.equal(error.issue.code,code,String(error))
      return true
    })}finally{await app.close()}
  }
})
