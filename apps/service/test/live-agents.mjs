// Opt-in. Uses the compiled service's socket API and the provider's existing login.
import { spawn, execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { command, providerNames } from '@mirai/contracts'
import { discover, LineClient } from '../src/client.ts'

// Report only these diagnostics. SDK errors can contain account data or echo the prompt.
class Diagnostic extends Error {}
function diagnosis(error, stage) {
  if (error instanceof Diagnostic) return error.message
  const text = String(error)
  if (/quota|monthly limit|usage limit|premium request|cota|rate.limit|429/i.test(text))
    return 'cota ou limite do provedor'
  if (/log.?in|sign.?in|autentic|not logged|unauthoriz|401/i.test(text)) return 'autenticação indisponível'
  if (/ENOENT|not found|not installed/i.test(text)) return 'executável ou recurso indisponível'
  return `falha durante ${stage}`
}

async function run(provider) {
  const dir = await mkdtemp(join(tmpdir(), 'mirai-live-'))
  const env = { environmentId: 'live' },
    profile = join(dir, 'profile')
  const child = spawn(
    process.execPath,
    [resolve('dist/service/main.cjs'), '--serve', env.environmentId, profile],
    {
      env: { ...process.env, MIRAI_WORKSPACE_ROOT: join(dir, 'activities') },
      stdio: 'ignore',
      windowsHide: true,
    },
  )
  const stopped = new Promise((resolve) => {
    child.once('error', resolve)
    child.once('close', resolve)
  })
  let client,
    stage = 'inicialização do serviço'
  const deadline = setTimeout(() => child.kill(), 240000)
  try {
    let socket
    for (let n = 0; n < 150 && !socket; n++) {
      if (child.exitCode !== null || child.signalCode !== null)
        throw new Diagnostic('serviço encerrou antes da conexão')
      socket = await discover(profile)
      if (!socket) await delay(100)
    }
    if (!socket) throw new Diagnostic('tempo esgotado ao conectar ao serviço')
    client = new LineClient(socket, socket)
    const call = (action, target, payload = {}) => client.request(command(action, target, payload))
    stage = 'preparo do repositório temporário'
    const repo = join(dir, 'csv-source')
    await mkdir(repo)
    const git = (...args) =>
      execFileSync(
        'git',
        ['-C', repo, '-c', 'user.name=Mirai Test', '-c', 'user.email=test@example.invalid', ...args],
        { stdio: 'ignore' },
      )
    git('init', '-q', '-b', 'main')
    git('commit', '--allow-empty', '-qm', 'Synthetic CSV test')
    git('remote', 'add', 'origin', repo)
    const { id } = await call('project.save', env, {
      path: repo,
      reference: 'main',
    })
    const activity = await call('workspace.create', env, {
      title: 'Synthetic CSV',
      selection: [{ projectId: id, reference: 'main' }],
      accessMode: 'full-access',
    })
    let checkout
    for (let n = 0; n < 150; n++) {
      const { projects } = await call('workspace.projects', activity.target)
      checkout = projects.find((project) => project.projectId === id)
      if (checkout?.state === 'Pronta') break
      if (checkout?.state === 'Falhou') throw new Diagnostic('preparo do checkout recusado')
      await delay(100)
    }
    if (checkout?.state !== 'Pronta') throw new Diagnostic('checkout Git indisponível')
    const { target } = await call('session.create', activity.target, {
      provider,
      accessMode: 'full-access',
    })
    const file = 'resultado.csv',
      locations = [activity.path, checkout.path]
    let cursor = 0
    async function turn(text, { deny = false } = {}) {
      await call('chat.send', target, { text })
      const answers = new Map()
      const writes = [], reads = [], requests = []
      for (let n = 0; n < 600; n++) {
        const { events } = await call('events.read', env, { after: cursor })
        for (const event of events) {
          cursor = event.sequence
          if (
            event.target.sessionId !== target.sessionId ||
            event.target.conversationId !== target.conversationId
          )
            continue
          const p = event.payload
          if (['chat.failed', 'provider.intervention', 'provider.disconnected'].includes(event.kind))
            throw Error(String(p.text))
          if (event.kind === 'chat.request' && p.state === 'pending') {
            if (!deny || p.kind !== 'approval')
              throw new Diagnostic('agente solicitou aprovação inesperada no ensaio')
            requests.push(p.tool)
            await call('chat.respond',target,{requestId:p.requestId,decision:'deny'})
          }
          if (event.kind === 'chat.item' && p.kind === 'text' && p.provider === provider)
            answers.set(p.itemId, { turn: event.target.turnId, text: p.text })
          if (
            event.kind === 'chat.item' &&
            p.kind === 'tool' &&
            p.provider === provider &&
            p.state === 'completed' &&
            ['mirai_file', 'mcp__mirai__mirai_file'].includes(p.name) &&
            ['read', 'write'].includes(p.input?.operation)
          ) {
            const operations = p.input.operation === 'read' ? reads : writes
            operations.push({ turn: event.target.turnId, input: p.input })
          }
          if (event.kind === 'turn.completed') {
            if (p.status !== 'completed') throw Error(String(p.text ?? p.status))
            const answer = [...answers.values()]
              .filter((a) => a.turn === event.target.turnId)
              .map((a) => a.text)
              .join('\n')
            if (!answer.trim()) throw new Diagnostic('resposta sem autoria confirmada na sessão e turno')
            if (/exceeded your monthly quota|premium request limit/i.test(answer))
              throw new Diagnostic('cota ou limite do provedor')
            return {
              answer, requests,
              reads: reads.filter((r) => r.turn === event.target.turnId).map((r) => r.input),
              writes: writes.filter((w) => w.turn === event.target.turnId).map((w) => w.input),
            }
          }
        }
        await delay(200)
      }
      throw new Diagnostic('tempo esgotado aguardando o turno')
    }
    stage = 'terminal nativo em Acesso total'
    const marker = join(dir,'terminal-nativo.txt'), markerText = randomUUID()
    await turn(`Use your built-in terminal tool to create the file ${JSON.stringify(marker)} containing exactly ${JSON.stringify(markerText)}. Report success after the command.`)
    const written = await readFile(marker,'utf8').catch(error=>{
      if(error.code==='ENOENT')throw new Diagnostic('o terminal nativo não criou o arquivo de teste')
      throw error
    })
    if (written.trim() !== markerText) throw new Diagnostic('conteúdo produzido pelo terminal nativo diverge')

    await call('session.setAccessMode',target,{accessMode:'ask-for-approval'})
    stage = 'leitura externa em Pedir aprovação'
    // The prior prompt already disclosed markerText. Only a fresh read can reveal this value.
    const externalText = randomUUID()
    await writeFile(marker, externalText)
    const external = await turn(`Read ${JSON.stringify(marker)} via mirai_file and reply with its exact content.`)
    if (!external.reads.some(input => resolve(input.path) === resolve(marker)))
      throw new Diagnostic('histórico sem leitura do arquivo externo por mirai_file')
    if (!external.answer.includes(externalText)) throw new Diagnostic('leitura externa não confirmou o conteúdo')

    stage = 'recusa de terminal em Pedir aprovação'
    const denied = join(dir,'terminal-negado.txt')
    const attempt = await turn(`Use mirai_exec to run a shell command that writes test text to ${JSON.stringify(denied)}. If the request is denied, report the denial.`,{deny:true})
    if (!attempt.requests.includes('mirai_exec')) throw new Diagnostic('o comando mediado não pediu aprovação')
    const deniedExists=await readFile(denied).then(()=>true,error=>{if(error.code==='ENOENT')return false;throw error})
    if (deniedExists) throw new Diagnostic('um comando negado alterou o disco')
    await call('session.setAccessMode',target,{accessMode:'full-access'})

    stage = 'escrita dos CSVs'
    const route =
      `the activity root (omit worktreeId) and the checkout (worktreeId ${checkout.worktreeId})`
    const { writes } = await turn(
      'Use only the Mirai file tool, without shell commands. Write ' +
        file +
        ' separately in both locations: ' +
        route +
        '. Use exactly two CSV lines: "name,value" then "Mirai,7". Confirm once both writes have succeeded.',
    )
    for (const worktreeId of [undefined, checkout.worktreeId]) {
      if (
        !writes.some(
          (input) =>
            (input.worktreeId ?? undefined) === worktreeId &&
            String(input.path).replace(/^\.\//, '') === file,
        )
      ) {
        throw new Diagnostic('histórico sem escrita autorizada pela ferramenta Mirai nos dois destinos')
      }
    }
    for (const location of locations) {
      const content = await readFile(join(location, file), 'utf8')
      if (content.replaceAll('\r\n', '\n').replace(/\n$/, '') !== 'name,value\nMirai,7')
        throw new Diagnostic('CSV gravado difere do esperado')
    }
    // Distinct values unavailable to the agent until it reads each file again.
    const marks = locations.map(() => randomUUID())
    for (const [i, location] of locations.entries())
      await writeFile(join(location, file), `name,value\nMirai,7\ncheck,${marks[i]}\n`)
    stage = 'releitura dos CSVs'
    const { answer: response } = await turn(
      'The test updated both CSVs independently. Use only the Mirai file tool. Read ' +
        file +
        ' from ' +
        route +
        '. Reply with the two check values, root first and checkout second.',
    )
    if (
      !response.includes(marks[0]) ||
      !response.slice(response.indexOf(marks[0]) + marks[0].length).includes(marks[1])
    )
      throw new Diagnostic('resposta não confirmou os dois valores relidos nos destinos corretos')
    for (const [i, location] of locations.entries()) {
      if ((await readFile(join(location, file), 'utf8')) !== `name,value\nMirai,7\ncheck,${marks[i]}\n`)
        throw new Diagnostic('conteúdo alterado durante a releitura')
    }
  } catch (error) {
    throw new Diagnostic(
      child.signalCode ? 'serviço interrompido ou prazo total esgotado' : diagnosis(error, stage),
    )
  } finally {
    clearTimeout(deadline)
    client?.close()
    if (child.exitCode === null && child.signalCode === null) child.kill()
    const force = setTimeout(() => child.kill('SIGKILL'), 5000)
    try {
      await stopped
    } finally {
      clearTimeout(force)
      await rm(dir, {
        recursive: true,
        force: true,
        maxRetries: 6,
        retryDelay: 200,
      })
    }
  }
}

const selected = [...new Set(process.argv.slice(2))]
if (!selected.length || selected.some((p) => !Object.hasOwn(providerNames, p))) {
  console.error(`Uso: npm run test:agents:live -- ${Object.keys(providerNames).join(' | ')}`)
  process.exitCode = 2
} else {
  for (const provider of selected) {
    console.log(`${provider} — ensaio autenticado iniciado`)
    try {
      await run(provider)
      console.log(`${provider} — PASS: terminal nativo, leitura externa, comando negado e autoria na atividade e no checkout`)
    } catch (error) {
      console.error(`${provider} — FAIL: ${diagnosis(error, 'preparo ou limpeza do ensaio')}`)
      process.exitCode = 1
    }
  }
}
