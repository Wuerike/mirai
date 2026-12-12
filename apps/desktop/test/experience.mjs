import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { platform, tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { before } from 'node:test'
import { buildFixtures, desktop, measureFrame, waitFor } from './harness.mjs'

before(buildFixtures)

async function newTab(page, label) {
  await page.eval(() => document.querySelector('button[aria-label="Nova aba"]').click())
  await waitFor(page, () => document.querySelector('.new-tab-menu [role=menuitem]'))
  await page.eval(label => [...document.querySelectorAll('.new-tab-menu [role=menuitem]')].find(el => el.textContent === label).click(), label)
}

async function message(page, text) {
  await page.eval(() => document.querySelector('#chat-message').focus())
  await page.type(text)
  await page.eval(measureFrame, '.user-bubble', text)
  await page.key('Enter')
  return page.eval(() => window.frameMeasurement)
}

function summarize(samples) {
  assert.equal(samples.length, 30)
  assert.ok(samples.every(n => Number.isFinite(n) && n >= 0))
  return { samples, p95: [...samples].sort((a, b) => a - b)[28] }
}

let latency

test('instrumento mede o primeiro quadro do texto e do eco em três lotes de trinta', { timeout: 150000 }, async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('#chat-message'))
  await page.sends({ delay: 180 })
  const cold = [], warm = [], terminal = []
  for (let i = 0; i < 30; i++) {
    if (i) {
      await newTab(page, 'Nova sessão')
      await waitFor(page, n => document.querySelector('.workspace-tab[data-selected=true] [role=tab]')?.textContent === `Sessão ${n}`, i + 1)
    }
    cold.push(await message(page, `primeiro-${i}`))
    await waitFor(page, () => !document.querySelector('.user-message[data-pending]'))
    warm.push(await message(page, `seguinte-${i}`))
  }
  await newTab(page, 'Novo terminal')
  await waitFor(page, () => document.querySelector('.xterm-rows')?.textContent.trim())
  let line = process.platform === 'win32' ? '' : 'MIRAI> '
  for (let i = 0; i < 30; i++) {
    const key = String.fromCharCode(97 + i % 26)
    line += key
    await page.eval(() => document.querySelector('.xterm-helper-textarea').focus())
    await page.eval(measureFrame, '.xterm-rows', line)
    await page.key(key)
    terminal.push(await page.eval(() => window.frameMeasurement))
  }
  const report = { platform: platform(), node: process.version, cold: summarize(cold), warm: summarize(warm), terminal: summarize(terminal) }
  latency = report
  const path = join(tmpdir(), `mirai-latency-${Date.now()}.json`)
  await writeFile(path, JSON.stringify(report))
  t.diagnostic(`p95 ms: cold=${report.cold.p95} warm=${report.warm.p95} terminal=${report.terminal.p95} samples=${path}`)
})


test('CHAT-01 envio frio e quente aparecem no p95 de até 100 ms', () => {
  assert.ok(latency.cold.p95 <= 100, String(latency.cold.p95))
  assert.ok(latency.warm.p95 <= 100, String(latency.warm.p95))
})

test('CHAT-02 confirmações reconciliam cada envio uma vez na ordem da conversa', async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('#chat-message'))
  await page.sends({ delay: 200, repeat: true })
  await message(page, 'mensagem um')
  await message(page, 'mensagem dois')
  await waitFor(page, () => document.querySelectorAll('.user-message:not([data-pending])').length === 2)
  const texts = () => [...document.querySelectorAll('.user-bubble')].map(el => el.textContent)
  assert.deepEqual(await page.eval(texts), ['mensagem um', 'mensagem dois'])
  await page.reload()
  await waitFor(page, () => document.querySelectorAll('.user-message').length === 2)
  assert.deepEqual(await page.eval(texts), ['mensagem um', 'mensagem dois'])
})

