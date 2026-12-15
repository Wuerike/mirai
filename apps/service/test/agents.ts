import assert from 'node:assert/strict'
import test from 'node:test'
import {rm} from 'node:fs/promises'
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {command,type Target} from '@mirai/contracts'
import {Store} from '../src/storage/database'
import {chatsFor,dispatch} from '../src/commands'
import {controlledAgents} from './fixtures/agents'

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
    const records = () => store.events(0, 2048)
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
