import './local-agent-registry'
import './copilot-acp'
import './claude-history'
import './claude-cli'
import assert from 'node:assert/strict'
import test from 'node:test'
import {spawn} from 'node:child_process'
import {rm} from 'node:fs/promises'
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {delimiter,join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {command,resourceMention,type AccessMode,type Event,type Target} from '@mirai/contracts'
import {Store} from '../src/storage/database'
import {chatsFor,dispatch} from '../src/commands'
import {closeTerminals} from '../src/environment/terminal'
import {probeAgentProgram,resolveAgentProgram,startAgentProgram} from '../src/providers/program'
import {OpenCode} from '../src/providers/opencode'
import {Codex} from '../src/providers/codex'
import type {AgentLaunch} from '../src/providers/rpc'
import type {ProviderEvent} from '../src/providers/provider'
import {controlledAgents} from './fixtures/agents'

function codexEffort(t: import('node:test').TestContext, behavior='effort') {
  const cwd = mkdtempSync(join(tmpdir(), 'mirai-codex-effort-'))
  const trace = join(cwd, 'trace.jsonl')
  const events:ProviderEvent[]=[]
  const app = new Codex(cwd, event=>events.push(event), {mode:'read-only',mediated:true,policy:()=>({'read-only':[],'workspace-write':[]}),
    ask:async()=>({decision:'deny'})}, (path:string)=>({cwd:path,child:spawn(process.execPath,
      [resolve('apps/service/test/fixtures/agent-cli.mjs'),'codex','fixture',behavior,trace],{cwd:path,stdio:'pipe'})}))
  t.after(async()=>{app.close();await rm(cwd,{recursive:true,force:true,maxRetries:8,retryDelay:100})})
  return {app,events,calls:()=>readFileSync(trace,'utf8').trim().split('\n').map(line=>JSON.parse(line))}
}

test('PKT03 Codex anuncia níveis e padrão diferentes por modelo', async t=>{
  const {app}=codexEffort(t)
  await app.open()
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

async function exercise(mode:'author'|'csv'|'diff'){
  const dir=mkdtempSync(join(tmpdir(),'mirai-agents-')),prev=process.env.MIRAI_WORKSPACE_ROOT
  process.env.MIRAI_WORKSPACE_ROOT=join(dir,'atividades')
  const store=new Store(join(dir,'db.sqlite'),'test'),chats=chatsFor(store,controlledAgents())
  try{
    const activity=await dispatch(store,command('workspace.create',{environmentId:'test'},{title:'CSV',selection:[],accessMode:'workspace-write'}))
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
    const terminal = deny ? '' : String((await call('terminal.create',scope)).id)
    const mentions = deny ? '' : ' '+resourceMention('session',destination.sessionId!,'Destino PACK')+' '+resourceMention('terminal',terminal,'Terminal 1')
    const records = () => store.events(0, 2048)
    for (const provider of ['claude', 'codex', 'opencode', 'copilot']) {
      const origin = (await call('session.create', scope, { provider, accessMode: 'full-access' })).target as Target
      if (!deny && provider === 'codex') {
        // A resumed conversation created by an older Mirai only has its old dynamic tools.
        store.sql.prepare('UPDATE chat_sessions SET thread_id=? WHERE id=?').run('codex-legado', origin.sessionId!)
      }
      await call('chat.send', origin, { text: deny ? 'PACK-DENY' : 'PACK-SEND ' + provider + mentions })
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

test('PACK os quatro adaptadores alteram o acesso da própria delegada', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mirai-agents-access-')), previous = process.env.MIRAI_WORKSPACE_ROOT
  process.env.MIRAI_WORKSPACE_ROOT = join(dir, 'activities')
  const env = { environmentId: 'test' }
  const store = new Store(join(dir, 'db.sqlite'), env.environmentId), chats = chatsFor(store, controlledAgents())
  const call = (action: string, target: Target, payload = {}) => dispatch(store, command(action, target, payload))
  try {
    const scope = (await call('workspace.create', env, { title: 'Origem', selection: [] })).target as Target
    for (const provider of ['claude', 'codex', 'opencode', 'copilot']) {
      const origin = (await call('session.create', scope, { provider, accessMode: 'workspace-write' })).target as Target
      if (provider === 'codex') {
        store.sql.prepare('UPDATE chat_sessions SET thread_id=? WHERE id=?').run('codex-catalogo-sem-acesso', origin.sessionId!)
        store.sql.prepare('INSERT INTO native_session_tool_catalogs(conversation,provider,thread) VALUES(?,?,?)')
          .run(origin.conversationId!, provider, 'codex-catalogo-sem-acesso')
      }
      const target = (await call('assignment.start', origin, { title: 'Revisora', instruction: 'PACK preparar acesso', intent: 'edit' })).target as Target
      await call('chat.send', origin, { text: 'Altere o acesso de Revisora para somente leitura.' })
      const events = () => store.events(0, 2048).filter(e => e.target.sessionId === origin.sessionId)
      for (let i = 0; i < 100 && !events().some(e => e.kind === 'turn.completed'); i++) await new Promise(resolve => setTimeout(resolve, 20))
      assert.equal(events().findLast(e => e.kind === 'turn.completed')?.payload.status, 'completed', provider)
      assert.equal(events().findLast(e => e.kind === 'chat.item')?.payload.text, 'Acesso alterado na delegada', provider)
      assert.equal(chats.session(target).accessMode, 'read-only')
      assert.equal(chats.session(target).conversation, target.conversationId)
      assert.equal(chats.session(origin).accessMode, 'workspace-write')
      await call('assignment.end', target)
    }
  } finally {
    chats.close()
    store.close()
    if (previous === undefined) delete process.env.MIRAI_WORKSPACE_ROOT
    else process.env.MIRAI_WORKSPACE_ROOT = previous
    await rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 })
  }
})

async function exerciseDelegatedAccess(mode: AccessMode, probe: (context: {
  origin: Target; child: Target; file: string
  call: (action: string, target: Target, payload?: Record<string, unknown>) => ReturnType<typeof dispatch>
  records: (target: Target) => Event[]
}) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'mirai-agents-live-access-')), previous = process.env.MIRAI_WORKSPACE_ROOT
  process.env.MIRAI_WORKSPACE_ROOT = join(dir, 'activities')
  const env = { environmentId: 'test' }
  const store = new Store(join(dir, 'db.sqlite'), env.environmentId), chats = chatsFor(store, controlledAgents())
  const call = (action: string, target: Target, payload = {}) => dispatch(store, command(action, target, payload))
  try {
    for (const provider of ['claude', 'codex', 'opencode', 'copilot']) {
      const activity = await call('workspace.create', env, { title: provider, selection: [] })
      const scope = activity.target as Target
      const origin = (await call('session.create', scope, { provider, accessMode: mode })).target as Target
      const file = join(String(activity.path), 'acesso.txt')
      writeFileSync(file, 'original')
      const instruction = mode === 'full-access' ? 'PACK ferramentas com acesso total' : 'PACK autorização durante turno'
      const child = (await call('assignment.start', origin, { title: 'Revisora', instruction, intent: 'edit' })).target as Target
      await probe({ origin, child, file, call, records: target => store.events(0, 2048).filter(e => e.target.sessionId === target.sessionId) })
    }
  } finally {
    chats.close()
    store.close()
    if (previous === undefined) delete process.env.MIRAI_WORKSPACE_ROOT
    else process.env.MIRAI_WORKSPACE_ROOT = previous
    await rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 })
  }
}