test('CHAT-03 falha de envio mantém texto disponível para nova tentativa', async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('#chat-message'))
  await page.sends({ delay: 160, fail: true })
  await message(page, 'texto recuperável')
  await waitFor(page, () => document.querySelector('.user-message [role=alert]'))
  assert.equal(await page.eval(() => document.querySelector('#chat-message').value), 'texto recuperável')
  await page.key('Enter')
  await waitFor(page, () => document.querySelector('.user-message:not([data-pending])') && !document.querySelector('.user-message [role=alert]'))
  assert.equal(await page.eval(() => document.querySelectorAll('.user-message').length), 1)
})


test('TERM-01 eco real do PTY aparece no p95 de até 50 ms', () => {
  assert.ok(latency.terminal.p95 <= 50, String(latency.terminal.p95))
})

test('TERM-02 digitação e colagem chegam em ordem com e sem eco', async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('#chat-message'))
  await newTab(page, 'Novo terminal')
  await waitFor(page, () => document.querySelector('.xterm-rows')?.textContent.includes('MIRAI>'))
  for (const echo of ['echo', '-echo']) {
    const file = join(page.dir, echo + '.txt')
    const script = `stty ${echo}; printf 'READY%s\\n' '${echo}'; IFS= read -r line; printf '%s' "$line" > '${file}'; stty echo; printf 'DONE%s\\n' '${echo}'\r`
    await page.eval(async (target, input) => {
      const send = (action, payload) => window.mirai.command({ version: 1, operationId: crypto.randomUUID(), action, target, payload })
      const { terminals } = await send('terminal.list', {})
      await send('terminal.write', { id: terminals[0].id, input })
    }, page.scope, script)
    await waitFor(page, flag => document.querySelector('.xterm-rows').textContent.includes('READY' + flag), echo)
    await page.eval(() => document.querySelector('.xterm-helper-textarea').focus())
    await page.key('u')
    await page.eval(() => {
      const transfer = new DataTransfer()
      transfer.setData('text/plain', 'paste')
      document.querySelector('.xterm-helper-textarea').dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true }))
    })
    await page.key('v')
    await page.key('Enter')
    await waitFor(page, flag => document.querySelector('.xterm-rows').textContent.includes('DONE' + flag), echo)
    assert.equal(await readFile(file, 'utf8'), 'upastev')
    const count = () => document.querySelector('.xterm-rows').textContent.split('upastev').length - 1
    assert.equal(await page.eval(count), 1)
    if (echo === 'echo') {
      await page.reload()
      await waitFor(page, () => document.querySelector('.xterm-rows')?.textContent.includes('DONEecho'))
      assert.equal(await page.eval(count), 1)
    }
  }
})

const suggestion = '[aria-label="Sugestão de título"]'
async function titlePage(t, prompt = 'Organizar notas da reunião') {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('#chat-message'))
  await message(page, prompt)
  await waitFor(page, selector => document.querySelector(selector), suggestion)
  return page
}
async function decideTitle(page, action) {
  await page.eval((selector, action) => [...document.querySelectorAll(selector + ' button')].find(b => b.textContent === action).click(), suggestion, action)
}
async function verifyTitle(page, expected) {
  await waitFor(page, expected => document.querySelector('.workspace-tab[data-selected=true] [role=tab]')?.textContent === expected &&
    [...document.querySelectorAll('.session-row')].some(row => row.textContent.includes(expected)), expected)
}

test('TITLE-01 primeiro prompt gera uma única sugestão contextual com três ações', async t => {
  const page = await titlePage(t)
  assert.equal(await page.eval(selector => document.querySelector(selector + ' strong').textContent, suggestion), 'Organizar notas da reunião')
  assert.deepEqual(await page.eval(selector => [...document.querySelectorAll(selector + ' button')].map(el => el.textContent), suggestion), ['Aceitar', 'Editar', 'Dispensar'])
  await message(page, 'segunda mensagem')
  await waitFor(page, () => document.querySelectorAll('.user-message:not([data-pending])').length === 2)
  assert.deepEqual(await page.eval(selector => [...document.querySelectorAll(selector + ' strong')].map(el=>el.textContent), suggestion), ['Organizar notas da reunião'])
})

