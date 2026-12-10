import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync, copyFileSync, chmodSync, readFileSync } from 'node:fs'
import { homedir, tmpdir, release } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { _electron, type ElectronApplication, type Page } from '@playwright/test'
import { command, type Event, type Target } from '@mirai/contracts'
import { Codex, type ProviderEvent } from '../../apps/service/src/providers/codex'
import { Chats } from '../../apps/service/src/sessions/delegate'
import { Store } from '../../apps/service/src/storage/database'
import { restorePrincipals } from '../../apps/service/src/sessions/restore'
import { assertChatProof } from './chat-proof'

const timeout = 150_000
async function until<T>(read: () => T | undefined | Promise<T | undefined>, label: string) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const result = await read()
    if (result !== undefined) return result
    await delay(300)
  }
  throw Error('Prazo de 150 s: ' + label)
}

async function lifecycle(cwd: string) {
  const events: ProviderEvent[] = []
  const connect = () => new Codex(cwd, event => events.push(event))
  let adapter = connect()
  try {
    const first = await adapter.open()
    const started = await adapter.send(first,'Responda somente Pronto.',randomUUID())
    await until(() => events.find(e => e.turnId === started && e.kind === 'completed'), 'turno inicial do ensaio de retomada')
    adapter.close()
    adapter = connect()
    assert.equal(await adapter.open(first),first)
    assert.ok((await adapter.history(first)).some(t => t.id === started))
    console.log('RETOMADA passou: nova conexão recuperou a thread e o turno original.')
    await adapter.compact(first)
    await until(() => events.find(e => e.kind === 'compacted' && e.threadId === first), 'evento de compactação')
    assert.equal((await adapter.history(first)).some(t => t.id === started),true)
    console.log('COMPACTAÇÃO passou: evento da mesma thread e turno anterior recuperável.')
  } finally { adapter.close() }
}

async function chats(root: string, workspace: string) {
  const profile = join(root, 'desktop')
  const env = { ...process.env, MIRAI_CODEX_PATH: resolve('tests/live/codex-fault.mjs') } as Record<string,string>
  const open = async () => _electron.launch({ args:['.', '--user-data-dir=' + profile], env, timeout:20_000 })
  let app: ElectronApplication | undefined
  let page: Page
  let pid: number | undefined
  let inspector: Codex | undefined
  const envTarget = {environmentId:'native:' + process.platform}
  const readEvents = async (): Promise<Event[]> => page.evaluate(async target => {
    const response = await window.mirai!.command({version:1,operationId:crypto.randomUUID(),target,action:'events.read',payload:{after:0}})
    return response.events as Event[]
  },envTarget)
  const send = async (text: string) => {
    await page.getByLabel('Mensagem',{exact:true}).fill(text)
    await page.getByRole('button',{name:'Enviar',exact:true}).click()
  }
  try {
    app = await open()
    page = await app.firstWindow()
    pid = Number(await page.evaluate(async req => (await window.mirai!.command(req)).pid, command('system.info',envTarget)))
    await page.getByLabel('Pasta do workspace').fill(workspace)
    await page.getByRole('button',{name:'Abrir conversa principal'}).click()
    await send('Chame mirai_delegate com título Pesquisa e instrução: "Pergunte em português qual é o código de prova e termine sua mensagem. Após a resposta da pessoa chame mirai_result com o código literal." Ao receber o resultado na principal, diga Recebi seguido do código literal. Use apenas o chat e as ferramentas Mirai.')
    const main = await until(async () => (await readEvents()).find(e => e.kind === 'session.opened' && e.payload.role === 'principal')?.target, 'abrir principal')
    const child = await until(async () => (await readEvents()).find(e => e.kind === 'session.opened' && e.payload.role === 'additional')?.target, 'ferramenta de delegação')
    console.log('DELEGAÇÃO passou: duas sessões e instrução na adicional.')
    await page.getByRole('button',{name:'Pesquisa',exact:true}).click()
    const question = await until(async () => {
      const events = (await readEvents()).filter(e => e.target.sessionId === child.sessionId)
      const failure = events.find(e => e.kind === 'turn.completed' && e.payload.status !== 'completed')
      if (failure) throw Error('Adicional: ' + failure.payload.text)
      return events.find(e => e.kind === 'chat.question') ?? (events.some(e => e.kind === 'turn.completed')
        ? events.find(e => e.kind === 'chat.message' && e.payload.role === 'assistant' && /código/i.test(String(e.payload.text))) : undefined)
    },'pergunta exclusiva na adicional')
    await app.close(); app = await open(); page = await app.firstWindow()
    await page.getByRole('button',{name:'Pesquisa',exact:true}).click()
    assert.equal(Number(await page.evaluate(async req => (await window.mirai!.command(req)).pid, command('system.info',envTarget))),pid)
    console.log('RECONEXÃO passou: Electron reabriu a pergunta no mesmo serviço.')
    const token = 'mirai-' + randomUUID().slice(0,8)
    writeFileSync(join(workspace,'.mirai-proof'),'before')
    if (question.kind === 'chat.question') {
      await page.getByRole('textbox').first().fill(token)
      await page.getByRole('button',{name:'Responder',exact:true}).click()
    } else await send(token)
    await page.getByRole('button',{name:'Conferir na principal'}).click({timeout})
    assert.equal(readFileSync(join(workspace,'.mirai-proof'),'utf8'),'after')
    await page.reload()
    await page.getByRole('button',{name:'Conferir na principal'}).click()
    assert.equal(readFileSync(join(workspace,'.mirai-proof'),'utf8'),'after')
    console.log('PERDA ANTES passou: conferência no destino e zero reenvios até a decisão.')
    await page.getByRole('button',{name:'Autorizar reenvio'}).click()
    await until(async () => (await readEvents()).find(e => e.kind === 'chat.message' && e.payload.role === 'assistant' &&
      e.target.sessionId === main.sessionId && String(e.payload.text).includes(token)), 'uso do resultado pela principal')
    console.log('PRINCIPAL usou o dado exclusivo após autorização e perda da segunda confirmação.')
    await until(async () => (await readEvents()).find(e => e.kind === 'delivery.delivered' && e.payload.delegationId === child.delegationId),
      'reconciliação do turno pelo histórico da principal após o segundo corte')
    const database = new DatabaseSync(join(profile,'service',process.platform,'mirai.sqlite'),{readOnly:true})
    let thread: string
    try { thread = String(database.prepare('SELECT thread_id FROM chat_sessions WHERE id=?').get(main.sessionId!)?.thread_id) }
    finally { database.close() }
    const events = await readEvents()
    await app.close(); app = undefined
    process.kill(pid); pid = undefined
    await delay(900)
    inspector = new Codex(workspace, () => {})
    assert.equal(await inspector.open(thread),thread)
    const history = await inspector.history(thread)
    assertChatProof(events, main as Target, child as Target, token, history)
    console.log('PERDA DEPOIS passou: histórico real confirma um turno vinculado; principal usou o dado exclusivo.')
  } finally {
    inspector?.close()
    if (app?.process().exitCode === null) await app.close()
    if (pid) process.kill(pid)
  }
}