const approvalCards = (events: Event[]) => events.filter(e => e.kind === 'chat.request' && e.payload.kind === 'approval' && e.payload.state === 'pending')

async function awaitRecord<T>(read: () => T | undefined) {
  for (let i = 0; i < 100; i++) {
    const value = read()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  return assert.fail('Registro esperado não chegou')
}

test('PACK-028 Mudança durante o turno vale na próxima chamada', () => exerciseDelegatedAccess('workspace-write', async ({ child, file, call, records }) => {
  const pending = await awaitRecord(() => approvalCards(records(child)).at(-1))
  const turn = records(child).find(e => e.kind === 'turn.started')
  assert.ok(turn?.target.turnId)
  assert.equal(records(child).some(e => e.kind === 'turn.completed'), false)
  assert.equal((await call('session.setAccessMode', child, { accessMode: 'read-only' })).effectiveAccessMode, 'read-only')
  await assert.rejects(call('chat.respond', child, { requestId: pending.payload.requestId, decision: 'allow' }))
  await awaitRecord(() => records(child).find(e => e.kind === 'turn.completed'))
  const events = records(child)
  assert.equal(events.findLast(e => e.kind === 'chat.request' && e.payload.requestId === pending.payload.requestId)?.payload.state, 'expired')
  assert.deepEqual(events.filter(e => e.kind === 'turn.completed').map(e => [e.target.turnId, e.payload.status]), [[turn.target.turnId, 'completed']])
  assert.equal(events.findLast(e => e.kind === 'chat.item' && e.payload.kind === 'text')?.payload.text, 'Escrita recusada no mesmo turno')
  assert.equal(readFileSync(file, 'utf8'), 'original')
}))

test('PACK-029 Acesso total não cria cartões extras na delegada', () => exerciseDelegatedAccess('full-access', async ({ origin, child, file, call, records }) => {
  async function approvals(target: Target, from: number, box: string) {
    const events = () => records(target).filter(e => e.sequence > from)
    const action = await awaitRecord(() => events().find(e => approvalCards([e]).length || e.kind === 'turn.completed'))
    if (action.kind === 'chat.request') await call('chat.respond', target, { requestId: action.payload.requestId, decision: 'allow' })
    const done = await awaitRecord(() => events().find(e => e.kind === 'turn.completed'))
    assert.equal(done.payload.status, 'completed', box)
    assert.equal(events().findLast(e => e.kind === 'chat.item' && e.payload.kind === 'text')?.payload.text, 'Ferramentas concluídas', box)
    assert.equal(readFileSync(file, 'utf8'), 'gravado', box)
    return approvalCards(events()).map(e => e.payload.tool)
  }
  const delegated = await approvals(child, 0, 'delegada')
  await awaitRecord(() => records(origin).find(e => e.kind === 'chat.message' && e.payload.role === 'result'))
  await awaitRecord(() => records(origin).find(e => e.kind === 'turn.completed'))
  const after = records(origin).at(-1)?.sequence ?? 0
  writeFileSync(file, 'original')
  await call('chat.send', origin, { text: 'PACK ferramentas com acesso total' })
  assert.deepEqual(await approvals(origin, after, 'independente'), delegated)
}))

async function exerciseDrafts(mode: 'context' | 'assignment' | 'zip' | 'description') {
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
      if (mode === 'assignment') {
        const checkout = join(root, 'worktrees', provider)
        mkdirSync(checkout,{recursive:true})
        store.sql.prepare('INSERT INTO projects VALUES(?,?,?,?)').run(provider,provider,join(dir,provider),'main')
        store.sql.prepare('INSERT INTO inclusions VALUES(?,?,?,?)').run(scope.workspaceId!,provider,'main','Pronta')
        store.sql.prepare('INSERT INTO worktrees(id,workspace_id,project_id,path,commit_id) VALUES(?,?,?,?,?)')
          .run(provider,scope.workspaceId!,provider,checkout,'abc')
        for (const intent of ['read','edit']) {
          const child = (await call('assignment.start',origin,{
            title:'Revisora',instruction:'PACK ctx '+(intent==='read'?'review':'checkout'),intent,
            worktreeIds:[provider],accessMode:intent==='read'?'read-only':'full-access',
          })).target as Target
          const result = await outcome(child)
          assert.ok(result.instructions.includes(`"Rascunhos" ("Drafts") is the activity file root: ${JSON.stringify(root)}`),provider)
          assert.ok(result.instructions.includes(`First assigned worktree: ${JSON.stringify(checkout)}`),provider)
          assert.match(result.instructions,/writes? .* (assigned|assignment) .* reserv/i,provider)
          assert.equal(result.root.path,checkout,provider)
          if(intent==='read') assert.ok(result.write?.error,provider)
          else {
            assert.equal(result.write?.path,join(checkout,'nota.txt'),provider)
            assert.equal(readFileSync(join(checkout,'nota.txt'),'utf8'),'somente no checkout',provider)
          }
          assert.equal(existsSync(join(root,'nota.txt')),false,provider)
        }
      } else {
        await call('chat.send',origin,{text:mode==='zip'?'Crie um ZIP em Rascunhos.':'PACK ctx '+mode})
        const result = await outcome(origin)
        assert.deepEqual(result.root,{path:root,entries:[]},provider)
        if (mode === 'context' || mode === 'zip')
          assert.ok(result.instructions.includes(`"Rascunhos" ("Drafts") is the activity file root: ${JSON.stringify(root)}`),provider)
        if (mode === 'zip') {
          assert.match(result.instructions,/mirai_file .* UTF-8 .* ZIP/i,provider)
          assert.match(result.instructions,/ZIP .* authorized binary .* (permissions|scope)/i,provider)
        }
        if (mode === 'description') {
          const verifyDescription = (description: string) => {
            assert.match(description,/Rascunhos.*Drafts.*activity (file )?root/i,provider)
            assert.match(description,/first assigned worktree/i,provider)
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
test('PACK-041 Árvore atribuída não se confunde com Rascunhos',()=>exerciseDrafts('assignment'))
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
    mode:'read-only',mediated:true,policy:()=>({'read-only':[],'workspace-write':[]}),ask:async()=>({decision:'deny'}),
  },cwd=>{
    child=spawn(process.execPath,[resolve('apps/service/test/fixtures/agent-cli.mjs'),'opencode',version,behavior],{cwd,stdio:'pipe'})
    return {cwd,child}
  })
  return {provider,get child(){return child}}
}

test('PACK OpenCode negocia ACP e reabre o mesmo ID em versões compatíveis', async t => {
  for(const version of ['1.19.6','2.2.0']){
    const first=openCodeFixture(version,'config')
    t.after(()=>first.provider.close())
    const thread=await first.provider.open()
    first.provider.close()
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
    } finally { resumed.provider.close() }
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