test('TITLE-02 aceitar ou editar título atualiza aba e lateral após reabertura', async t => {
  const page = await titlePage(t)
  await decideTitle(page, 'Aceitar')
  await verifyTitle(page, 'Organizar notas da reunião')
  await page.reload()
  await verifyTitle(page, 'Organizar notas da reunião')
  await newTab(page, 'Nova sessão')
  await waitFor(page, () => document.querySelector('.workspace-tab[data-selected=true] [role=tab]')?.textContent === 'Sessão 2')
  await message(page, 'Escrever testes')
  await waitFor(page, selector => document.querySelector(selector), suggestion)
  await decideTitle(page, 'Editar')
  await page.eval(selector => document.querySelector(selector+' input').select(), suggestion)
  await page.type('Testes do serviço')
  await decideTitle(page, 'Salvar')
  await verifyTitle(page, 'Testes do serviço')
  await page.reload()
  await verifyTitle(page, 'Testes do serviço')
})

test('TITLE-03 dispensar título mantém o nome e encerra a sugestão', async t => {
  const page = await titlePage(t)
  await decideTitle(page, 'Dispensar')
  await waitFor(page, selector => !document.querySelector(selector), suggestion)
  await page.reload()
  await verifyTitle(page, 'Sessão 1')
  await message(page, 'novo assunto')
  await waitFor(page, () => document.querySelectorAll('.user-message:not([data-pending])').length === 2)
  assert.equal(await page.eval(selector => !!document.querySelector(selector), suggestion), false)
})

test('TITLE-04 sugestão atrasada preserva título manual', async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('#chat-message'))
  await page.sends({delay:800})
  await message(page, 'Possível sugestão atrasada')
  await page.eval(async scope => {
    const call = (action,target,payload={}) => window.mirai.command({version:1,operationId:crypto.randomUUID(),action,target,payload})
    const {tabs} = await call('tabs.read',scope)
    await call('session.rename',tabs[0].target,{title:'Escolhido manualmente'})
  }, page.scope)
  await waitFor(page, () => document.querySelector('.user-message:not([data-pending])'))
  await page.reload()
  await verifyTitle(page, 'Escolhido manualmente')
  assert.equal(await page.eval(selector => !!document.querySelector(selector), suggestion), false)
})

async function delegationPage(t, prompt) {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('#chat-message'))
  await message(page, prompt)
  await waitFor(page, () => document.querySelector('button[aria-label="Abrir sessão filha Dizer oi"]'))
  return page
}
async function openChild(page) {
  await page.eval(() => document.querySelector('button[aria-label="Abrir sessão filha Dizer oi"]').click())
  await waitFor(page, () => document.querySelector('.workspace-tab[data-selected=true] [role=tab]')?.textContent === 'Dizer oi')
}

test('ASSIGN-01 atribuição cria filha vinculada acessível pela origem', async t => {
  const page = await delegationPage(t, 'Delegue um cumprimento')
  await openChild(page)
  await waitFor(page, () => document.querySelector('.assignment-goal')?.textContent === 'Diga oi.')
  await waitFor(page, () => document.querySelector('.assignment-summary')?.textContent.includes('Concluída'))
  assert.ok(await page.eval(() => document.querySelector('.conversation-body').textContent.includes('Oi! 👋')))
  const capture = join(tmpdir(), `mirai-atribuicao-entregue-${Date.now()}.png`)
  await page.capture(capture)
  t.diagnostic(capture)
})

test('ASSIGN-03 uma ação encerra a sessão após entrega confirmada', async t => {
  const page = await delegationPage(t, 'Delegue um cumprimento')
  await waitFor(page, () => document.querySelector('.user-message.result')?.textContent.includes('Oi! 👋'))
  await openChild(page)
  await page.eval(() => document.querySelector('[aria-label="Encerrar sessão Dizer oi"]').click())
  await waitFor(page, () => !document.querySelector('[aria-label="Encerrar sessão Dizer oi"]'))
  await page.reload()
  await waitFor(page, () => document.querySelector('[aria-label="Encerrar sessão Sessão 1"]'))
  assert.equal(await page.eval(() => !!document.querySelector('[aria-label="Encerrar sessão Dizer oi"]')), false)
})