async function main() {
  const version = spawnSync('codex', ['--version'],{encoding:'utf8'})
  const auth = join(process.env.CODEX_HOME ?? join(homedir(),'.codex'),'auth.json')
  const revision = execFileSync('git',['rev-parse','--short','HEAD'],{encoding:'utf8'}).trim()
  console.log('REVISÃO', revision, 'AMBIENTE', process.platform, release(), 'PROVEDOR', version.stdout?.trim())
  if (version.status !== 0 || !existsSync(auth)) { console.log('PENDENTE: Codex CLI ou autenticação em arquivo indisponível.'); return }
  const root = mkdtempSync(join(tmpdir(),'mirai-real-'))
  const userHome = join(root,'codex')
  mkdirSync(userHome,{mode:0o700})
  copyFileSync(auth,join(userHome,'auth.json')); chmodSync(join(userHome,'auth.json'),0o600)
  process.env.CODEX_HOME = userHome
  try {
    const workspace = join(root,'workspace'); mkdirSync(workspace)
    const probes = join(root,'provas'); mkdirSync(probes)
    const reset = async () => {
      const store = new Store(join(root,'reset.sqlite'),'local')
      let sessions = new Chats(store)
      try {
        const first = await sessions.open(command('chat.open',{environmentId:'local'},{cwd:probes}))
        let current = first.target
        const threads = new Set([sessions.session(current).thread_id])
        for (const text of ['/clear','/new']) {
          const previous = sessions.session(current)
          const result = await sessions.send(command('chat.send',current,{text}))
          current = result.target as Target
          assert.equal(current.sessionId,first.target.sessionId)
          assert.equal(current.workspaceId,first.target.workspaceId)
          assert.notEqual(current.conversationId,previous.conversation)
          assert.equal(sessions.session(current).role,'principal')
          assert.equal(store.sql.prepare('SELECT thread_id FROM previous_conversations WHERE conversation=?').get(previous.conversation)?.thread_id,previous.thread_id)
          threads.add(sessions.session(current).thread_id)
        }
        assert.equal(threads.size,3)
        sessions.close()
        sessions = new Chats(store)
        await restorePrincipals(sessions)
        assert.ok(store.events(0).some(e=>e.kind==='provider.restored' && e.target.conversationId===current.conversationId),
          'Retomada da principal após reabrir o serviço: ' + String(store.events(0).find(e=>e.kind==='provider.intervention')?.payload.text))
        console.log('RESET passou no Mirai: /clear e /new abriram três threads Codex distintas na mesma principal e preservaram os vínculos.')
      } finally { sessions.close(); store.close() }
    }
    const phase = process.argv[3]
    if (phase && !['chat','lifecycle'].includes(phase)) throw Error('Fase de ensaio inválida')
    const stages = [
      ['RESET', reset], ['CHAT', () => chats(root, workspace)], ['RETOMADA / COMPACTAÇÃO', () => lifecycle(probes)],
    ] as const
    for (const [label, run] of stages) {
      if ((phase === 'chat' && label !== 'CHAT') || (phase === 'lifecycle' && label === 'CHAT')) continue
      if (label === 'CHAT' && process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
        console.log('CHAT PENDENTE: sessão gráfica ausente.'); continue
      }
      const model = process.env.MIRAI_PROOF_MODEL ?? (label === 'CHAT' ? 'gpt-6.2-astra' : 'gpt-6.2-sol')
      writeFileSync(join(userHome,'config.toml'), 'model = ' + JSON.stringify(model) + '\nmodel_reasoning_effort = "low"\n')
      console.log('MODELO', model)
      try { await run() } catch (error) { console.error(label, 'FALHOU:', String(error)); process.exitCode = 1 }
    }
  } finally {
    await delay(750)
    rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:200})
  }
}

void main().catch(error => { console.error(String(error)); process.exitCode = 1 })