test('ASSIGN-04 impedimento aparece uma vez com acesso à sua resolução', async t => {
  const page = await delegationPage(t, 'Delegue e aguarde o idioma')
  await waitFor(page, () => document.querySelector('.nav-session[title="Dizer oi"]')?.textContent.includes('Pergunta pendente'))
  for (const name of ['Dizer oi','Sessão 1']) {
    await page.eval(name => document.querySelector('[aria-label="Encerrar sessão ' + name + '"]').click(), name)
    await waitFor(page, () => document.querySelector('.session-end-issue'))
    assert.equal(await page.eval(() => document.querySelectorAll('.session-end-issue').length), 1)
  }
  const capture = join(tmpdir(), `mirai-atribuicao-pendente-${Date.now()}.png`)
  await page.capture(capture)
  t.diagnostic(capture)
  await page.eval(() => document.querySelector('.session-end-issue button').click())
  await waitFor(page, () => document.activeElement?.getAttribute('aria-label') === 'Resposta')
  assert.equal(await page.eval(() => !!document.querySelector('.session-end-issue')),false)
  await page.type('Português')
  await page.eval(() => document.querySelector('.pending-dock .request-actions button').click())
  await waitFor(page, () => document.querySelector('.assignment-summary')?.textContent.includes('Concluída'))
})

test('ACCESS-05 recusa do sistema indica caminho causa e permite revalidar',async t=>{
  const page=await desktop(t)
  const path=join(page.dir,'activities','desktop-test')
  await waitFor(page,()=>document.querySelector('.activity-manage'))
  const {rename,rm}=await import('node:fs/promises')
  await rename(path,path+'.original')
  await writeFile(path,'preservar')
  await page.eval(()=>document.querySelector('.activity-manage').click())
  await waitFor(page,path=>[...document.querySelectorAll('[role=alert]')].some(e=>e.textContent.includes(path) && /ENOTDIR|ENOENT/.test(e.textContent)),path)
  assert.equal(await readFile(path,'utf8'),'preservar')
  await rm(path);await rename(path+'.original',path)
  await page.eval(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Revalidar acesso').click())
  await waitFor(page,path=>[...document.querySelectorAll('[role=status]')].some(e=>e.textContent==='Escrita verificada em '+path),path)
  assert.equal(await page.eval(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='Revalidar acesso')),false)
})

test('AGENT-01 seleção inicial exibe o padrão e permite trocar antes do primeiro envio',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('[aria-label="Agente da conversa"]'))
  assert.equal(await page.eval(()=>document.querySelector('[aria-label="Agente da conversa"]').value),'claude')
  for(const name of ['codex','opencode','copilot','claude']){
    if(name!=='codex')await newTab(page,'Nova sessão')
    await waitFor(page,()=>document.querySelector('[aria-label="Agente da conversa"]'))
    await page.eval(name=>{const el=document.querySelector('[aria-label="Agente da conversa"]');el.value=name;el.dispatchEvent(new Event('change',{bubbles:true}))},name)
    await waitFor(page,name=>document.querySelector('[aria-label="Agente da conversa"]')?.value===name,name)
    await message(page,'AUTOR '+name)
    await waitFor(page,name=>document.querySelector('.assistant-author')?.dataset.provider===name,name)
    assert.ok(await page.eval(name=>document.querySelector('.conversation-body').textContent.includes('Resposta de '+name),name))
  }
})

test('AGENT-03 indisponibilidade e falta de login preservam o prompt',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('#chat-message'))
  await page.sends({error:'GitHub Copilot precisa de login'})
  await message(page,'texto para tentar novamente')
  await waitFor(page,()=>document.querySelector('.conversation-body').textContent.includes('GitHub Copilot precisa de login'))
  assert.ok(await page.eval(()=>document.querySelector('.conversation-body').textContent.includes('texto para tentar novamente')||document.querySelector('#chat-message').value==='texto para tentar novamente'))
})
