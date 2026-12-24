import './socket.mjs'
import {readShortcutSources,shortcuts as openShortcutSettings} from './shortcuts.mjs'
import {expectedShortcuts,inventoryId} from './shortcut-inventory.mjs'
import {appearance,selectTheme,themeIds} from './appearance.mjs'
import {expandProject,git,seedProjects} from './git-explorer.mjs'
import './locale.mjs'
import {tabKey} from '@mirai/contracts'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, readdir, realpath, rename, rm as removeFile, writeFile } from 'node:fs/promises'
import { EOL, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { build } from 'esbuild'
import test, { before } from 'node:test'
import { buildFixtures, desktop, firstFileSave, newTab, saveNewFile, waitFor } from './harness.mjs'
import { watchAuthorization } from '../packaging/update-smoke.mjs'

before(buildFixtures)

async function message(page, text) {
  await page.eval(() => document.querySelector('.composer-field textarea').focus())
  await page.type(text)
  await page.key('Enter')
  await waitFor(page,text=>[...document.querySelectorAll('.user-bubble')].some(el=>el.textContent.includes(text)),text)
}

test('CHAT-02 confirmações reconciliam cada envio uma vez na ordem da conversa', async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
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
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
  await page.sends({ delay: 160, fail: true })
  await message(page, 'texto recuperável')
  await waitFor(page, () => document.querySelector('.user-message [role=alert]'))
  assert.equal(await page.eval(() => document.querySelector('.composer-field textarea').value), 'texto recuperável')
  await page.key('Enter')
  await waitFor(page, () => document.querySelector('.user-message:not([data-pending])') && !document.querySelector('.user-message [role=alert]'))
  assert.equal(await page.eval(() => document.querySelectorAll('.user-message').length), 1)
})

test('Composer recupera histórico da sessão e restaura rascunho e edições temporárias', async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
  await message(page, 'Primeiro prompt')
  await message(page, 'Segundo prompt')
  await waitFor(page, () => document.querySelectorAll('.user-message:not([data-pending])').length === 2)
  await page.restart()
  await waitFor(page, () => document.querySelectorAll('.user-message').length === 2 && document.querySelector('.composer-field textarea'))
  const value = () => page.eval(() => document.querySelector('.composer-field textarea').value)
  await page.eval(() => document.querySelector('.composer-field textarea').focus())
  await page.type('Rascunho\nSegunda linha')
  await page.chord('ArrowUp')
  assert.equal(await value(), 'Rascunho\nSegunda linha')
  await page.chord('ArrowUp')
  assert.equal(await value(), 'Segundo prompt')
  assert.equal(await page.eval(() => document.activeElement.selectionStart), 'Segundo prompt'.length)
  await page.type(' editado')
  await page.chord('ArrowUp')
  assert.equal(await value(), 'Primeiro prompt')
  await page.chord('ArrowUp')
  assert.equal(await value(), 'Primeiro prompt')
  await page.chord('ArrowDown')
  assert.equal(await value(), 'Segundo prompt editado')
  await page.chord('ArrowDown')
  assert.equal(await value(), 'Rascunho\nSegunda linha')
  await page.chord('ArrowUp')
  assert.equal(await value(), 'Segundo prompt')
  await page.chord('ArrowDown')
  assert.equal(await value(), 'Rascunho\nSegunda linha')
  await page.eval(() => document.activeElement.select())
  const wrapped = 'Uma linha comprida '.repeat(30)
  await page.type(wrapped)
  await page.chord('ArrowUp')
  assert.equal(await value(), wrapped)
  assert.ok(await page.eval(() => document.activeElement.selectionStart < document.activeElement.value.length))
  await page.eval(() => document.activeElement.setSelectionRange(0, 0))
  await page.chord('ArrowUp')
  assert.equal(await value(), 'Segundo prompt')
  await page.type(' reenviado')
  await page.key('Enter')
  await waitFor(page, () => [...document.querySelectorAll('.user-bubble')].some(el => el.textContent === 'Segundo prompt reenviado'))
  assert.equal(await value(), '')
  await newTab(page, 'Nova sessão')
  await waitFor(page, () => document.querySelector('.composer-field textarea') && !document.querySelector('.user-bubble'))
  await page.eval(() => document.querySelector('.composer-field textarea').focus())
  await page.chord('ArrowUp')
  assert.equal(await value(), '')
})

test('Composer edita listas em texto puro e Esc Tab libera o foco', async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
  const value = () => page.eval(() => document.querySelector('.composer-field textarea').value)
  await page.eval(() => document.querySelector('.composer-field textarea').focus())
  await page.type('- primeiro')
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.composer-bullet')].map(el => el.textContent)), ['- '])
  await page.chord('Shift+Enter')
  assert.equal(await value(), '- primeiro\n- ')
  await page.chord('Tab')
  await page.type('subitem')
  await page.chord('Shift+Enter')
  assert.equal(await value(), '- primeiro\n    - subitem\n    - ')
  await page.chord('Shift+Enter')
  assert.equal(await value(), '- primeiro\n    - subitem\n    - \n    - ')
  await page.eval(() => document.activeElement.setSelectionRange('- primeiro\n    - subitem\n'.length, document.activeElement.value.length))
  await page.chord('Backspace')
  assert.equal(await value(), '- primeiro\n    - subitem\n')
  await page.type('8. oito')
  await page.chord('Shift+Enter')
  await page.type('nove')
  const text = '- primeiro\n    - subitem\n8. oito\n9. nove'
  assert.equal(await value(), text)
  await page.eval(() => document.activeElement.select())
  await page.chord('Tab')
  assert.equal(await value(), text.split('\n').map(line => `    ${line}`).join('\n'))
  await page.chord('Shift+Tab')
  assert.equal(await value(), text)
  await page.eval(() => document.activeElement.setSelectionRange(0, 0))
  await page.chord('Escape')
  await page.chord('Tab')
  assert.equal(await value(), text)
  assert.ok(await page.eval(() => document.activeElement.matches('.chat-composer button')))
  await page.chord('Shift+Tab')
  assert.ok(await page.eval(() => document.activeElement.matches('.composer-field textarea')))
  await page.chord('Escape')
  await page.chord('Shift+Tab')
  assert.ok(await page.eval(() => !document.activeElement.matches('.composer-field textarea')))
  await page.eval(() => document.querySelector('.composer-field textarea').focus())
  await page.key('Enter')
  await waitFor(page, () => document.querySelector('.user-message:not([data-pending])'))
  assert.equal(await page.eval(() => document.querySelector('.user-bubble').textContent), text)
})

test('Composer mostra bullets e acompanha o cursor quando a edição passa da altura máxima', async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
  await page.eval(() => document.querySelector('.composer-field textarea').focus())
  await page.type('- primeiro\n    * segundo\n1. numerado\nTexto com - e * no meio')
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.composer-bullet')].map(el => [el.textContent, getComputedStyle(el).backgroundImage.startsWith('radial-gradient')])), [['- ', true], ['* ', true]])
  await page.eval(() => document.activeElement.select())
  await page.type('Texto livre')
  const assertScrolledCaret = async () => {
    const state = await page.eval(() => {
      const field = document.activeElement, marks = document.querySelector('.composer-marks')
      const range = document.createRange()
      range.setStart(marks.lastChild, marks.lastChild.textContent.length - 1)
      range.collapse(true)
      const caret = range.getBoundingClientRect(), bounds = marks.getBoundingClientRect()
      return { start: field.selectionStart, length: field.value.length, scroll: field.scrollTop, max: field.scrollHeight - field.clientHeight,
        marksScroll: marks.scrollTop, caretVisible: caret.top >= bounds.top && caret.bottom <= bounds.bottom + 2 }
    })
    assert.equal(state.start, state.length)
    assert.ok(state.scroll > 0 && Math.abs(state.scroll - state.max) <= 1, JSON.stringify(state))
    assert.ok(Math.abs(state.scroll - state.marksScroll) <= 2 && state.caretVisible, JSON.stringify(state))
  }
  for (let line = 0; line < 12; line++) await page.chord('Shift+Enter')
  assert.equal(await page.eval(() => document.activeElement.value), 'Texto livre' + '\n'.repeat(12))
  await assertScrolledCaret()
  await page.type('* item')
  for (let line = 0; line < 12; line++) {
    await page.chord('Shift+Enter')
    await page.type(`item ${line}`)
    await assertScrolledCaret()
  }
  await page.chord('Shift+Enter')
  await assertScrolledCaret()
  assert.ok(await page.eval(() => document.activeElement.value.endsWith('\n* ')))
  await page.chord('Shift+Enter')
  await assertScrolledCaret()
  assert.ok(await page.eval(() => document.activeElement.value.endsWith('\n* \n* ')))
})

test('Composer ativa bullets pelo espaço e permite desfazer a formatação mantendo o marcador', async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
  const state = () => page.eval(() => ({text: document.activeElement.value,
    bullets: [...document.querySelectorAll('.composer-bullet')].map(el => el.textContent)}))
  await page.eval(() => document.querySelector('.composer-field textarea').focus())
  await page.type('-')
  assert.deepEqual(await state(), {text: '-', bullets: []})
  await page.type(' ')
  assert.deepEqual(await state(), {text: '- ', bullets: ['- ']})
  assert.equal(await page.eval(() => document.activeElement.selectionStart), 2)
  await page.chord('Backspace')
  assert.deepEqual(await state(), {text: '- ', bullets: []})
  assert.equal(await page.eval(() => document.activeElement.selectionStart), 2)
  await page.type('literal')
  await page.chord('Tab')
  assert.deepEqual(await state(), {text: '    - literal', bullets: []})
  await page.chord('Shift+Tab')
  await page.chord('Shift+Enter')
  assert.deepEqual(await state(), {text: '- literal\n', bullets: []})
  await page.type('*')
  assert.deepEqual(await state(), {text: '- literal\n*', bullets: []})
  await page.type(' ')
  assert.deepEqual(await state(), {text: '- literal\n* ', bullets: ['* ']})
  await page.chord('Delete')
  assert.deepEqual(await state(), {text: '- literal\n* ', bullets: []})
  await page.chord('Backspace')
  assert.deepEqual(await state(), {text: '- literal\n*', bullets: []})
  await page.type(' ')
  assert.deepEqual(await state(), {text: '- literal\n* ', bullets: ['* ']})
  await page.type('formatado')
  await page.chord('Shift+Enter')
  assert.deepEqual(await state(), {text: '- literal\n* formatado\n* ', bullets: ['* ', '* ']})
  await page.chord('Shift+Enter')
  const text = '- literal\n* formatado\n* \n* '
  assert.deepEqual(await state(), {text, bullets: ['* ', '* ', '* ']})
  await page.key('Enter')
  await waitFor(page, () => document.querySelector('.user-message:not([data-pending])'))
  assert.equal(await page.eval(() => document.querySelector('.user-bubble').textContent), text)
})

test('Composer continua listas começando por um item vazio', async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
  await page.eval(() => document.querySelector('.composer-field textarea').focus())
  for (const [prefix, expected] of [['- ', '- \n- \n- '], ['    * ', '    * \n    * \n    * '], ['9. ', '9. \n10. \n11. ']]) {
    await page.eval(() => document.activeElement.select())
    await page.type(prefix)
    await page.chord('Shift+Enter')
    await page.chord('Shift+Enter')
    assert.equal(await page.eval(() => document.activeElement.value), expected)
    assert.equal(await page.eval(() => document.activeElement.selectionStart), expected.length)
  }
  await page.key('Enter')
  await waitFor(page, () => document.querySelector('.user-message:not([data-pending])'))
  assert.equal(await page.eval(() => document.querySelector('.user-bubble').textContent), '9. \n10. \n11. ')
})

test('Composer recupera envios na fila uma vez e mantém o caminho completo da menção', async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
  await message(page, 'PACK manter turno aberto')
  await waitFor(page, () => document.querySelector('.composer-stop'))
  const value = () => page.eval(() => document.querySelector('.composer-field textarea').value)
  await page.type('Leia @notas/arquivo.txt ')
  await page.key('Enter')
  await waitFor(page, () => document.querySelector('.queue-row'))
  await clickCenter(page,'.queue-row button.queue-text')
  await waitFor(page,()=>document.querySelector('.queue-edit-actions'))
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.queue-edit-actions button')].map(button=>getComputedStyle(button).minHeight)),['28px','28px'])
  await clickCenter(page,'.queue-edit-actions button:first-child')
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  await page.chord('ArrowUp')
  assert.equal(await value(), 'Leia @arquivo.txt ')
  await page.chord('ArrowDown')
  assert.equal(await value(), '')
  await writeFile(join(page.dir, 'pack-release'), '')
  await waitFor(page, () => !document.querySelector('.queue-row') && document.querySelectorAll('.user-message:not([data-pending])').length === 2)
  await page.chord('ArrowUp')
  assert.equal(await value(), 'Leia @arquivo.txt ')
  await page.chord('ArrowUp')
  assert.equal(await value(), 'PACK manter turno aberto')
  await page.chord('ArrowDown')
  await page.chord('Tab')
  assert.equal(await value(), '    Leia @arquivo.txt ')
  await page.key('Enter')
  await waitFor(page, () => document.querySelectorAll('.user-message:not([data-pending])').length === 3)
  await withStore(page, store => {
    const sent = store.events(0).findLast(event => event.kind === 'chat.message' && event.payload.role === 'user')
    assert.equal(sent.payload.text, '    Leia @notas/arquivo.txt ')
  })
})


test('TERM-02 digitação e colagem chegam em ordem com e sem eco', async t => {
  const page = await desktop(t)
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
  await newTab(page, 'Novo terminal')
  await waitFor(page, () => document.querySelector('.xterm-rows')?.textContent.includes('MIRAI>'))
  for (const echo of ['echo', '-echo']) {
    const file = join(page.dir, echo + '.txt')
    const script = process.platform === 'win32'
      ? `"${process.execPath}" "${resolve('apps/desktop/test/terminal-input.cjs')}" "${file}" "${echo}"\r`
      : `stty ${echo}; printf 'READY%s\\n' '${echo}'; IFS= read -r line; printf '%s' "$line" > '${file}'; stty echo; printf 'DONE%s\\n' '${echo}'\r`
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

const suggestion = '[aria-label="Renomeie a sua sessão"]'
async function titlePage(t, prompt = 'Organizar notas da reunião', mode='scripted') {
  const page = await desktop(t,mode)
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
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

test('TITLE-01 proposta contextual aparece uma vez, expira ao continuar e aguarda novo contexto', async t => {
  const page = await titlePage(t,undefined,'native-commands')
  assert.equal(await page.eval(selector => document.querySelector(selector + ' .request-option').textContent, suggestion), 'Organizar notas da reunião')
  assert.deepEqual(await page.eval(selector => [...document.querySelectorAll(selector + ' button')].map(el => el.textContent), suggestion), ['Organizar notas da reunião', 'Definir outro nome', 'Dispensar'])
  await message(page, 'segunda mensagem')
  await waitFor(page, () => document.querySelectorAll('.user-message:not([data-pending])').length === 2)
  await waitFor(page,selector=>!document.querySelector(selector),suggestion)
  await newTab(page, 'Nova sessão')
  await waitFor(page, () => document.querySelector('.workspace-tab[data-selected=true] [role=tab]')?.textContent === 'Sessão 2')
  await commandFixture(page,'claude',[commandItem('plugin:review')])
  await message(page, '/plugin:review alterações')
  await waitFor(page, () => document.querySelector('.user-message:not([data-pending])'))
  assert.equal(await page.eval(selector => !!document.querySelector(selector), suggestion), false)
  const prompt='/var/log/app.log cresceu hoje. Investigue o volume.'
  await message(page,prompt)
  await waitFor(page, selector => document.querySelector(selector+' .request-option'), suggestion)
  assert.equal(await page.eval(selector=>document.querySelector(selector+' .request-option').textContent,suggestion),'Investigação do volume de logs')
})

test('TITLE-02 aceitar ou editar título atualiza aba e lateral após reabertura', async t => {
  const page = await titlePage(t)
  await decideTitle(page, 'Organizar notas da reunião')
  await verifyTitle(page, 'Organizar notas da reunião')
  await page.reload()
  await verifyTitle(page, 'Organizar notas da reunião')
  await newTab(page, 'Nova sessão')
  await waitFor(page, () => document.querySelector('.workspace-tab[data-selected=true] [role=tab]')?.textContent === 'Sessão 2')
  await message(page, 'Escrever testes')
  await waitFor(page, selector => document.querySelector(selector), suggestion)
  await decideTitle(page, 'Definir outro nome')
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
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
  await message(page, 'NAME hold')
  await waitFor(page,()=>document.querySelector('.history-scroll')?.textContent.includes('Resposta do agente'))
  await page.eval(async scope => {
    const call = (action,target,payload={}) => window.mirai.command({version:1,operationId:crypto.randomUUID(),action,target,payload})
    const {tabs} = await call('tabs.read',scope)
    await call('session.rename',tabs[0].target,{title:'Escolhido manualmente'})
  }, page.scope)
  await writeFile(join(page.dir,'release-name-offer'),'')
  await waitFor(page, () => document.querySelector('.user-message:not([data-pending])'))
  await page.reload()
  await verifyTitle(page, 'Escolhido manualmente')
  assert.equal(await page.eval(selector => !!document.querySelector(selector), suggestion), false)
})

const packCommand = (page, action, target, payload = {}) => page.eval((action,target,payload) => window.mirai.command({
  version: 1, operationId: crypto.randomUUID(), action, target, payload,
}), action, target, payload)

const agentDialog='dialog.agent-setup[open]'
const waitAgentText=(page,text)=>waitFor(page,(dialog,text)=>document.querySelector(dialog)?.textContent.includes(text),agentDialog,text)
const clickAgentControl=async(page,selector,label)=>{
  const position=await page.eval((selector,label)=>{
    const button=[...document.querySelectorAll(selector)].find(button=>!label||button.textContent===label)
    if(!button)return null
    button.scrollIntoView({block:'nearest'})
    const bounds=button.getBoundingClientRect()
    return [bounds.left+bounds.width/2,bounds.top+bounds.height/2]
  },selector,label)
  assert.ok(position,`Controle ausente: ${selector} ${label??''}`)
  const [x,y]=position
  await page.clickAt(x,y)
}
const clickAgentButton=async(page,label)=>{
  await waitFor(page,(dialog,label)=>document.querySelector(dialog)?.getAnimations().every(animation=>animation.playState==='finished')&&
    [...document.querySelectorAll(dialog+' button')].some(button=>button.textContent===label&&!button.disabled),agentDialog,label)
  await clickAgentControl(page,agentDialog+' button',label)
}
const agentAttempts=async page=>(await readFile(join(page.dir,'agent-installs.jsonl'),'utf8').catch(error=>{
  if(error.code==='ENOENT')return ''
  throw error
})).trim().split('\n').filter(Boolean).map(row=>JSON.parse(row))

test('PACK-064 Entrada vazia oferece instalar ou continuar',async t=>{
  const page=await desktop(t,'setup')
  await page.resize([700,480])
  await waitAgentText(page,'Nenhum cliente de agente encontrado')
  assert.deepEqual(await page.eval(dialog=>[...document.querySelectorAll(dialog+' [data-install-agent]')].map(button=>button.textContent),agentDialog),
    ['Instalar Claude Code','Instalar Codex','Instalar OpenCode','Instalar Google Antigravity','Instalar GitHub Copilot'])
  await clickAgentButton(page,'Instalar Codex')
  await waitAgentText(page,'Instalar Codex neste ambiente?')
  assert.deepEqual(await agentAttempts(page),[])
  await clickAgentButton(page,'Cancelar')
  await clickAgentButton(page,'Continuar sem agente')
  await waitFor(page,dialog=>!document.querySelector(dialog)&&document.querySelector('.composer-field textarea'),agentDialog)
  assert.deepEqual(await agentAttempts(page),[])
})

async function continueWithoutAgent(page){
  await clickAgentButton(page,'Continuar sem agente')
  await waitFor(page,dialog=>!document.querySelector(dialog)&&document.querySelector('.composer-field textarea'),agentDialog)
}

async function emptyProjectHome(t){
  const page=await desktop(t,'setup',{startHome:true})
  await clickAgentButton(page,'Continuar sem agente')
  await waitFor(page,()=>!document.querySelector('dialog[open]') && document.querySelector('.home .actions button'))
  assert.deepEqual((await packCommand(page,'catalog.list',{environmentId:page.scope.environmentId})).projects,[])
  return page
}

test('PACK-108 Catálogo vazio explica a criação só com título',async t=>{
  const page=await emptyProjectHome(t)
  await clickAgentControl(page,'.home .actions button','Iniciar atividade')
  await waitFor(page,()=>document.querySelector('.page-lede')?.textContent==='Dê um título para começar com Rascunhos.')
  assert.equal(await page.eval(()=>document.querySelector('.form [type=submit]').disabled),true)
})

test('PACK-119 Título sem projetos nem agentes abre Rascunhos',async t=>{
  const page=await emptyProjectHome(t)
  await clickAgentControl(page,'.home .actions button','Iniciar atividade')
  await waitFor(page,()=>document.querySelector('.form input[required]'))
  await clickAgentControl(page,'.form input[required]')
  await page.type('Notas sem projeto')
  await waitFor(page,()=>document.querySelector('.form [type=submit]')?.disabled===false)
  await clickAgentControl(page,'.form [type=submit]')
  await waitFor(page,()=>document.querySelector('.nav-activity-link[aria-current=page] .nav-activity-title')?.textContent==='Notas sem projeto')
  await showDrafts(page)
  assert.equal(await page.eval(()=>!!document.querySelector('dialog.agent-setup[open]')),false)
  assert.deepEqual(await agentAttempts(page),[])
})

test('PACK-120 Iniciar atividade continua sendo a ação principal',async t=>{
  const page=await emptyProjectHome(t)
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.home .actions button.primary')].map(button=>[button.textContent,button.disabled])),
    [['Iniciar atividade',false]])
  await clickAgentControl(page,'.home .actions button.primary','Iniciar atividade')
  await waitFor(page,()=>document.querySelector('.page h1')?.textContent==='Nova atividade')
})

async function projectRepository(page,name,{branches=[]}={}) {
  const path=join(page.dir,name)
  await mkdir(path,{recursive:true})
  git(path,'init','-q','-b','main')
  git(path,'commit','--allow-empty','-qm','base')
  for(const branch of branches)git(path,'branch',branch)
  return realpath(path)
}

const projectEnvironment=page=>({environmentId:page.scope.environmentId})
const projectSearch='.project-picker input[type=search]'

async function openActivityForm(page,title='Planejar a revisão') {
  const label=await page.eval(()=>document.documentElement.lang==='en' ? 'New activity' : 'Nova atividade')
  const button=`button[aria-label="${label}"]`
  await waitFor(page,selector=>document.querySelector(selector),button)
  await clickAgentControl(page,button)
  await waitFor(page,()=>document.querySelector('.form input[required]'))
  await clickAgentControl(page,'.form input[required]')
  await page.type(title)
  await waitFor(page,()=>document.querySelector('.form .path-preview output'))
}

const activityFormValues=page=>page.eval(()=>({
  title:document.querySelector('.form input[required]').value,
  path:document.querySelector('.form .path-preview output').textContent,
  query:document.querySelector('.form input[type=search]').value,
  selected:[...document.querySelectorAll('.form .picked-project')].map(row=>[
    row.querySelector('span').textContent,row.querySelector('.choice-trigger').value,
  ]),
}))

async function addProjectMatch(page,name) {
  await waitFor(page,selector=>document.querySelector(selector),projectSearch)
  await clickAgentControl(page,projectSearch)
  await page.type(name)
  await waitFor(page,name=>[...document.querySelectorAll('.project-matches strong')].some(match=>match.textContent===name),name)
  await page.key('Enter')
  await waitFor(page,name=>[...document.querySelectorAll('.picked-project > span')].some(label=>label.textContent===name),name)
}

async function activityDraftWithProject(t) {
  const page=await desktop(t)
  const project=await projectRepository(page,'Revisão',{branches:['revisao']})
  await packCommand(page,'project.save',projectEnvironment(page),{path:project,reference:'revisao'})
  await openActivityForm(page)
  await addProjectMatch(page,'Revisão')
  await waitFor(page,()=>document.querySelector('.picked-project .choice-trigger')?.value==='revisao')
  return {page,project,values:await activityFormValues(page)}
}

async function openProjectRegistration(page) {
  await clickAgentControl(page,'.page .form button','Cadastrar projeto')
  await waitFor(page,()=>document.querySelector('.clone-form [data-folder-trigger]'))
}

async function chooseRegistrationFolders(page,paths,names) {
  await page.folders(paths)
  await clickAgentControl(page,'.clone-form [data-folder-trigger]')
  await waitFor(page,names=>[...document.querySelectorAll('.clone-entry strong')].map(node=>node.textContent).join('|')===names.join('|'),names)
}

test('PACK-109 Cadastro preserva os campos em andamento',async t=>{
  const {page,values}=await activityDraftWithProject(t)
  await openProjectRegistration(page)
  assert.deepEqual(await activityFormValues(page),values)
  assert.deepEqual(values.selected,[['Revisão','revisao']])
  assert.equal(await page.eval(()=>document.querySelector('.clone-form [data-folder-trigger]').textContent),'Escolher pastas')
})

test('PACK-110 Retorno seleciona cada projeto novo uma vez',async t=>{
  const {page,project,values}=await activityDraftWithProject(t)
  const first=await projectRepository(page,'Relatórios'),second=await projectRepository(page,'Documentos')
  await openProjectRegistration(page)
  await chooseRegistrationFolders(page,[first,first+'/.',project+'/.',second],['Relatórios','Documentos'])
  await clickAgentControl(page,'.clone-form button[type=submit]','Salvar 2 projetos')
  await waitFor(page,()=>!document.querySelector('.clone-form')&&document.querySelectorAll('.picked-project').length===3)
  await waitFor(page,()=>{
    const branches=[...document.querySelectorAll('.picked-project .choice-trigger')]
    return branches.length===3 && branches.every(select=>!!select.value)
  })
  assert.deepEqual(await activityFormValues(page),{...values,selected:[...values.selected,['Relatórios','main'],['Documentos','main']]})
  const {projects}=await packCommand(page,'catalog.list',projectEnvironment(page))
  assert.deepEqual(projects.map(record=>record.path).sort(),[first,project,second].sort())
})

test('PACK-111 Cancelamento restaura formulário anterior',async t=>{
  const {page,values}=await activityDraftWithProject(t)
  const path=await projectRepository(page,'Documentos')
  await clickAgentControl(page,projectSearch)
  await page.type('consulta em andamento')
  await openProjectRegistration(page)
  await chooseRegistrationFolders(page,[path],['Documentos'])
  await clickAgentControl(page,'.clone-form button','Cancelar')
  await waitFor(page,()=>!document.querySelector('.clone-form')&&!document.querySelector('.form [type=submit]').disabled)
  assert.deepEqual(await activityFormValues(page),{...values,query:'consulta em andamento'})
  assert.deepEqual((await packCommand(page,'catalog.list',projectEnvironment(page))).projects.map(p=>p.name),['Revisão'])
})

test('PACK-121 Erro parcial indica a pasta e preserva o formulário',async t=>{
  const {page,values}=await activityDraftWithProject(t)
  const working=await projectRepository(page,'Documentos'),stale=await projectRepository(page,'Pasta a corrigir')
  await openProjectRegistration(page)
  await chooseRegistrationFolders(page,[working,stale],['Documentos','Pasta a corrigir'])
  git(stale,'branch','-m','nova-branch')
  await clickAgentControl(page,'.clone-form button[type=submit]','Salvar 2 projetos')
  await waitFor(page,()=>document.querySelector('.clone-entry [role=alert]')?.textContent==='Selecione uma branch disponível no clone')
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.clone-entry code')].map(code=>code.textContent)),[stale])
  assert.deepEqual(await activityFormValues(page),values)
  assert.deepEqual((await packCommand(page,'catalog.list',projectEnvironment(page))).projects.map(p=>p.name),['Documentos','Revisão'])
  await clickAgentControl(page,'.clone-entry button','Remover')
  await clickAgentControl(page,'.clone-form button[type=submit]','Concluir')
  await waitFor(page,()=>!document.querySelector('.clone-form')&&document.querySelectorAll('.picked-project').length===2)
  await waitFor(page,()=>{
    const branches=[...document.querySelectorAll('.picked-project .choice-trigger')]
    return branches.length===2 && branches.every(select=>!!select.value)
  })
  assert.deepEqual(await activityFormValues(page),{...values,selected:[...values.selected,['Documentos','main']]})
})

async function activityFormWithCatalog(t,names,{locale='pt-BR'}={}) {
  const page=await desktop(t,'scripted',{locale})
  for(const name of names){
    const path=await projectRepository(page,name)
    await packCommand(page,'project.save',projectEnvironment(page),{path,reference:'main'})
  }
  await openActivityForm(page)
  await waitFor(page,selector=>document.querySelector(selector),projectSearch)
  return page
}

const waitProjectMatches=(page,names)=>waitFor(page,names=>{
  const list=document.querySelector('.project-matches')
  return list?.getBoundingClientRect().height>0 && [...list.querySelectorAll('button strong')].map(label=>label.textContent).join('|')===names.join('|')
},names)

test('PACK-103 Foco sem termo lista todos os elegíveis',async t=>{
  const page=await activityFormWithCatalog(t,['Alfa','Beta','Gama'])
  await clickAgentControl(page,projectSearch)
  await waitProjectMatches(page,['Alfa','Beta','Gama'])
  await clickCenter(page,'.project-matches button:nth-child(2)')
  await waitFor(page,()=>document.querySelector('.picked-project > span')?.textContent==='Beta')
  await clickAgentControl(page,projectSearch)
  await waitProjectMatches(page,['Alfa','Gama'])
  assert.equal(await page.eval(selector=>document.querySelector(selector).value,projectSearch),'')
})

test('PACK-104 Busca filtra por nome e caminho',async t=>{
  const page=await activityFormWithCatalog(t,['Alfa','caminho-especial/Beta','Gama'])
  await clickAgentControl(page,projectSearch)
  await page.type('LFA')
  await waitProjectMatches(page,['Alfa'])
  await page.selectAll()
  await page.type('CAMINHO-ESPECIAL')
  await waitProjectMatches(page,['Beta'])
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.picked-project > span')?.textContent==='Beta')
})

test('PACK-112 Sugestões não deslocam o botão de criação',async t=>{
  const page=await activityFormWithCatalog(t,['Alfa','Beta','Gama'])
  const bounds=()=>page.eval(()=>[...document.querySelectorAll('.form input, .form output, .form > [role=status], .form > button')].map(element=>element.getBoundingClientRect().toJSON()))
  for(const size of [[700,480],[1280,840]]){
    await resizeView(page,...size)
    await waitFor(page,()=>document.querySelector('.form > [role=status]')?.textContent.includes('verificada'))
    const before=await bounds()
    await clickCenter(page,projectSearch)
    await waitProjectMatches(page,['Alfa','Beta','Gama'])
    assert.deepEqual(await bounds(),before)
    await page.key('Escape')
    await waitFor(page,()=>!document.querySelector('.project-matches')?.getBoundingClientRect().height)
  }
})

test('PACK-113 Rolagem alcança o último projeto',async t=>{
  const names=Array.from({length:12},(_,index)=>`Projeto ${String(index+1).padStart(2,'0')}`)
  const page=await activityFormWithCatalog(t,names)
  await resizeView(page,700,480)
  await clickAgentControl(page,projectSearch)
  await waitProjectMatches(page,names)
  const geometry=await page.eval(()=>{
    const list=document.querySelector('.project-matches'),box=list.getBoundingClientRect()
    return {x:box.left+18,y:box.top+18,scroll:list.scrollHeight-list.clientHeight,
      hidden:list.querySelector('button:last-of-type').getBoundingClientRect().top>=box.bottom}
  })
  assert.ok(geometry.scroll>0 && geometry.hidden)
  await page.wheel(geometry.x,geometry.y,0,geometry.scroll+160)
  await waitFor(page,()=>{
    const list=document.querySelector('.project-matches')
    return list.scrollTop>0 && list.querySelector('button:last-of-type').getBoundingClientRect().bottom<=list.getBoundingClientRect().bottom
  })
  await clickCenter(page,'.project-matches button:last-of-type')
  await waitFor(page,name=>document.querySelector('.picked-project > span')?.textContent===name,names.at(-1))
})

test('PACK-114 Escape e clique externo não selecionam',async t=>{
  const page=await activityFormWithCatalog(t,['Alfa','Beta'])
  for(const action of [()=>page.key('Escape'),()=>clickCenter(page,'.page-title h1')]){
    await clickAgentControl(page,projectSearch)
    await waitProjectMatches(page,['Alfa','Beta'])
    await action()
    await waitFor(page,()=>!document.querySelector('.project-matches')?.getBoundingClientRect().height)
    assert.deepEqual((await activityFormValues(page)).selected,[])
  }
})

test('PACK-115 Filtro vazio de resultados exibe mensagem localizada',async t=>{
  for(const [locale,empty] of [['pt-BR','Nenhum projeto encontrado.'],['en','No projects found.']]){
    const page=await activityFormWithCatalog(t,['Alfa'],{locale})
    await clickAgentControl(page,projectSearch)
    await page.type('sem correspondencia')
    await waitProjectMatches(page,[])
    assert.equal(await page.eval(()=>document.querySelector('.project-matches .field-hint').textContent),empty)
    await page.selectAll()
    await page.chord('Delete')
    await waitProjectMatches(page,['Alfa'])
  }
})

const pickedBranch='.picked-project .choice-trigger'
async function branchOptions(page,selector=pickedBranch) {
  await waitFor(page,selector=>document.querySelector(selector),selector)
  return page.eval(selector=>[...document.querySelector(selector).parentElement.querySelectorAll('[role=option]')].map(option=>option.value),selector)
}

test('PACK-105 Projeto inicia com branch padrão disponível',async t=>{
  const {page}=await activityDraftWithProject(t)
  assert.deepEqual(await branchOptions(page),['main','revisao'])
  assert.deepEqual(await page.eval(selector=>{
    const select=document.querySelector(selector)
    return [select.getAttribute('aria-label'),select.value,select.parentElement.querySelector('[aria-selected=true]').textContent]
  },pickedBranch),['Referência de Revisão · revisao','revisao','revisao'])
})

async function selectReviewBranch(page,branch) {
  assert.deepEqual(await branchOptions(page),['main',branch])
  await clickCenter(page,pickedBranch)
  await waitFor(page,()=>document.activeElement.matches('.choice-popup input'))
  await page.chord('ArrowDown')
  assert.equal(await page.eval(selector=>document.querySelector(selector).value,pickedBranch),'main')
  await page.key('Enter')
  await waitFor(page,(selector,branch)=>document.querySelector(selector).value===branch,pickedBranch,branch)
}

test('FINDING-050 Enter não confirma um prefixo ambíguo e Escape não salva',async t=>{
  const page=await desktop(t)
  const path=await projectRepository(page,'Branches',{branches:['rel-01','rel-02']})
  await packCommand(page,'project.save',projectEnvironment(page),{path,reference:'main'})
  await openActivityForm(page)
  await addProjectMatch(page,'Branches')
  await waitFor(page,selector=>document.querySelector(selector)?.value==='main',pickedBranch)
  await clickCenter(page,pickedBranch)
  await waitFor(page,()=>document.activeElement.matches('.choice-popup input'))
  await page.type('rel')
  await page.key('Enter')
  assert.equal(await page.eval(()=>document.querySelectorAll('.choice-popup:popover-open [role=option]').length),2)
  await page.chord('ArrowDown')
  await page.key('Escape')
  assert.deepEqual(await page.eval(s=>[document.activeElement===document.querySelector(s),document.querySelector(s).value],pickedBranch),[true,'main'])
})

test('PACK-116 Criação e inclusão aceitam apenas branch disponível',async t=>{
  const page=await desktop(t)
  async function register(name,branch){
    const path=await projectRepository(page,name,{branches:[branch]})
    git(path,'remote','add','origin',path)
    return (await packCommand(page,'project.save',projectEnvironment(page),{path,reference:'main'})).id
  }
  const initial=await register('Repositório','z-revisao'),additional=await register('Acrescentado','z-adicao')
  const title='Criada com revisão'
  await openActivityForm(page,title)
  await addProjectMatch(page,'Repositório')
  await selectReviewBranch(page,'z-revisao')
  await clickAgentControl(page,'.form button[type=submit]')
  await waitFor(page,title=>document.querySelector('.nav-activity-link[aria-current=page] .nav-activity-title')?.textContent===title,title)
  const {workspaces}=await packCommand(page,'workspace.list',projectEnvironment(page))
  const created={...projectEnvironment(page),workspaceId:workspaces.find(workspace=>workspace.title===title).id}
  await clickAgentControl(page,'button[aria-label="Gerenciar Desktop test"]')
  await waitFor(page,()=>document.querySelector('form[aria-label="Acrescentar projeto"]'))
  await addProjectMatch(page,'Acrescentado')
  await selectReviewBranch(page,'z-adicao')
  await clickAgentControl(page,'.activity-management button','Confirmar inclusão')
  for(const [target,id,branch] of [[created,initial,'z-revisao'],[page.scope,additional,'z-adicao']]){
    await t.waitFor(async()=>{
      const {projects}=await packCommand(page,'workspace.projects',target)
      assert.deepEqual(projects.map(project=>[project.projectId,project.reference,project.state]),[[id,branch,'Pronta']])
    },{timeout:8000})
  }
})

test('PACK-117 Projeto sem branch sinaliza impedimento e permite remoção',async t=>{
  const page=await desktop(t)
  const path=await projectRepository(page,'Sem referências')
  await packCommand(page,'project.save',projectEnvironment(page),{path,reference:'main'})
  git(path,'update-ref','-d','refs/heads/main')
  await openActivityForm(page)
  await addProjectMatch(page,'Sem referências')
  await waitFor(page,()=>document.querySelector('.picked-project [role=status]')?.textContent==='Nenhuma branch disponível')
  assert.equal(await page.eval(()=>document.querySelector('.form button[type=submit]').disabled),true)
  await clickAgentControl(page,'.picked-project button')
  await waitFor(page,()=>!document.querySelector('.picked-project') && !document.querySelector('.form button[type=submit]').disabled)
  const unregistered=join(page.dir,'Clone vazio')
  await mkdir(unregistered)
  git(unregistered,'init','-q','-b','main')
  await openProjectRegistration(page)
  await chooseRegistrationFolders(page,[unregistered],['Clone vazio'])
  await waitFor(page,()=>document.querySelector('.clone-entry [role=status]')?.textContent==='Nenhuma branch disponível')
  assert.equal(await page.eval(()=>document.querySelector('.clone-form button[type=submit]').disabled),true)
  await clickAgentControl(page,'.clone-entry button','Remover')
  await waitFor(page,()=>!document.querySelector('.clone-entry'))
})

test('PACK-065 Sem agente preserva operações locais',async t=>{
  const page=await desktop(t,'setup-history')
  await page.resize([1280,840])
  await continueWithoutAgent(page)
  await waitFor(page,()=>document.querySelector('.user-bubble')?.textContent==='Histórico guardado antes da remoção')
  const project=join(page.dir,'projeto-local')
  await mkdir(project)
  git(project,'init','-q','-b','main')
  git(project,'commit','--allow-empty','-qm','base')
  await page.folders([project])
  await clickAgentControl(page,'.activity-rail button[aria-label="Projetos"]')
  await waitFor(page,()=>document.querySelector('.clone-form [data-folder-trigger]'))
  await clickAgentControl(page,'.clone-form [data-folder-trigger]')
  await waitFor(page,()=>document.querySelector('.clone-entry .choice-trigger')?.value==='main')
  await clickAgentControl(page,'.clone-form [type=submit]')
  await waitFor(page,()=>document.querySelector('.sidebar-panel .nav-entry-name')?.textContent==='projeto-local')
  await clickAgentControl(page,'.activity-rail button[aria-label="Atividades"]')
  await waitFor(page,()=>document.querySelector('button[aria-label="Nova atividade"]'))
  await clickAgentControl(page,'button[aria-label="Nova atividade"]')
  await waitFor(page,()=>document.querySelector('.form .path-preview'))
  await clickAgentControl(page,'.form input[required]')
  await page.type('Atividade sem agente')
  await waitFor(page,()=>document.querySelector('.form [type=submit]')?.disabled===false)
  await clickAgentControl(page,'.form [type=submit]')
  await waitFor(page,()=>document.querySelector('.nav-activity-link[aria-current=page] .nav-activity-title')?.textContent==='Atividade sem agente')
  await waitFor(page,()=>document.querySelector('button[aria-label="Nova aba"]'))
  await newTab(page,'Novo arquivo')
  await waitFor(page,()=>document.querySelector('.file-view .monaco-editor'))
  await clickAgentControl(page,'.file-view .view-lines')
  await page.type('Arquivo criado sem agente')
  await waitFor(page,()=>document.querySelector('.file-view [role=status]')?.textContent==='Não salvo')
  await page.chord('Mod+s')
  await waitFor(page,()=>document.querySelector('.file-view [role=status]')?.textContent==='')
  await clickAgentControl(page,'.rail-settings')
  await waitFor(page,()=>document.querySelector('.settings-detail h1')?.textContent==='Sessões')
  await page.restart()
  await waitFor(page,()=>document.querySelector('.file-view .view-lines')?.textContent.replace(/\s/g,' ').includes('Arquivo criado sem agente'))
  await page.eval(()=>[...document.querySelectorAll('.nav-activity-link')].find(button=>button.querySelector('.nav-activity-title')?.textContent==='Desktop test').click())
  await waitFor(page,()=>document.querySelector('.user-bubble')?.textContent==='Histórico guardado antes da remoção')
  assert.equal(await page.eval(dialog=>!!document.querySelector(dialog),agentDialog),false)
  assert.deepEqual(await agentAttempts(page),[])
})

test('PACK-066 Execução indisponível preserva o texto',async t=>{
  const page=await desktop(t,'setup')
  await continueWithoutAgent(page)
  const draft='Delegue esta revisão depois'
  await clickAgentControl(page,'.composer-field textarea')
  await page.type(draft)
  assert.equal(await page.eval(()=>document.querySelector('.composer-send').disabled),true)
  await page.key('Enter')
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),draft)
  const {tabs}=await packCommand(page,'tabs.read',page.scope)
  await page.restart()
  await waitFor(page,draft=>document.querySelector('.composer-field textarea')?.value===draft,draft)
  assert.equal(await page.eval(()=>document.querySelectorAll('.user-bubble, .nav-session[title="Sem agente"]').length),0)
  assert.deepEqual(await agentAttempts(page),[])
})

const settingsAgentList='.settings-detail .agent-selection-list'
const settingsAgentRow='.settings-detail [data-setting-key="mirai.sessions.defaultAgent"]'
const defaultAgent=settingsAgentList+' input:checked'
const detectAgents=settingsAgentRow+' [data-agent-detect-retry]'
const agentOptions=page=>page.eval(selector=>[...document.querySelectorAll(selector+' input:not(:disabled)')].map(input=>[input.value,input.getAttribute('aria-label')]),settingsAgentList)
const disabledAgentOptions=page=>page.eval(selector=>[...document.querySelectorAll(selector+' input:disabled')].map(input=>[input.value,input.closest('li').dataset.agentStatus]),settingsAgentList)
const waitSettingsAgent=(page,provider,status)=>waitFor(page,(s,p,status)=>document.querySelector(s+` [data-agent-provider="${p}"]`)?.dataset.agentStatus===status,settingsAgentList,provider,status)
async function openAgentSettings(page){
  await waitFor(page,()=>{
    const button=document.querySelector('.rail-settings')
    if(!button)return false
    const box=button.getBoundingClientRect()
    return button.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
  })
  await page.eval(()=>document.fonts.ready.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))))
  await clickAgentControl(page,'.rail-settings')
  await waitFor(page,()=>document.querySelector('.settings-detail h1')?.textContent==='Sessões')
}

async function rescanAgents(page){
  await waitFor(page,s=>document.querySelector(s)?.disabled===false,detectAgents)
  const generation=await page.eval(s=>document.querySelector(s).dataset.inventoryGeneration,settingsAgentList)
  await themeClick(page,detectAgents)
  await waitFor(page,(list,button,generation)=>document.querySelector(button)?.disabled===false&&document.querySelector(list)?.dataset.inventoryGeneration!==generation,settingsAgentList,detectAgents,generation)
}

test('PACK-067 Configuração oferece seleção e instalação na mesma lista',async t=>{
  const page=await desktop(t,'setup')
  await continueWithoutAgent(page)
  await openAgentSettings(page)
  for(const size of [[1280,840],[700,480]]){
    await page.resize(size)
    await waitFor(page,([width,height])=>innerWidth===width&&innerHeight===height,size)
    const rows=await page.eval(s=>[...document.querySelectorAll(s+' label.agent-selection-choice')].map(label=>{
      const radio=label.querySelector('input').getBoundingClientRect(),name=label.querySelector('strong').getBoundingClientRect()
      return {width:radio.width,height:radio.height,left:radio.left,inline:radio.right<name.left&&radio.top<name.bottom&&name.top<radio.bottom}
    }),settingsAgentList)
    assert.equal(rows.length,5)
    assert.ok(rows.every(row=>row.width===16&&row.height===16&&row.left===rows[0].left&&row.inline),JSON.stringify(rows))
  }
  assert.deepEqual(await agentOptions(page),[])
  assert.equal(await page.eval(selector=>document.querySelector(selector).disabled,defaultAgent),true)
  assert.equal(await page.eval(s=>document.querySelectorAll(s+' input:checked').length,settingsAgentList),1)
  await waitFor(page,s=>document.querySelector(s+' [data-install-agent="codex"]:not(:disabled)'),settingsAgentList)
  await clickAgentControl(page,settingsAgentList+' [data-install-agent="codex"]')
  await waitAgentText(page,'Instalar Codex neste ambiente?')
  await clickAgentButton(page,'Cancelar')
  await waitFor(page,dialog=>!document.querySelector(dialog),agentDialog)
  assert.ok(await page.eval(s=>!!document.querySelector(s),settingsAgentList))
  assert.deepEqual(await agentAttempts(page),[])
  assert.deepEqual(await agentOptions(page),[])
})

test('PACK Preferência de agente reaparece com o cliente e mantém login pendente visível',async t=>{
  const page=await desktop(t,'setup')
  await continueWithoutAgent(page)
  await openAgentSettings(page)
  await writeFile(join(page.dir,'agent-present-codex'),'externo')
  await writeFile(join(page.dir,'agent-status-opencode'),'login')
  await writeFile(join(page.dir,'agent-status-copilot'),'incompatible')
  await rescanAgents(page)
  assert.deepEqual(await agentOptions(page),[['codex','Codex']])
  assert.ok(await page.eval(s=>document.querySelector(s+' [data-agent-provider=opencode] button')?.textContent==='Entrar em OpenCode',settingsAgentList))
  await page.eval(s=>document.querySelector(s+' input[value=codex]').focus(),settingsAgentList)
  await page.chord('Space')
  await waitFor(page,selector=>document.querySelector(selector)?.value==='codex',defaultAgent)
  await removeFile(join(page.dir,'agent-present-codex'))
  await rescanAgents(page)
  assert.deepEqual(await agentOptions(page),[])
  assert.equal(await page.eval(selector=>document.querySelector(selector).value,defaultAgent),'codex')
  await page.restart()
  await openAgentSettings(page)
  await waitSettingsAgent(page,'opencode','login')
  assert.equal(await page.eval(selector=>document.querySelector(selector).value,defaultAgent),'codex')
  await writeFile(join(page.dir,'agent-present-codex'),'externo')
  await rescanAgents(page)
  assert.equal(await page.eval(selector=>document.querySelector(selector).value,defaultAgent),'codex')
  assert.deepEqual(await agentAttempts(page),[])
})

async function composerAgentOptions(page){
  await openRealPicker(page)
  const options=await page.eval(()=>[...document.querySelectorAll('.picker-wide-agents [data-filter]')]
    .map(button=>[button.dataset.filter,button.title]))
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.model-catalog-menu:popover-open'))
  return options
}

async function waitComposerAgents(page,expected){
  await waitFor(page,()=>document.querySelector('.picker-trigger'))
  if(await page.eval(()=>!!document.querySelector('dialog.agent-setup[open]'))){
    assert.deepEqual(expected,[])
    return
  }
  await openRealPicker(page)
  await waitFor(page,expected=>JSON.stringify([...document.querySelectorAll('.picker-wide-agents [data-filter]')]
    .map(button=>button.dataset.filter))===JSON.stringify(expected),expected)
  if(expected.length){
    await page.eval(()=>document.querySelector('.picker-narrow-agents').click())
    await waitFor(page,expected=>JSON.stringify([...document.querySelectorAll('.narrow-agent-options:popover-open [data-filter]')]
      .map(button=>button.dataset.filter))===JSON.stringify(expected),expected)
    await page.key('Escape')
    await waitFor(page,()=>!document.querySelector('.narrow-agent-options:popover-open'))
  }else assert.equal(await page.eval(()=>document.querySelector('.picker-narrow-agents')),null)
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.model-catalog-menu:popover-open'))
}

test('PACK Compositor guarda a revisão quando o destino desaparece',async t=>{
  const page=await desktop(t,'setup',{secondaryAgents:'controlled'})
  await page.resize([1280,840])
  await continueWithoutAgent(page)
  for(const provider of ['claude','codex'])await writeFile(join(page.dir,'agent-present-'+provider),'externo')
  await packCommand(page,'providers.detect',page.scope)
  const {tabs:[{target}]}=await packCommand(page,'tabs.read',page.scope)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await pick(page,'.composer-field textarea')
  await page.type('AUTOR conversa de origem')
  await waitFor(page,()=>!document.querySelector('.composer-send')?.disabled)
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.assistant-author'))
  await openRealReview(page,'codex','fixture/codex')
  await pick(page,'.picker-review input[value=history]')
  await removeFile(join(page.dir,'agent-present-codex'))
  await packCommand(page,'providers.detect',page.scope)
  await waitFor(page,()=>document.querySelector('.picker-review .primary')?.disabled===true)
  assert.equal(await pendingReviewMode(page),'history')
  assert.deepEqual((await packCommand(page,'tabs.read',page.scope)).tabs[0].target,target)
  await writeFile(join(page.dir,'agent-present-codex'),'externo')
  await packCommand(page,'providers.detect',page.scope)
  await waitFor(page,()=>document.querySelector('.picker-review .primary')?.disabled===false)
  assert.equal(await pendingReviewMode(page),'history')
  await packCommand(page,'navigation.select',page.secondary.scope)
  await waitFor(page,()=>!document.querySelector('.picker-review')&&
    document.querySelector('.nav-activity-link[aria-current=page] .nav-activity-title')?.textContent==='Outro ambiente')
  await openFixtureActivity(page,'Desktop test')
  assert.match(await triggerText(page),/Claude Code/)
  assert.equal(await page.eval(()=>!!document.querySelector('.picker-review')),false)
})

const fixtureActivityButton='.nav-activity-link'
async function openFixtureActivity(page,title) {
  await waitFor(page,title=>[...document.querySelectorAll('.nav-activity-title')].some(el=>el.textContent===title),title)
  await page.eval(title=>{
    const button=[...document.querySelectorAll('.nav-activity-title')].find(el=>el.textContent===title).closest('button')
    if(!button.matches('[aria-current=page][aria-expanded=true]'))button.click()
  },title)
  await waitFor(page,title=>document.querySelector('.nav-activity-link[aria-current=page][aria-expanded=true] .nav-activity-title')?.textContent===title,title)
}

test('PACK Compositor vazio mantém a sessão e o rascunho no ambiente de origem',async t=>{
  const page=await desktop(t,'setup',{secondaryAgents:'setup'})
  await page.resize([1280,840])
  await continueWithoutAgent(page)
  const first=await page.eval(selector=>document.querySelector(selector+'[aria-current=page] .nav-activity-title').textContent,fixtureActivityButton)
  const second=first==='Desktop test'?'Outro ambiente':'Desktop test'
  const source=first==='Desktop test'?page:page.secondary
  await writeFile(join(source.dir,'agent-present-claude'),'externo')
  await packCommand(page,'providers.detect',source.scope)
  await waitComposerAgents(page,['claude'])
  assert.equal(await page.eval(()=>document.querySelector('.picker-trigger').disabled),false)
  const {tabs:[{target}]}=await packCommand(page,'tabs.read',source.scope)
  const draft='Rascunho do ambiente de origem'
  await clickAgentControl(page,'.composer-field textarea')
  await page.type(draft)
  await openFixtureActivity(page,second)
  await continueWithoutAgent(page)
  await waitComposerAgents(page,[])
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'')
  await openFixtureActivity(page,first)
  await waitComposerAgents(page,['claude'])
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),draft)
  await openRealPicker(page)
  await choosePickerFilter(page,'claude')
  await removeFile(join(source.dir,'agent-present-claude'))
  await packCommand(page,'providers.detect',source.scope)
  await waitFor(page,()=>document.querySelector('.model-catalog-menu:popover-open')&&
    !document.querySelector('.picker-wide-agents [data-filter], .picker-narrow-agents')&&
    document.querySelector('.picker-common-filters [data-filter=all]')?.getAttribute('aria-pressed')==='true')
  await waitFor(page,()=>document.querySelector('.chat-note')?.textContent==='Claude Code está indisponível neste ambiente.')
  assert.deepEqual(await pickerNames(page),[])
  assert.equal(await page.eval(()=>document.querySelector('.picker-footer .primary').disabled),true)
  await page.key('Escape')
  assert.match(await triggerText(page),/Claude Code/)
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),draft)
  assert.deepEqual((await packCommand(page,'tabs.read',source.scope)).tabs[0].target,target)
})

async function usageRequests(page){
  const text=await readFile(join(page.dir,'usage-requests.jsonl'),'utf8').catch(error=>{
    if(error.code==='ENOENT')return ''
    throw error
  })
  return text.trim().split('\n').filter(Boolean).map(line=>JSON.parse(line))
}

async function expectUsageAgents(page,providers){
  await waitFor(page,providers=>document.querySelector('.subscription-detail')&&
    JSON.stringify([...document.querySelectorAll('.subscription-detail section')].map(row=>row.dataset.provider??row.dataset.agentClient).sort())===JSON.stringify(providers),
  providers.slice().sort())
}

const usageClientState=(page,provider,label,status)=>page.eval((provider,label,status)=>{
  const footer=document.querySelector('.subscription-footer')
  const client=footer.querySelector('[data-agent-client="'+provider+'"]')
  return client?.querySelector('h3')?.textContent===label && client.querySelector('p')?.textContent===status &&
    !client.querySelector('dl, time') && !footer.querySelector('[data-provider="'+provider+'"]')
},provider,label,status)

async function showComposer(page){
  await clickAgentControl(page,'.activity-rail button[aria-label="Atividades"]')
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
}

test('PACK-059 Verificação pendente é distinta de ausência',async t=>{
  const page=await desktop(t,'setup')
  await continueWithoutAgent(page)
  await openAgentSettings(page)
  await waitFor(page,s=>document.querySelector(s)?.textContent.includes('Nenhum cliente de agente encontrado'),settingsAgentRow)
  const pause=join(page.dir,'agent-detect-pause')
  await writeFile(pause,'pause')
  try{
    await themeClick(page,detectAgents)
    await waitFor(page,s=>document.querySelector(s)?.textContent.includes('Verificando clientes de agentes…'),settingsAgentRow)
    await t.waitFor(async()=>{
      const {inventory}=await packCommand(page,'providers.status',page.scope)
      assert.equal(inventory.status,'checking')
      assert.deepEqual(inventory.clients,[])
    })
    assert.ok(await page.eval(dialog=>{
      const form=document.querySelector(dialog)
      return !form.textContent.includes('Nenhum cliente de agente encontrado')&&
        [...form.querySelectorAll('[data-install-agent]')].every(button=>button.disabled)
    },settingsAgentRow))
  }finally{await removeFile(pause,{force:true})}
  await waitFor(page,s=>document.querySelector(s)?.textContent.includes('Nenhum cliente de agente encontrado'),settingsAgentRow)
  const {inventory}=await packCommand(page,'providers.status',page.scope)
  assert.equal(inventory.status,'checked')
  assert.deepEqual(inventory.clients.map(client=>client.status),Array(5).fill('missing'))
  assert.deepEqual(await agentOptions(page),[])
  assert.deepEqual(await agentAttempts(page),[])
})

test('PACK-060 Falha permite nova tentativa sem vazar ambiente',async t=>{
  const page=await desktop(t,'setup',{secondaryAgents:'setup'})
  await page.resize([1280,840])
  await continueWithoutAgent(page)
  await openFixtureActivity(page,'Desktop test')
  await writeFile(join(page.dir,'agent-present-claude'),'externo')
  await openAgentSettings(page)
  await rescanAgents(page)
  assert.deepEqual(await agentOptions(page),[['claude','Claude Code']])
  await showComposer(page)
  await waitComposerAgents(page,['claude'])
  const failed=join(page.secondary.dir,'agent-status-codex')
  await writeFile(failed,'failed')
  await openFixtureActivity(page,'Outro ambiente')
  await waitAgentText(page,'Não foi possível verificar todos os agentes.')
  assert.equal(await page.eval(dialog=>[...document.querySelectorAll(dialog+' li')].find(row=>
    row.querySelector('strong')?.textContent==='Codex')?.querySelector('p')?.textContent,agentDialog),'Falha na verificação')
  await waitComposerAgents(page,[])
  const {inventory}=await packCommand(page,'providers.status',page.secondary.scope)
  assert.equal(inventory.environmentId,'secondary')
  assert.equal(inventory.status,'failed')
  assert.equal(inventory.clients.find(client=>client.id==='claude')?.status,'missing')
  await removeFile(failed)
  await writeFile(join(page.secondary.dir,'agent-present-codex'),'externo')
  await clickAgentButton(page,'Detectar novamente')
  await waitAgentText(page,'Codex disponível')
  await clickAgentButton(page,'Concluir')
  await waitComposerAgents(page,['codex'])
  await openUsage(page)
  await expectUsageAgents(page,['codex'])
  await page.key('Escape')
  await openAgentSettings(page)
  assert.deepEqual(await agentOptions(page),[['codex','Codex']])
  await showComposer(page)
  await openFixtureActivity(page,'Desktop test')
  await waitComposerAgents(page,['claude'])
  assert.deepEqual(await agentAttempts(page),[])
  assert.deepEqual(await agentAttempts(page.secondary),[])
})

test('PACK-061 Cliente sem login sinaliza autenticação',async t=>{
  const page=await desktop(t,'setup-protocols')
  await openAgentSettings(page)
  const ready=['opencode','OpenCode']
  const signedOut=[['claude','Claude Code'],['codex','Codex'],['antigravity','Google Antigravity'],['copilot','GitHub Copilot']]
  const options=[...signedOut.slice(0,2).map(([id,name])=>[id,name+' · Autenticação pendente']),ready,
    ['antigravity','Google Antigravity · Autenticação pendente'],['copilot','GitHub Copilot · Autenticação pendente']]
  await waitSettingsAgent(page,'opencode','ready')
  assert.deepEqual(await agentOptions(page),[ready])
  for(const [id] of signedOut)await waitSettingsAgent(page,id,'login')
  for(const [id,name] of signedOut)assert.ok(await page.eval((s,id,label)=>{
    const row=document.querySelector(s+` [data-agent-provider="${id}"]`)
    return row.querySelector('input').disabled&&[...row.querySelectorAll('button')].some(button=>button.textContent===label&&!button.disabled)
  },settingsAgentList,id,'Entrar em '+name))
  await showComposer(page)
  await waitComposerAgents(page,options.map(([id])=>id))
  assert.deepEqual(await composerAgentOptions(page),options)
  await openUsage(page)
  await expectUsageAgents(page,['claude','codex','copilot','opencode','antigravity'])
  for(const [id,name] of signedOut)assert.deepEqual(await page.eval(s=>{
    const row=document.querySelector(s)
    return [row.querySelector('h3')?.textContent,row.querySelector('p')?.textContent,!!row.querySelector('dl, time')]
  },row(id)),[name,'Autenticação pendente',false])
  assert.ok(await usageClientState(page,'opencode','OpenCode','Nenhuma assinatura identificada'))
})

test('PACK-057 Configurações lista todos os agentes e o composer e o rodapé exibem os detectados',async t=>{
  const page=await usagePage(t,'usage-inventory')
  await continueWithoutAgent(page)
  await openAgentSettings(page)
  await writeFile(join(page.dir,'agent-present-claude'),'externo')
  await writeFile(join(page.dir,'agent-status-opencode'),'login')
  await writeFile(join(page.dir,'agent-status-copilot'),'failed')
  await writeFile(join(page.dir,'agent-status-codex'),'incompatible')
  await rescanAgents(page)
  const options=[['claude','Claude Code'],['opencode','OpenCode · Autenticação pendente']]
  const disabled=[['codex','incompatible'],['opencode','login'],['antigravity','missing'],['copilot','failed']]
  assert.deepEqual(await agentOptions(page),[['claude','Claude Code']])
  assert.deepEqual(await disabledAgentOptions(page),disabled)
  await evidence(page,'settings-agents-inline')
  await showComposer(page)
  await waitComposerAgents(page,['claude','opencode'])
  assert.deepEqual(await composerAgentOptions(page),options)
  await openUsage(page)
  await expectUsageAgents(page,['claude','opencode'])
  assert.match(await page.eval(()=>document.querySelector('.subscription-detail [data-provider=opencode]').textContent),/Autenticação pendente/)
  const requests=(await usageRequests(page)).filter(entry=>entry.state==='requested')
  assert.ok(requests.length>0)
  assert.ok(requests.every(entry=>entry.provider==='claude'&&entry.environmentId==='test'))
})

test('Trocar de atividade no mesmo ambiente preserva o inventário e o uso das assinaturas',async t=>{
  const page=await usagePage(t,'usage-inventory')
  await continueWithoutAgent(page)
  await writeFile(join(page.dir,'agent-present-claude'),'externo')
  await openAgentSettings(page)
  await rescanAgents(page)
  await showComposer(page)
  await waitComposerAgents(page,['claude'])
  await packCommand(page,'workspace.create',{environmentId:page.scope.environmentId},{title:'Outra atividade',selection:[],accessMode:'full-access'})
  await waitFor(page,()=>document.querySelector('footer[aria-busy=false] [data-provider=claude]')?.textContent.includes('87%'))
  const generation=async()=>(await packCommand(page,'providers.status',page.scope)).inventory.generation
  const before=await generation()
  const reads=await usageRequests(page)
  await page.eval(()=>{
    const footer=document.querySelector('.subscription-footer')
    const observer=new MutationObserver(()=>{footer.dataset.reloaded='true'})
    observer.observe(footer,{attributeFilter:['aria-busy'],childList:true,subtree:true,characterData:true})
  })
  for(const title of ['Outra atividade','Desktop test']){
    await openFixtureActivity(page,title)
    await waitComposerAgents(page,['claude'])
    await waitFor(page,()=>document.querySelector('footer[aria-busy=false] [data-provider=claude]')?.textContent.includes('87%'))
    assert.equal(await generation(),before)
    assert.deepEqual(await usageRequests(page),reads)
    assert.equal(await page.eval(()=>document.querySelector('.subscription-footer').dataset.reloaded),undefined)
  }
  await openUsage(page)
  await usageState(page,'new')
  assert.match(await page.eval(()=>document.querySelector('footer [data-provider=claude]').textContent),/92%/)
})

test('PACK-062 Adicionar e remover atualiza os três menus',async t=>{
  const page=await usagePage(t,'usage-inventory')
  await continueWithoutAgent(page)
  await openAgentSettings(page)
  const blocked=join(page.dir,'usage-block-codex')
  await writeFile(blocked,'pause')
  try{
    await writeFile(join(page.dir,'agent-install-login'),'pendente')
    await clickAgentControl(page,settingsAgentList+' [data-install-agent=codex]')
    await clickAgentButton(page,'Instalar Codex')
    await waitSettingsAgent(page,'codex','login')
    assert.ok(await page.eval(s=>document.querySelector(s+' [data-agent-provider=codex] input').disabled,settingsAgentList))
    await clickAgentControl(page,settingsAgentList+' [data-agent-provider=codex] button','Entrar em Codex')
    await waitAgentText(page,'Autenticação concluída.')
    await clickAgentButton(page,'Fechar')
    await waitSettingsAgent(page,'codex','ready')
    assert.deepEqual(await agentOptions(page),[['codex','Codex']])
    await showComposer(page)
    await waitComposerAgents(page,['codex'])
    await openUsage(page)
    await t.waitFor(async()=>assert.ok((await usageRequests(page)).some(entry=>entry.provider==='codex'&&entry.state==='requested')))
    await expectUsageAgents(page,['codex'])
    assert.ok(await usageClientState(page,'codex','Codex','Consultando assinaturas…'))
    await page.key('Escape')
    await waitFor(page,()=>!document.querySelector('.subscription-detail'))
    await openAgentSettings(page)
    await removeFile(join(page.dir,'agent-present-codex'))
    await removeFile(join(page.dir,'agent-status-codex'))
    await writeFile(join(page.dir,'agent-present-copilot'),'externo')
    await rescanAgents(page)
    assert.deepEqual(await agentOptions(page),[['copilot','GitHub Copilot']])
    await showComposer(page)
    await waitComposerAgents(page,['copilot'])
    await openUsage(page)
    await expectUsageAgents(page,['copilot'])
    await page.eval(()=>{
      const footer=document.querySelector('.subscription-footer')
      const watch=new MutationObserver(()=>{
        if(footer.querySelector('[data-provider=codex],[data-agent-client=codex]'))footer.dataset.staleAgent='codex'
      })
      watch.observe(footer,{childList:true,subtree:true})
    })
    await removeFile(blocked)
    await t.waitFor(async()=>assert.ok((await usageRequests(page)).some(entry=>entry.provider==='codex'&&entry.state==='returned')))
    await clickAgentControl(page,'.subscription-detail [aria-label="Atualizar assinaturas"]')
    await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
    await expectUsageAgents(page,['copilot'])
    assert.match(await page.eval(s=>document.querySelector(s).textContent,row('copilot')),/fixture.*0 créditos/)
    const error=join(page.dir,'usage-error-copilot')
    await writeFile(error,'offline')
    await clickAgentControl(page,'.subscription-detail [aria-label="Atualizar assinaturas"]')
    await waitFor(page,()=>document.querySelector('.subscription-detail [data-agent-client=copilot] p')?.textContent==='Uso indisponível')
    assert.ok(await usageClientState(page,'copilot','GitHub Copilot','Uso indisponível'))
    await removeFile(error)
    await usageState(page,'none')
    assert.ok(await usageClientState(page,'copilot','GitHub Copilot','Nenhuma assinatura identificada'))
    assert.equal(await page.eval(()=>document.querySelector('.subscription-footer').dataset.staleAgent),undefined)
    assert.deepEqual([...new Set((await usageRequests(page)).map(entry=>entry.provider))].sort(),['codex','copilot'])
    assert.deepEqual(await agentAttempts(page),[{id:'codex',environment:'test'}])
  }finally{await removeFile(blocked,{force:true})}
})

test('PACK-070 Progresso impede uma segunda instalação',async t=>{
  const page=await desktop(t,'setup')
  const pause=join(page.dir,'agent-install-pause')
  await writeFile(pause,'pause')
  await clickAgentButton(page,'Instalar Codex')
  await clickAgentButton(page,'Instalar Codex')
  await waitAgentText(page,'Instalando Codex…')
  assert.equal(await page.eval(dialog=>document.querySelector(dialog+' [data-install-agent="codex"]').disabled,agentDialog),true)
  await clickAgentControl(page,agentDialog+' [data-install-agent="codex"]')
  assert.deepEqual(await agentAttempts(page),[{id:'codex',environment:'test'}])
  await removeFile(pause)
  await waitAgentText(page,'Codex disponível')
  await clickAgentButton(page,'Concluir')
  await waitFor(page,dialog=>!document.querySelector(dialog),agentDialog)
  assert.deepEqual(await agentAttempts(page),[{id:'codex',environment:'test'}])
})

test('PACK-072 Login oficial dispensa digitação de comandos',async t=>{
  const page=await desktop(t,'setup')
  const trace=join(page.dir,'agent-login.log')
  await writeFile(join(page.dir,'agent-install-login'),'pendente')
  await clickAgentButton(page,'Instalar Codex')
  await clickAgentButton(page,'Instalar Codex')
  await waitAgentText(page,'Autenticação pendente')
  assert.deepEqual(await agentAttempts(page),[{id:'codex',environment:'test'}])
  await assert.rejects(readFile(trace),{code:'ENOENT'})
  await clickAgentButton(page,'Entrar em Codex')
  await waitFor(page,()=>document.querySelector('.agent-setup-terminal .xterm'))
  await waitAgentText(page,'Autenticação concluída.')
  assert.equal(await readFile(trace,'utf8'),'codex login\n')
  await clickAgentButton(page,'Fechar')
  await waitAgentText(page,'Codex disponível')
  await clickAgentButton(page,'Concluir')
  await waitComposerAgents(page,['codex'])
})

test('PACK-073 Falha traduzida permite tentar de novo ou continuar',async t=>{
  const runs=[
    ['pt-BR','Instalar Codex','Instalar Codex','O cliente instalado não conseguiu iniciar neste ambiente.',
      'Tentar instalar Codex novamente','Continuar sem agente','Codex disponível'],
    ['en','Install Codex','Install Codex','The installed client could not start in this environment.',
      'Retry installing Codex','Continue without an agent','Codex available'],
  ]
  for(const [locale,install,confirm,error,retry,proceed,complete] of runs){
    const page=await desktop(t,'setup',{locale})
    const failure=join(page.dir,'agent-install-fail')
    await writeFile(failure,'failure')
    await clickAgentButton(page,install)
    await clickAgentButton(page,confirm)
    await waitAgentText(page,error)
    assert.ok(await page.eval((dialog,proceed)=>[...document.querySelectorAll(dialog+' button')].some(button=>button.textContent===proceed&&!button.disabled),agentDialog,proceed))
    assert.deepEqual(await agentAttempts(page),[{id:'codex',environment:'test'}])
    await removeFile(failure)
    await clickAgentButton(page,retry)
    await clickAgentButton(page,confirm)
    await waitAgentText(page,complete)
    assert.deepEqual(await agentAttempts(page),[{id:'codex',environment:'test'},{id:'codex',environment:'test'}])
  }
  for(const [locale,install,confirm,installing,cancel,cancelled,retry,integrity,proceed] of [
    ['pt-BR','Instalar Codex','Instalar Codex','Instalando Codex…','Cancelar instalação',
      'A instalação foi interrompida.','Tentar instalar Codex novamente',
      'O cliente baixado falhou na verificação de integridade.','Continuar sem agente'],
    ['en','Install Codex','Install Codex','Installing Codex…','Cancel installation',
      'The installation was interrupted.','Retry installing Codex',
      'The downloaded client failed its integrity check.','Continue without an agent'],
  ]){
    const page=await desktop(t,'setup',{locale})
    const pause=join(page.dir,'agent-install-pause')
    await writeFile(pause,'pause')
    await clickAgentButton(page,install)
    await clickAgentButton(page,confirm)
    try{
      await waitAgentText(page,installing)
      await t.waitFor(async()=>assert.deepEqual(await agentAttempts(page),[{id:'codex',environment:'test'}]))
      await clickAgentButton(page,cancel)
      await waitAgentText(page,cancelled)
    }finally{await removeFile(pause,{force:true})}
    await writeFile(join(page.dir,'agent-install-fail'),'integrity')
    await clickAgentButton(page,retry)
    await clickAgentButton(page,confirm)
    await waitAgentText(page,integrity)
    assert.ok(await page.eval((dialog,label)=>[...document.querySelectorAll(dialog+' button')].some(button=>
      button.textContent===label&&!button.disabled),agentDialog,retry))
    await clickAgentButton(page,proceed)
    await waitFor(page,dialog=>!document.querySelector(dialog)&&document.querySelector('.composer-field textarea'),agentDialog)
    assert.deepEqual(await agentAttempts(page),[{id:'codex',environment:'test'},{id:'codex',environment:'test'}])
    await waitComposerAgents(page,[])
  }
})

test('PACK-074 Nova detecção não inicia instalação',async t=>{
  const page=await desktop(t,'setup')
  await waitAgentText(page,'Nenhum cliente de agente encontrado')
  await writeFile(join(page.dir,'agent-present-opencode'),'external')
  await clickAgentButton(page,'Detectar novamente')
  await waitAgentText(page,'OpenCode disponível')
  assert.deepEqual(await agentAttempts(page),[])
  await clickAgentButton(page,'Concluir')
  await waitFor(page,dialog=>!document.querySelector(dialog),agentDialog)
})

async function packActivityPage(t, agents) {
  const page = await desktop(t,agents)
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
  const { tabs } = await packCommand(page,'tabs.read',page.scope)
  const origin = tabs.find(tab => tab.kind === 'session').target
  return { page, origin }
}

async function packOpenSession(page, title) {
  await waitFor(page, title => [...document.querySelectorAll('.nav-session')].some(link => link.title === title),title)
  await page.eval(title => [...document.querySelectorAll('.nav-session')].find(link => link.title === title).click(),title)
  await waitFor(page, title => document.querySelector('.workspace-tab[data-selected=true] [role=tab]')?.textContent === title,title)
}

async function packSelectAccess(page, mode) {
  await page.eval(() => document.querySelector('.composer-mode .composer-chip').click())
  await waitFor(page, () => document.querySelector('.composer-mode [role=option]'))
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.composer-mode [role=option]')].map(option => [option.querySelector('strong').textContent,option.disabled])),
    [['Pedir aprovação',false],['Acesso total',false]])
  await page.eval(mode => [...document.querySelectorAll('.composer-mode [role=option]')].find(option => option.querySelector('strong').textContent === mode).click(),mode)
}

for (const locale of ['pt-BR','en']) test(`Composer mantém uma linha de ações ao redimensionar (${locale})`,async t=>{
  const page=await desktop(t,'picker',{locale})
  await waitFor(page,()=>document.querySelector('.picker-trigger:not(:disabled)'))
  const sizes=await page.eval(()=>{
    const form=document.querySelector('.chat-composer')
    const conversation=form.closest('.conversation-body')
    const bar=form.querySelector('.composer-bar')
    const mode=bar.querySelector('.composer-mode button')
    return [800,701,700,556,555,416,415,320,280,800].map(width=>{
      conversation.style.width=width+'px'
      conversation.style.flex='none'
      conversation.style.maxWidth='none'
      return [conversation.offsetWidth,form.offsetHeight,bar.scrollWidth<=bar.clientWidth,
        mode.querySelector('span').offsetWidth>0,mode.title===mode.getAttribute('aria-label')]
    })
  })
  for(const [width,height,fits,label,named] of sizes){
    assert.equal(height,sizes[0][1])
    assert.ok(fits&&named)
    assert.equal(label,width>555)
  }
  await page.eval(()=>{
    document.querySelector('.conversation-body').style.width='320px'
    document.querySelector('.composer-mode button').focus()
  })
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.composer-mode [role=option]'))
  await page.key('Escape')
  await waitFor(page,()=>document.activeElement.matches('.composer-mode button[aria-expanded=false]'))
})

const packWaitAccess = (page, mode) => waitFor(page, mode => document.querySelector('.composer-mode .composer-chip')?.getAttribute('aria-label') === `Modo de acesso da sessão: ${mode}`,mode)

async function permissionsSettings(page){
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await page.eval(()=>document.querySelector('.rail-settings').click())
  await settingsScreen(page,'sessions')
  await waitFor(page,()=>document.querySelector('.settings-detail select[aria-label="Modo de acesso padrão"]'))
}

test('PERM-01 Uma sessão criada sem preferência começa em Acesso total',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await newTab(page,'Nova sessão')
  await waitPaneSelections(page,'Sessão 2')
  await packWaitAccess(page,'Acesso total')
})

test('PERM-02 Preferência vale para novas sessões e preserva o modo das existentes',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await packWaitAccess(page,'Acesso total')
  await permissionsSettings(page)
  await page.eval(()=>{
    const select=document.querySelector('.settings-detail select[aria-label="Modo de acesso padrão"]')
    select.value='ask-for-approval'; select.dispatchEvent(new Event('change',{bubbles:true}))
  })
  await page.eval(()=>document.querySelector('.activity-rail button[aria-label="Atividades"]').click())
  await packWaitAccess(page,'Acesso total')
  await newTab(page,'Nova sessão')
  await waitPaneSelections(page,'Sessão 2')
  await packWaitAccess(page,'Pedir aprovação')
})

test('PERM-03 Configurações e seletor mostram dois modos em português e inglês',async t=>{
  for(const [locale,label,options] of [['pt-BR','Modo de acesso padrão',['Pedir aprovação','Acesso total']],['en','Default access mode',['Ask for approval','Full access']]]){
    const page=await desktop(t,'scripted',{locale})
    await waitFor(page,()=>document.querySelector('.composer-mode .composer-chip'))
    await page.eval(()=>document.querySelector('.composer-mode .composer-chip').click())
    assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.composer-mode [role=option] strong')].map(e=>e.textContent)),options)
    await page.key('Escape')
    await page.eval(()=>document.querySelector('.rail-settings').click())
    await settingsScreen(page,'sessions')
    assert.deepEqual(await page.eval(label=>[...document.querySelectorAll('select[aria-label="'+label+'"] option')].map(e=>e.textContent),label),options)
  }
})

test('PERM-05 Seleção de Acesso total pede zero confirmações adicionais',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await packSelectAccess(page,'Pedir aprovação')
  await packWaitAccess(page,'Pedir aprovação')
  await packSelectAccess(page,'Acesso total')
  await packWaitAccess(page,'Acesso total')
  assert.equal(await page.eval(()=>document.querySelectorAll('dialog[open]').length),0)
})

test('PERM-06 Troca durante o turno atualiza o seletor sem aviso e preserva a política atual',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await message(page,'PACK manter turno aberto')
  await waitFor(page,()=>document.querySelector('.composer-stop'))
  await packSelectAccess(page,'Pedir aprovação')
  await packWaitAccess(page,'Pedir aprovação')
  assert.equal(await page.eval(()=>document.querySelector('.composer-mode [role=status]')),null)
  await withStore(page,store=>assert.deepEqual({...store.sql.prepare('SELECT accessMode,next_access_mode FROM chat_sessions').get()},
    {accessMode:'full-access',next_access_mode:'ask-for-approval'}))
  await writeFile(join(page.dir,'pack-release'),'')
  await waitFor(page,()=>!document.querySelector('.composer-stop'))
  await message(page,'AUTOR Claude depois da troca')
  await withStore(page,store=>assert.deepEqual({...store.sql.prepare('SELECT accessMode,next_access_mode FROM chat_sessions').get()},
    {accessMode:'ask-for-approval',next_access_mode:null}))
})

const pendingApproval = page => waitFor(page,()=>document.querySelector('.request-card.approval.pending'))
const approvalText = page => page.eval(() => document.querySelector('.request-card.approval.pending .request-scope').textContent)
const approvalButtons = page => page.eval(() => [...document.querySelectorAll('.request-card.approval.pending .request-actions button')].map(button=>button.textContent))
async function chooseApproval(page, label) {
  await page.eval(label=>[...document.querySelectorAll('.request-card.approval.pending button')].find(button=>button.textContent===label).click(),label)
  if(label==='Negar')await page.eval(()=>document.querySelector('.request-card.approval.pending .request-deny button[type=submit]').click())
  await waitFor(page,()=>!document.querySelector('.request-card.approval.pending'))
}

test('PERM-08 Configurações não oferece pré aprovações e sessões não compartilham concessões',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await packSelectAccess(page,'Pedir aprovação')
  await packWaitAccess(page,'Pedir aprovação')
  await message(page,'PACK testar escrita primeira.txt')
  await pendingApproval(page)
  await chooseApproval(page,'Permitir na sessão')
  assert.equal((await packAccessResult(page,'primeira.txt')).success,true)
  await newTab(page,'Nova sessão')
  await waitPaneSelections(page,'Sessão 2')
  await packSelectAccess(page,'Pedir aprovação')
  await packWaitAccess(page,'Pedir aprovação')
  await message(page,'PACK testar escrita outra.txt')
  await pendingApproval(page)
  await chooseApproval(page,'Negar')
  assert.equal((await packAccessResult(page,'outra.txt')).success,false)
  await permissionsSettings(page)
  assert.equal(await page.eval(()=>!!document.querySelector('[data-settings-page=tools],.tool-policy')),false)
  await assert.rejects(packCommand(page,'tools.policy',{environmentId:page.scope.environmentId}),/Comando desconhecido: tools.policy/)
})

test('APROV-05 Cartão revela a ferramenta liberada e o alcance completo do terminal antes da decisão',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await packSelectAccess(page,'Pedir aprovação')
  await packWaitAccess(page,'Pedir aprovação')
  const first=process.platform==='win32'?'echo terminal-ok':'printf terminal-ok'
  const another=process.platform==='win32'?'cd':'pwd'
  const labels=['Permitir uma vez','Permitir na sessão','Negar']
  await message(page,'PACK testar terminal '+first)
  await pendingApproval(page)
  assert.deepEqual(await approvalButtons(page),labels)
  assert.match(await approvalText(page),/qualquer comando de terminal nesta sessão/)
  await chooseApproval(page,'Permitir na sessão')
  assert.equal(JSON.parse((await packAccessResult(page,first)).output).stdout.replace(/\r?\n$/, ''),'terminal-ok')
  await message(page,'PACK testar terminal '+another)
  assert.equal((await packAccessResult(page,another)).success,true)
  await message(page,'PACK testar escrita edição.txt')
  await pendingApproval(page)
  assert.deepEqual(await approvalButtons(page),labels)
  assert.match(await approvalText(page),/futuras chamadas de mirai_file nesta sessão/)
  await chooseApproval(page,'Permitir uma vez')
  assert.equal((await packAccessResult(page,'edição.txt')).success,true)
  await message(page,'PACK testar escrita negada.txt')
  await pendingApproval(page)
  await chooseApproval(page,'Negar')
  assert.equal((await packAccessResult(page,'negada.txt')).success,false)
})

async function packAccessResult(page, subject) {
  const trace = join(page.dir,'pack-access-results.jsonl')
  for (let i=0;i<160;i++) {
    const contents = await readFile(trace,'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error
      return ''
    })
    const result = contents.trim().split('\n').filter(Boolean).map(line=>JSON.parse(line)).find(row=>row.path===subject)
    if (result) return result
    await new Promise(resolve => setTimeout(resolve,25))
  }
  assert.fail(`Chamada de ferramenta ausente para ${subject}`)
}

async function packCapture(page,name,size) {
  const directory = process.env.MIRAI_PACK_CAPTURES
  if (!directory) return
  await mkdir(directory,{recursive:true})
  const path = resolve(directory,`${name}.running.png`)
  await page.eval(() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
  await page.capture(path)
  const png = await readFile(path)
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],size)
}

const exportToken='atividade_revisao_'.repeat(12)
const executionCommand="mkdir -p rascunhos/relatorios && printf '%s' '"+exportToken+"'"
const exportDates=[
  '2026-05-20 1779246000',
  '2026-07-01 1782874800',
  '2026-08-01 1785553200',
  '2026-09-01 1788231600',
  '2026-10-01 1790823600',
  '2026-11-01 1793502000',
  '2026-12-01 1796094000',
  '2027-01-01 1798772400',
].join('\n')
const executionOutput=exportDates+'\n'+'resultado_'.repeat(14)
const executionDescription='Exporta as anotações de revisão em arquivos Markdown, uma janela de tempo por tarefa. Referência '+exportToken
const executionProof=[executionCommand,executionOutput,executionDescription]
const referenceCommand=[
  'mkdir -p exportacao &&',
  'for d in 2026-05-20 2026-07-01 2026-08-01 2026-09-01 2026-10-01 2026-11-01 2026-12-01 2027-01-01;',
  'do printf \'%s %s\\n\' "$d" "$(TZ=America/Sao_Paulo date -d "$d" +%s)"; done',
].join(' ')
const referenceDescription="export const meta = { name: 'exportar-canal', description: 'Organiza as conversas e respostas por janela mensal, verifica as datas de corte e salva o material em arquivos Markdown.' }"
const referenceExecution=[referenceCommand,exportDates,referenceDescription]
const referenceStart='Vou conferir o volume e o formato das conversas antes de exportar o canal.'
const referencePlan='Vou usar sete tarefas em paralelo, uma por janela mensal, com saída em `exportacao/`.'
const referenceAnswer=[
  'Iniciei a exportação de sete janelas em paralelo, de maio a dezembro.',
  '- 20/05 a 30/06, depois julho, agosto, setembro, outubro, novembro e dezembro.',
  'Cada tarefa salva as conversas no formato `AAAA-MM-DD--tema.md` e marca anexos sem acesso com `[ANEXO NÃO LIDO]`.',
  'Mensagens sem respostas vão para `mensagens-avulsas--janela.md`. Avisos de entrada no canal ficam de fora.',
].join('\n\n')

async function openLongExecution(t,size,{reference=false}={}) {
  const {page,origin}=await packActivityPage(t)
  await page.resize(size)
  await waitFor(page,([width,height])=>window.innerWidth===width&&window.innerHeight===height,size)
  const [command,output,description]=reference ? referenceExecution : executionProof
  await withStore(page,store=>{
    const at=Date.now()
    const append=(kind,payload)=>store.append({target:origin,operationId:crypto.randomUUID()},kind,{...payload,at})
    const answer=text=>append('chat.item',{kind:'text',itemId:crypto.randomUUID(),provider:'claude',text,streaming:false})
    answer(reference ? referenceStart : 'Vou conferir o volume e o formato das anotações antes de montar os arquivos.')
    if(reference){
      append('chat.item',{kind:'thinking',itemId:'execution-plan',text:'Conferir o formato das notas antes de dividir a exportação.',startedAt:at-1000,endedAt:at})
      append('chat.item',{kind:'tool',itemId:'execution-context',name:'other',input:{description:'Consulta a estrutura de tópicos e respostas'},state:'completed'})
    }
    answer(reference ? referencePlan : 'Separei a revisão em janelas mensais. Cada tarefa grava o material correspondente em `rascunhos/relatorios`.')
    append('chat.item',{kind:'tool',itemId:'execution-command',name:'Bash',input:{command},state:'completed',output})
    append('chat.item',{kind:'tool',itemId:'execution-workflow',name:'Workflow',input:{description},state:'completed'})
    answer(reference ? referenceAnswer : 'Os relatórios ficam na pasta da atividade. Cada arquivo preserva as referências e os resultados da respectiva janela.')
  })
  const toggle=async selector=>{
    await waitFor(page,s=>document.querySelector(s),selector)
    await page.eval(selector=>document.querySelector(selector).focus(),selector)
    await page.key('Enter')
    await waitFor(page,s=>document.querySelector(s)?.getAttribute('aria-expanded')==='true',selector)
  }
  await toggle(reference ? '.timeline-row.group ~ .timeline-row.group .fold-toggle' : '.work-group > .fold-toggle')
  await toggle('.work-group-rows > :first-child .tool-toggle')
  assert.ok(await page.eval(()=>{
    const line=document.querySelector('.work-group-rows > :first-child .tool-line')
    return line.querySelector('.tool-chevron')?.closest('button')===line.querySelector('.tool-toggle') &&
      !line.querySelector('button[aria-hidden=true]')
  }))
  return page
}

async function assertExecutionWidth(page,expected=executionProof) {
  const actual=await page.eval(()=>{
    const history=document.querySelector('.history-scroll')
    const column=history.querySelector('.timeline').getBoundingClientRect()
    const elements=[
      ...history.querySelectorAll('.work-group-rows > :first-child .tool-pre'),
      history.querySelector('.work-group-rows > :last-child .tool-target'),
    ]
    return {
      history:[history.scrollLeft,history.scrollWidth,history.clientWidth],
      blocks:elements.map(element=>{
        const box=element.getBoundingClientRect()
        const text=new Range()
        text.selectNodeContents(element)
        const fragments=[...text.getClientRects()].filter(rect=>rect.width>0)
        return {
          text:element.textContent,lines:new Set(fragments.map(rect=>rect.top)).size,
          inside:box.left>=column.left-1&&box.right<=column.right+1 &&
            fragments.every(rect=>rect.left>=box.left-1&&rect.right<=box.right+1),
          widths:[element.scrollWidth,element.clientWidth],
        }
      }),
    }
  })
  assert.deepEqual(actual.blocks.map(block=>block.text),expected)
  assert.equal(actual.history[0],0)
  assert.ok(actual.history[1]<=actual.history[2]+1,'history has no horizontal overflow')
  for(const block of actual.blocks){
    assert.ok(block.inside,'rendered text stays inside its row and the chat column')
    assert.ok(block.lines>1,'long text occupies more than one line')
    assert.ok(block.widths[0]<=block.widths[1]+1,'the row has no horizontal overflow')
  }
}

test('PACK-078 Execução expandida cabe na coluna',async t=>{
  const size=[1459,744]
  const page=await openLongExecution(t,size)
  await page.eval(()=>document.querySelector('.sidebar-resizer').focus())
  await page.chord('Home')
  await assertExecutionWidth(page)
  const reference=await openLongExecution(t,size,{reference:true})
  await reference.eval(()=>document.querySelector('.sidebar-resizer').focus())
  await reference.chord('Home')
  await reference.eval(()=>document.activeElement.blur())
  await assertExecutionWidth(reference,referenceExecution)
  await reference.eval(()=>document.fonts.ready.then(()=>true))
  await waitFor(reference,()=>{
    const history=document.querySelector('.history-scroll')
    if(history.scrollTop===0 && document.querySelector('[data-jump-end]'))return true
    history.scrollTop=0
    return false
  })
  const point=await reference.eval(()=>{
    const box=document.querySelector('.history-scroll').getBoundingClientRect()
    return [box.left+12,box.top+80]
  })
  await reference.wheel(...point,0,150)
  await waitFor(reference,()=>{
    const scroll=document.querySelector('.history-scroll'),history=scroll.getBoundingClientRect()
    const output=[...scroll.querySelectorAll('.work-group-rows .tool-pre')]
    return scroll.scrollTop>0 && output.length===2 && output.every(block=>{
      const box=block.getBoundingClientRect()
      return box.top>=history.top && box.bottom<=history.bottom
    })
  })
  // Include the introduction and both outputs in the same reference image.
  const captureSize=[1459,840]
  await resizeView(reference,...captureSize)
  await reference.eval(()=>{document.querySelector('.history-scroll').scrollTop=0})
  const referenceFrame=([width,height,start])=>{
    const scroll=document.querySelector('.history-scroll'),history=scroll.getBoundingClientRect()
    const intro=[...scroll.querySelectorAll('p')].find(p=>p.textContent===start)
    const output=[...scroll.querySelectorAll('.work-group-rows .tool-pre')]
    return innerWidth===width && innerHeight===height && intro?.getBoundingClientRect().top>=history.top &&
      output.length===2 && output.every(block=>block.getBoundingClientRect().bottom<=history.bottom) &&
      scroll.querySelector('.work-group button[aria-expanded=false]')?.textContent==='Usou 1 ferramenta'
  }
  const frame=[...captureSize,referenceStart]
  await packCapture(reference,'execucao',captureSize)
  assert.equal(await reference.eval(referenceFrame,frame),true)
})

test('PACK-102 Token longo quebra sem corte na janela mínima',async t=>{
  const page=await openLongExecution(t,[700,480])
  await assertExecutionWidth(page)
})

test('PACK-079 Chat sem Local da sessão nos dois idiomas',async t=>{
  const {page}=await packActivityPage(t)
  for(const [locale,location] of [['pt-BR','Local da sessão'],['en','Session location']]){
    if(locale==='en'){
      await clickCenter(page,'.rail-settings')
      await settingsScreen(page,'appearance')
      await waitFor(page,()=>document.querySelector('[data-preference=locale]'))
      await page.eval(()=>document.querySelector('[data-preference=locale]').focus())
      await page.chord('Home')
      await waitFor(page,()=>document.documentElement.lang==='en')
      await clickCenter(page,'.activity-rail [title^="Activities"]')
    }
    await waitFor(page,()=>document.querySelector('.nav-session'))
    await clickCenter(page,'.nav-session')
    await waitFor(page,()=>document.querySelector('.chat-view .chat-composer textarea'))
    assert.equal(await page.eval(()=>document.documentElement.lang),locale)
    const controls=await page.eval(()=>[...document.querySelectorAll('.chat-view :is(summary, button)')].map(
      control=>[control.textContent.trim(),control.getAttribute('aria-label')]))
    assert.ok(!controls.flat().includes(location),locale)
  }
})

test('PACK Conversa preserva o caminho usado por ferramentas, explorador e terminal',async t=>{
  const {page,origin}=await packActivityPage(t)
  const {path}=await packCommand(page,'files.list',page.scope)
  const name='caminho-preservado.txt',absolute=join(path,name)
  await writeFile(absolute,'Notas no diretório da sessão.\n')
  await withStore(page,store=>store.append({target:origin,operationId:crypto.randomUUID()},'chat.item',{
    kind:'tool',itemId:'relative-read',name:'Read',input:{file_path:absolute},state:'completed',at:Date.now(),
  }))
  await waitFor(page,name=>document.querySelector('.tool-path')?.textContent===name,name)
  await clickCenter(page,'.tool-path')
  await waitFor(page,()=>document.querySelector('.file-view .view-lines')?.textContent.replace(/\s/g,' ').includes('Notas no diretório da sessão.'))
  await page.eval(()=>document.querySelector('[data-explorer-toggle][aria-expanded=false]')?.click())
  const tree='.explorer [role=tree]'
  const menu='.context-menu:popover-open [role=menuitem]'
  await waitFor(page,(tree,name)=>[...document.querySelectorAll(tree+' .tree-name')].some(row=>row.textContent===name),tree,name)
  await page.eval(tree=>document.querySelector(tree).focus(),tree)
  await page.chord('Shift+F10')
  await waitFor(page,menu=>document.querySelector(menu),menu)
  assert.ok(await page.eval(menu=>[...document.querySelectorAll(menu)].some(
    action=>action.textContent==='Revelar no gerenciador de arquivos'&&!action.disabled),menu))
  await clickAgentControl(page,menu,'Mencionar no chat')
  await waitFor(page,name=>document.activeElement.matches('.chat-composer textarea')&&document.activeElement.value==='@'+name+' ',name)
  await page.key('Enter')
  await waitFor(page,name=>document.querySelector('.user-message:not([data-pending]) .user-bubble')?.textContent.trim()==='@'+name,name)
  await withStore(page,store=>{
    const sent=store.events(0).findLast(event=>event.kind==='chat.message'&&event.payload.role==='user')
    assert.equal(sent.payload.text.trim(),'@'+name)
    assert.equal(sent.target.sessionId,origin.sessionId)
  })
  await newTab(page,'Novo terminal')
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('MIRAI>'))
  for(const key of process.platform==='win32'?'cd':'pwd')await page.key(key)
  await page.key('Enter')
  await waitFor(page,path=>document.querySelector('.xterm-rows')?.textContent.replace(/\\/g,'/').includes(path),path.replace(/\\/g,'/'))
})

const fixturePanels='#composer-fixture .conversation-body'
const fixtureField=panel=>fixturePanels+':nth-child('+panel+') .composer-field textarea'
let composerFixture
async function loadComposerFixture(page){
  composerFixture??=build({bundle:true,write:false,jsx:'automatic',format:'iife',globalName:'miraiComposerFixture',outdir:'dist/composer-fixture',
    define:{'process.env.NODE_ENV':'"production"'},entryPoints:['apps/desktop/test/composer-fixture.tsx']})
  const {outputFiles}=await composerFixture
  await page.evaluate(outputFiles.find(file=>file.path.endsWith('.js')).text)
  const css=outputFiles.find(file=>file.path.endsWith('.css'))
  if(css)await page.eval(styles=>{const node=document.createElement('style');node.textContent=styles;document.head.append(node)},css.text)
}
async function mountComposers(page,targets,path){
  await loadComposerFixture(page)
  await page.eval((targets,path)=>window.miraiComposerFixture.mount(targets,path),targets,path)
  await waitFor(page,(panels,count)=>document.querySelectorAll(panels+' textarea').length===count,fixturePanels,targets.length)
}

async function twoSessions(t){
  const {page}=await packActivityPage(t)
  await newTab(page,'Nova sessão')
  await waitFor(page,()=>document.querySelector('.workspace-tab [aria-selected=true]')?.textContent==='Sessão 2')
  const {path}=await packCommand(page,'files.list',page.scope)
  const targets=await withStore(page,store=>store.events(0).filter(event=>event.kind==='session.opened').map(event=>event.target))
  assert.equal(targets.length,2)
  await clickCenter(page,'.rail-settings')
  await waitFor(page,()=>document.querySelector('.settings-detail')&&!document.querySelector('.composer-field textarea'))
  return {page,path,targets}
}

const fixtureDrafts=page=>page.eval(panels=>[...document.querySelectorAll(panels+' textarea')].map(field=>field.value),fixturePanels)

test('PACK Dois compositores identificam os campos e preservam rascunhos distintos',async t=>{
  const {page,path,targets}=await twoSessions(t)
  await page.eval(target=>localStorage.setItem('mirai.draft.'+target.conversationId,'Rascunho anterior'),targets[0])
  await mountComposers(page,targets,path)
  const controls=await page.eval(panels=>[...document.querySelectorAll(panels+' textarea')].map(field=>({
    id:field.id,labels:[...field.labels].map(label=>[label.textContent,label.control===field]),
  })),fixturePanels)
  assert.equal(new Set(controls.map(control=>control.id)).size,2)
  assert.ok(controls.every(control=>control.id&&control.labels.length===1&&control.labels[0][1]))
  assert.deepEqual(await fixtureDrafts(page),['Rascunho anterior',''])
  await clickCenter(page,fixtureField(1))
  await page.chord('End')
  await page.type(' revisado')
  await clickCenter(page,fixtureField(2))
  await page.type('Outro rascunho')
  await page.eval((targets,path)=>window.miraiComposerFixture.mount(targets,path),targets,path)
  await waitFor(page,(panels,texts)=>[...document.querySelectorAll(panels+' textarea')].map(field=>field.value).join('|')===texts,fixturePanels,'Rascunho anterior revisado|Outro rascunho')
  assert.deepEqual(await fixtureDrafts(page),['Rascunho anterior revisado','Outro rascunho'])
})

test('PACK Menção, foco e envio atingem o compositor do painel que recebeu o gesto',async t=>{
  const {page,path,targets}=await twoSessions(t)
  await mkdir(join(path,'notas'))
  await writeFile(join(path,'notas','ensaio.txt'),'Notas para o envio de teste.\n')
  await mountComposers(page,targets,path)
  await clickCenter(page,fixtureField(1))
  await page.type('Leia ')
  await clickCenter(page,fixtureField(2))
  await page.type('Guarde este texto')
  const [x,y]=await page.eval(selector=>{
    const box=document.querySelector(selector).getBoundingClientRect()
    return [box.left+box.width/2,box.top+box.height/2]
  },fixturePanels+':first-child .history-scroll')
  await page.dropAt(x,y,[{mimeType:'application/x-mirai-paths',data:JSON.stringify({root:path,paths:['notas/ensaio.txt']})}])
  await waitFor(page,s=>document.activeElement.matches(s)&&document.activeElement.value==='Leia @ensaio.txt ',fixtureField(1))
  assert.deepEqual(await fixtureDrafts(page),['Leia @ensaio.txt ','Guarde este texto'])
  await page.key('Enter')
  await waitFor(page,s=>document.querySelector(s).value==='',fixtureField(1))
  await withStore(page,async store=>{
    const messages=()=>store.events(0).filter(event=>event.kind==='chat.message'&&event.payload.role==='user')
    for(let attempt=0;attempt<80&&!messages().length;attempt++)await new Promise(resolve=>setTimeout(resolve,25))
    assert.deepEqual(messages().map(event=>[event.target.sessionId,event.payload.text.trim()]),[[targets[0].sessionId,'Leia @notas/ensaio.txt']])
  })
  assert.deepEqual(await fixtureDrafts(page),['','Guarde este texto'])
})

test('O rascunho conserva imagens ao sair da sessão e depois de uma falha de envio',async t=>{
  const page=await activityWithSessions(t,2)
  await clickTabLabel(page,'Sessão 1')
  await page.eval(()=>{
    const data=new DataTransfer()
    data.items.add(new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aArsAAAAASUVORK5CYII='),c=>c.charCodeAt(0))],
      'imagem.png',{type:'image/png'}))
    const field=document.querySelector('.composer-field textarea')
    field.focus()
    field.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}))
  })
  const thumbnail='.chat-composer .attachment img[alt="imagem.png"]'
  await waitFor(page,selector=>document.querySelector(selector)?.src.startsWith('blob:'),thumbnail)
  const url=await page.eval(selector=>document.querySelector(selector).src,thumbnail)
  await clickTabLabel(page,'Sessão 2')
  assert.equal(await page.eval(selector=>!!document.querySelector(selector),thumbnail),false)
  await clickCenter(page,'.rail-settings')
  await waitFor(page,()=>!document.querySelector('.chat-composer'))
  await clickCenter(page,'.activity-rail button[aria-label="Atividades"]')
  await waitFor(page,()=>document.querySelector('.workspace-tabs'))
  await clickTabLabel(page,'Sessão 1')
  await waitFor(page,(selector,src)=>document.querySelector(selector)?.src===src,thumbnail,url)
  await page.sends({delay:450,fail:true})
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  await page.type('Com imagem')
  await page.key('Enter')
  await waitFor(page,selector=>!document.querySelector(selector),thumbnail)
  await clickTabLabel(page,'Sessão 2')
  await new Promise(resolve=>setTimeout(resolve,500))
  await clickTabLabel(page,'Sessão 1')
  await waitFor(page,(selector,src)=>document.querySelector(selector)?.src===src &&
    document.querySelector('.composer-field textarea')?.value==='Com imagem',thumbnail,url)
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  await page.key('Enter')
  await waitFor(page,selector=>!document.querySelector(selector) && document.querySelector('.user-message:not([data-pending]) .attachment'),thumbnail)
})

test('O menu de menções diferencia terminal e sessão com o mesmo nome',async t=>{
  const page=await activityWithSessions(t,2)
  const {tabs}=await readTabs(page)
  const target=tabs[1].target
  await packCommand(page,'session.rename',target,{title:'Revisão de dados'})
  const {id}=await packCommand(page,'terminal.create',page.scope)
  await packCommand(page,'terminal.rename',page.scope,{id,name:'Revisão de dados'})
  await clickTabLabel(page,'Sessão 1')
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  async function choose(group){
    await page.type('@')
    const selector='.composer-menu .mention-group [role=option]'
    await waitFor(page,(selector,group)=>[...document.querySelectorAll(selector)].some(button=>
      button.closest('fieldset').querySelector('legend').textContent===group && button.querySelector('strong').textContent==='Revisão de dados'),selector,group)
    await page.chord('ArrowDown')
    await waitFor(page,()=>{
      const field=document.activeElement
      const list=document.getElementById(field.getAttribute('aria-controls'))
      const option=document.getElementById(field.getAttribute('aria-activedescendant'))
      return list?.matches('.composer-menu') && list.contains(option) && option?.matches('[role=option][aria-selected=true]')
    })
    await page.eval((selector,group)=>[...document.querySelectorAll(selector)].find(button=>
      button.closest('fieldset').querySelector('legend').textContent===group && button.querySelector('strong').textContent==='Revisão de dados').click(),selector,group)
  }
  await choose('Terminais')
  await choose('Sessões')
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value.replaceAll('\u2060','')),'@Revisão\u00a0de\u00a0dados @Revisão\u00a0de\u00a0dados\u00a0(2) ')
  await page.key('Enter')
  await t.waitFor(async()=>withStore(page,store=>{
    const text=store.events(0).findLast(event=>event.kind==='chat.message' && event.payload.role==='user')?.payload.text
    assert.ok(text?.includes(`@terminal[id=${id},`))
    assert.ok(text.includes(`@session[id=${target.sessionId},`))
  }))
})

function readTabs(page){
  return packCommand(page,'tabs.read',page.scope)
}

async function tabPoint(page,title,position=.5){
  await waitFor(page,title=>[...document.querySelectorAll('.workspace-tab [role=tab]')].some(tab=>tab.textContent===title),title)
  const {x,y,visible}=await page.eval((title,position)=>{
    const tab=[...document.querySelectorAll('.workspace-tab [role=tab]')].find(tab=>tab.textContent===title)
    const bounds=tab.getBoundingClientRect()
    const x=bounds.left+bounds.width*position,y=bounds.top+bounds.height/2
    return {x,y,visible:tab.contains(document.elementFromPoint(x,y))}
  },title,position)
  assert.ok(visible,`Aba ${title} visível no ponto do gesto (${x}, ${y})`)
  return {x,y}
}

async function clickTabLabel(page,title){
  const {x,y}=await tabPoint(page,title)
  await page.clickAt(x,y)
}

async function activityWithSessions(t,count){
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  for(let number=2;number<=count;number++){
    await newTab(page,'Nova sessão')
    await waitFor(page,n=>[...document.querySelectorAll('.workspace-tab [aria-selected=true]')].some(tab=>tab.textContent==='Sessão '+n),number)
  }
  await t.waitFor(async()=>assert.equal((await readTabs(page)).tabs.length,count),{timeout:8000})
  return page
}

async function chooseFromTabMenu(page,label,strip='.workspace-tabs'){
  await clickCenter(page,strip+' button[aria-label="Nova aba"]')
  await waitFor(page,label=>[...document.querySelectorAll('.new-tab-menu:popover-open [role=menuitem]')]
    .some(item=>item.textContent===label),label)
  const point=await page.eval(label=>{
    const option=[...document.querySelectorAll('.new-tab-menu:popover-open [role=menuitem]')].find(item=>item.textContent===label)
    const bounds=option?.getBoundingClientRect()
    return bounds && [bounds.left+bounds.width/2,bounds.top+bounds.height/2]
  },label)
  assert.ok(point,'O menu oferece '+label)
  await page.clickAt(...point)
  if(label==='Novo arquivo'){
    await saveNewFile(page)
  }
}

async function splitByDrag(page,side='right',strip='.workspace-tabs'){
  await waitFor(page,selector=>document.querySelector(selector+' [role=tab][aria-selected=true]'),strip)
  const points=await page.eval((selector,side)=>{
    const tabs=document.querySelector(selector)
    const tab=tabs.querySelector('[role=tab][aria-selected=true]')
    const pane=document.querySelector('.workspace-pane-content[data-pane="'+tabs.dataset.pane+'"]')
    const source=tab.getBoundingClientRect(),target=pane.getBoundingClientRect()
    return [{x:source.left+source.width/2,y:source.top+source.height/2},
      {x:side==='right'?target.right-8:target.left+target.width/2,y:side==='bottom'?target.bottom-8:target.top+target.height/2}]
  },strip,side)
  await page.drag(...points)
}
const paneSelections=page=>page.eval(()=>[...document.querySelectorAll('.workspace-tabs [role=tab][aria-selected=true]')].map(tab=>tab.textContent))

async function waitPaneSelections(page,...titles){
  await waitFor(page,names=>[...document.querySelectorAll('.workspace-tabs [role=tab][aria-selected=true]')]
    .map(tab=>tab.textContent).join('|')===names.join('|'),titles)
}

test('Reabrir aba restaura a ordem, o painel e a proporção após fechamentos consecutivos',async t=>{
  const page=await activityWithSessions(t,4)
  await resizeView(page,1330,900)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 3','Sessão 4')
  await dragDivider(page,.62)
  await t.waitFor(async()=>assert.ok(Math.abs((await readTabs(page)).layout.ratio-.62)<.01))
  const before=await readTabs(page)
  const middle={button:'middle',clickCount:1,...await tabPoint(page,'Sessão 2')}
  await page.pointer({type:'mousePressed',buttons:4,...middle})
  await page.pointer({type:'mouseReleased',buttons:0,...middle})
  await waitFor(page,()=>document.querySelectorAll('.workspace-tab').length===3)
  await clickTabLabel(page,'Sessão 4')
  await page.chord('Mod+W')
  await waitPaneSelections(page,'Sessão 3')
  await page.chord('Mod+Shift+T')
  await waitPaneSelections(page,'Sessão 3','Sessão 4')
  await page.chord('Mod+Shift+T')
  await waitPaneSelections(page,'Sessão 2','Sessão 4')
  const after=await readTabs(page)
  assert.deepEqual(after.tabs,before.tabs)
  assert.equal(after.layout.ratio,before.layout.ratio)
  assert.equal(after.layout.focus,'primary')
})

test('Reabrir aba ignora arquivos excluídos e sessões já reabertas manualmente',async t=>{
  const page=await activityWithSessions(t,3)
  await page.eval(()=>document.querySelector('.workspace-tab .tab-close').click())
  await page.eval(()=>document.querySelector('.workspace-tab .tab-close').click())
  await waitFor(page,()=>document.querySelectorAll('.workspace-tab').length===1)
  await packOpenSession(page,'Sessão 2')
  await chooseFromTabMenu(page,'Novo arquivo')
  await waitFor(page,()=>document.querySelector('.file-view .monaco-editor'))
  const file=(await readTabs(page)).tabs.find(tab=>tab.kind==='file')
  await page.chord('Mod+W')
  await waitPaneSelections(page,'Sessão 2')
  await page.chord('Mod+Shift+T')
  await waitPaneSelections(page,file.path)
  await page.chord('Mod+W')
  await waitPaneSelections(page,'Sessão 2')
  await removeFile(join(page.dir,'activities','desktop-test',file.path))
  await page.chord('Mod+Shift+T')
  await waitPaneSelections(page,'Sessão 1')
  assert.equal((await readTabs(page)).tabs.length,3)
})

test('Reabrir aba no terminal recupera o mesmo processo e pula terminais encerrados',async t=>{
  const page=await activityWithSessions(t,2)
  await newTab(page,'Novo terminal')
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('MIRAI>'))
  const [title]=await paneSelections(page)
  const {terminals:[terminal]}=await packCommand(page,'terminal.list',page.scope)
  await page.eval(()=>document.querySelector('.workspace-tab .tab-close').click())
  await page.eval(()=>document.querySelector('.xterm-helper-textarea').focus())
  await page.chord('Mod+Shift+T')
  await waitPaneSelections(page,'Sessão 1')
  await clickTabLabel(page,title)
  await waitFor(page,()=>document.querySelector('.xterm-helper-textarea'))
  await page.eval(()=>document.querySelector('.xterm-helper-textarea').focus())
  await page.chord('Mod+W')
  await page.chord('Mod+Shift+T')
  await waitPaneSelections(page,title)
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('MIRAI>'))
  const {terminals}=await packCommand(page,'terminal.list',page.scope)
  assert.deepEqual(terminals.map(item=>[item.id,item.pid]),[[terminal.id,terminal.pid]])
  await page.eval(()=>document.querySelector('.workspace-tab .tab-close').click())
  await page.chord('Mod+W')
  await waitPaneSelections(page,'Sessão 2')
  await packCommand(page,'terminal.close',terminal.target,{id:terminal.id})
  await page.chord('Mod+Shift+T')
  await waitPaneSelections(page,'Sessão 1')
  assert.deepEqual((await packCommand(page,'terminal.list',page.scope)).terminals,[])
})

test('Reabrir aba guarda só os 20 últimos fechamentos e funciona sem abas abertas',async t=>{
  const {page,sessions}=await keyboardPanes(t,Array.from({length:20},(_,i)=>i+1),[21])
  for(let count=21;count>0;count--){
    await page.eval(()=>document.querySelector('.workspace-tab .tab-close').click())
    await waitFor(page,n=>document.querySelectorAll('.workspace-tab').length===n,count-1)
  }
  await t.waitFor(async()=>assert.equal((await readTabs(page)).tabs.length,0),{timeout:8000})
  for(let n=0;n<21;n++)await page.chord('Mod+Shift+T')
  await waitPaneSelections(page,'Sessão 2','Sessão 21')
  assert.deepEqual((await readTabs(page)).tabs,sessions.slice(1))
})

test('SESS-01 Sessão criada pelo agente aparece em Atividades com os controles comuns',async t=>{
  const page=await handoffPage(t)
  await message(page,'PACK criar sessão comum')
  await packOpenSession(page,'Revisora')
  await t.waitFor(async()=>assert.equal((await readTabs(page)).tabs.length,2))
  const tab=(await readTabs(page)).tabs[1]
  assert.ok(tab?.target.sessionId)
  await packSelectAccess(page,'Pedir aprovação')
  await packWaitAccess(page,'Pedir aprovação')
  await page.eval(()=>document.querySelector('.session-row:has([title="Revisora"]) button[aria-label^="Renomear"]').click())
  await waitFor(page,()=>document.querySelector('.session-rename input'))
  await page.eval(()=>document.querySelector('.session-rename input').select())
  await page.type('Revisão dos arquivos')
  await page.key('Enter')
  await waitPaneSelections(page,'Revisão dos arquivos')
  await message(page,'AUTOR conversa comum')
  await waitFor(page,()=>document.querySelector('.assistant-author'))
  await page.eval(()=>document.querySelector('.workspace-tab[data-selected=true] .tab-close').click())
  await t.waitFor(async()=>assert.ok(!(await readTabs(page)).tabs.some(entry=>entry.target.sessionId===tab.target.sessionId)))
  await packOpenSession(page,'Revisão dos arquivos')
  await waitFor(page,()=>document.querySelector('.user-bubble')?.textContent.includes('AUTOR conversa comum'))
  await t.waitFor(async()=>assert.deepEqual((await readTabs(page)).tabs.find(entry=>entry.target.sessionId===tab.target.sessionId),tab))
  await page.eval(()=>document.querySelector('.session-row:has([title="Revisão dos arquivos"]) [data-end-session]').click())
  await waitFor(page,()=>!document.querySelector('.nav-session[title="Revisão dos arquivos"]'))
})

test('VIDA-01 Fechar aba e reabrir por Atividades mantém a sessão e o histórico',async t=>{
  const page=await handoffPage(t)
  const {tabs:[original]}=await readTabs(page)
  await page.eval(()=>document.querySelector('.workspace-tab .tab-close').click())
  await waitPaneSelections(page)
  await packOpenSession(page,'Sessão 1')
  await waitFor(page,()=>document.querySelector('.user-bubble')?.textContent.includes('AUTOR claude'))
  assert.deepEqual((await readTabs(page)).tabs,[original])
})

async function resumePicker(page,title) {
  await resumeFromActivity(page,'Desktop test')
  await waitFor(page,title=>[...document.querySelectorAll('dialog .picker-items button')].some(button=>button.querySelector('span').textContent===title),title)
}

test('VIDA-02 Encerrar tira a sessão de Atividades após resolver pendências',async t=>{
  const page=await handoffPage(t)
  const {tabs:[original]}=await readTabs(page)
  await waitFor(page,()=>!document.querySelector('.composer-stop'))
  const end=()=>page.eval(()=>document.querySelector('.session-row:has([title="Sessão 1"]) [data-end-session]').click())
  const put=state=>withStore(page,store=>store.append({target:original.target,operationId:crypto.randomUUID()},'chat.request',
    {requestId:'pendente',kind:'approval',tool:'Write',input:{},state}))
  await put('pending')
  await waitFor(page,()=>document.querySelector('.pending-dock'))
  await end()
  await waitFor(page,()=>document.querySelector('.session-end-issue[role=alert]')?.textContent.includes('aprovação'))
  assert.equal(await page.eval(()=>document.querySelectorAll('.nav-sessions .session-row').length),1)
  await put('denied')
  await waitFor(page,()=>!document.querySelector('.pending-dock'))
  await newTab(page,'Nova sessão')
  await waitPaneSelections(page,'Sessão 2')
  await end()
  await waitFor(page,()=>!document.querySelector('.nav-sessions .nav-session[title="Sessão 1"]'))
  await resumePicker(page,'Sessão 1')
  assert.equal(await page.eval(()=>[...document.querySelectorAll('dialog .picker-items button')]
    .find(button=>button.querySelector('span').textContent==='Sessão 1').querySelector('small').textContent),'encerrada')
})

test('VIDA-03 Resume retoma pela lista a mesma sessão encerrada e seu histórico',async t=>{
  const page=await handoffPage(t)
  const {tabs:[original]}=await readTabs(page)
  await waitFor(page,()=>!document.querySelector('.composer-stop'))
  await newTab(page,'Nova sessão')
  await waitPaneSelections(page,'Sessão 2')
  await page.eval(()=>document.querySelector('.session-row:has([title="Sessão 1"]) [data-end-session]').click())
  await waitFor(page,()=>!document.querySelector('.nav-sessions .nav-session[title="Sessão 1"]'))
  await resumePicker(page,'Sessão 1')
  await page.eval(()=>[...document.querySelectorAll('dialog .picker-items button')].find(b=>b.textContent.includes('Sessão 1')).click())
  await waitFor(page,()=>document.querySelector('.user-bubble')?.textContent.includes('AUTOR claude'))
  await waitFor(page,()=>document.querySelector('.nav-sessions .nav-session[title="Sessão 1"][aria-current=page]'))
  assert.deepEqual((await readTabs(page)).tabs.find(tab=>tab.target.sessionId===original.target.sessionId),original)
})

test('VIDA-04 Subagente aparece aninhado na sessão que o criou',async t=>{
  const page=await handoffPage(t)
  await newTab(page,'Nova sessão')
  await waitPaneSelections(page,'Sessão 2')
  await t.waitFor(async()=>assert.equal((await readTabs(page)).tabs.length,2))
  const {tabs:[first,second]}=await readTabs(page)
  await withStore(page,store=>{
    for (const [session,taskId,description] of [[first,'revisao','Revisar arquivos'],[second,'inventario','Localizar arquivos']])
      store.append({target:session.target,operationId:crypto.randomUUID()},'chat.task',
        {taskId,toolUseId:taskId,description,state:'running',at:1,startedAt:1})
  })
  await waitFor(page,()=>document.querySelectorAll('.nav-subagents li button').length===2)
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.nav-subagents')].map(group=>[
    group.previousElementSibling.querySelector('.nav-session').title,
    [...group.querySelectorAll('li .nav-session-title')].map(label=>label.textContent.trim()),
  ])),[['Sessão 1',['Revisar arquivos']],['Sessão 2',['Localizar arquivos']]])
})

test('VIDA-05 Atividades e chat exibem sessões comuns sem painel nem status de atribuição',async t=>{
  const page=await handoffPage(t)
  await message(page,'PACK criar sessão comum')
  await waitFor(page,()=>document.querySelector('.nav-session[title="Revisora"]'))
  await message(page,'PACK enviar para Revisora')
  await packOpenSession(page,'Revisora')
  await waitFor(page,()=>document.querySelector('.conversation-body')?.textContent.includes('Resumo de outra sessão'))
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.nav-sessions .session-row .nav-session')].map(button=>({
    title:button.title,status:button.querySelector('.nav-status')?.textContent??null
  }))),[{title:'Sessão 1',status:null},{title:'Revisora',status:null}])
  assert.equal(await page.eval(()=>!!document.querySelector('.assignment-summary,.assignment-panel')),false)
})

test('Reabrir aba separa atividades e ignora sessões encerradas',async t=>{
  const page=await desktop(t,'scripted',{secondaryAgents:'scripted'})
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  const first=await page.eval(selector=>document.querySelector(selector+'[aria-current=page] .nav-activity-title').textContent,fixtureActivityButton)
  const second=first==='Desktop test'?'Outro ambiente':'Desktop test'
  const source=first==='Desktop test'?page:page.secondary
  await newTab(page,'Nova sessão')
  await waitPaneSelections(page,'Sessão 2')
  await t.waitFor(async()=>assert.equal((await packCommand(page,'tabs.read',source.scope)).tabs.length,2))
  const {tabs:[,ended]}=await packCommand(page,'tabs.read',source.scope)
  await page.eval(()=>document.querySelector('.workspace-tab .tab-close').click())
  await page.chord('Mod+W')
  await waitPaneSelections(page)
  await t.waitFor(async()=>assert.equal((await packCommand(page,'tabs.read',source.scope)).tabs.length,0))
  await packCommand(page,'session.end',ended.target)
  await openFixtureActivity(page,second)
  await waitPaneSelections(page,'Sessão 1')
  await page.chord('Mod+W')
  await waitPaneSelections(page)
  await openFixtureActivity(page,first)
  await page.chord('Mod+Shift+T')
  await waitPaneSelections(page,'Sessão 1')
  assert.equal(await page.eval(()=>!!document.querySelector('.main-notice[role=alert]')),false)
  await openFixtureActivity(page,second)
  await page.chord('Mod+Shift+T')
  await waitPaneSelections(page,'Sessão 1')
  assert.equal(await page.eval(()=>!!document.querySelector('.main-notice[role=alert]')),false)
})

test('Reabrir aba preserva a conversa do subagente e descarta o histórico ao reiniciar',async t=>{
  const page=await activityWithSessions(t,1)
  const {tabs,revision}=await readTabs(page)
  const child={kind:'subagent',name:'Revisar arquivos',toolUseId:'test-tool-use',target:tabs[0].target}
  await packCommand(page,'tabs.save',page.scope,{tabs:[...tabs,child],revision,selected:tabKey(child)})
  await page.reload()
  await waitPaneSelections(page,child.name)
  await page.chord('Mod+W')
  await waitPaneSelections(page,'Sessão 1')
  await page.chord('Mod+Shift+T')
  await waitPaneSelections(page,child.name)
  assert.deepEqual((await readTabs(page)).tabs,[...tabs,child])
  await page.chord('Mod+W')
  await t.waitFor(async()=>assert.deepEqual((await readTabs(page)).tabs,tabs))
  await page.restart()
  await waitPaneSelections(page,'Sessão 1')
  await page.chord('Mod+Shift+T')
  await page.chord('Mod+W')
  await waitPaneSelections(page)
  await t.waitFor(async()=>assert.deepEqual((await readTabs(page)).tabs,[]))
})

test('PACK-092 Reabrir restaura divisão proporção ordem e seleção',async t=>{
  const page=await activityWithSessions(t,4)
  await resizeView(page,1330,900)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 3','Sessão 4')
  const [one,two,three,four]=(await readTabs(page)).tabs.map(tabKey)
  await page.drag(await tabPoint(page,'Sessão 3'),await tabPoint(page,'Sessão 1',.2))
  await clickTabLabel(page,'Sessão 1')
  await dragDivider(page,.65)
  const groups=[{id:'primary',keys:[three,one,two],selected:one},{id:'secondary',keys:[four],selected:four}]
  await t.waitFor(async()=>{
    const {layout}=await readTabs(page)
    assert.deepEqual(layout.groups,groups)
    assert.equal(layout.focus,'primary')
    assert.ok(Math.abs(layout.ratio-.65)<.005,JSON.stringify(layout))
  },{timeout:8000})
  const saved=await readTabs(page)
  await page.restart()
  await resizeView(page,1330,900)
  await waitFor(page,()=>document.querySelector('[role=tab][aria-selected=true]')?.textContent==='Sessão 1')
  await waitPaneSelections(page,'Sessão 1','Sessão 4')
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.workspace-tab [role=tab]')].map(tab=>tab.textContent)),['Sessão 3','Sessão 1','Sessão 2','Sessão 4'])
  const geometry=await page.eval(()=>[...document.querySelectorAll('#workspace-main [role=tabpanel]')].map(pane=>[pane.dataset.focused,pane.getBoundingClientRect().width]))
  assert.equal(geometry.length,2)
  assert.deepEqual(geometry.map(([focused])=>focused),['true','false'])
  assert.ok(Math.abs(geometry[0][1]/(geometry[0][1]+geometry[1][1])-.65)<.005)
  assert.deepEqual(await readTabs(page),saved)
  assert.deepEqual(saved.layout.groups,groups)
  assert.deepEqual(saved.tabs.map(tabKey),[three,one,two,four])
})

test('PACK revisão concorrente reaplica a seleção existente e não reabre sessão encerrada',async t=>{
  const page=await activityWithSessions(t,4)
  const {tabs}=await readTabs(page)
  for(const [title,ended,selected,remaining] of [
    ['Sessão 2',tabs[0],tabs[1],tabs.slice(1)],
    ['Sessão 3',tabs[2],tabs[1],[tabs[1],tabs[3]]],
  ]){
    await page.tabSaveGate('pause')
    try{
      await clickTabLabel(page,title)
      await t.waitFor(async()=>assert.equal(await page.tabSaveGate('waiting'),true),{timeout:8000})
      await packCommand(page,'session.end',ended.target)
    }finally{await page.tabSaveGate('resume')}
    await t.waitFor(async()=>{
      const saved=await readTabs(page)
      assert.deepEqual(saved.tabs,remaining)
      assert.equal(saved.selected,tabKey(selected))
    },{timeout:8000})
    await waitFor(page,()=>document.querySelector('[role=tab][aria-selected=true]')?.textContent==='Sessão 2')
    assert.equal(await page.eval(()=>document.querySelector('#workspace-main .notice[role=alert]')?.textContent ?? null),null)
  }
})

test('PACK-081 Divisão monta duas áreas distintas',async t=>{
  const page=await activityWithSessions(t,1)
  await resizeView(page,1280,840)
  await chooseFromTabMenu(page,'Novo arquivo')
  await waitFor(page,()=>document.querySelector('.file-view .monaco-editor'))
  const file=await page.eval(()=>document.querySelector('.file-crumbs').textContent)
  const creationLabels=['Nova sessão','Novo terminal','Novo arquivo']
  for(const open of [()=>clickCenter(page,'.workspace-tabs button[aria-label="Nova aba"]'),()=>page.chord('Mod+N')]){
    await open()
    await waitFor(page,()=>document.querySelector('.new-tab-menu:popover-open [role=menuitem]'))
    assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.new-tab-menu:popover-open [role=menuitem]')].map(item=>item.textContent)),creationLabels)
    await page.key('Escape')
    await waitFor(page,()=>!document.querySelector('.new-tab-menu:popover-open'))
  }
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 1',file)
  await waitFor(page,()=>document.querySelector('.composer-field textarea')&&document.querySelector('.file-view .monaco-editor'))
  const geometry=await page.eval(()=>[...document.querySelectorAll('#workspace-main [role=tabpanel]')].map(pane=>{
    const {left,right,top,bottom}=pane.getBoundingClientRect()
    return {left,right,top,bottom,label:document.getElementById(pane.getAttribute('aria-labelledby'))?.textContent,
      content:pane.querySelector('.chat-composer') ? 'conversa' : pane.querySelector('.file-view .monaco-editor') ? 'arquivo' : null}
  }))
  assert.equal(geometry.length,2)
  const [left,right]=geometry
  assert.deepEqual([left.label,left.content,right.label,right.content],['Sessão 1','conversa',file,'arquivo'])
  assert.ok(left.left<left.right && left.right<=right.left && right.left<right.right)
  assert.deepEqual([left.top,left.bottom],[right.top,right.bottom])
  await clickCenter(page,'.workspace-tabs[data-pane="secondary"] button[aria-label="Nova aba"]')
  await waitFor(page,()=>document.querySelector('.new-tab-menu:popover-open [role=menuitem]'))
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.new-tab-menu:popover-open [role=menuitem]')].map(item=>item.textContent)),creationLabels)
})

test('Troca direta entre colunas e linhas mantém as duas abas e os puxadores',async t=>{
  const page=await activityWithSessions(t,2)
  await resizeView(page,1440,840)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 1','Sessão 2')
  await waitFor(page,()=>document.querySelectorAll('.conversation-body').length===2)
  await page.eval(()=>{window.originalPanes=[...document.querySelectorAll('.workspace-pane-content')]})
  for(const [side,target,orientation,first] of [
    ['bottom',0,'horizontal',1],['left',1,'vertical',2],
    ['top',1,'horizontal',2],['right',0,'vertical',1],
  ]){
    const from=await tabPoint(page,'Sessão 2')
    const to=await page.eval((side,index)=>{
      const rect=document.querySelectorAll('.workspace-pane-content')[index].getBoundingClientRect()
      return {x:side==='left'?rect.left+8:side==='right'?rect.right-8:rect.left+rect.width/2,
        y:side==='top'?rect.top+8:side==='bottom'?rect.bottom-8:rect.top+rect.height/2}
    },side,target)
    if(side==='bottom'){
      const press={button:'left',buttons:1,clickCount:1}
      await page.pointer({...press,...from,type:'mousePressed'})
      await page.pointer({...press,...to,type:'mouseMoved'})
      await waitFor(page,()=>document.querySelectorAll('.workspace-pane-content[data-split-edge=bottom]').length===2)
      await page.key('Escape')
      await page.pointer({...press,...to,type:'mouseReleased',buttons:0})
      await waitFor(page,()=>!document.querySelector('[data-split-edge]') && document.querySelector('.pane-divider[aria-orientation=vertical]'))
    }
    await page.drag(from,to)
    await waitFor(page,axis=>document.querySelector('.pane-divider')?.ariaOrientation===axis,orientation)
    await waitPaneSelections(page,'Sessão '+first,'Sessão '+(3-first))
    assert.deepEqual(await page.eval(()=>{
      const divider=document.querySelector('.pane-divider')
      const style=getComputedStyle(divider,'::before')
      return [document.querySelectorAll('.pane-divider').length,window.originalPanes.every(el=>el.isConnected),
        (style.backgroundImage.match(/radial-gradient/g)??[]).length]
    }),[1,true,3])
    await t.waitFor(async()=>{
      const strip=await readTabs(page)
      assert.equal(strip.layout.split.axis,orientation==='horizontal'?'rows':'columns')
      assert.equal(strip.layout.groups.length,2)
      assert.equal(strip.layout.focus,'secondary')
    })
  }
  const saved=await readTabs(page)
  await page.reload()
  await waitPaneSelections(page,'Sessão 1','Sessão 2')
  assert.deepEqual(await readTabs(page),saved)
})

test('As abas formam e restauram quatro painéis com divisores nos dois eixos',async t=>{
  const page=await activityWithSessions(t,5)
  await resizeView(page,1440,900)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 4','Sessão 5')
  await page.drag(await tabPoint(page,'Sessão 3'),await tabPoint(page,'Sessão 5',.8))
  await waitPaneSelections(page,'Sessão 4','Sessão 3')
  await splitByDrag(page,'bottom','.workspace-tabs[data-pane="primary"]')
  await waitPaneSelections(page,'Sessão 2','Sessão 4','Sessão 3')
  await splitByDrag(page,'bottom','.workspace-tabs[data-pane="secondary"]')
  await waitPaneSelections(page,'Sessão 2','Sessão 4','Sessão 5','Sessão 3')
  const positions=await page.eval(()=>[...document.querySelectorAll('.workspace-pane-content')].map(el=>{
    const {x,y}=el.getBoundingClientRect()
    return [x,y]
  }))
  assert.deepEqual(positions,[[...positions[0]],[positions[0][0],positions[1][1]],[positions[2][0],positions[0][1]],[positions[2][0],positions[1][1]]])
  assert.ok(positions[0][1]<positions[1][1] && positions[0][0]<positions[2][0])
  await page.eval(()=>document.querySelector('.pane-divider[aria-orientation=horizontal]').focus())
  await page.chord('ArrowDown')
  await t.waitFor(async()=>assert.ok((await readTabs(page)).layout.rowRatio>.5))
  const saved=await readTabs(page)
  await page.reload()
  await waitPaneSelections(page,'Sessão 2','Sessão 4','Sessão 5','Sessão 3')
  assert.deepEqual(await readTabs(page),saved)
})

test('PACK-100 Cada painel mantém sua seleção',async t=>{
  const page=await activityWithSessions(t,3)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 2','Sessão 3')
  await waitFor(page,()=>document.querySelectorAll('#workspace-main [role=tabpanel] textarea').length===2)
  await page.eval(()=>{window.packRightComposer=document.querySelectorAll('#workspace-main [role=tabpanel] textarea')[1]})
  await clickTabLabel(page,'Sessão 1')
  await waitPaneSelections(page,'Sessão 1','Sessão 3')
  assert.equal(await page.eval(()=>document.querySelectorAll('#workspace-main [role=tabpanel] textarea')[1]===window.packRightComposer),true)
  await chooseFromTabMenu(page,'Nova sessão','.workspace-tabs[data-pane="secondary"]')
  await waitPaneSelections(page,'Sessão 1','Sessão 4')
  await clickTabLabel(page,'Sessão 3')
  await waitPaneSelections(page,'Sessão 1','Sessão 3')
  assert.deepEqual(await paneSelections(page),['Sessão 1','Sessão 3'])
})

const paneWidths=page=>page.eval(()=>[...document.querySelectorAll('.workspace-pane-content')].map(pane=>pane.getBoundingClientRect().width))

async function dragDivider(page,position){
  await waitFor(page,()=>document.querySelector('.pane-divider:is(hr,[role=separator])[aria-orientation=vertical]'))
  const points=await page.eval(position=>{
    const divider=document.querySelector('.pane-divider').getBoundingClientRect()
    const area=document.querySelector('.workspace-panes').getBoundingClientRect()
    const y=divider.top+divider.height/2
    return [{x:divider.left+divider.width/2,y},{x:area.left+area.width*position,y}]
  },position)
  await page.drag(...points)
}

test('PACK-089 Divisor mantém as duas seleções',async t=>{
  const page=await activityWithSessions(t,3)
  await resizeView(page,1330,900)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 2','Sessão 3')
  const before=await paneWidths(page)
  await dragDivider(page,.62)
  const after=await paneWidths(page)
  assert.ok(after[0]>before[0]+30 && after[1]<before[1]-30,JSON.stringify({before,after}))
  assert.deepEqual(await paneSelections(page),['Sessão 2','Sessão 3'])
  await t.waitFor(async()=>{
    const {layout}=await readTabs(page)
    assert.ok(Math.abs(layout.ratio-.62)<.01,JSON.stringify(layout))
  },{timeout:8000})
  await page.restart()
  await resizeView(page,1330,900)
  await waitPaneSelections(page,'Sessão 2','Sessão 3')
  const restored=await paneWidths(page)
  assert.equal(restored.length,2)
  assert.ok(restored.every((width,i)=>Math.abs(width-after[i])<=1),JSON.stringify({after,restored}))
})

async function resizeHandle(page,selector,dx){
  const point=await page.eval(s=>{
    const rect=document.querySelector(s).getBoundingClientRect()
    return {x:rect.left+rect.width/2,y:rect.top+rect.height/2}
  },selector)
  if(dx===0)await page.clickAt(point.x,point.y,2)
  else await page.drag(point,{...point,x:point.x+dx})
}
async function checkColumns(page,expected){
  await waitFor(page,values=>{
    const widths=[document.querySelector('.sidebar')?.offsetWidth,
      ...Array.from(document.querySelectorAll('.conversation-body'),el=>el.offsetWidth),
      document.querySelector('.explorer')?.offsetWidth||0]
    return widths.join()===values.join()
  },expected)
}

test('Laterais flutuantes ajustam a largura visível na janela mínima e preservam a preferência',async t=>{
  const page=await activityWithSessions(t,1)
  await resizeView(page,500,580)
  for(const [toggle,handle,panel,delta,initial,final] of [
    ['[data-nav-toggle]','.sidebar-resizer','#navigation-panel',-60,400,340],
    ['[data-explorer-toggle]','.explorer-resizer','#workspace-explorer',-60,300,360],
  ]){
    await clickCenter(page,toggle)
    await waitFor(page,(s,w)=>document.querySelector(s)?.offsetWidth===w,panel,initial)
    assert.ok(await page.eval((s,p)=>{
      const edge=document.querySelector(s).getBoundingClientRect()
      const panel=document.querySelector(p).getBoundingClientRect()
      const x=edge.left+edge.width/2
      return document.elementFromPoint(x,edge.top+30)===document.querySelector(s) &&
        Math.abs(x-(s==='.sidebar-resizer'?panel.right:panel.left))<=3
    },handle,panel))
    await resizeHandle(page,handle,delta)
    await waitFor(page,(s,w)=>document.querySelector('.drawer-backdrop') && document.querySelector(s)?.offsetWidth===w,panel,final)
    assert.equal(await page.eval(()=>document.querySelector('.conversation-body').offsetWidth),438)
    await page.key('Escape')
    await waitFor(page,s=>document.activeElement.matches(s),toggle)
    await clickCenter(page,toggle)
    await waitFor(page,(s,w)=>document.querySelector(s)?.offsetWidth===w,panel,final)
    await page.key('Escape')
    await waitFor(page,()=>!document.querySelector('.drawer-backdrop'))
  }
  await resizeView(page,1440,760)
  await checkColumns(page,[388,674,360])
})

test('Laterais flutuantes partem da borda visível quando a preferência excede a janela',async t=>{
  const page=await activityWithSessions(t,1)
  await resizeView(page,1800,760)
  for(const [handle,key] of [['.sidebar-resizer','End'],['.explorer-resizer','Home']]){
    await page.eval(s=>document.querySelector(s).focus(),handle)
    await page.chord(key)
    await waitFor(page,s=>document.querySelector(s).ariaValueNow==='560',handle)
  }
  await resizeView(page,500,580)
  for(const [shortcut,handle,delta,initial,reset] of [
    ['Mod+B','.sidebar-resizer',-20,404,400],
    ['Mod+Alt+B','.explorer-resizer',20,440,300],
  ]){
    await page.chord(shortcut)
    await waitFor(page,(s,width)=>document.querySelector(s)?.ariaValueNow===String(width),handle,initial)
    await resizeHandle(page,handle,delta)
    await waitFor(page,(s,width)=>document.querySelector(s).ariaValueNow===String(width),handle,initial-20)
    await resizeHandle(page,handle,0)
    await waitFor(page,(s,width)=>document.querySelector(s).ariaValueNow===String(width),handle,reset)
    await page.key('Escape')
    await waitFor(page,()=>!document.querySelector('.drawer-backdrop'))
  }
})

test('Laterais flutuantes encaixam ao soltar sem deslocar os chats durante o gesto',async t=>{
  const page=await activityWithSessions(t,2)
  await resizeView(page,1600,760)
  await splitByDrag(page)
  await checkColumns(page,[448,566,566,0])
  await page.chord('Mod+Alt+B')
  await waitFor(page,()=>document.querySelector('.drawer-backdrop') && document.querySelector('.explorer-resizer'))
  const start=await page.eval(()=>{
    const r=document.querySelector('.explorer-resizer').getBoundingClientRect()
    return {x:r.left+r.width/2,y:r.top+70,button:'left',buttons:1,clickCount:1}
  })
  await page.pointer({...start,type:'mousePressed'})
  await page.pointer({...start,type:'mouseMoved',x:start.x+48})
  await checkColumns(page,[448,566,566,252])
  assert.ok(await page.eval(()=>!!document.querySelector('.drawer-backdrop')))
  await page.pointer({...start,type:'mouseReleased',buttons:0,x:start.x+48})
  await checkColumns(page,[448,438,438,252])
  await waitFor(page,()=>!document.querySelector('.drawer-backdrop'))
  await resizeView(page,1280,760)
  await page.chord('Mod+B')
  await waitFor(page,()=>document.querySelector('.drawer-backdrop') && document.querySelector('.sidebar-resizer'))
  await resizeHandle(page,'.sidebar-resizer',-64)
  await checkColumns(page,[384,438,438,0])
  await waitFor(page,()=>!document.querySelector('.drawer-backdrop'))
})

test('Laterais flutuantes aceitam teclado e encaixam sem substituir a outra lateral',async t=>{
  const page=await activityWithSessions(t,1)
  await resizeView(page,800,660)
  await clickCenter(page,'[data-explorer-toggle]')
  await waitFor(page,()=>document.querySelector('.explorer-resizer'))
  await page.eval(()=>document.querySelector('.explorer-resizer').focus())
  await page.chord('ArrowRight')
  await checkColumns(page,[48,450,284])
  await waitFor(page,()=>!document.querySelector('.drawer-backdrop') && document.activeElement.matches('.explorer-resizer'))
  await clickCenter(page,'[data-nav-toggle]')
  await waitFor(page,()=>document.querySelector('.sidebar-resizer'))
  await page.eval(()=>document.querySelector('.sidebar-resizer').focus())
  await page.chord('Home')
  await waitFor(page,()=>document.querySelector('#navigation-panel').offsetWidth===220 && document.querySelector('.drawer-backdrop'))
  await checkColumns(page,[48,450,284])
  await page.key('Escape')
  await resizeView(page,1008,660)
  await checkColumns(page,[268,438,284])
})

test('Divisores laterais limitam o explorador também com uma sessão',async t=>{
  const page=await activityWithSessions(t,1)
  await resizeView(page,1280,760)
  await resizeHandle(page,'.explorer-resizer',-120)
  await checkColumns(page,[448,438,376])
  assert.equal(await page.eval(()=>localStorage.getItem('mirai.explorer.width')),'376')
  await page.reload()
  await checkColumns(page,[448,438,376])
})

test('Divisores laterais preservam os painéis, o foco e os limites anunciados',async t=>{
  const page=await activityWithSessions(t,2)
  await resizeView(page,1680,760)
  await splitByDrag(page)
  await checkColumns(page,[448,454,454,300])
  for(const [handle,delta,key,limit,widths] of [
    ['.explorer-resizer',-120,'Home',332,[448,438,438,332]],
    ['.sidebar-resizer',120,'End',432,[480,438,438,300]],
  ]){
    await resizeHandle(page,handle,delta)
    await checkColumns(page,widths)
    await page.eval(s=>document.querySelector(s).focus(),handle)
    await page.chord(key)
    assert.deepEqual(await page.eval(()=>[document.activeElement.ariaValueNow,document.activeElement.ariaValueMax]),[String(limit),String(limit)])
    await resizeHandle(page,handle,0)
    await checkColumns(page,[448,454,454,300])
  }
  await resizeView(page,1400,760)
  await resizeHandle(page,'.sidebar-resizer',120)
  await checkColumns(page,[504,438,438,0])
  await resizeHandle(page,'.sidebar-resizer',0)
  await checkColumns(page,[448,466,466,0])
  await resizeView(page,1600,760)
  await resizeHandle(page,'.sidebar-resizer',-60)
  await checkColumns(page,[388,596,596,0])
  await resizeView(page,1598,760)
  await checkColumns(page,[388,595,595,0])
  await resizeView(page,1600,760)
  await checkColumns(page,[388,444,444,300])
  await resizeView(page,1586,760)
  await resizeHandle(page,'.sidebar-resizer',-14)
  await checkColumns(page,[374,596,596,0])
  await page.eval(()=>document.querySelector('[data-explorer-toggle]').click())
  await checkColumns(page,[374,444,444,300])
  await resizeHandle(page,'.sidebar-resizer',0)
  await checkColumns(page,[386,438,438,300])
  await resizeView(page,1584,760)
  await resizeHandle(page,'.sidebar-resizer',-20)
  await resizeView(page,1250,760)
  await page.eval(()=>document.querySelector('[data-explorer-toggle]').click())
  await waitFor(page,()=>document.querySelector('.drawer-backdrop') && !document.querySelector('#workspace-explorer').hidden)
  await page.key('Escape')
  await checkColumns(page,[48,591,591,0])
})

test('Navegação fechada libera espaço para o explorador e a divisão',async t=>{
  const page=await activityWithSessions(t,2)
  await resizeView(page,1680,760)
  await splitByDrag(page)
  await checkColumns(page,[448,454,454,300])
  await page.eval(()=>document.querySelector('[data-nav-toggle]').click())
  for(const [width,chat,right] of [[1300,464,300],[1248,438,300],[1247,590,0],[1248,438,300],[1680,654,300]]){
    await resizeView(page,width,760)
    await checkColumns(page,[48,chat,chat,right])
  }
})

test('PACK Divisor respeita 438 px úteis e restaura os grupos após compactar',async t=>{
  const page=await activityWithSessions(t,3)
  const chats=()=>page.eval(()=>[...document.querySelectorAll('.conversation-body')].map(el=>el.getBoundingClientRect().width))
  await resizeView(page,943,768)
  for(const side of ['right','bottom']){
    await splitByDrag(page,side)
    assert.deepEqual(await paneSelections(page),['Sessão 3'])
  }
  await resizeView(page,944,768)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 2','Sessão 3')
  assert.deepEqual(await chats(),[438,438])
  await resizeView(page,1200,768)
  for(const [position,index] of [[.02,0],[.98,1]]){
    await dragDivider(page,position)
    await t.waitFor(async()=>assert.equal((await chats())[index],438))
  }
  await dragDivider(page,.56)
  await t.waitFor(async()=>assert.ok(Math.abs((await readTabs(page)).layout.ratio-.56)<.01))
  const saved=await readTabs(page),widths=await paneWidths(page)
  await resizeView(page,944,768)
  assert.deepEqual(await chats(),[438,438])
  await resizeHandle(page,'.pane-divider',4)
  await page.eval(()=>document.querySelector('.pane-divider').focus())
  await page.chord('ArrowRight')
  assert.deepEqual(await readTabs(page),saved)
  for(const width of [943,500]){
    await resizeView(page,width,768)
    await waitPaneSelections(page,'Sessão 3')
    assert.deepEqual(await chats(),[width-62])
    assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.workspace-tabs [role=tab]')].map(tab=>tab.textContent)),['Sessão 1','Sessão 2','Sessão 3'])
    assert.equal(await page.eval(()=>!!document.querySelector('.pane-divider')),false)
    assert.deepEqual(await readTabs(page),saved)
  }
  await resizeView(page,1200,768)
  await waitPaneSelections(page,'Sessão 2','Sessão 3')
  assert.deepEqual(await paneWidths(page),widths)
  assert.deepEqual(await readTabs(page),saved)
  await resizeView(page,500,768)
  await clickTabLabel(page,'Sessão 1')
  await waitPaneSelections(page,'Sessão 1')
  await resizeView(page,1200,768)
  await waitPaneSelections(page,'Sessão 1','Sessão 3')
  assert.deepEqual(await paneWidths(page),widths)
})

async function dragTabToPane(page,title,pane,position){
  const destination=await page.eval((pane,position)=>{
    const bounds=document.querySelectorAll('.workspace-pane-content')[pane].getBoundingClientRect()
    return {x:bounds.left+bounds.width*position,y:bounds.top+bounds.height/2}
  },pane,position)
  await page.drag(await tabPoint(page,title),destination)
}

test('PACK-080 Cinco tipos preservam identidade ao reordenar',async t=>{
  const page=await activityWithSessions(t,1)
  await resizeView(page,1800,900)
  const {tabs:[session],revision}=await readTabs(page)
  const {path:root}=await packCommand(page,'files.list',page.scope)
  await writeFile(join(root,'ensaio.txt'),'Texto do arquivo de revisão')
  const [project]=await seedProjects(page,['Projeto de ensaio'],{'mudanca.txt':'anterior\n'})
  await writeFile(join(project.path,'mudanca.txt'),'mudança em andamento\n')
  const {id,name,path}=await packCommand(page,'terminal.create',page.scope)
  const tabs=[session,
    {kind:'file',target:page.scope,path:'ensaio.txt'},
    {kind:'terminal',target:page.scope,terminalId:id,name,path},
    {kind:'diff',target:{...page.scope,projectId:project.projectId,worktreeId:project.worktreeId},name:project.name,path:project.path},
    {kind:'subagent',target:session.target,toolUseId:'ensaio-revisor',name:'Revisor de ensaio'},
  ]
  const expected=['Sessão 1','ensaio.txt','Terminal · '+name,'Diff · '+project.name,'Revisor de ensaio']
  const keys=tabs.map(tabKey)
  await packCommand(page,'tabs.save',page.scope,{tabs,selected:keys[0],revision})
  await page.reload()
  const selector='.workspace-tabs .workspace-tab [role=tab]'
  await waitFor(page,s=>document.querySelectorAll(s).length===5,selector)
  const original=await page.eval(selector=>{
    window.packOriginalTabs=[...document.querySelectorAll(selector)]
    return window.packOriginalTabs.map(node=>[node.textContent,node.closest('.workspace-tab').dataset.tabKey])
  },selector)
  assert.deepEqual(original,expected.map((title,i)=>[title,keys[i]]))
  const order=[0,1,2,3,4]
  for(let iteration=0;iteration<tabs.length;iteration++){
    const source=order.at(-1),destination=order[0]
    await page.drag(await tabPoint(page,expected[source]),await tabPoint(page,expected[destination],.2))
    order.unshift(order.pop())
    const observed=await page.eval(selector=>[...document.querySelectorAll(selector)].map(node=>
      [node.textContent,node.closest('.workspace-tab').dataset.tabKey,window.packOriginalTabs.indexOf(node)]),selector)
    assert.deepEqual(observed,order.map(i=>[expected[i],keys[i],i]))
    assert.deepEqual(await paneSelections(page),[expected[0]])
    await t.waitFor(async()=>assert.deepEqual((await readTabs(page)).tabs,order.map(i=>tabs[i])),{timeout:8000})
  }
})

test('PACK-091 Esvaziar um lado reúne o espaço',async t=>{
  const {page,sessions}=await keyboardPanes(t,[1],[2])
  await resizeView(page,1440,900)
  const keys=sessions.map(tabKey)
  const titles=['Sessão 1','Sessão 2']
  for(const action of ['fechar','mover']){
    for(const source of [0,1]){
      const other=1-source
      const {revision}=await readTabs(page)
      const groups=keys.map((key,i)=>({id:i===0?'primary':'secondary',keys:[key],selected:key}))
      const layout={groups,focus:groups[source].id,ratio:.5}
      await packCommand(page,'tabs.save',page.scope,{revision,layout,tabs:sessions,selected:keys[source]})
      await page.reload()
      await waitPaneSelections(page,...titles)
      const total=await page.eval(()=>document.querySelector('.workspace-panes').getBoundingClientRect().width)
      const divided=await paneWidths(page)
      assert.ok(divided.length===2 && divided.every(width=>width<total-100))
      if(action==='fechar')await clickCenter(page,`.workspace-tabs[data-pane="${groups[source].id}"] .tab-close`)
      else await dragTabToPane(page,titles[source],other,.5)
      const selection=action==='fechar' ? other : source
      const remaining=action==='fechar' ? [other] : [other,source]
      await waitPaneSelections(page,titles[selection])
      assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.workspace-tabs [role=tab]')].map(tab=>
        [tab.textContent,tab.closest('.workspace-tab').dataset.tabKey])),remaining.map(i=>[titles[i],keys[i]]))
      // Reuniting panes can restore the pinned explorer. Measure the available area after layout.
      const available=await page.eval(()=>document.querySelector('.workspace-panes').getBoundingClientRect().width)
      assert.deepEqual(await paneWidths(page),[available],`${action} o lado ${source} devolve a área inteira`)
      assert.equal(await page.eval(()=>!!document.querySelector('.pane-divider')),false)
      await t.waitFor(async()=>{
        const saved=await readTabs(page)
        assert.deepEqual(saved.layout.groups,[{id:groups[other].id,keys:remaining.map(i=>keys[i]),selected:keys[selection]}])
      },{timeout:8000})
    }
  }
})

test('A prévia da aba acompanha o ponteiro fora da barra até soltar ou cancelar',async t=>{
  const page=await activityWithSessions(t,2)
  const from=await tabPoint(page,'Sessão 2')
  const start=await page.eval(()=>{
    const {x,y}=document.querySelector('.workspace-tab[data-selected=true]').getBoundingClientRect()
    return {x,y}
  })
  await page.pointer({type:'mousePressed',button:'left',buttons:1,clickCount:1,...from})
  for(const [dx,dy] of [[30,80],[-120,140]]){
    const x=from.x+dx,y=from.y+dy
    await page.pointer({type:'mouseMoved',button:'left',buttons:1,x,y})
    await waitFor(page,(x,y)=>{
      const preview=document.querySelector('.tab-drag-preview')
      const box=preview?.getBoundingClientRect()
      return preview?.textContent==='Sessão 2' && Math.abs(box.x-x)<1 && Math.abs(box.y-y)<1
    },start.x+dx,start.y+dy)
    assert.ok(await page.eval((x,y)=>!!document.elementFromPoint(x,y)?.closest('.workspace-pane-content'),x,y))
  }
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.tab-drag-preview,[data-dragging]'))
  await page.pointer({type:'mouseReleased',button:'left',buttons:0,...from})
  assert.deepEqual(await paneSelections(page),['Sessão 2'])
})

test('PACK-087 Arraste insere sem duplicação na posição indicada',async t=>{
  const page=await activityWithSessions(t,4)
  await resizeView(page,1440,900)
  const [one,two,three,four]=(await readTabs(page)).tabs.map(tabKey)
  await page.drag(await tabPoint(page,'Sessão 4'),await tabPoint(page,'Sessão 2',.2))
  await waitFor(page,()=>!document.querySelector('.tab-drag-preview,[data-dragging]'))
  const order=()=>page.eval(()=>[...document.querySelectorAll('.workspace-tab [role=tab]')].map(tab=>tab.textContent))
  assert.deepEqual(await order(),['Sessão 1','Sessão 4','Sessão 2','Sessão 3'])
  await t.waitFor(async()=>assert.deepEqual((await readTabs(page)).tabs.map(tabKey),[one,four,two,three]),{timeout:8000})
  await page.drag(await tabPoint(page,'Sessão 1'),{x:15,y:300})
  assert.deepEqual(await order(),['Sessão 1','Sessão 4','Sessão 2','Sessão 3'])
  assert.deepEqual((await readTabs(page)).tabs.map(tabKey),[one,four,two,three])
})

test('PACK-088 Soltar na lateral cria duas barras',async t=>{
  const page=await activityWithSessions(t,3)
  await dragTabToPane(page,'Sessão 3',0,.04)
  await waitPaneSelections(page,'Sessão 3','Sessão 2')
  const orders=()=>page.eval(()=>[...document.querySelectorAll('.workspace-tabs .tab-strip')]
    .map(list=>[...list.querySelectorAll('[role=tab]')].map(tab=>tab.textContent)))
  assert.deepEqual(await orders(),[['Sessão 3'],['Sessão 1','Sessão 2']])
  await dragTabToPane(page,'Sessão 3',0,.04)
  assert.deepEqual(await orders(),[['Sessão 3'],['Sessão 1','Sessão 2']])
  await clickCenter(page,'.workspace-tabs[data-pane="secondary"] .tab-close')
  await waitPaneSelections(page,'Sessão 2')
  assert.deepEqual(await orders(),[['Sessão 1','Sessão 2']])
  assert.deepEqual(await paneWidths(page),[await page.eval(()=>document.querySelector('.workspace-panes').getBoundingClientRect().width)])
})

test('PACK-090 Mover entre lados preserva conteúdo e processo',async t=>{
  const page=await activityWithSessions(t,1)
  await resizeView(page,1440,900)
  await chooseFromTabMenu(page,'Novo terminal')
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('MIRAI>'))
  const terminalTitle=(await paneSelections(page))[0]
  const {terminals:[terminal]}=await packCommand(page,'terminal.list',page.scope)
  assert.ok(Number.isInteger(terminal.pid) && terminal.pid>0)
  const shell=(input)=>packCommand(page,'terminal.write',page.scope,{id:terminal.id,input})
  const windows=process.platform==='win32'
  await shell(windows ? 'set "PACK_TAB_STATE=permanece"\recho estado:%PACK_TAB_STATE%\r' : 'PACK_TAB_STATE=permanece; echo "estado:$PACK_TAB_STATE"\r')
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('estado:permanece'))
  await chooseFromTabMenu(page,'Novo arquivo')
  await waitFor(page,()=>document.querySelector('.file-view .monaco-editor'))
  await t.waitFor(async()=>assert.ok((await readTabs(page)).tabs.some(tab=>tab.kind==='file')),{timeout:8000})
  const file=(await readTabs(page)).tabs.find(tab=>tab.kind==='file')
  assert.ok(file)
  const fileTitle=(await paneSelections(page))[0]
  await splitByDrag(page)
  await waitPaneSelections(page,terminalTitle,fileTitle)
  const draft='Edição local ainda pendente'
  await waitFor(page,()=>document.querySelector('.file-view .view-lines'))
  await clickCenter(page,'.file-view .view-lines')
  await page.type(draft)
  await waitFor(page,()=>document.querySelector('.file-status [role=status]')?.textContent==='Não salvo')
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('estado:permanece'))
  await page.eval(()=>{window.packTerminal=document.querySelector('.xterm')})
  await dragTabToPane(page,terminalTitle,1,.55)
  await waitPaneSelections(page,'Sessão 1',terminalTitle)
  assert.equal(await page.eval(()=>document.querySelector('.workspace-pane-content[data-pane=secondary] .xterm')===window.packTerminal),true)
  assert.equal((await packCommand(page,'terminal.list',page.scope)).terminals.find(item=>item.id===terminal.id)?.pid,terminal.pid)
  await shell(windows ? 'echo depois:%PACK_TAB_STATE%\r' : 'echo "depois:$PACK_TAB_STATE"\r')
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('depois:permanece'))

  await clickTabLabel(page,fileTitle)
  await waitFor(page,()=>document.querySelector('.file-view .view-lines')?.textContent.replace(/\s/g,' ').includes('Edição local ainda pendente'))
  await page.eval(()=>{window.packFile=document.querySelector('.file-view')})
  await dragTabToPane(page,fileTitle,0,.5)
  await waitPaneSelections(page,fileTitle,terminalTitle)
  assert.equal(await page.eval(()=>document.querySelector('.workspace-pane-content[data-pane=primary] .file-view')===window.packFile),true)
  assert.equal(await page.eval(()=>document.querySelector('.file-status [role=status]').textContent),'Não salvo')
  assert.equal((await packCommand(page,'files.read',file.target,{path:file.path})).content,'')
  assert.equal((await packCommand(page,'draft.read',file.target,{path:file.path})).content,draft)

  await clickTabLabel(page,'Sessão 1')
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await clickCenter(page,'.composer-field textarea')
  await page.type('Mensagem em preparação')
  await page.eval(()=>{window.packComposer=document.querySelector('.composer-field textarea')})
  await dragTabToPane(page,'Sessão 1',1,.5)
  await waitPaneSelections(page,fileTitle,'Sessão 1')
  assert.equal(await page.eval(()=>document.querySelector('.workspace-pane-content[data-pane=secondary] textarea')===window.packComposer),true)
  assert.equal(await page.eval(()=>window.packComposer.value),'Mensagem em preparação')
  assert.equal((await packCommand(page,'terminal.list',page.scope)).terminals.find(item=>item.id===terminal.id)?.pid,terminal.pid)
})

const paneBody=(id)=>`.workspace-pane-content[data-pane="${id}"]`
const paneComposer=(id)=>paneBody(id)+' .composer-field textarea'

async function typeInPane(page,selector,text){
  await waitFor(page,selector=>document.querySelector(selector),selector)
  await clickCenter(page,selector)
  await page.type(text)
}

test('PACK-083 Navegação preserva texto por sessão',async t=>{
  const page=await activityWithSessions(t,3)
  await resizeView(page,1440,900)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 2','Sessão 3')
  await typeInPane(page,paneComposer('secondary'),'Rascunho da coluna direita')
  await typeInPane(page,paneComposer('primary'),'Rascunho da sessão 2')
  await page.chord('Ctrl+Tab')
  await waitPaneSelections(page,'Sessão 1','Sessão 3')
  assert.deepEqual(await page.eval((left,right)=>[document.querySelector(left).value,document.querySelector(right).value,document.activeElement.matches(left)],
    paneComposer('primary'),paneComposer('secondary')),['','Rascunho da coluna direita',true])
  await page.chord('Ctrl+Shift+Tab')
  await waitPaneSelections(page,'Sessão 2','Sessão 3')
  assert.deepEqual(await page.eval((left,right)=>[document.querySelector(left).value,document.querySelector(right).value],
    paneComposer('primary'),paneComposer('secondary')),['Rascunho da sessão 2','Rascunho da coluna direita'])
})

test('PACK-099 Salvar fechar e enviar atingem só o destino',async t=>{
  const page=await activityWithSessions(t,2)
  await resizeView(page,1440,900)
  const {tabs:[leftSession,rightSession]}=await readTabs(page)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 1','Sessão 2')
  for(const group of ['primary','secondary']){
    await chooseFromTabMenu(page,'Novo arquivo',`.workspace-tabs[data-pane="${group}"]`)
    await waitFor(page,selector=>document.querySelector(selector),paneBody(group)+' .file-view .monaco-editor')
  }
  const [leftTitle,rightTitle]=await paneSelections(page)
  await t.waitFor(async()=>assert.equal((await readTabs(page)).tabs.filter(tab=>tab.kind==='file').length,2),{timeout:8000})
  const {tabs}=await readTabs(page)
  const [leftFile,rightFile]=tabs.filter(tab=>tab.kind==='file')
  await typeInPane(page,paneBody('primary')+' .view-lines','Documento da esquerda')
  await typeInPane(page,paneBody('secondary')+' .view-lines','Documento da direita')
  await waitFor(page,()=>[...document.querySelectorAll('.file-status [role=status]')].filter(status=>status.textContent==='Não salvo').length===2)

  // A aba selecionada continua sendo o destino de Ctrl+S com o foco na sua barra.
  await clickTabLabel(page,rightTitle)
  await page.chord('Mod+S')
  const contents=async()=>{
    const files=await Promise.all([leftFile,rightFile].map(file=>packCommand(page,'files.read',file.target,{path:file.path})))
    return files.map(file=>file.content)
  }
  await t.waitFor(async()=>assert.deepEqual(await contents(),['','Documento da direita']),{timeout:8000})
  await waitFor(page,selector=>document.querySelector(selector+' .file-status [role=status]')?.textContent==='',paneBody('secondary'))
  await page.chord('Mod+W')
  await waitPaneSelections(page,leftTitle,'Sessão 2')
  assert.equal(await page.eval(()=>!!document.querySelector('dialog[open]')),false)
  await t.waitFor(async()=>assert.deepEqual((await readTabs(page)).tabs.map(tabKey),[leftSession,leftFile,rightSession].map(tabKey)),{timeout:8000})
  assert.deepEqual(await contents(),['','Documento da direita'])

  await clickTabLabel(page,'Sessão 1')
  await waitPaneSelections(page,'Sessão 1','Sessão 2')
  await typeInPane(page,paneComposer('primary'),'Texto que fica à esquerda')
  await typeInPane(page,paneComposer('secondary'),'Mensagem enviada à direita')
  await page.key('Enter')
  await waitFor(page,selector=>document.querySelector(selector+' .user-bubble')?.textContent==='Mensagem enviada à direita',paneBody('secondary'))
  assert.equal(await page.eval(selector=>document.querySelector(selector).value,paneComposer('primary')),'Texto que fica à esquerda')
  await withStore(page,store=>t.waitFor(()=>{
    const messages=store.events(0).filter(event=>event.kind==='chat.message' && event.payload.role==='user')
    assert.deepEqual(messages.map(event=>[event.target.sessionId,event.payload.text]),[[rightSession.target.sessionId,'Mensagem enviada à direita']])
  },{timeout:8000}))
  assert.equal((await packCommand(page,'draft.read',leftFile.target,{path:leftFile.path})).content,'Documento da esquerda')
})

const sessionTitle=number=>'Sessão '+number

async function keyboardPanes(t,left,right,{navigatorPlatform=process.platform==='darwin'?'Linux x86_64':undefined,title=sessionTitle}={}){
  const page=await desktop(t,'scripted',{navigatorPlatform})
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  const {tabs:[first],revision}=await readTabs(page)
  const sessions=[first]
  for(let number=2;number<=left.length+right.length;number++){
    const {target}=await packCommand(page,'session.create',page.scope)
    sessions.push({kind:'session',target})
  }
  for(const [index,tab] of sessions.entries()){
    const number=index+1
    if(title(number)!==sessionTitle(number))await packCommand(page,'session.rename',tab.target,{title:title(number)})
  }
  const groups=[left,right].map((numbers,index)=>{
    const keys=numbers.map(number=>tabKey(sessions[number-1]))
    return {id:index===0?'primary':'secondary',keys,selected:keys[0]}
  })
  const layout={groups,focus:'primary',ratio:.5}
  await packCommand(page,'tabs.save',page.scope,{tabs:sessions,revision,selected:groups[0].selected,layout})
  await page.reload()
  await waitPaneSelections(page,title(left[0]),title(right[0]))
  return {page,sessions}
}

test('Tab e Shift Tab mantêm o foco sem impedir sugestões e indentação',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await clickCenter(page,'.composer-field textarea')
  for(const combo of ['Tab','Shift+Tab']){
    await page.chord(combo)
    assert.ok(await page.eval(()=>document.activeElement.matches('.composer-field textarea')))
  }
  await page.type('/cat')
  await waitFor(page,()=>document.querySelector('.composer-menu [role=option] strong')?.textContent==='/catalogo-claude')
  await page.chord('ArrowUp')
  await page.chord('ArrowDown')
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'/cat')
  await page.chord('Tab')
  await waitFor(page,()=>document.querySelector('.composer-field textarea').value==='/catalogo-claude ')
  await newTab(page,'Novo arquivo')
  await waitFor(page,()=>document.querySelector('.code-editor .monaco-editor [role=textbox]'))
  await page.eval(()=>document.querySelector('.code-editor .monaco-editor [role=textbox]').focus())
  await page.chord('Tab')
  await page.type('abc')
  await waitFor(page,()=>/^\s+abc/.test(document.querySelector('.code-editor .view-line')?.textContent))
})

test('PACK-093 Ctrl Tab e inverso circulam no grupo em foco',async t=>{
  const {page}=await keyboardPanes(t,[2,1,3],[5,4])
  await clickCenter(page,paneComposer('secondary'))
  await page.chord('Ctrl+Shift+Tab')
  await waitPaneSelections(page,'Sessão 2','Sessão 4')
  await page.chord('Ctrl+Tab')
  await waitPaneSelections(page,'Sessão 2','Sessão 5')
  await clickCenter(page,paneComposer('primary'))
  for(const name of ['Sessão 1','Sessão 3','Sessão 2']){
    await page.chord('Ctrl+Tab')
    await waitPaneSelections(page,name,'Sessão 5')
  }
  await page.chord('Ctrl+Shift+Tab')
  await waitPaneSelections(page,'Sessão 3','Sessão 5')
  await page.eval(()=>document.querySelector('.workspace-tabs[data-pane=primary] [aria-selected=true]').focus())
  await page.chord('ArrowRight')
  await waitPaneSelections(page,'Sessão 2','Sessão 5')
  assert.deepEqual(await page.eval(()=>[document.activeElement.getAttribute('role'),
    document.activeElement.matches(':focus-visible'),getComputedStyle(document.activeElement).outlineStyle]),['tab',true,'solid'])
})

test('PACK-094 Atalhos de vizinhança por plataforma',async t=>{
  await t.test('Navegação e fechamento de aba no editor e no terminal',async t=>{
    const {page}=await keyboardPanes(t,[1,2],[3])
    await resizeView(page,1440,900)
    await chooseFromTabMenu(page,'Novo arquivo','.workspace-tabs[data-pane="primary"]')
    const editor=paneBody('primary')+' .view-lines'
    await typeInPane(page,editor,'Edição durante a navegação')
    await waitFor(page,selector=>document.querySelector(selector+' .file-status [role=status]')?.textContent==='Não salvo',paneBody('primary'))
    const [fileTitle]=await paneSelections(page)
    await page.chord('Ctrl+PageDown')
    await waitPaneSelections(page,'Sessão 1','Sessão 3')
    await page.chord('Ctrl+PageUp')
    await waitPaneSelections(page,fileTitle,'Sessão 3')
    await waitFor(page,selector=>document.querySelector(selector)?.textContent.replace(/\s/g,' ').includes('Edição durante a navegação'),editor)
    await chooseFromTabMenu(page,'Novo terminal','.workspace-tabs[data-pane="secondary"]')
    await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('MIRAI>'))
    const [,terminalTitle]=await paneSelections(page)
    await clickCenter(page,'.terminal-host .xterm')
    await waitFor(page,()=>document.activeElement.closest('.xterm'))
    await page.chord('Ctrl+PageDown')
    assert.deepEqual(await paneSelections(page),[fileTitle,terminalTitle])
    for(const chord of ['Ctrl+Tab','Ctrl+Shift+Tab']){
      await page.eval(()=>document.querySelector('.xterm-helper-textarea').focus())
      await page.chord(chord)
      await waitPaneSelections(page,fileTitle,'Sessão 3')
      await page.chord(chord)
      await waitPaneSelections(page,fileTitle,terminalTitle)
      await waitFor(page,()=>document.querySelector('.xterm-helper-textarea'))
    }
    const {terminals:[terminal]}=await packCommand(page,'terminal.list',page.scope)
    await page.eval(()=>document.querySelector('.xterm-helper-textarea').focus())
    await page.chord('Mod+W')
    await waitPaneSelections(page,fileTitle,'Sessão 3')
    await t.waitFor(async()=>assert.ok(!(await readTabs(page)).tabs.some(tab=>tab.kind==='terminal')))
    assert.equal((await packCommand(page,'terminal.list',page.scope)).terminals.find(item=>item.id===terminal.id)?.pid,terminal.pid)
  })
  await t.test('Command Option com setas e Command com números no perfil Mac',async t=>{
    const {page}=await keyboardPanes(t,[1,2,3],[4],{navigatorPlatform:'MacIntel'})
    assert.equal(await page.eval(()=>navigator.platform),'MacIntel')
    await clickCenter(page,paneComposer('primary'))
    await page.chord('Ctrl+PageDown')
    assert.deepEqual(await paneSelections(page),['Sessão 1','Sessão 4'])
    await page.chord('Cmd+Alt+ArrowLeft')
    await waitPaneSelections(page,'Sessão 3','Sessão 4')
    await page.chord('Cmd+Alt+ArrowRight')
    await waitPaneSelections(page,'Sessão 1','Sessão 4')
    await page.chord('Cmd+2')
    await waitPaneSelections(page,'Sessão 2','Sessão 4')
    await page.chord('Cmd+9')
    await waitPaneSelections(page,'Sessão 3','Sessão 4')
  })
})

test('PACK-095 Posições um a oito respeitam o grupo em foco',async t=>{
  const order=[8,7,6,5,4,3,2,1]
  const {page}=await keyboardPanes(t,order,[9])
  await clickCenter(page,paneComposer('primary'))
  await page.chord('Ctrl+Tab')
  await waitPaneSelections(page,'Sessão 7','Sessão 9')
  for(const [index,number] of order.entries()){
    await page.chord('Ctrl+'+(index+1))
    await waitPaneSelections(page,sessionTitle(number),'Sessão 9')
  }
  await clickCenter(page,paneComposer('secondary'))
  await page.chord('Ctrl+8')
  assert.deepEqual(await paneSelections(page),['Sessão 1','Sessão 9'])
  await t.test('Cmd+1 a Cmd+8 nas duas colunas, posição ausente e terminal com foco',async t=>{
    const right=[16,15,14,13,12,11,10,9]
    const {page}=await keyboardPanes(t,order,right,{navigatorPlatform:'MacIntel'})
    assert.equal(await page.eval(()=>navigator.platform),'MacIntel')
    let selected=['Sessão 8','Sessão 16']
    for(const [index,numbers] of [order,right].entries()){
      await clickCenter(page,paneComposer(index===0?'primary':'secondary'))
      await page.chord('Ctrl+Tab')
      selected[index]=sessionTitle(numbers[1])
      await waitPaneSelections(page,...selected)
      for(const [position,number] of numbers.entries()){
        await page.chord('Cmd+'+(position+1))
        selected[index]=sessionTitle(number)
        await waitPaneSelections(page,...selected)
      }
    }
    await clickCenter(page,'.workspace-tabs[data-pane="secondary"] [data-selected=true] .tab-close')
    await waitPaneSelections(page,'Sessão 1','Sessão 10')
    await clickCenter(page,paneComposer('secondary'))
    await page.chord('Cmd+8')
    assert.deepEqual(await paneSelections(page),['Sessão 1','Sessão 10'])
    await chooseFromTabMenu(page,'Novo terminal','.workspace-tabs[data-pane="secondary"]')
    await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('MIRAI>') && document.activeElement.closest('.xterm'))
    const terminal=await paneSelections(page)
    await page.chord('Cmd+1')
    assert.deepEqual(await paneSelections(page),terminal)
  })
})

test('PACK-096 Nove seleciona a última aba',async t=>{
  const {page}=await keyboardPanes(t,[1,2,3,4,5,6,7,8,9,10],[11])
  await clickCenter(page,paneComposer('primary'))
  await page.chord('Ctrl+9')
  await waitPaneSelections(page,'Sessão 10','Sessão 11')
  await clickCenter(page,paneComposer('secondary'))
  await page.chord('Ctrl+9')
  assert.deepEqual(await paneSelections(page),['Sessão 10','Sessão 11'])
  await t.test('Cmd+9 seleciona a última aba das duas colunas com mais de nove posições',async t=>{
    const {page}=await keyboardPanes(t,[1,2,3,4,5,6,7,8,9,10],[11,12,13,14,15,16,17,18,19,20],{navigatorPlatform:'MacIntel'})
    assert.equal(await page.eval(()=>navigator.platform),'MacIntel')
    await clickCenter(page,paneComposer('primary'))
    await page.chord('Cmd+9')
    await waitPaneSelections(page,'Sessão 10','Sessão 11')
    await clickCenter(page,paneComposer('secondary'))
    await page.chord('Cmd+9')
    await waitPaneSelections(page,'Sessão 10','Sessão 20')
  })
})

test('PACK-097 Barra revela a aba sem deslocar o chat',async t=>{
  const title=number=>`Sessão ${number} · Notas detalhadas da revisão do projeto`
  const {page,sessions:[session]}=await keyboardPanes(t,[1,2,3,4,5,6,7,8,9,10],[11],{title})
  await resizeView(page,944,480)
  await withStore(page,store=>{
    for(let index=1;index<=56;index++)store.append({target:session.target,operationId:crypto.randomUUID()},'chat.item',{
      kind:'text',itemId:crypto.randomUUID(),provider:'claude',text:`Nota ${index} da revisão. Compare as fontes e registre a decisão.`,streaming:false,at:Date.now(),
    })
  })
  const history=paneBody('primary')+' .history-scroll'
  await waitFor(page,selector=>document.querySelector(selector)?.scrollTop>900,history)
  await clickCenter(page,paneComposer('primary'))
  const point=await page.eval(selector=>{
    const bounds=document.querySelector(selector).getBoundingClientRect()
    return [bounds.left+bounds.width/2,bounds.top+bounds.height/2]
  },history)
  await page.wheel(...point,0,-550)
  await waitFor(page,selector=>{
    const area=document.querySelector(selector)
    return area.scrollTop>20 && area.scrollHeight-area.clientHeight-area.scrollTop>250
  },history)
  const before=await page.eval(selector=>document.querySelector(selector).scrollTop,history)
  const lastVisible=()=>page.eval(title=>{
    const strip=document.querySelector('.workspace-tabs[data-pane="primary"] .tab-strip')
    const tab=[...strip.querySelectorAll('[role=tab]')].find(el=>el.textContent===title)
    const a=tab.getBoundingClientRect(),b=strip.getBoundingClientRect()
    return a.left>=b.left-1&&a.right<=b.right+1
  },title(10))
  assert.equal(await lastVisible(),false)
  await page.chord('Ctrl+9')
  await waitPaneSelections(page,title(10),title(11))
  await t.waitFor(async()=>assert.equal(await lastVisible(),true),{timeout:8000})
  await page.chord('Ctrl+1')
  await waitPaneSelections(page,title(1),title(11))
  await waitFor(page,(selector,before)=>Math.abs(document.querySelector(selector).scrollTop-before)<=2,history,before)
})

test('Lista de abas fecha em segundo plano e protege edições no painel de origem',async t=>{
  const {page}=await keyboardPanes(t,[1,2,3,4,5,6,7,8,9,10],[11])
  await resizeView(page,1200,760)
  const pane='.workspace-tabs[data-pane="primary"]'
  const trigger=pane+' .tab-viewport .menu-trigger'
  const menu=pane+' .hidden-tabs:popover-open'
  await waitFor(page,s=>document.querySelector(s),trigger)
  assert.equal(await page.eval(()=>!!document.querySelector('[data-pane="secondary"] .tab-viewport .menu-trigger')),false)
  await clickCenter(page,trigger)
  const first=menu+' .tab-menu-row > button:last-child'
  await waitFor(page,s=>document.querySelector(s),first)
  const label=await page.eval(s=>document.querySelector(s).getAttribute('aria-label'),first)
  await clickCenter(page,first)
  await waitFor(page,(s,label)=>document.querySelector(s)&&document.querySelector(s).getAttribute('aria-label')!==label,first,label)
  await waitPaneSelections(page,'Sessão 1','Sessão 11')
  await page.key('Escape')
  await newTab(page,'Novo arquivo')
  await waitFor(page,()=>document.querySelector('.file-view .view-lines'))
  await clickCenter(page,'.file-view .view-lines')
  await page.type('Edição pendente')
  await waitFor(page,s=>document.querySelector(s+' .workspace-tab[data-dirty]'),pane)
  await page.chord('Ctrl+1')
  await waitPaneSelections(page,'Sessão 1','Sessão 11')
  await clickCenter(page,trigger)
  const dirty=menu+' button[aria-label^="Fechar aba não salva "]'
  await waitFor(page,s=>document.querySelector(s),dirty)
  await page.eval(s=>document.querySelector(s).scrollIntoView({block:'nearest'}),dirty)
  await captureReview(page,'lista-de-abas.png',[1200,760])
  await clickCenter(page,dirty)
  await waitFor(page,()=>document.querySelector('dialog[open] .dialog-actions .danger'))
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('dialog[open]'))
  assert.ok(await page.eval(s=>!!document.querySelector(s+' .workspace-tab[data-dirty]'),pane))
  await waitPaneSelections(page,'Sessão 1','Sessão 11')
})

test('PACK Navegação remapeada respeita a captura e a composição',async t=>{
  const {page}=await keyboardPanes(t,[1,2],[3])
  await openShortcutSettings(page)
  await openRecorder(page,'app.tabPrevious')
  await page.chord('Ctrl+Tab')
  assert.equal(await page.eval(()=>document.querySelector('[data-key-capture]').value),'Ctrl+Tab')
  assert.match(await page.eval(()=>document.querySelector('[data-shortcut-editor] [role=alert]').textContent),/Próxima aba/)
  assert.equal(await page.eval(()=>document.querySelector('[data-apply-key]').disabled),true)
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('dialog'))
  await openRecorder(page,'app.tabNext')
  await page.chord('Ctrl+Alt+F11')
  await clickCenter(page,'[data-apply-key]')
  await waitFor(page,()=>!document.querySelector('dialog'))
  await page.restart()
  await waitPaneSelections(page,'Sessão 1','Sessão 3')
  await clickCenter(page,paneComposer('primary'))
  await page.chord('Ctrl+Tab')
  assert.deepEqual(await paneSelections(page),['Sessão 1','Sessão 3'])
  assert.deepEqual(await page.eval(()=>{
    const event=new KeyboardEvent('keydown',{key:'F11',code:'F11',ctrlKey:true,altKey:true,isComposing:true,bubbles:true,cancelable:true})
    return [event.isComposing,document.activeElement.dispatchEvent(event)]
  }),[true,true])
  assert.deepEqual(await paneSelections(page),['Sessão 1','Sessão 3'])
  await page.chord('Ctrl+Alt+F11')
  await waitPaneSelections(page,'Sessão 2','Sessão 3')
})

const draftsTree='[role="tree"][aria-label="Rascunhos da atividade"]'
const showDrafts=async (page,tree=draftsTree)=>{
  if(await page.eval(()=>!!document.querySelector('[data-explorer-toggle][aria-expanded=false]')))await clickCenter(page,'[data-explorer-toggle]')
  await waitFor(page,selector=>document.querySelector(selector)?.getBoundingClientRect().width>0,tree)
}
async function clickDraftEntry(page,name,tree=draftsTree) {
  await waitFor(page,(selector,name)=>[...document.querySelectorAll(selector+' .tree-name')].some(node=>node.textContent===name),tree,name)
  const point=await page.eval((selector,name)=>{
    const row=[...document.querySelectorAll(selector+' .tree-name')].find(node=>node.textContent===name).closest('[role=treeitem]')
    const box=row.getBoundingClientRect()
    return [box.left+box.width/2,box.top+box.height/2]
  },tree,name)
  await page.clickAt(...point)
}
async function waitDraftEntries(page,present,absent=[]) {
  await waitFor(page,(selector,present,absent)=>{
    const names=[...document.querySelectorAll(selector+' .tree-name')].map(node=>node.textContent)
    return present.every(name=>names.includes(name)) && absent.every(name=>!names.includes(name))
  },draftsTree,present,absent)
}

test('PACK-043 Árvore acompanha criação renomeação e remoção',async t=>{
  const page=await activityWithSessions(t,1)
  await resizeView(page,1280,840)
  const {path:root}=await packCommand(page,'files.list',page.scope)
  const nested=join(root,'pasta','interna')
  await mkdir(nested,{recursive:true})
  await writeFile(join(nested,'estavel.txt'),'selecionado')
  await showDrafts(page)
  await clickDraftEntry(page,'pasta')
  await clickDraftEntry(page,'interna')
  await clickDraftEntry(page,'estavel.txt')
  const rootFile=join(root,'raiz.txt'), innerFile=join(nested,'dentro.txt')
  await Promise.all([writeFile(rootFile,'início'),writeFile(innerFile,'início')])
  await waitDraftEntries(page,['raiz.txt','dentro.txt','estavel.txt'])
  const rootRenamed=join(root,'raiz-renomeada.txt'), innerRenamed=join(nested,'dentro-renomeado.txt')
  await Promise.all([rename(rootFile,rootRenamed),rename(innerFile,innerRenamed)])
  await waitDraftEntries(page,['raiz-renomeada.txt','dentro-renomeado.txt'],['raiz.txt','dentro.txt'])
  await Promise.all([removeFile(rootRenamed),removeFile(innerRenamed)])
  await waitDraftEntries(page,['estavel.txt'],['raiz-renomeada.txt','dentro-renomeado.txt'])
  assert.deepEqual(await page.eval(selector=>[...document.querySelectorAll(selector+' [aria-expanded=true] .tree-name')]
    .map(node=>node.textContent),draftsTree),['pasta','interna'])
  assert.equal(await page.eval(selector=>document.querySelector(selector+' [aria-selected=true] .tree-name')?.textContent,draftsTree),'estavel.txt')
})

test('PACK árvore oculta libera observação e recupera a pasta expandida ao voltar',async t=>{
  const page=await activityWithSessions(t,1)
  await resizeView(page,1280,840)
  const {path:root}=await packCommand(page,'files.list',page.scope)
  await mkdir(join(root,'pasta'))
  await writeFile(join(root,'pasta','antes.txt'),'estado anterior')
  await page.fileRequests('start')
  await showDrafts(page)
  await clickDraftEntry(page,'pasta')
  await waitDraftEntries(page,['antes.txt'])
  await t.waitFor(async()=>assert.ok((await page.fileRequests()).some(r=>r.action==='files.watch' && r.payload.dirs.includes('pasta'))),{timeout:8000})
  await clickCenter(page,'button[data-explorer-toggle][aria-expanded=true]')
  await waitFor(page,()=>document.querySelector('#workspace-explorer').hidden)
  await t.waitFor(async()=>assert.deepEqual((await page.fileRequests()).filter(r=>r.action==='files.watch').at(-1)?.payload.dirs,[]),{timeout:8000})
  const before=await page.fileRequests()
  await rename(join(root,'pasta','antes.txt'),join(root,'pasta','depois.txt'))
  await new Promise(resolve=>setTimeout(resolve,1200))
  assert.deepEqual(await page.fileRequests(),before)
  await showDrafts(page)
  await waitDraftEntries(page,['depois.txt'],['antes.txt'])
  assert.deepEqual(await page.eval(selector=>[...document.querySelectorAll(selector+' [aria-expanded=true] .tree-name')]
    .map(node=>node.textContent),draftsTree),['pasta'])
})

async function replaceDraft(path,contents) {
  const temp=path+'.gravacao'
  await writeFile(temp,contents)
  await rename(temp,path)
  return performance.now()
}

async function draftTestPage(t,files) {
  const page=await activityWithSessions(t,1)
  await resizeView(page,1280,840)
  const {path:root}=await packCommand(page,'files.list',page.scope)
  await Promise.all(Object.entries(files).map(([path,text])=>writeFile(join(root,path),text)))
  await showDrafts(page)
  return {page,root}
}

const fileText='.file-view .view-lines'
async function waitFileText(page,text,where='') {
  await waitFor(page,(selector,text)=>document.querySelector(selector)?.textContent.replace(/\s/g,' ').includes(text),
    where ? where+' '+fileText : fileText,text)
}

test('Abas de arquivo recuperam a rolagem no Markdown renderizado, raw e código',async t=>{
  const lines=Array.from({length:200},(_,i)=>'Linha '+i+' do documento')
  const {page}=await draftTestPage(t,{'longo.md':lines.join('\n\n'),'dados.ts':lines.map(line=>'// '+line).join('\n')})
  const markdown='.md-scroll'
  const editor='.file-view .monaco-scrollable-element.editor-scrollable'
  function offset(selector){
    const el=document.querySelector(selector)
    if(!el)return undefined
    if(!el.classList.contains('editor-scrollable'))return el.scrollTop
    return parseFloat(el.querySelector('.scrollbar.vertical .slider')?.style.top ?? '')
  }
  async function setScroll(selector,top){
    if(selector===editor){
      await waitFor(page,selector=>document.querySelector(selector+' .scrollbar.vertical .slider'),selector)
      const [x,y]=await page.eval(selector=>{
        const rect=document.querySelector(selector).getBoundingClientRect()
        return [rect.left+100,rect.top+100]
      },selector)
      await page.wheel(x,y,0,top)
      await page.evaluate(`new Promise(resolve=>setTimeout(resolve,150))`)
    }else{
      await waitFor(page,selector=>document.querySelector(selector)?.scrollHeight>1200,selector)
      await page.eval((selector,top)=>document.querySelector(selector).scrollTop=top,selector,top)
    }
    const saved=await page.eval(offset,selector)
    assert.ok(saved>0,`Rolagem em ${selector}: ${saved}`)
    return saved
  }
  async function restore(name,selector,saved){
    await clickTabLabel(page,'Sessão 1')
    await clickTabLabel(page,name)
    await t.waitFor(async()=>assert.equal(await page.eval(offset,selector),saved))
  }
  await clickDraftEntry(page,'longo.md')
  const richOffset=await setScroll(markdown,860)
  await restore('longo.md',markdown,richOffset)
  await clickCenter(page,'.file-views button[aria-pressed=false]')
  await waitFor(page,selector=>document.querySelector(selector),editor)
  const rawOffset=await setScroll(editor,570)
  await restore('longo.md',editor,rawOffset)
  await clickCenter(page,'.file-views button[aria-pressed=false]')
  await waitFor(page,(selector,offset)=>document.querySelector(selector)?.scrollTop===offset,markdown,richOffset)
  await clickDraftEntry(page,'dados.ts')
  const codeOffset=await setScroll(editor,920)
  await restore('dados.ts',editor,codeOffset)
  await page.chord('Mod+W')
  await waitFor(page,()=>![...document.querySelectorAll('.workspace-tab [role=tab]')].some(tab=>tab.textContent==='dados.ts'))
  await page.chord('Mod+Shift+T')
  await waitPaneSelections(page,'dados.ts')
  await t.waitFor(async()=>assert.equal(await page.eval(offset,editor),0))
})

test('Imagem, consulta e prévia HTML recuperam a posição da aba aberta',async t=>{
  const {page}=await draftTestPage(t,{
    'imagem.svg':'<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="2200"><rect width="2000" height="2200" fill="#468"/></svg>',
    'tabela.csv':'id,nome\n'+Array.from({length:300},(_,i)=>i+',linha '+i).join('\n'),
    'pagina.html':`<body style="height:3000px"><p>Conteúdo longo</p>
      <script>addEventListener('message', event => {
        if (event.source === parent && event.data?.testScroll) scrollTo(0,event.data.testScroll)
      })</script></body>`,
  })
  async function switchBack(name) {
    await clickTabLabel(page,'Sessão 1')
    await clickTabLabel(page,name)
  }
  await clickDraftEntry(page,'imagem.svg')
  await waitFor(page,()=>document.querySelector('.image-frame img')?.naturalHeight===2200)
  await clickCenter(page,'.image-frame')
  await waitFor(page,()=>document.querySelector('.image-view[data-actual]')?.scrollHeight>1800)
  await page.eval(()=>document.querySelector('.image-view').scrollTo(130,400))
  await waitFor(page,()=>document.querySelector('.image-view')?.scrollTop===400)
  await switchBack('imagem.svg')
  await waitFor(page,()=>document.querySelector('.image-view[data-actual]')?.scrollTop===400 &&
    document.querySelector('.image-view').scrollLeft===130)
  await clickDraftEntry(page,'tabela.csv')
  await waitFor(page,()=>document.querySelector('.data-grid')?.scrollHeight>1800)
  await clickCenter(page,'.data-bar .segmented button:last-child')
  await waitFor(page,()=>document.querySelector('.data-schema'))
  await clickCenter(page,'.data-bar .segmented button:first-of-type')
  await waitFor(page,()=>document.querySelector('.data-grid')?.scrollHeight>1800)
  await page.eval(()=>document.querySelector('.data-grid').scrollTop=600)
  await switchBack('tabela.csv')
  await waitFor(page,()=>document.querySelector('.data-grid')?.scrollTop===600)
  await page.eval(()=>{
    addEventListener('message',event=>{
      if(event.source===document.querySelector('.html-preview')?.contentWindow && event.data?.position)
        window.htmlPreviewScroll=event.data.position[1]
    })
  })
  await clickDraftEntry(page,'pagina.html')
  await clickCenter(page,'.file-views button[aria-pressed=false]')
  await waitFor(page,()=>window.htmlPreviewScroll===0)
  await page.eval(()=>document.querySelector('.file-view .html-preview').contentWindow.postMessage({testScroll:600},'*'))
  await waitFor(page,()=>window.htmlPreviewScroll===600)
  await page.eval(()=>{window.htmlPreviewScroll=undefined})
  await page.chord('Ctrl+Tab')
  await waitPaneSelections(page,'Sessão 1')
  await page.chord('Ctrl+Shift+Tab')
  await waitPaneSelections(page,'pagina.html')
  await waitFor(page,()=>window.htmlPreviewScroll===600)
})

test('Preview de Markdown permite editar Mermaid e mostra o código de diagramas inválidos',async t=>{
  const name='fluxo.md'
  const {page}=await draftTestPage(t,{[name]:'```mermaid\ngraph TD; A-->B\n```\n\nFim'})
  await clickDraftEntry(page,name)
  await waitFor(page,()=>document.querySelector('.md-document .mermaid-diagram svg'))
  const diagramId=()=>page.eval(()=>document.querySelector('.md-document .mermaid-diagram svg').id)
  const original=await diagramId()
  await clickCenter(page,'.md-document .mermaid-diagram')
  await waitFor(page,()=>document.querySelector('.md-document pre')?.offsetHeight>0)
  await clickCenter(page,'.md-document p')
  await waitFor(page,()=>document.querySelector('.md-document .mermaid-diagram svg'))
  assert.equal(await diagramId(),original)
  await clickCenter(page,'.md-document .mermaid-diagram')
  await waitFor(page,()=>document.querySelector('.md-document pre')?.offsetHeight>0)
  await page.chord('End')
  await page.type('C')
  await clickCenter(page,'.md-document p')
  await waitFor(page,()=>document.querySelector('.md-document .mermaid-diagram svg')?.textContent.includes('BC'))
  await clickCenter(page,'.md-document .mermaid-block button')
  await waitFor(page,()=>document.querySelector('.md-document pre')?.offsetHeight>0)
  await page.chord('Home')
  await page.type('!!!')
  await clickCenter(page,'.md-document p')
  await waitFor(page,()=>document.querySelector('.md-document [role=alert]'))
  assert.equal(await page.eval(()=>document.querySelector('.md-document pre').innerText),'!!!graph TD; A-->BC')
})

test('PACK-044 Substituição externa atualiza aba sem trocar modo',async t=>{
  const name='guia.md'
  const {page,root}=await draftTestPage(t,{[name]:'# Guia original\n\nPrimeiro parágrafo.'})
  await clickDraftEntry(page,name)
  await waitFor(page,()=>document.querySelector('.md-document h1')?.textContent==='Guia original')
  await clickCenter(page,'.md-document h1')
  const mode=await page.eval(()=>document.querySelector('.file-views [aria-pressed=true]').textContent)
  await replaceDraft(join(root,name),'# Guia revisado\n\nParágrafo atualizado.')
  await waitFor(page,()=>document.querySelector('.md-document h1')?.textContent==='Guia revisado' &&
    document.querySelector('.md-document p')?.textContent==='Parágrafo atualizado.')
  assert.equal(await page.eval(()=>document.querySelector('.file-views [aria-pressed=true]').textContent),mode)
  assert.equal(await page.eval(()=>document.activeElement===document.querySelector('.md-document')),true)
  assert.equal(await page.eval(()=>document.querySelector('.file-status [role=status]').textContent),'')
  assert.deepEqual(await paneSelections(page),[name])
})

test('PACK-051 Mudança notificada chega dentro de dois segundos',async t=>{
  const name='visivel.txt'
  const {page,root}=await draftTestPage(t,{[name]:'original\r\nrepetido\r\n'})
  await page.fileRequests('trace')
  await clickDraftEntry(page,name)
  await waitFileText(page,'original')
  const watches=entries=>entries.filter(r=>r.action==='files.watch' && r.target.workspaceId===page.scope.workspaceId)
  const baseline=await t.waitFor(async()=>{
    const requests=watches(await page.fileRequests())
    const entry=requests.findLast(r=>r.reply?.versions?.files.some(([path])=>path===name) &&
      r.reply.versions.directories.some(([path])=>path==='') && r.payload.reconcile===true)
    assert.ok(entry,'A observação de Rascunhos e do arquivo aberto já está instalada')
    return entry
  },{timeout:8000})
  const initial=baseline.reply.versions
  const [updated,created]=await Promise.all([
    replaceDraft(join(root,name),'alterado\nfim\n'),
    writeFile(join(root,'nova-entrada.txt'),'outra sessão').then(()=>performance.now()),
  ])
  await Promise.all([waitFileText(page,'alterado'),waitDraftEntries(page,['nova-entrada.txt'])])
  const elapsed=performance.now()-Math.min(updated,created)
  assert.ok(elapsed<=2_000,'Arquivo ativo e árvore atualizados após '+Math.round(elapsed)+' ms')
  assert.equal(await page.eval(()=>document.querySelector('.file-status [role=status]').textContent),'')
  const requests=(await page.fileRequests()).filter(r=>r.sent>baseline.received && r.target.workspaceId===page.scope.workspaceId)
  const notifications=watches(requests)
  assert.ok(notifications.length>0)
  for(const reply of notifications){
    assert.equal(reply.payload.reconcile,false,'reconciliação fora da janela de notificação')
    assert.equal(reply.payload.generation,baseline.reply.generation)
    if(reply.reply){
      assert.equal(reply.reply.generation,baseline.reply.generation)
      assert.equal(reply.reply.reset,undefined)
    }
  }
  const changedItems=[
    ['directories','','files.list',reply=>reply.entries.some(entry=>entry.name==='nova-entrada.txt')],
    ['files',name,'draft.read',reply=>reply.content==='alterado\nfim\n'],
  ]
  for(const [kind,path,action,reflectsWrite] of changedItems){
    const previous=new Map(initial[kind]).get(path)
    const read=requests.find(r=>r.action===action && (r.payload.path ?? '')===path && r.reply && reflectsWrite(r.reply))
    assert.ok(read?.sent,`Resposta da leitura de ${path} contém a mudança`)
    const notification=notifications.findLast(r=>r.received<read.sent && r.reply?.changed.includes('') &&
      r.reply.cursor>r.payload.cursor && r.reply.versions[kind].some(([notified,version])=>notified===path && version!==previous))
    assert.ok(notification?.received,`Resposta de cursor notificou ${kind} ${path}`)
  }
  const finalText=await page.eval(()=>[...document.querySelectorAll('.file-view .view-line')].map(line=>line.textContent.trim()))
  assert.deepEqual(finalText.filter(Boolean),['alterado','fim'])
  t.diagnostic('Arquivo e árvore atualizados em '+Math.round(elapsed)+' ms por notificação')
})

test('Encerrar o serviço finaliza os terminais de todas as atividades',async t=>{
  const page=await desktop(t)
  const other=(await packCommand(page,'workspace.create',projectEnvironment(page),{title:'Outra',selection:[]})).target
  const pids=[]
  for(const scope of [page.scope,other]){
    await packCommand(page,'terminal.create',scope)
    // ConPTY can assign the shell PID after terminal.create returns.
    await t.waitFor(async()=>{
      const {terminals:[{pid}]}=await packCommand(page,'terminal.list',scope)
      assert.ok(pid>0)
      process.kill(pid,0)
      pids.push(pid)
    })
  }
  await page.stopService()
  for(const pid of pids)assert.throws(()=>process.kill(pid,0),{code:'ESRCH'})
})

test('PACK-054 Dois arquivos visíveis atualizam sem troca de foco',async t=>{
  const left='esquerda.txt',right='direita.txt'
  const {page,root}=await draftTestPage(t,{[left]:'Esquerda antes',[right]:'Direita antes'})
  await resizeView(page,1680,900)
  await clickDraftEntry(page,left)
  await waitFileText(page,'Esquerda antes')
  await clickDraftEntry(page,right)
  await waitFileText(page,'Direita antes')
  await splitByDrag(page)
  await waitPaneSelections(page,left,right)
  await clickCenter(page,'button[data-explorer-toggle][aria-expanded=true]')
  await waitFor(page,()=>document.querySelector('#workspace-explorer').hidden)
  const primary=paneBody('primary'),secondary=paneBody('secondary')
  await waitFileText(page,'Esquerda antes',primary)
  await waitFileText(page,'Direita antes',secondary)
  await clickCenter(page,primary+' '+fileText)
  await waitFor(page,selector=>document.activeElement.closest(selector)===document.querySelector(selector) &&
    document.querySelector(selector).dataset.focused==='true',primary)
  await page.fileRequests('start')
  const written=await Promise.all([
    writeFile(join(root,left),'Esquerda revisada').then(()=>performance.now()),
    replaceDraft(join(root,right),'Direita revisada'),
  ])
  await Promise.all([waitFileText(page,'Esquerda revisada',primary),waitFileText(page,'Direita revisada',secondary)])
  const elapsed=performance.now()-Math.min(...written)
  assert.ok(elapsed<=2_000,'Os dois painéis mudaram após '+Math.round(elapsed)+' ms')
  assert.deepEqual(await paneSelections(page),[left,right])
  assert.equal(await page.eval(selector=>document.activeElement.closest(selector)?.dataset.focused,primary),'true')
  assert.ok((await page.fileRequests()).some(r=>r.action==='files.watch' && r.payload.dirs.length===0 &&
    r.payload.files.includes(left) && r.payload.files.includes(right)))

  await page.fileRequests('start')
  await replaceDraft(join(root,left),'Somente à esquerda')
  await waitFileText(page,'Somente à esquerda',primary)
  assert.deepEqual((await page.fileRequests()).filter(r=>r.action==='draft.read').map(r=>r.payload.path),[left])
  assert.equal(await page.eval(selector=>document.querySelector(selector).textContent.replace(/\s/g,' '),secondary+' '+fileText),'Direita revisada')
  t.diagnostic('Duas colunas com explorador fechado atualizadas em '+Math.round(elapsed)+' ms')
})

const archiveName='backlog-listagem-sessoes.zip'
// A ZIP containing a deflated README.txt.
const archiveBytes=Buffer.from('UEsDBBQAAAAIAAAAj12OshieIAAAACAAAAAKAAAAUkVBRE1FLnR4dHMsKizNLMtXSMlXSM0rTswEslIVghKLk0vzMvKL9bgAUEsBAhQDFAAAAAgAAACPXY6yGJ4gAAAAIAAAAAoAAAAAAAAAAAAAAIABAAAAAFJFQURNRS50eHRQSwUGAAAAAAEAAQA4AAAASAAAAAAA','base64')
const archiveSize=[1694,539]
const archiveSiblings={
  'catalogo.csv':'sessao,tema\nensaio,exportação\n',
  'notas.md':'# Notas da atividade\n',
  'roteiro.md':'# Roteiro de conferência\n',
  'sumario.txt':'Resumo das conversas exportadas.\n',
}

async function openPackZip(page,{folder='',tree=draftsTree,siblings={}}={}) {
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await resizeView(page,...archiveSize)
  const {path:root}=await packCommand(page,'files.list',page.scope)
  const directory=join(root,folder)
  if(folder)await mkdir(directory)
  await Promise.all(Object.entries({[archiveName]:archiveBytes,...siblings}).map(([name,content])=>writeFile(join(directory,name),content)))
  await showDrafts(page,tree)
  if(folder)await clickDraftEntry(page,folder,tree)
  await clickDraftEntry(page,archiveName,tree)
  return directory
}

test('PACK-047 ZIP sem prévia mostra aviso central no idioma',async t=>{
  const languages=[
    ['pt-BR',draftsTree,'Prévia indisponível para este formato de arquivo.','Revelar no gerenciador de arquivos'],
    ['en','[role="tree"][aria-label="Activity drafts"]','Preview unavailable for this file format.','Reveal in file manager'],
  ]
  for(const [locale,tree,notice,reveal] of languages) {
    const page=locale==='pt-BR' ? await activityWithSessions(t,2) : await desktop(t,'scripted',{locale})
    await openPackZip(page,{tree,siblings:locale==='pt-BR' ? archiveSiblings : {}})
    await waitFor(page,notice=>document.querySelector('.file-no-preview [role=status]')?.textContent===notice,notice)
    const result=await page.eval(()=>{
      const body=document.querySelector('.file-body'),frame=body.getBoundingClientRect()
      const label=body.querySelector('.file-no-preview [role=status]')
      const button=body.querySelector('.file-no-preview button')
      const textBox=label.getBoundingClientRect(),buttonBox=button.getBoundingClientRect()
      return {locale:document.documentElement.lang,notice:label.textContent,button:button.textContent,
        all:body.textContent,dx:Math.abs((textBox.left+textBox.right-frame.left-frame.right)/2),
        dy:Math.abs((textBox.top+buttonBox.bottom-frame.top-frame.bottom)/2)}
    })
    assert.equal(result.locale,locale)
    assert.equal(result.notice,notice)
    assert.equal(result.button,reveal)
    assert.doesNotMatch(result.all,/utf-8|encoded data/i)
    assert.ok(result.dx<=2 && result.dy<=2,JSON.stringify(result))
    if(locale==='pt-BR'){
      await page.eval(()=>document.querySelector('.sidebar-resizer').focus())
      await page.chord('Home')
      await page.eval(()=>document.activeElement.blur())
      await waitDraftEntries(page,Object.keys(archiveSiblings))
      assert.deepEqual(await page.eval(tree=>[...document.querySelectorAll(tree+' [role=treeitem]')].map(row=>
        [row.querySelector('.tree-name')?.textContent,row.getAttribute('aria-level'),row.getAttribute('aria-selected')]),tree),
      [[archiveName,'1','true'],...Object.keys(archiveSiblings).map(name=>[name,'1','false'])])
      await packCapture(page,'zip',archiveSize)
    }
  }
})

test('PACK-050 Revelar no aviso usa a pasta do arquivo',async t=>{
  const page=await desktop(t,'reveal-files')
  const directory=await openPackZip(page,{folder:'pacotes'})
  await waitFor(page,()=>document.querySelector('.file-no-preview button')?.textContent==='Revelar no gerenciador de arquivos')
  await page.fileRequests('start')
  await clickCenter(page,'.file-no-preview button')
  await t.waitFor(async()=>{
    const trace=await readFile(join(page.dir,'revealed-folders.jsonl'),'utf8')
    assert.deepEqual(trace.trim().split('\n').map(line=>JSON.parse(line)),[directory])
  },{timeout:8000})
  const reveal=(await page.fileRequests()).filter(request=>request.action==='files.reveal')
  assert.deepEqual(reveal.map(request=>[request.payload.path,request.target]),[['pacotes/'+archiveName,page.scope]])
})

const revealLabel='Revelar no gerenciador de arquivos'
const revealActivityTitle='Levantamento de issues PCA'
const revealFolderName='issues'
const revealFiles=['01-usuario.md','02-codigo.md','03-motivo.md','04-produto.md','05-operacao.md',
  '06-contas.md','07-data.md','08-estorno.md','09-loja.md']
const revealFileName=revealFiles[0]

async function prepareRevealDrafts(page,size,tree=draftsTree,visual=false) {
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await packCommand(page,'workspace.rename',page.scope,{title:revealActivityTitle})
  const {path:root}=await packCommand(page,'files.list',page.scope)
  const folder=join(root,revealFolderName)
  await mkdir(folder)
  for(const name of revealFiles)await writeFile(join(folder,name),`# ${name}\n\nExemplo sintético da atividade de teste.\n`)
  if(visual && process.env.MIRAI_PACK_NATIVE_FRAME==='1'){
    await page.resize(size)
    const content=JSON.parse(runLinuxWindow(process.env.MIRAI_PACK_LINUX_SCRIPT,'fit',String(await page.x11WindowId()),...size.map(String)))
    await waitFor(page,(width,height)=>innerWidth===width && innerHeight===height,...content)
  }
  else await resizeView(page,...size)
  await showDrafts(page,tree)
  await waitFor(page,title=>document.querySelector('.nav-activity-link[aria-current=page] .nav-activity-title')?.firstChild?.textContent===title,revealActivityTitle)
  if(visual)assert.equal(await page.eval(()=>devicePixelRatio),1)
  if(visual && size[0]>=700){
    // Set up the reported explorer view with no content tab selected.
    await page.eval(()=>document.querySelector('.tab-close').click())
    await waitFor(page,()=>!document.querySelector('.workspace-tab') && document.querySelector('.explorer-tabs')?.checkVisibility())
  }
  return folder
}

async function openRevealMenu(page,name,tree=draftsTree,label=revealLabel){
  await waitFor(page,(tree,name)=>[...document.querySelectorAll(tree+' .tree-name')].some(row=>row.textContent===name),tree,name)
  const [x,y]=await page.eval((tree,name)=>{
    const entry=[...document.querySelectorAll(tree+' .tree-name')].find(row=>row.textContent===name)
    const box=entry.getBoundingClientRect()
    return [box.left+Math.min(box.width/2,32),box.top+box.height/2]
  },tree,name)
  await page.clickAt(x,y,1,'right')
  await waitFor(page,(tree,name)=>[...document.querySelectorAll(tree+' [aria-selected=true] .tree-name')]
    .some(row=>row.textContent===name),tree,name)
  await waitFor(page,label=>[...document.querySelectorAll('.context-menu:popover-open button')].some(button=>button.textContent===label),label)
  const point=await page.eval(label=>{
    const button=[...document.querySelectorAll('.context-menu:popover-open button')].find(item=>item.textContent===label)
    const box=button.getBoundingClientRect()
    return [box.left+box.width/2,box.top+box.height/2]
  },label)
  await page.moveAt(...point)
  return point
}

const runLinuxWindow=(script,...args)=>execFileSync('/usr/bin/python3',[script,...args],{encoding:'utf8'})
function captureLinuxFolder(t,script,folder,destination,source){
  const result=runLinuxWindow(script,'native',folder,destination,...revealFiles)
  t.diagnostic(`${source} ${result.trim()}`)
}

function closeLinuxManager(script,next='native') {
  execFileSync('gapplication',['action','org.gnome.Nautilus','quit'],{stdio:'ignore'})
  runLinuxWindow(script,'closed',revealFolderName,next)
}

async function waitLinuxReveal(t,page,folder,count=1){
  await t.waitFor(async()=>{
    const log=await readFile(join(page.dir,'gio.log'),'utf8')
    const expected=[folder,process.env.DISPLAY??'',process.env.DBUS_SESSION_BUS_ADDRESS??'',process.env.GTK_THEME??''].join('\t')
    assert.deepEqual(log.split('\n').filter(Boolean),Array(count).fill(expected))
  },{timeout:8000})
}

test('PACK-106 Revelar no menu abre a pasta selecionada ou a pasta do arquivo',async t=>{
  const linux=process.platform==='linux'
  const liveScript=linux ? process.env.MIRAI_PACK_LINUX_SCRIPT : undefined
  const linuxReveal=linux ? liveScript ? 'native' : 'probe' : undefined
  const page=await desktop(t,linux ? 'scripted' : 'reveal-files',{linuxReveal,visible:!!liveScript})
  const size=process.env.MIRAI_PACK_CAPTURES ? [540,594] : [700,480]
  const folder=await prepareRevealDrafts(page,size,draftsTree,!!liveScript)
  await page.fileRequests('start')
  for(const [index,name] of [revealFolderName,revealFileName].entries()){
    if(index)await clickDraftEntry(page,revealFolderName)
    const point=await openRevealMenu(page,name)
    if(!index){
      const directory=process.env.MIRAI_PACK_CAPTURES
      if(liveScript && directory){
        await mkdir(directory,{recursive:true})
        const capture=resolve(directory,'revelar.running.png')
        runLinuxWindow(liveScript,'mirai',String(await page.x11WindowId()),...size.map(String),capture)
        const png=await readFile(capture)
        assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],size)
      }else await packCapture(page,'revelar',size)
    }
    await page.clickAt(...point)
    if(liveScript){
      captureLinuxFolder(t,liveScript,folder,join(dirname(liveScript),index ? 'linux.file-parent.png' : 'linux.folder.png'),
        index ? `Arquivo ${name} → pasta pai` : `Pasta ${name} → pasta`)
      closeLinuxManager(liveScript)
    }else if(linux)await waitLinuxReveal(t,page,folder,index+1)
    else await t.waitFor(async()=>{
      const log=await readFile(join(page.dir,'revealed-folders.jsonl'),'utf8')
      assert.deepEqual(log.trim().split('\n').map(line=>JSON.parse(line)),Array(index+1).fill(folder))
    },{timeout:8000})
    await waitFor(page,()=>!document.querySelector('.context-menu:popover-open'))
  }
  const reveal=(await page.fileRequests()).filter(request=>request.action==='files.reveal')
  assert.deepEqual(reveal.map(request=>[request.payload.path,request.target]),[
    [revealFolderName,page.scope],[revealFolderName+'/'+revealFileName,page.scope],
  ])
})

if(process.platform==='linux')test('PACK-107 Linux revela na sessão gráfica atual',async t=>{
  const script=process.env.MIRAI_PACK_LINUX_SCRIPT
  const page=await desktop(t,'scripted',{linuxReveal:script ? 'native' : 'probe',visible:!!script})
  const size=[1262,812]
  const folder=await prepareRevealDrafts(page,size,draftsTree,!!script)
  const direct=script && join(dirname(script),'linux.direct.png')
  const fromMirai=script && join(dirname(script),'linux.from-mirai.png')
  if(script){
    assert.match(execFileSync('gio',['mime','inode/directory'],{encoding:'utf8'}),/^.+: org\.gnome\.Nautilus\.desktop$/m)
    execFileSync('xdg-open',[folder])
    captureLinuxFolder(t,script,folder,direct,'Abertura direta')
    closeLinuxManager(script)
  }
  const point=await openRevealMenu(page,revealFolderName)
  await page.clickAt(...point)
  await waitFor(page,()=>!document.querySelector('.context-menu:popover-open'))
  if(script){
    captureLinuxFolder(t,script,folder,fromMirai,'Abertura pelo Mirai')
    closeLinuxManager(script,'scene')
    const scenePoint=await openRevealMenu(page,revealFolderName)
    await page.clickAt(...scenePoint)
    await waitFor(page,()=>!document.querySelector('.context-menu:popover-open'))
    runLinuxWindow(script,'observe',folder,...revealFiles)
    await openRevealMenu(page,revealFolderName)
    await page.eval(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    const directory=process.env.MIRAI_PACK_CAPTURES
    assert.ok(directory,'MIRAI_PACK_CAPTURES é necessário para a captura nativa')
    await mkdir(directory,{recursive:true})
    const scene=resolve(directory,'linux.running.png')
    t.diagnostic(runLinuxWindow(script,'scene',String(await page.x11WindowId()),folder,scene,...revealFiles).trim())
    const png=await readFile(scene)
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],size)
    closeLinuxManager(script)
    t.diagnostic(runLinuxWindow(script,'compare',direct,fromMirai).trim())
  }else await waitLinuxReveal(t,page,folder)
  assert.equal(await page.eval(()=>document.querySelector('.nav-activity-link[aria-current=page] .nav-activity-title').firstChild.textContent),revealActivityTitle)
})

test('PACK-118 Erro ao revelar mantém atividade e usa tradução',async t=>{
  const linux=process.platform==='linux'
  for(const [locale,tree,label,message] of [
    ['pt-BR',draftsTree,revealLabel,linux ? 'O gerenciador de arquivos não está disponível (gio)' : 'Não foi possível abrir o gerenciador de arquivos: ensaio'],
    ['en','[role="tree"][aria-label="Activity drafts"]','Reveal in file manager',linux ? 'File manager unavailable (gio)' : 'Could not open the file manager: ensaio'],
  ]){
    const page=await desktop(t,linux ? 'scripted' : 'reveal-error',{locale,linuxReveal:linux ? 'missing' : undefined})
    await prepareRevealDrafts(page,locale==='pt-BR' ? [700,480] : [1280,840],tree)
    const selected=()=>page.eval(()=>document.querySelector('.workspace-tab[data-selected=true] [role=tab]').textContent)
    const original=await selected()
    const point=await openRevealMenu(page,revealFolderName,tree,label)
    await page.clickAt(...point)
    await waitFor(page,message=>document.querySelector('.explorer-notice[role=alert] > span')?.textContent===message,message)
    assert.equal(await selected(),original)
    assert.equal(await page.eval(()=>document.querySelector('.nav-activity-link[aria-current=page] .nav-activity-title').firstChild.textContent),revealActivityTitle)
    await clickDraftEntry(page,revealFolderName,tree)
    await waitFor(page,(tree,name)=>[...document.querySelectorAll(tree+' .tree-name')].some(item=>item.textContent===name),tree,revealFileName)
  }
})

test('ACCESS-05 recusa do sistema indica caminho causa e permite revalidar',async t=>{
  const page=await desktop(t)
  const path=join(page.dir,'activities','desktop-test')
  await waitFor(page,()=>document.querySelector('[data-activity-manage]'))
  const {rename,rm}=await import('node:fs/promises')
  await rename(path,path+'.original')
  await writeFile(path,'preservar')
  await page.eval(()=>document.querySelector('[data-activity-manage]').click())
  await waitFor(page,path=>[...document.querySelectorAll('[role=alert]')].some(e=>e.textContent.includes(path) && /ENOTDIR|ENOENT/.test(e.textContent)),path)
  assert.equal(await readFile(path,'utf8'),'preservar')
  await rm(path);await rename(path+'.original',path)
  await page.eval(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Revalidar acesso').click())
  await waitFor(page,path=>[...document.querySelectorAll('[role=status]')].some(e=>e.textContent==='Escrita verificada em '+path),path)
  assert.equal(await page.eval(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='Revalidar acesso')),false)
})

test('AGENT-01 seleção inicial exibe o padrão e permite trocar antes do primeiro envio',async t=>{
  const page=await pickerConversation(t)
  assert.match(await triggerText(page),/Claude Code/)
  for(const width of [1680,1280]){
    await resizeView(page,width,840)
    await waitFor(page,(sel,wide)=>{
      const button=document.querySelector(sel)
      return button.querySelector('.picker-agent-mark')?.getBoundingClientRect().width>0 &&
        button.querySelector('b')?.getBoundingClientRect().width>0 &&
        button.innerText.includes('Claude Code')===wide && button.getAttribute('aria-label').includes('Claude Code')
    },realPickerTrigger,width===1680)
  }
  for(const [index,[name,model]] of [['codex','gpt'],['opencode','modelo-opencode'],['copilot','modelo-copilot'],['claude','opus']].entries()){
    if(index>0){
      await newTab(page,'Nova sessão')
      await waitFor(page,title=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes(title),`Sessão ${index+1}`)
    }
    await waitFor(page,()=>document.querySelector('.picker-trigger:not(:disabled)'))
    await openRealPicker(page)
    await selectRealModel(page,name,model)
    await applyPicker(page)
    await waitFor(page,name=>document.querySelector('.picker-trigger .picker-agent-mark')?.dataset.provider===name&&
      !document.querySelector('.model-catalog-menu:popover-open'),name)
    await message(page,'AUTOR '+name)
    await waitFor(page,name=>document.querySelector('.assistant-author')?.dataset.provider===name,name)
    assert.ok(await page.eval(name=>document.querySelector('.conversation-body').textContent.includes('Resposta de '+name),name))
  }
  await openAgentSettings(page)
  await selectDefaultAgent(page,'opencode')
  await page.reload()
  await waitFor(page,()=>document.querySelector('button[aria-label^="Atividades"]'))
  await page.eval(()=>document.querySelector('button[aria-label^="Atividades"]').click())
  await waitFor(page,()=>document.querySelector('button[aria-label="Nova aba"]'))
  await newTab(page,'Nova sessão')
  await waitFor(page,()=>document.querySelector('.picker-trigger .picker-agent-mark')?.dataset.provider==='opencode')
})

test('Composer mostra o modelo efetivo do Codex antes de abrir o seletor ou enviar',async t=>{
  const page=await pickerConversation(t)
  await openAgentSettings(page)
  await selectDefaultAgent(page,'codex')
  await showComposer(page)
  await newTab(page,'Nova sessão')
  await waitFor(page,()=>document.querySelector('.picker-trigger b')?.textContent==='GPT-5.4 mini')
  assert.match(await triggerText(page),/Codex\s*·\s*GPT-5\.4 mini\s*·\s*Médio/)
  assert.equal((await transport(page)).some(row=>row.agent==='codex'&&row.action==='send'),false)
  await openRealPicker(page)
  await waitFor(page,()=>document.querySelector('.picker-model-row[data-provider=codex][data-model=mini][data-selected=true]'))
  await t.waitFor(async()=>assert.equal(await selectedEffort(page),'medium'))
  await page.key('Escape')
  await message(page,'AUTOR com modelo automático')
  await waitFor(page,()=>document.querySelector('.assistant-author[data-provider=codex]'))
  const sent=(await transport(page)).find(row=>row.text==='AUTOR com modelo automático')
  assert.deepEqual([sent.agent,sent.model,sent.effort],['codex',undefined,undefined])
})

test('PICKER-C22 Autenticação pendente fica visível e mantém o rascunho',async t=>{
  const page=await desktop(t,'setup')
  await continueWithoutAgent(page)
  await writeFile(join(page.dir,'agent-present-claude'),'externo')
  await writeFile(join(page.dir,'agent-present-copilot'),'externo')
  await writeFile(join(page.dir,'agent-present-codex'),'externo')
  await writeFile(join(page.dir,'agent-status-copilot'),'login')
  await writeFile(join(page.dir,'agent-status-codex'),'failed')
  await packCommand(page,'providers.detect',page.scope)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await pick(page,'.composer-field textarea')
  await page.type('texto para tentar novamente')
  await waitComposerAgents(page,['claude','copilot'])
  await openRealPicker(page)
  await choosePickerFilter(page,'copilot')
  await waitFor(page,()=>document.querySelector('.picker-note')?.textContent.includes('Autenticação pendente'))
  assert.deepEqual(await pickerNames(page),[])
  await page.key('Escape')
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'texto para tentar novamente')
})

async function handoffPage(t){
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await message(page,'AUTOR claude')
  await waitFor(page,()=>document.querySelector('.assistant-author'))
  return page
}
async function dialogAction(page,label){
  await page.eval(label=>[...document.querySelectorAll('dialog button')].find(b=>b.textContent===label).click(),label)
}
async function transport(page){
  return (await readFile(join(page.dir,'agent-transport.jsonl'),'utf8')).trim().split('\n').map(line=>JSON.parse(line))
}

async function captureReview(page,name,size=[1440,900]) {
  if(!process.env.MIRAI_REVIEW_CAPTURES)return
  await page.resize(size)
  await waitFor(page,([width,height])=>innerWidth===width && innerHeight===height,size)
  await page.eval(async()=>{
    await document.fonts.ready
    const dialog=document.querySelector('dialog')
    await Promise.all((dialog?.getAnimations()??[]).map(animation=>animation.finished))
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  })
  const path=join(process.env.MIRAI_REVIEW_CAPTURES,name)
  for(let attempt=1; ;attempt++){
    try {await page.capture(path);return}
    catch(error){
      if(attempt===3 || !String(error).includes('UnknownVizError'))throw error
      await page.eval(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    }
  }
}

async function withStore(page,visit) {
  const {Store}=await import('../../service/src/storage/database.ts')
  const store=new Store(join(page.dir,'mirai.sqlite'),page.scope.environmentId)
  try {return await visit(store)} finally {store.close()}
}
test('VIDA-06 Interface e serviço removem Ramificar daqui Voltar até aqui e Continuar no chat', async t => {
  const page=await handoffPage(t)
  const {buttons,copy}=await page.eval(()=>({
    buttons:[...document.querySelectorAll('.user-actions button')].map(button=>button.textContent.trim()),
    copy:!!document.querySelector('.user-actions button[aria-label="Copiar mensagem"]'),
  }))
  assert.equal(copy,true)
  assert.ok(!buttons.includes('Voltar até aqui'))
  assert.ok(!buttons.includes('Ramificar daqui'))
  const session=await withStore(page,store=>store.events(0).find(e=>e.kind==='session.opened').target)
  for(const action of ['chat.fork','chat.rewind']){
    await assert.rejects(page.eval((action,target)=>window.mirai.command({version:1,operationId:crypto.randomUUID(),action,target,payload:{}}),action,session),
      new RegExp('Comando desconhecido: '+action))
  }
  await newTab(page,'Novo terminal')
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('MIRAI>'))
  const terminal=await page.eval(scope=>window.mirai.command({version:1,operationId:crypto.randomUUID(),action:'terminal.list',target:scope,payload:{}}),page.scope)
  const term=terminal.terminals[0]
  assert.ok(term?.id)
  if(process.platform==='linux'){
    const cli=join(page.dir,'claude-fixture.cjs'), thread=crypto.randomUUID()
    await writeFile(cli,"process.stdin.resume()")
    await packCommand(page,'terminal.write',page.scope,{id:term.id,input:`node "${cli}" --session-id ${thread}\r`})
    await t.waitFor(async()=>{
      const {terminals}=await packCommand(page,'terminal.list',page.scope)
      assert.equal(terminals.find(entry=>entry.id===term.id)?.claude?.sessionId,thread)
    })
    // The previous control refreshed its terminal information once a second.
    await new Promise(resolve=>setTimeout(resolve,1200))
  }
  assert.equal(await page.eval(()=>[...document.querySelectorAll('.terminal-view button')].some(button=>button.textContent.includes('Continuar no chat'))),false)
  await assert.rejects(page.eval((target,terminalId)=>window.mirai.command({version:1,operationId:crypto.randomUUID(),action:'chat.adopt',target,payload:{terminalId}}),page.scope,term.id),
    /Comando desconhecido: chat.adopt/)
})

test('REV REC-03 histórico legado reaberto expande o texto integral pelo identificador',async t=>{
  const page=await handoffPage(t),text='  Trecho exato\nsegunda linha  '
  await withStore(page,store=>{
    const target=store.events(0).find(e=>e.kind==='session.opened').target
    const put=(kind,payload)=>store.append({target,operationId:crypto.randomUUID()},kind,payload)
    put('chat.message',{role:'user',text})
    put('chat.message',{role:'user',text,handoffId:'historica',at:Date.now()})
    put('handoff.pending',{id:'historica',source:'claude',destination:'codex'})
    put('handoff.delivered',{id:'historica',source:'claude',destination:'codex'})
  })
  await page.restart()
  await waitFor(page,()=>document.querySelector('.handoff-receipt[data-state=delivered] summary'))
  assert.equal(await page.eval(()=>document.querySelectorAll('.handoff-receipt').length),1)
  assert.equal(await page.eval(text=>[...document.querySelectorAll('.user-bubble')].filter(el=>el.textContent===text).length,text),1)
  await page.eval(()=>document.querySelector('.handoff-receipt summary').click())
  assert.equal(await page.eval(()=>document.querySelector('.handoff-receipt[open] pre').textContent),text)
})

const meter='footer > button[aria-haspopup=dialog]'
const row=id=>'dialog section[data-provider="'+id+'"]'
const chip=id=>'footer [data-provider="'+id+'"]'
async function usagePage(t,mode='usage'){
  const page=await desktop(t,mode)
  await waitFor(page,selector=>document.querySelector(selector),meter)
  return page
}
async function openUsage(page){
  await page.eval(s=>document.querySelector(s).focus(),meter)
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('dialog[open][aria-label="Uso das assinaturas"]'))
}
async function usageState(page,state){
  await waitFor(page,()=>document.querySelector('dialog button[aria-label="Atualizar assinaturas"][aria-disabled=false]'))
  await writeFile(join(page.dir,'usage-state'),state)
  await page.eval(()=>document.querySelector('dialog button[aria-label="Atualizar assinaturas"]').click())
  await waitFor(page,()=>document.querySelector('dialog button[aria-label="Atualizar assinaturas"][aria-disabled=false]'))
}
test('COST-01 omite custos na atividade e na conversa e preserva o uso de contexto',async t=>{
  const page=await desktop(t)
  const checkCosts=async()=>{
    const [activity,conversation]=await page.eval(()=>[
      document.querySelector('.nav-activity-link[aria-current=page]').textContent,
      document.querySelector('.conversation-body').textContent,
    ])
    assert.equal(activity.trim(),'Desktop test')
    assert.doesNotMatch(conversation,/Custo estimado|USD|--/)
  }
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await checkCosts()
  await withStore(page,store=>{
    const {target}=store.events(0).find(event=>event.kind==='session.opened')
    store.append({operationId:'sample-cost',target:{...target,turnId:'sample-turn'}},'turn.completed',{status:'completed',usage:{costUsd:1.25,contextTokens:12000}})
  })
  await page.reload()
  await waitFor(page,()=>document.querySelector('.context-ring')?.getAttribute('aria-label').includes('12 mil'))
  await checkCosts()
})

test('USAGE-01 rodapé mostra maior percentual da conta ou seus créditos',async t=>{
  const page=await usagePage(t,'usage-slow')
  await waitFor(page,()=>document.querySelector('footer [data-provider="claude"]')?.textContent.includes('87%'))
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await message(page,'chat durante a consulta de limites')
  assert.ok(await page.eval(()=>document.querySelector('footer')?.getAttribute('aria-busy')==='true' && document.querySelector('.user-bubble')?.textContent.includes('chat durante a consulta')))
  await writeFile(join(page.dir,'usage-release'),'')
  await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
  const text=await page.eval(()=>[...document.querySelectorAll('footer [data-provider]')].map(el=>el.textContent))
  assert.ok(text.includes('Claude Code 87%'))
  assert.ok(text.includes('Codex 13 créditos'))
})
test('USAGE-02 detalhe reproduz janelas renovações e saldos da conta',async t=>{
  const page=await usagePage(t)
  await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
  await page.resize([710,560])
  await waitFor(page,()=>innerWidth<=720 && document.querySelector('footer .usage-more')?.getBoundingClientRect().width>0)
  assert.equal(await page.eval(()=>document.querySelector('footer .usage-more').textContent),'+2')
  await openUsage(page)
  const detail=await page.eval(s=>{
    const n=document.querySelector(s)
    return {text:n.innerText,dates:[...n.querySelectorAll('time')].map(x=>x.dateTime),focus:document.querySelector('dialog').contains(document.activeElement),
      fits:document.querySelector('dialog').getBoundingClientRect().width<=innerWidth}
  },row('claude'))
  assert.ok(detail.text.includes('5h')&&detail.text.includes('19%')&&detail.text.includes('7d')&&detail.text.includes('87%'))
  assert.ok(detail.dates.includes('2031-03-01T12:00:00.000Z')&&detail.dates.includes('2031-03-07T12:00:00.000Z'))
  assert.ok(detail.focus && detail.fits)
  assert.deepEqual(await page.eval(s=>[...document.querySelectorAll(s+' .usage-bar > span')].map(el=>el.style.width),row('claude')),['19%','87%'])
  await page.eval(()=>document.querySelector('.usage-switch button:last-child').click())
  await waitFor(page,s=>document.querySelector(s+' dd').textContent.includes('81%'),row('claude'))
  assert.deepEqual(await page.eval(s=>[...document.querySelectorAll(s+' .usage-bar > span')].map(el=>el.style.width),row('claude')),['81%','13%'])
  assert.ok(await page.eval(s=>document.querySelector(s).innerText.includes('13 créditos'),row('codex')))
  await usageState(page,'fractional')
  assert.ok(await page.eval(s=>document.querySelector(s).innerText.includes('0 créditos'),row('copilot')))
  await page.key('Escape')
  await waitFor(page,s=>!document.querySelector('dialog') && document.activeElement===document.querySelector(s),meter)
})
test('Claude Enterprise exibe Extra no rodapé e o saldo no detalhe',async t=>{
  const page=await usagePage(t)
  await openUsage(page)
  await usageState(page,'enterprise')
  assert.match(await page.eval(s=>document.querySelector(s).textContent,chip('claude')),/Extra 65,71%/)
  assert.deepEqual(await page.eval(s=>[...document.querySelectorAll(s+' dd')].map(item=>item.textContent),row('claude')),
    ['65,71%','171,45 USD'])
})
test('USAGE-03 atualização usa a mesma conta e sinaliza leitura vencida na falha',async t=>{
  const page=await usagePage(t)
  await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
  await openUsage(page)
  await usageState(page,'new')
  assert.ok(await page.eval(s=>document.querySelector(s).textContent.includes('92%'),row('claude')))
  const stamp=await page.eval(s=>document.querySelector(s+' .usage-read-at time').dateTime,row('claude'))
  await usageState(page,'failed')
  const stale=await page.eval(s=>document.querySelector(s).innerText,row('claude'))
  assert.ok(stale.includes('Desatualizado')&&stale.includes('92%'))
  assert.equal(await page.eval(s=>document.querySelector(s+' .usage-read-at time').dateTime,row('claude')),stamp)
  assert.ok(await page.eval(s=>document.querySelector(s).textContent.includes('Desatualizado'),chip('claude')))
})
test('USAGE-04 ausência ou divergência de identidade difere de saldo zero',async t=>{
  const page=await usagePage(t)
  await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
  assert.ok(await page.eval(s=>document.querySelector(s).textContent.includes('0 créditos'),chip('copilot')))
  await openUsage(page)
  await usageState(page,'mismatch')
  for(const id of ['claude','copilot']){
    const content=await page.eval(s=>document.querySelector(s).innerText,row(id))
    assert.ok(content.includes('Indisponível'))
    assert.doesNotMatch(content,/0 créditos|87%/)
  }
})
test('USAGE-05 executável isolado não aparece como assinatura',async t=>{
  const page=await usagePage(t)
  await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
  await openUsage(page)
  await usageState(page,'none')
  assert.ok(await page.eval(()=>document.querySelector('dialog').innerText.includes('Nenhuma assinatura identificada')))
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('dialog [data-provider], footer [data-provider]')].map(el=>el.textContent)),[])
  await expectUsageAgents(page,['claude','codex','copilot','opencode','antigravity'])
  for(const [id,label] of [['claude','Claude Code'],['codex','Codex'],['copilot','GitHub Copilot'],['opencode','OpenCode'],['antigravity','Google Antigravity']])
    assert.ok(await usageClientState(page,id,label,'Nenhuma assinatura identificada'))
})

test('REV CHAT-06 card de nomeação preserva o foco e o rascunho', async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await page.sends({delay:1000})
  await message(page,'Conferir o relatório')
  await page.type('Rascunho em andamento')
  assert.equal(await page.eval(selector=>!!document.querySelector(selector),suggestion),false)
  await waitFor(page,selector=>document.querySelector(selector),suggestion)
  assert.deepEqual(await page.eval(selector=>[
    document.querySelector(selector).closest('.conversation-body')?.querySelector('h1')?.textContent,
    document.activeElement===document.querySelector('.composer-field textarea'),document.activeElement.value,
  ],suggestion),['Sessão 1',true,'Rascunho em andamento'])
  await captureReview(page,'titulo.png')
})
test('REV CHAT-07 editar seleciona todo o título sugerido no campo focado',async t=>{
  const page=await titlePage(t)
  await decideTitle(page,'Definir outro nome')
  assert.deepEqual(await page.eval(()=>{const e=document.activeElement;return [e.tagName,e.value.slice(e.selectionStart,e.selectionEnd)]}),['INPUT','Organizar notas da reunião'])
})
test('REV CHAT-08 Escape preserva a sugestão e devolve o foco ao controle de outro nome',async t=>{
  const page=await titlePage(t)
  await decideTitle(page,'Definir outro nome')
  await page.type('Outra versão')
  await page.key('Escape')
  assert.deepEqual(await page.eval(selector=>[document.activeElement.textContent,document.querySelector(selector+' .request-option')?.textContent],suggestion),['Definir outro nome','Organizar notas da reunião'])
  await decideTitle(page,'Definir outro nome')
  assert.equal(await page.eval(()=>document.activeElement.value),'Organizar notas da reunião')
})
async function titleDecisions(page,check) {
  for(const [i,[action,status,title]] of [
    ['Organizar notas da reunião','Título aceito.','Organizar notas da reunião'],
    ['Salvar','Título salvo.','Título editado'],
    ['Dispensar','Sugestão dispensada.','Sessão 3'],
  ].entries()){
    if(i){
      await newTab(page,'Nova sessão')
      await verifyTitle(page,'Sessão '+(i+1))
      await message(page,'Sugestão seguinte')
      await waitFor(page,s=>document.querySelector(s),suggestion)
    }
    if(action==='Salvar'){
      await decideTitle(page,'Definir outro nome')
      await page.type(title)
    }
    await decideTitle(page,action)
    await waitFor(page,s=>!document.querySelector(s),suggestion)
    await check(status,title)
  }
}
test('REV CHAT-09 aceitar salvar e dispensar anunciam o resultado e focam o compositor',async t=>{
  const page=await titlePage(t)
  await titleDecisions(page,async status=>{
    await waitFor(page,status=>document.activeElement===document.querySelector('.composer-field textarea') && [...document.querySelectorAll('[role=status]')].some(el=>el.textContent===status),status)
  })
})
test('REV CHAT-10 reabrir recupera o título aceito ou editado e mantém a dispensa',async t=>{
  const page=await titlePage(t)
  await titleDecisions(page,async (_status,title)=>{
    await page.reload()
    await verifyTitle(page,title)
    assert.equal(await page.eval(s=>!!document.querySelector(s),suggestion),false)
  })
})

const panelWidths=()=>['.sidebar','main','#workspace-explorer'].map(sel=>document.querySelector(sel).getBoundingClientRect().width)
async function resizeView(page,width,height){
  await page.resize([width,height])
  await waitFor(page,(w,h)=>innerWidth===w && innerHeight===h,width,height)
  await page.eval(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
}
async function wideNavigation(t){
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await resizeView(page,1440,900)
  await page.eval(()=>document.querySelector('.sidebar-resizer').focus())
  await page.chord('End')
  await waitFor(page,()=>document.querySelector('.sidebar-resizer').ariaValueNow==='560')
  return page
}
test('Painéis têm contornos separados e puxadores alinhados aos espaços',async t=>{
  const page=await activityWithSessions(t,2)
  // Os dois painéis de trabalho e as duas barras laterais precisam caber na janela.
  await resizeView(page,1920,900)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 1','Sessão 2')
  const handles=await page.eval(()=>{
    const panels=[...document.querySelectorAll('.sidebar,.workspace-pane-content,.explorer')].map(el=>el.getBoundingClientRect())
    return ['.sidebar-resizer','.pane-divider','.explorer-resizer'].map((selector,i)=>{
      const handle=document.querySelector(selector)
      const left=panels[i].right,right=panels[i+1].left
      const {x,y,width,height}=handle.getBoundingClientRect()
      return {gap:right-left,centered:x+width/2===(left+right)/2,point:{x:x+width/2,y:y+height/2}}
    })
  })
  for(const {gap,centered} of handles){
    assert.equal(gap,4)
    assert.ok(centered)
  }
  const [left,main,right]=await page.eval(panelWidths)
  for(const {point} of [handles[0],handles[2]])await page.drag(point,{...point,x:point.x+24})
  await t.waitFor(async()=>assert.deepEqual(await page.eval(panelWidths),[left+24,main,right-24]))
})
for(const locale of ['pt-BR','en'])test('Dicas da barra de título acompanham as duas laterais em '+locale,async t=>{
  const page=await desktop(t,'scripted',{locale})
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await resizeView(page,1280,760)
  for(const [selector,key,pt,en] of [
    ['[data-nav-toggle]','Mod+B','barra lateral esquerda','left sidebar'],
    ['[data-explorer-toggle]','Mod+Alt+B','barra lateral direita','right sidebar'],
  ]){
    for(const [step,expanded] of [true,false,true].entries()){
      await waitFor(page,(s,value)=>document.querySelector(s).ariaExpanded===String(value),selector,expanded)
      const label=locale==='en' ? (expanded?'Collapse ':'Show ')+en : (expanded?'Recolher ':'Mostrar ')+pt
      const actual=await page.eval(s=>{
        const button=document.querySelector(s)
        return [button.ariaLabel,button.title]
      },selector)
      const shortcut=process.platform==='darwin'?key.replace('Mod+Alt','Alt+Cmd').replace('Mod','Cmd'):key.replace('Mod','Ctrl')
      assert.deepEqual(actual,[label,label+' ('+shortcut+')'])
      if(step===0)await page.chord(key)
      if(step===1)await clickCenter(page,selector)
    }
  }
})

test('Restaurar layout reúne abas, mantém a seleção e recompõe as laterais por prioridade',async t=>{
  const page=await activityWithSessions(t,3)
  await resizeView(page,1600,800)
  await resizeHandle(page,'.sidebar-resizer',40)
  await resizeHandle(page,'.explorer-resizer',50)
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 2','Sessão 3')
  await clickTabLabel(page,'Sessão 1')
  await waitPaneSelections(page,'Sessão 1','Sessão 3')
  await t.waitFor(async()=>assert.equal((await readTabs(page)).layout.focus,'primary'))
  const before=await readTabs(page)
  await clickCenter(page,'[data-reset-layout]')
  await waitPaneSelections(page,'Sessão 1')
  await checkColumns(page,[448,834,300])
  await t.waitFor(async()=>{
    const saved=await readTabs(page)
    assert.deepEqual(saved.tabs,before.tabs)
    assert.equal(saved.selected,before.selected)
    assert.equal(saved.layout?.split,undefined)
  })
  await splitByDrag(page,'bottom')
  await waitFor(page,()=>document.querySelector('.pane-divider'))
  await resizeView(page,500,580)
  await clickCenter(page,'[data-nav-toggle]')
  await waitFor(page,()=>document.querySelector('.drawer-backdrop'))
  await page.chord('Mod+Alt+0')
  await waitFor(page,()=>!document.querySelector('.drawer-backdrop'))
  await t.waitFor(async()=>assert.equal((await readTabs(page)).layout?.split,undefined))
  for(const [width,expected] of [[500,[48,438,0]],[899,[48,837,0]],[900,[448,438,0]],[1203,[448,741,0]],[1204,[448,438,300]]]){
    await resizeView(page,width,580)
    await checkColumns(page,expected)
  }
  await clickCenter(page,'[data-nav-toggle]')
  await clickCenter(page,'[data-explorer-toggle]')
  await page.chord('Mod+Alt+0')
  await checkColumns(page,[448,438,300])
  await page.reload()
  await waitPaneSelections(page,'Sessão 1')
  await checkColumns(page,[448,438,300])
})

test('REV JAN-06 barra de título integra a marca e os dois painéis',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  for(const width of [1280,700]){
    await resizeView(page,width,540)
    const state=await page.eval(()=>{
      const bar=document.querySelector('.window-titlebar')
      const buttons=[...bar.querySelectorAll('button')]
      const [reset,left,right]=buttons
      const rect=el=>el.getBoundingClientRect()
      const area=navigator.windowControlsOverlay?.getTitlebarAreaRect()
      const logo=bar.querySelector('.window-brand img')
      const icon=rect(document.querySelector('.activity-rail .icon'))
      const x=rect(logo).left+rect(logo).width/2
      const y=rect(logo).top+rect(logo).height/2
      return {
        title:bar.textContent.trim(),
        controls:buttons.map(button=>button.getAttribute('aria-controls')),
        staticLogo:!logo.closest('button,a,[role=button],[tabindex],[title]') && document.elementFromPoint(x,y)===bar,
        centered:Math.abs(y-rect(bar).height/2)<0.5 &&
          (!icon.width || Math.abs(x-(area?.x??0)-icon.left-icon.width/2)<=0.5),
        draggable:getComputedStyle(bar).appRegion==='drag' && buttons.every(button=>getComputedStyle(button).appRegion==='no-drag'),
        fits:rect(bar).bottom===rect(document.querySelector('.shell')).top && rect(reset).right<=rect(left).left && rect(left).right<=rect(right).left &&
          rect(right).right<=(area?.right || innerWidth) && document.documentElement.scrollHeight===innerHeight,
        duplicates:!!document.querySelector('.activity-rail img,.explorer-heading > button,.workspace-tabs > [aria-controls^=workspace-]'),
      }
    })
    assert.deepEqual(state,{title:'Mirai',controls:[null,'workspace-navigation','workspace-explorer'],staticLogo:true,centered:true,draggable:true,fits:true,duplicates:false})
  }
  await resizeView(page,1280,840)
  await page.eval(()=>document.querySelector('[data-nav-toggle]').focus())
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.sidebar-panel').hidden && document.activeElement.ariaExpanded==='false')
  await page.key('Enter')
  await waitFor(page,()=>!document.querySelector('.sidebar-panel').hidden)
  await page.chord('Tab')
  await waitFor(page,()=>document.activeElement.matches('[data-explorer-toggle]'))
  await appearance(page)
  await selectTheme(page,'light')
  assert.equal(await page.eval(()=>document.querySelector('.window-caption').textContent),'Mirai')
  assert.ok(await page.eval(()=>document.querySelector('[data-explorer-toggle]').disabled &&
    getComputedStyle(document.querySelector('.window-titlebar')).backgroundColor===getComputedStyle(document.querySelector('.shell')).backgroundColor))
  await clickCenter(page,'.window-brand img')
  assert.ok(await page.eval(()=>document.querySelector('.settings-detail')!==null))
})
test('Ícone da seção ativa alterna a lateral sem sair da página',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await resizeView(page,1280,840)
  const active='.activity-rail [aria-current=page]'
  const panel=expanded=>waitFor(page,value=>{
    const current=document.querySelector('.activity-rail [aria-current=page]')
    return current?.ariaExpanded===String(value) && current.getBoundingClientRect().width>0 &&
      document.getElementById(current.getAttribute('aria-controls')).hidden===!value &&
      document.querySelector('[data-nav-toggle]').ariaExpanded===String(value)
  },expanded)
  await clickCenter(page,'.nav-activity[data-current] [data-activity-manage]')
  await waitFor(page,()=>document.querySelector('.activity-management'))
  await clickCenter(page,active)
  await panel(false)
  await page.key('Enter')
  await panel(true)
  assert.ok(await page.eval(()=>!!document.querySelector('.activity-management')))
  await clickCenter(page,'[data-nav-toggle]')
  await panel(false)
  for(const label of ['Projetos','Arquivo','Configurações','Atividades']){
    const icon=`.activity-rail [aria-label="${label}"]`
    await clickCenter(page,icon)
    await panel(true)
    assert.ok(await page.eval(s=>document.querySelector(s).ariaCurrent==='page',icon))
    await clickCenter(page,icon)
    await panel(false)
  }
  await clickCenter(page,active)
  await panel(true)
  await resizeView(page,700,480)
  await clickCenter(page,'[data-nav-toggle]')
  await waitFor(page,()=>document.querySelector('.shell.nav-open'))
  await clickCenter(page,active)
  await waitFor(page,()=>!document.querySelector('.shell.nav-open')&&document.activeElement.matches('[data-nav-toggle]'))
})
test('Trilho permanece acessível com os painéis flutuantes na janela mínima',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await resizeView(page,500,480)
  const widths=await page.eval(panelWidths)
  assert.deepEqual(widths,[48,440,0])
  assert.deepEqual(await page.eval(()=>['.conversation-body','.chat-composer'].map(s=>document.querySelector(s).offsetWidth)),[438,414])
  const active='.activity-rail [aria-current=page]'
  const panel='#navigation-panel'
  await clickCenter(page,'[data-explorer-toggle]')
  await waitFor(page,()=>document.querySelector('#workspace-explorer').offsetWidth>0)
  for(const label of ['Atividades','Projetos','Arquivo','Configurações','Atividades']){
    const icon=`.activity-rail [aria-label="${label}"]`
    await clickCenter(page,icon)
    await waitFor(page,s=>document.querySelector(s).ariaExpanded==='true' && document.querySelector('#navigation-panel').offsetWidth>0,icon)
    assert.deepEqual(await page.eval(()=>['.sidebar','main','#navigation-panel'].map(s=>{
      const rect=document.querySelector(s).getBoundingClientRect()
      return [rect.left,rect.width]
    })),[[4,48],[56,440],[56,400]])
  }
  await page.key('Escape')
  await waitFor(page,s=>document.activeElement.matches(s),active)
  await page.key('Enter')
  await waitFor(page,s=>!document.querySelector(s).hidden,panel)
  await page.clickAt(480,220)
  await waitFor(page,s=>document.querySelector(s).hidden,panel)
  assert.deepEqual(await page.eval(panelWidths),widths)
})
test('REV JAN-01 explorador recolhe antes da navegação e restam 480 px para a conversa',async t=>{
  const page=await wideNavigation(t)
  for(const [width,height,side,explorer] of [[1440,900,608,300],[1130,580,608,0],[995,571,48,0],[782,542,48,0],[768,768,48,0],[700,480,48,0]]){
    await resizeView(page,width,height)
    const [nav,main,right]=await page.eval(panelWidths)
    assert.equal(nav,side);assert.equal(right,explorer);assert.ok(main>=480,`conversa de ${main}px em ${width}px`)
  }
  await resizeView(page,500,480)
  await captureReview(page,'janela-minima.png',[500,480])
})
test('REV JAN-02 cada painel abre com uma ação e Escape devolve o foco ao acionador',async t=>{
  const page=await wideNavigation(t)
  await resizeView(page,700,480)
  for(const [trigger,panel] of [['[data-nav-toggle]','#navigation-panel'],['[data-explorer-toggle]','#workspace-explorer']]){
    await page.eval(s=>document.querySelector(s).focus(),trigger)
    await page.key('Enter')
    await waitFor(page,s=>document.querySelector(s).contains(document.activeElement) && document.querySelector(s).getBoundingClientRect().width>0,panel)
    assert.deepEqual(await page.eval(selector=>{
      const top=s=>document.querySelector(s).getBoundingClientRect().top
      return [top(selector)-top('.workspace-tabs'),top('.drawer-backdrop')-top('.shell')]
    },panel),[0,0])
    await page.key('Escape')
    await waitFor(page,(s,p)=>document.activeElement.matches(s) && !document.querySelector(p).getClientRects().length,trigger,panel)
  }
})
test('REV JAN-03 ampliar restaura larguras e respeita o explorador ocultado manualmente',async t=>{
  const page=await wideNavigation(t)
  await page.eval(()=>document.querySelector('.explorer-resizer').focus())
  await page.chord('ArrowLeft')
  await waitFor(page,()=>document.querySelector('.explorer-resizer').ariaValueNow==='316')
  const initial=await page.eval(panelWidths)
  assert.deepEqual(initial,[608,500,316])
  await resizeView(page,700,480)
  await resizeView(page,1440,900)
  assert.deepEqual(await page.eval(panelWidths),initial)
  await page.eval(()=>document.querySelector('[data-explorer-toggle][aria-expanded=true]').click())
  await waitFor(page,()=>document.querySelector('[data-explorer-toggle][aria-expanded=false]'))
  await resizeView(page,768,768)
  await resizeView(page,1440,900)
  assert.deepEqual(await page.eval(panelWidths),[608,820,0])
})

async function visibleTab(page,title,stage){
  try {await waitFor(page,title=>{
    const tab=document.querySelector('.workspace-tabs [role=tab][aria-selected=true]')
    const bounds=tab?.closest('.tab-strip').getBoundingClientRect()
    const label=tab?.querySelector('span').getBoundingClientRect()
    return tab?.textContent===title && Math.round(label.width)>=Math.min(80,tab.querySelector('span').scrollWidth)
      && label.left>=bounds.left-1 && label.right<=bounds.right+1
  },title)} catch(cause){
    const state=await page.eval(()=>{
      const tab=document.querySelector('.workspace-tabs [role=tab][aria-selected=true]')
      const rect=e=>{const r=e?.getBoundingClientRect();return r && [r.left,r.right,r.width]}
      const strip=tab?.closest('.tab-strip')
      return {title:tab?.textContent,tab:rect(tab),label:rect(tab?.querySelector('span')),labelScrollWidth:tab?.querySelector('span').scrollWidth,strip:rect(strip),
        scrollLeft:strip?.scrollLeft,focus:document.activeElement?.outerHTML.slice(0,200)}
    })
    throw new Error(`${stage} (${title}): ${JSON.stringify(state)}`,{cause})
  }
}
test('REV JAN-04 quarta aba identificável após criar selecionar renomear e redimensionar',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await resizeView(page,1440,900)
  const titles=[]
  for(let i=1;i<=4;i++){
    if(i>1)await newTab(page,'Nova sessão')
    const original='Sessão '+i
    await visibleTab(page,original,'criação')
    const title=`Projeto ${i} revisão das atividades e dos resultados da semana`
    await page.eval(name=>document.querySelector('button[aria-label="Renomear sessão '+name+'"]').click(),original)
    await waitFor(page,()=>document.activeElement.matches('.session-rename input'))
    await page.type(title)
    await page.key('Enter')
    await visibleTab(page,title,'renomeação')
    titles.push(title)
  }
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  for(const [w,h] of [[995,571],[782,542],[768,768],[700,480]]){
    await resizeView(page,w,h)
    await visibleTab(page,titles[3],'resize '+w)
    assert.ok(await page.eval(()=>document.activeElement===document.querySelector('.composer-field textarea')))
  }
  await page.eval(()=>document.querySelector('.workspace-tabs [role=tab][aria-selected=true]').focus())
  await page.chord('Home')
  await visibleTab(page,titles[0],'Home')
  await page.chord('End')
  await visibleTab(page,titles[3],'End')
  const [x,y]=await page.eval(()=>{const r=document.querySelectorAll('.workspace-tabs [role=tab]')[2].getBoundingClientRect();return [r.right-8,r.top+r.height/2]})
  await page.clickAt(x,y)
  await visibleTab(page,titles[2],'clique')
  await resizeView(page,782,542)
  await page.eval(()=>document.querySelector('.workspace-tabs [role=tab][aria-selected=true]').focus())
  await page.chord('End')
  await visibleTab(page,titles[3],'End')
  await captureReview(page,'abas-estreitas.png',[782,542])
})
test('REV JAN-05 a 782 por 542 resposta compositor e ações de título cabem sem rolagem horizontal',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await resizeView(page,782,542)
  await message(page,'AUTOR relatório de vendas')
  await waitFor(page,()=>document.querySelector('.assistant-author') && document.querySelector('.title-suggestion'))
  const geometry=()=> {
    const reply=[...document.querySelectorAll('.history-scroll p')].find(p=>p.textContent==='Resposta de relatório de vendas')
    const controls=[...document.querySelectorAll('.title-suggestion button'),document.querySelector('.composer-field textarea'),reply]
    const visible=controls.map(e=>{
      if(!e)return false
      const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2
      return r.width>0 && r.height>0 && r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight && e.contains(document.elementFromPoint(x,y))
    })
    return {visible,scroll:document.documentElement.scrollWidth-innerWidth}
  }
  assert.deepEqual(await page.eval(geometry),{visible:[true,true,true,true,true],scroll:0})
  await decideTitle(page,'Definir outro nome')
  await waitFor(page,()=>document.activeElement.matches('.title-suggestion input'))
  assert.deepEqual(await page.eval(geometry),{visible:[true,true,true,true],scroll:0})
})

async function shortcutPage(t){
  const page=await desktop(t)
  await openShortcutSettings(page)
  return page
}
async function searchShortcuts(page,text){
  await page.eval(()=>document.querySelector('[data-shortcut-search]').focus())
  await page.selectAll()
  await page.type(text)
}
test('REV NAV-01 contagem anunciada inclui todos os resultados do filtro antes do agrupamento',async t=>{
  const page=await desktop(t)
  const expected=expectedShortcuts(await readShortcutSources(page))
  await openShortcutSettings(page)
  for(const term of ['', 'Editor de código','Mover separador à esquerda','Ctrl+S']){
    if(term)await searchShortcuts(page,term)
    const ids=[...expected].filter(([,fields])=>fields.join(' ').toLowerCase().includes(term.toLowerCase())).map(([id])=>id)
    assert.ok(ids.length>0,term)
    if(term==='Editor de código')assert.ok(ids.length>100)
    await waitFor(page,()=>document.querySelectorAll('[data-command-id]').length>0)
    const actual=await page.eval(()=>[...document.querySelectorAll('[data-command-id]')].map(row=>({id:row.dataset.commandId,bindings:[...row.querySelectorAll('[data-binding-id]')].map(item=>item.dataset.bindingId)})))
    assert.equal(new Set(actual.map(row=>row.id)).size,actual.length)
    const bindings=new Set(actual.flatMap(row=>row.bindings).map(inventoryId))
    for(const id of ids)if(id!=='terminal.input'&&expected.get(id)?.[2]!=='—')assert.ok(bindings.has(id),term+' '+id)
    assert.equal(await page.eval(()=>document.querySelector('.shortcut-count[role=status]').textContent),actual.length===1?'1 comando encontrado':actual.length+' comandos encontrados')
  }
})
test('REV NAV-02 limpar busca sem resultados restaura lista e foco na pesquisa',async t=>{
  const page=await shortcutPage(t)
  const count=await page.eval(()=>document.querySelectorAll('[data-command-id]').length)
  await searchShortcuts(page,'zzznenhumatalho')
  await waitFor(page,()=>document.querySelector('.shortcut-count')?.textContent==='Nenhum comando encontrado')
  assert.equal(await page.eval(()=>document.querySelectorAll('[data-command-id]').length),0)
  await captureReview(page,'busca-atalhos.png')
  await page.eval(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Limpar busca').click())
  await waitFor(page,n=>document.activeElement.type==='search' && !document.activeElement.value &&
    document.querySelectorAll('[data-command-id]').length===n && document.querySelector('.shortcut-count').textContent===n+' comandos encontrados',count)
})
test('REV NAV-03 último comando editável do catálogo pode ser encontrado e editado',async t=>{
  const page=await shortcutPage(t)
  // The catalog ends with the native menu followed by the read-only terminal entry.
  const last=(await page.menuShortcuts()).at(-1)
  assert.ok(last?.role)
  const id='native.'+last.role,name=last.label
  assert.equal(await page.eval(()=>document.querySelector('[data-command="terminal.input"] button')===null),true)
  assert.ok(await page.eval(id=>!!document.querySelector('[data-command="'+id+'"] button'),id))
  assert.ok(await page.eval(()=>document.querySelectorAll('.shortcut-group:not([open])').length>1))
  await searchShortcuts(page,name)
  await page.eval(id=>document.querySelector('[data-command="'+id+'"] button').focus(),id)
  assert.equal(await page.eval(()=>document.activeElement?.closest('[data-command]')?.dataset.command),id)
  await page.key('Enter')
  await waitFor(page,name=>document.querySelector('[data-shortcut-editor]')?.closest('[data-command-id]')?.querySelector('strong')?.textContent===name,name)
  await page.chord('Ctrl+Alt+F12')
  await page.eval(()=>document.querySelector('[data-apply-key]').focus())
  assert.equal(await page.eval(()=>document.activeElement.matches('[data-apply-key]')),true)
  await page.key('Enter')
  await waitFor(page,id=>!document.querySelector('[data-shortcut-editor]') && document.querySelector('[data-command="'+id+'"] [data-key-display]')?.dataset.keyDisplay==='Ctrl+Alt+F12',id)
})

async function openRecorder(page,id){
  await page.eval(id=>{
    const row=document.querySelector('[data-command="'+id+'"]')
    const group=row.closest('details')
    if(!group.open)group.querySelector('summary').click()
    const opener=row.querySelector('.shortcut-chip')??row.querySelector('[data-add-shortcut]')??row.querySelector('button')
    opener.focus();opener.click()
  },id)
  await waitFor(page,()=>document.activeElement.matches('[data-key-capture]'))
}
test('REV NAV-04 Tab e Shift Tab navegam pelos controles sem gravar atalhos por acidente',async t=>{
  const page=await shortcutPage(t)
  await openRecorder(page,'tabs.prev')
  await page.chord('Tab')
  assert.equal(await page.eval(()=>document.activeElement.matches('[data-key-capture]')),false)
  assert.equal(await page.eval(()=>document.querySelector('[data-key-capture]').value),'Left')
  assert.equal(await page.eval(()=>document.querySelector('[data-apply-key]').disabled),true)
  await page.chord('Shift+Tab')
  assert.equal(await page.eval(()=>document.activeElement.matches('[data-key-capture]')),true)
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('[data-shortcut-editor]'))
})
test('REV NAV-05 Escape cancela em navegação e foca o comando original',async t=>{
  const page=await shortcutPage(t)
  await openRecorder(page,'tabs.next')
  await page.chord('Ctrl+Alt+F10')
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('[data-shortcut-editor]') && document.activeElement.matches('[data-command="tabs.next"] button'))
  assert.equal(await page.eval(()=>document.activeElement.textContent),'Right')
})
test('REV NAV-06 captura explícita permite Tab Shift Tab e Escape e detecta conflitos por contexto',async t=>{
  const page=await shortcutPage(t)
  async function capture(id,key){
    await openRecorder(page,id)
    await page.eval(()=>[...document.querySelectorAll('[data-shortcut-editor] button')].find(b=>b.textContent==='Capturar tecla de navegação').click())
    await waitFor(page,()=>document.activeElement.matches('[data-key-capture]'))
    await page.chord(key)
    await waitFor(page,key=>document.querySelector('[data-key-capture]')?.value===key,key)
  }
  for(const [id,key] of [['tabs.prev','Tab'],['tabs.next','Shift+Tab'],['tabs.first','Escape'],['resize.left','Tab']]){
    await capture(id,key)
    await page.eval(()=>document.querySelector('[data-apply-key]').click())
    await waitFor(page,(id,key)=>!document.querySelector('[data-shortcut-editor]') && document.querySelector('[data-command="'+id+'"] [data-key-display]').dataset.keyDisplay===key,id,key)
  }
  await capture('tabs.remove','Tab')
  assert.match(await page.eval(()=>document.querySelector('[data-shortcut-editor] [role=alert]').textContent),/Aba anterior/)
  assert.equal(await page.eval(()=>document.querySelector('[data-apply-key]').disabled),true)
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('dialog'))
})

async function manageProjects(page,name='Desktop test'){
  await waitFor(page,name=>document.querySelector('button[aria-label="Gerenciar '+name+'"]'),name)
  await page.eval(name=>document.querySelector('button[aria-label="Gerenciar '+name+'"]').click(),name)
  await waitFor(page,()=>document.querySelector('form[aria-label="Acrescentar projeto"]'))
}
async function clickProjectAction(page,text){
  const selector='.activity-management button'
  await waitFor(page,(s,text)=>[...document.querySelectorAll(s)].some(b=>b.textContent===text&&!b.disabled),selector,text)
  await page.eval((s,text)=>[...document.querySelectorAll(s)].find(b=>b.textContent===text&&!b.disabled).click(),selector,text)
}
test('REV NAV-07 catálogo vazio oferece Cadastrar projeto',async t=>{
  const page=await desktop(t)
  await manageProjects(page)
  await waitFor(page,()=>document.querySelector('form[aria-label="Acrescentar projeto"]')?.textContent.includes('Nenhum projeto cadastrado.'))
  await captureReview(page,'cadastro-atividade.png')
  await clickProjectAction(page,'Cadastrar projeto')
  await waitFor(page,()=>document.querySelector('.clone-form [data-folder-trigger]')?.textContent==='Escolher pastas')
})
test('REV NAV-08 salvar ou cancelar retorna à atividade e a inclusão aguarda confirmação',async t=>{
  const page=await desktop(t)
  const request=(action,target,payload={})=>page.eval((action,target,payload)=>window.mirai.command({version:1,action,target,payload,operationId:crypto.randomUUID()}),action,target,payload)
  const env={environmentId:page.scope.environmentId}
  const other=(await request('workspace.create',env,{title:'Atividade de controle',selection:[],accessMode:'full-access'})).target
  const path=join(page.dir,'Relatorios')
  await mkdir(path)
  git(path,'init','-q','-b','main')
  git(path,'commit','--allow-empty','-qm','base')
  await page.folders([path])
  await manageProjects(page)
  for(const action of ['Cancelar','Salvar projeto']){
    await clickProjectAction(page,'Cadastrar projeto')
    await clickProjectAction(page,'Escolher pastas')
    await waitFor(page,()=>document.querySelector('.clone-entry .choice-trigger')?.value==='main')
    await clickProjectAction(page,action)
    await waitFor(page,()=>!document.querySelector('.clone-form') && document.querySelector('form[aria-label="Acrescentar projeto"]'))
    assert.equal((await request('workspace.projects',page.scope)).projects.length,0)
    assert.equal((await request('workspace.projects',other)).projects.length,0)
    assert.deepEqual((await request('catalog.list',env)).projects.map(p=>p.name),action==='Cancelar'?[]:['Relatorios'])
  }
  await page.eval(()=>document.querySelector('input[aria-label="Buscar projeto"]').focus())
  await page.type('Relatorios')
  await waitFor(page,()=>document.querySelector('.project-matches strong')?.textContent==='Relatorios')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.picked-project .choice-trigger')?.value==='main')
  assert.equal((await request('workspace.projects',page.scope)).projects.length,0)
  await clickProjectAction(page,'Confirmar inclusão')
  await waitFor(page,()=>document.querySelector('.managed-project strong')?.textContent==='Relatorios')
  assert.deepEqual((await request('workspace.projects',page.scope)).projects.map(p=>p.name),['Relatorios'])
  assert.equal((await request('workspace.projects',other)).projects.length,0)
})
test('REV NAV-09 todos os clones vinculados têm mensagem própria',async t=>{
  const page=await desktop(t)
  await seedProjects(page,['ProjetoA','ProjetoB'])
  await manageProjects(page)
  await waitFor(page,()=>document.querySelector('form[aria-label="Acrescentar projeto"]')?.textContent.includes('Todos os projetos cadastrados já estão nesta atividade.'))
  const text=await page.eval(()=>document.querySelector('form[aria-label="Acrescentar projeto"]').textContent)
  assert.doesNotMatch(text,/Nenhum projeto cadastrado/)
})

async function settingsScreen(page,id) {
  await page.eval(id=>document.querySelector('[data-settings-page="'+id+'"]').click(),id)
}
async function reviewTheme(page,theme) {
  await settingsScreen(page,'appearance')
  await selectTheme(page,theme)
}

// Composite the computed colors over the real ancestor backgrounds before comparing sRGB luminances.
async function fieldContrast(page,selector,focused=false) {
  return page.eval((selector,focused)=>{
    const control=document.querySelector(selector)
    const style=getComputedStyle(control)
    const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
    const parents=[]
    for(let node=control.parentElement;node;node=node.parentElement)parents.unshift(node)
    function luminance(colors) {
      ctx.clearRect(0,0,1,1)
      for(const color of colors){ctx.fillStyle=color;ctx.fillRect(0,0,1,1)}
      const [r,g,b]=Array.from(ctx.getImageData(0,0,1,1).data,v=>{
        const n=v/255
        return n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4
      })
      return .2126*r+.7152*g+.0722*b
    }
    const exterior=parents.map(el=>getComputedStyle(el).backgroundColor)
    const interior=[...exterior,style.backgroundColor]
    const ink=focused?style.outlineColor:style.borderTopColor
    const ratios=[interior,exterior].map(bg=>{
      const a=luminance(bg),b=luminance([...bg,ink])
      return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)
    })
    return {ratios,width:parseFloat(focused?style.outlineWidth:style.borderTopWidth),
      line:focused?style.outlineStyle:style.borderTopStyle,keyboard:control.matches(':focus-visible')}
  },selector,focused)
}

test('REV VIS-01 bordas dos controles atingem 3 para 1 contra cada superfície nos seis temas',async t=>{
  const page=await shortcutPage(t)
  for(const theme of themeIds){
    await reviewTheme(page,theme)
    for(const [screen,selector] of [['appearance','[data-preference=theme]'],['appearance','[data-color=background]'],
      ['archive','.settings-detail input[type=number]'],['shortcuts','.settings-detail input[type=search]']]){
      await settingsScreen(page,screen)
      await page.eval(selector=>document.querySelector(selector).blur(),selector)
      const {width,line,ratios}=await fieldContrast(page,selector)
      assert.ok(width>0 && line!=='none',theme+' '+selector)
      for(const ratio of ratios)assert.ok(ratio>=3,theme+' '+selector+' '+ratio)
    }
    await page.eval(()=>document.querySelector('.activity-rail [aria-label="Atividades"]').click())
    await waitFor(page,()=>document.querySelector('.chat-composer textarea'))
    await page.eval(()=>document.activeElement.blur())
    const border=await fieldContrast(page,'.chat-composer')
    assert.ok(border.width>=1 && border.line==='solid' && border.ratios.every(r=>r>=3),theme+' compositor '+border.ratios)
    await page.eval(()=>document.querySelector('.chat-composer textarea').focus())
    await page.key('Tab')
    await page.chord('Shift+Tab')
    assert.ok(await page.eval(()=>document.querySelector('.chat-composer textarea').matches(':focus-visible')),theme)
    const ring=await fieldContrast(page,'.chat-composer',true)
    assert.ok(ring.width>=2 && ring.line==='solid' && ring.ratios.every(r=>r>=3),theme+' foco do compositor '+ring.ratios)
    t.diagnostic(theme+' · contraste mínimo do compositor: '+Math.min(...border.ratios).toFixed(2)+' sem foco, '+Math.min(...ring.ratios).toFixed(2)+' com foco')
    await page.eval(()=>document.querySelector('.rail-settings').click())
    await waitFor(page,()=>document.querySelector('[data-settings-page="appearance"]'))
  }
})

test('REV VIS-02 indicador de foco por teclado é visível nos seis temas',async t=>{
  const page=await shortcutPage(t)
  for(const theme of themeIds){
    await reviewTheme(page,theme)
    await page.chord('Tab')
    for(const selector of ['[data-color=background]','[data-preference=theme]']){
      await page.eval(s=>document.querySelector(s).focus(),selector)
      const {width,line,ratios,keyboard}=await fieldContrast(page,selector,true)
      assert.ok(keyboard && width>=2 && line==='solid',theme+' '+selector)
      for(const ratio of ratios)assert.ok(ratio>=3,theme+' '+selector+' '+ratio)
    }
    const file=theme==='dark'?'foco-temas.png':'foco-temas-'+theme+'.png'
    await captureReview(page,file)
    await settingsScreen(page,'shortcuts')
    await waitFor(page,()=>document.querySelector('.shortcut-group summary'))
    await page.eval(()=>document.querySelector('[data-shortcut-search]').focus())
    const search=await fieldContrast(page,'[data-shortcut-search]',true)
    assert.ok(search.keyboard && search.width>=2 && search.line==='solid' && search.ratios.every(r=>r>=3),theme+' search')
  }
})

test('REV VIS-08 nome público verificado consta apenas no detalhe da conta correspondente',async t=>{
  const page=await usagePage(t)
  await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
  assert.doesNotMatch(await page.eval(s=>document.querySelector(s).outerHTML,meter),/fixture|segunda-conta/)
  await openUsage(page)
  const heading=()=>page.eval(s=>document.querySelector(s+' h3').textContent,row('copilot'))
  assert.match(await heading(),/GitHub Copilot.*fixture/)
  await usageState(page,'second-account')
  assert.match(await heading(),/GitHub Copilot.*segunda-conta/)
  assert.doesNotMatch(await page.eval(()=>document.querySelector('.subscription-detail').innerText),/fixture/)
  await usageState(page,'second-cache')
  const cached=await page.eval(s=>document.querySelector(s).innerText,row('copilot'))
  for(const text of ['segunda-conta','Desatualizado','7 créditos'])assert.ok(cached.includes(text),cached)
  assert.doesNotMatch(await page.eval(s=>document.querySelector(s).outerHTML,meter),/fixture|segunda-conta/)
})
test('REV VIS-09 provedor sem nome conserva métricas e omite identificadores internos',async t=>{
  const page=await usagePage(t)
  await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
  await openUsage(page)
  assert.deepEqual(await page.eval(s=>[document.querySelector(s+' h3').textContent,...[...document.querySelectorAll(s+' dd')].map(el=>el.firstChild.textContent)],row('claude')),['Claude Code','19%','87%'])
  await usageState(page,'mismatch')
  assert.deepEqual(await page.eval(s=>[document.querySelector(s+' h3').textContent,document.querySelector(s+' p').textContent],row('copilot')),['GitHub Copilot','Indisponível'])
  assert.doesNotMatch(await page.eval(()=>document.querySelector('footer').outerHTML),/fixture@example.invalid|github\.com|[0-9a-f]{64}/)
})

test('REV VIS-03 80 por cento recebe sinal além da cor e descrição enquanto 79 mantém o estado normal',async t=>{
  const page=await usagePage(t)
  await openUsage(page)
  for(const percent of [79,80]){
    await usageState(page,'threshold-'+percent)
    const mark=await page.eval(s=>{
      const chip=document.querySelector(s),icon=chip.querySelector('[title="Uso elevado"] svg')
      return {metric:chip.querySelector('strong').textContent,signal:!!icon?.getClientRects().length,
        description:chip.closest('button').getAttribute('aria-description')}
    },chip('claude'))
    assert.equal(mark.metric,percent+'%')
    assert.equal(mark.signal,percent===80)
    assert.equal(mark.description.includes('Uso elevado'),percent===80)
  }
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.subscription-detail'))
  await captureReview(page,'consumo.png')
})
test('REV VIS-04 acionador focado comunica ação métrica e estado para percentual e saldo',async t=>{
  const page=await usagePage(t)
  await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
  await page.eval(s=>document.querySelector(s).focus(),meter)
  const accessible=await page.eval(()=>[document.activeElement.getAttribute('aria-label'),document.activeElement.getAttribute('aria-description')])
  assert.match(accessible[0],/Claude Code 87%.*Abrir uso das assinaturas/)
  for(const text of ['Claude Code 87% · Atual · Uso elevado','Codex 13 créditos · Atual','GitHub Copilot 0 créditos · Atual'])assert.ok(accessible[1].includes(text),accessible)
})
test('REV VIS-05 zero válido indisponível e desatualizado têm apresentações distintas',async t=>{
  const page=await usagePage(t)
  await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
  const description=()=>page.eval(s=>document.querySelector(s).getAttribute('aria-description'),meter)
  assert.match(await description(),/GitHub Copilot 0 créditos · Atual/)
  await openUsage(page)
  await usageState(page,'failed')
  assert.match(await description(),/Claude Code 87% · Desatualizado/)
  assert.ok(await page.eval(s=>document.querySelector(s+' strong').textContent==='87%' &&
    !!document.querySelector(s+' [title="Desatualizado"] svg'),chip('claude')))
  await usageState(page,'mismatch')
  assert.match(await description(),/GitHub Copilot Indisponível/)
  assert.doesNotMatch(await description(),/0 créditos/)
  assert.equal(await page.eval(s=>document.querySelector(s+' strong').textContent,chip('copilot')),'--')
})

async function clickCenter(page,selector){
  const [x,y]=await page.eval(s=>{
    const r=document.querySelector(s).getBoundingClientRect()
    return [r.left+r.width/2,r.top+r.height/2]
  },selector)
  await page.clickAt(x,y)
}
async function panelGeometry(page){
  return page.eval(()=>{
    const panel=document.querySelector('.subscription-detail'),box=panel.getBoundingClientRect()
    const button=document.querySelector('.subscription-footer > button').getBoundingClientRect()
    return {left:box.left-button.left,gap:button.top-box.bottom,inside:box.top>=0 && box.left>=0 && box.right<=innerWidth && box.bottom<=innerHeight,
      modal:panel.matches(':modal'),scroll:panel.scrollHeight-panel.clientHeight}
  })
}
async function checkAnchor(page){
  const geometry=await panelGeometry(page)
  assert.ok(Math.abs(geometry.left)<=1 && geometry.gap>=-1 && geometry.gap<=6,JSON.stringify(geometry))
  assert.ok(geometry.inside)
  assert.equal(geometry.modal,false)
}
test('REV VIS-06 clique Enter e Espaço abrem painel acima e alinhado à borda inicial do acionador',async t=>{
  const page=await usagePage(t)
  for(const gesture of ['click','Enter','Space']){
    if(gesture==='click')await clickCenter(page,meter)
    else await page.key(gesture==='Space'?' ':gesture)
    try {await waitFor(page,()=>document.querySelector('.subscription-detail'))}
    catch(error){throw Error(gesture+' não abriu o detalhe',{cause:error})}
    await checkAnchor(page)
    await page.key('Escape')
    await waitFor(page,s=>document.activeElement===document.querySelector(s) && !document.querySelector('.subscription-detail'),meter)
  }
})
test('REV VIS-07 ao reduzir até 700 por 480 o painel permanece ancorado contido e rolável',async t=>{
  const page=await usagePage(t)
  await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
  await openUsage(page)
  await resizeView(page,700,480)
  await checkAnchor(page)
  assert.ok((await panelGeometry(page)).scroll>0)
  await page.eval(()=>document.querySelector('.subscription-detail [aria-label="Atualizar assinaturas"]').focus())
  await waitFor(page,()=>document.activeElement.getAttribute('aria-label')==='Atualizar assinaturas')
  assert.ok(await page.eval(()=>{
    const panel=document.querySelector('.subscription-detail')
    return panel.scrollTop>0 && document.activeElement.getBoundingClientRect().bottom<=panel.getBoundingClientRect().bottom
  }))
  await page.eval(()=>document.querySelector('.subscription-detail .icon-button').focus())
  await captureReview(page,'dropdown-assinaturas.png',[700,480])
})
test('REV VIS-10 Escape dentro do painel fecha e devolve o foco ao rodapé',async t=>{
  const page=await usagePage(t)
  await openUsage(page)
  await page.chord('Tab')
  assert.ok(await page.eval(()=>document.querySelector('.subscription-detail').contains(document.activeElement)))
  await page.key('Escape')
  await waitFor(page,s=>!document.querySelector('.subscription-detail') && document.activeElement===document.querySelector(s),meter)
  assert.equal(await page.eval(s=>document.querySelector(s).getAttribute('aria-expanded'),meter),'false')
})
test('REV VIS-11 segundo acionamento fecha e clique externo também executa a ação clicada',async t=>{
  const page=await usagePage(t)
  await clickCenter(page,meter)
  await waitFor(page,()=>document.querySelector('.subscription-detail'))
  await clickCenter(page,meter)
  await waitFor(page,s=>document.querySelector(s).getAttribute('aria-expanded')==='false',meter)
  await openUsage(page)
  await clickCenter(page,'.composer-field textarea')
  await waitFor(page,()=>!document.querySelector('.subscription-detail') && document.activeElement===document.querySelector('.composer-field textarea'))
  await page.type('rascunho após o clique')
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'rascunho após o clique')
})
test('REV VIS-12 atualizar por teclado mantém o painel aberto e permite ler janelas renovações e saldos',async t=>{
  const page=await usagePage(t)
  await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
  await openUsage(page)
  await page.eval(()=>document.querySelector('.subscription-detail [aria-label="Atualizar assinaturas"]').focus())
  assert.equal(await page.eval(()=>document.activeElement.getAttribute('aria-label')),'Atualizar assinaturas')
  await writeFile(join(page.dir,'usage-state'),'new')
  await page.key('Enter')
  await waitFor(page,s=>document.querySelector(s)?.innerText.includes('92%') && document.querySelector('footer').getAttribute('aria-busy')==='false',row('claude'))
  assert.equal(await page.eval(()=>document.activeElement.getAttribute('aria-label')),'Atualizar assinaturas')
  const values=await page.eval(s=>[...document.querySelector(s).querySelectorAll('dl time')].map(el=>el.dateTime),row('claude'))
  assert.deepEqual(values,['2031-03-01T12:00:00.000Z','2031-03-07T12:00:00.000Z'])
  assert.match(await page.eval(s=>document.querySelector(s).innerText,row('codex')),/13 créditos/)
})

async function languageSettings(page){
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await page.eval(()=>document.querySelector('.rail-settings').click())
  await settingsScreen(page,'appearance')
  await waitFor(page,()=>document.querySelector('[data-preference=locale]'))
}
async function selectEnglish(page){
  await page.eval(()=>document.querySelector('[data-preference=locale]').focus())
  await page.chord('Home')
  await waitFor(page,()=>document.documentElement.lang==='en' && document.querySelector('[data-preference=locale]').value==='en')
}
test('REV LOC-02 preferência antiga abre no idioma salvo e a escolha em Aparência e idioma persiste',async t=>{
  const page=await desktop(t,'usage',{locale:null})
  // Simulate a legacy profile before the JSONC migration.
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await removeFile(join(page.dir,'electron','settings.json'))
  await page.eval(()=>localStorage.setItem('mirai.locale.v1','pt-BR'))
  await page.restart()
  await waitFor(page,()=>document.querySelector('[aria-label="Configurações"]'))
  await page.eval(()=>document.querySelector('.rail-settings').click())
  assert.deepEqual(await page.eval(()=>[document.documentElement.lang,document.querySelector('.settings-detail h1').innerText,
    !!document.querySelector('[data-preference=locale]')]),['pt-BR','Sessões',false])
  await settingsScreen(page,'appearance')
  const labels=()=>page.eval(()=>{
    const field=document.querySelector('[data-preference=locale]')
    return [document.querySelector('.settings-detail h1').innerText,field.labels[0].firstChild.textContent,field.value]
  })
  assert.deepEqual(await labels(),['Aparência e idioma','Idioma','pt-BR'])
  await selectEnglish(page)
  assert.deepEqual(await labels(),['Appearance and language','Language','en'])
  await captureReview(page,'idioma.png')
  await page.restart()
  await languageSettings(page)
  assert.deepEqual(await labels(),['Appearance and language','Language','en'])
  assert.deepEqual((await page.menu()).map(item=>item.label),['File','Edit','View','Window'])
})

async function verifyEnglishTitleAnnouncements(page) {
  const suggestion='[aria-label="Rename your session"]'
  for(const [action,announcement] of [['Análise da atividade arquivada','Title accepted.'],['Set another name','Title saved.'],['Dismiss','Suggestion dismissed.']]){
    if(action!=='Análise da atividade arquivada'){
      await page.eval(()=>document.querySelector('button[aria-label="New tab"]').click())
      await waitFor(page,()=>document.querySelector('.new-tab-menu [role=menuitem]'))
      await page.eval(()=>[...document.querySelectorAll('.new-tab-menu [role=menuitem]')].find(el=>el.innerText==='New session').click())
      await waitFor(page,()=>document.querySelector('.chat-start'))
      await message(page,'AUTOR sugestão '+(action==='Set another name'?'Edit':action))
    }
    await waitFor(page,s=>document.querySelector(s),suggestion)
    await page.eval((s,label)=>[...document.querySelectorAll(s+' button')].find(el=>el.innerText===label).click(),suggestion,action)
    if(action==='Set another name'){
      await waitFor(page,s=>document.activeElement.matches(s+' input'),suggestion)
      await page.type('Nome editado')
      await page.eval(s=>document.querySelector(s+' button[type=submit]').click(),suggestion)
    }
    await waitFor(page,()=>!document.querySelector('.title-suggestion') && document.activeElement===document.querySelector('.composer-field textarea'))
    assert.equal(await page.eval(announcement=>[...document.querySelectorAll('.conversation-body [role=status]')].find(el=>el.textContent===announcement)?.textContent,announcement),announcement)
  }
  await page.eval(()=>[...document.querySelectorAll('.workspace-tab [role=tab]')].find(tab=>tab.title==='Análise da atividade arquivada').click())
  await waitFor(page,()=>document.querySelector('.user-bubble')?.textContent==='AUTOR literal')
}

test('REV LOC-03 novas ações contagens avisos e estados aparecem em inglês preservando texto de terceiros',async t=>{
  const page=await usagePage(t,'usage-scripted')
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await message(page,'AUTOR literal')
  await waitFor(page,()=>[...document.querySelectorAll('.md-block p')].some(el=>el.innerText==='Atividade arquivada'))
  const transcript=()=>page.eval(()=>[document.querySelector('.user-bubble')?.textContent,document.querySelector('.md-block p')?.innerText])
  const original=await transcript()
  assert.deepEqual(original,['AUTOR literal','Atividade arquivada'])
  await languageSettings(page)
  await selectEnglish(page)
  await settingsScreen(page,'shortcuts')
  await waitFor(page,()=>document.querySelector('[data-command="tabs.next"]'))
  assert.match(await page.eval(()=>document.querySelector('.shortcut-count').innerText),/^\d+ commands found$/)
  await searchShortcuts(page,'Move separator left')
  await waitFor(page,()=>document.querySelectorAll('[data-command-id]').length===1)
  assert.deepEqual(await page.eval(()=>[document.querySelector('[data-command]').dataset.command,
    document.querySelector('.shortcut-count[role=status]').textContent]),['resize.left','1 command found'])
  await searchShortcuts(page,'zzzz-not-a-shortcut')
  await waitFor(page,()=>document.querySelector('.shortcut-count')?.textContent==='No commands found')
  await page.eval(()=>[...document.querySelectorAll('.settings-detail button')].find(el=>el.textContent==='Clear search').click())
  await page.eval(()=>document.querySelector('[data-command="tabs.next"] button').click())
  await page.eval(()=>document.querySelector('[data-special-key]').click())
  assert.equal(await page.eval(()=>document.querySelector('[data-shortcut-editor] [role=status]').textContent),'Press the next special key: Enter, Tab, Escape or Backspace.')
  await page.eval(()=>[...document.querySelectorAll('[data-shortcut-editor] button')].find(button=>button.textContent==='Cancel').click())
  await page.eval(()=>document.querySelector('[aria-label="Activities"]').click())
  await waitFor(page,()=>document.querySelector('.md-block p'))
  assert.deepEqual(await transcript(),original)
  await verifyEnglishTitleAnnouncements(page)
  await openRealReview(page,'opencode','modelo-opencode')
  assert.deepEqual(await page.eval(()=>[
    document.querySelector('.picker-review h2').textContent,
    document.querySelector('.picker-review legend').textContent,
    ...[...document.querySelectorAll('.picker-review-mode strong')].map(node=>node.textContent),
    document.querySelector('.picker-review .primary').textContent,
  ]),['Review agent switch','How should the context be passed?','Summary','History','Confirm switch'])
  assert.equal(await page.eval(()=>!!document.querySelector('.picker-review textarea')),false)
  await confirmRealReview(page,'summary')
  await waitFor(page,()=>document.querySelector('.picker-handoff-status[data-state=delivered] blockquote')?.textContent.includes('Atividade arquivada'))
  await openRealReview(page,'claude','modelo-claude')
  assert.match(await page.eval(()=>document.querySelector('.picker-review-route').textContent),/Resume conversation/)
  await writeFile(join(page.dir,'falha-retomada'),'')
  await confirmRealReview(page,'history')
  await waitFor(page,()=>document.querySelector('.picker-handoff-status[data-state=resume_failed]'))
  await handoffButton(page,'Review new conversation')
  await waitFor(page,()=>document.querySelector('.picker-review-route')?.textContent.includes('New conversation'))
  await page.key('Escape')
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.picker-review'))
  await page.eval(s=>document.querySelector(s).click(),meter)
  await waitFor(page,()=>document.querySelector('dialog[aria-label="Subscription usage"]'))
  assert.match(await page.eval(s=>document.querySelector(s).getAttribute('aria-description'),meter),/Claude Code 87% · Current · High usage/)
  assert.match(await page.eval(()=>document.querySelector('.subscription-detail').innerText),/13 credits/)
  assert.equal(await page.eval(()=>document.querySelector('.subscription-detail .dialog-actions button').ariaLabel),'Refresh subscriptions')
  await page.key('Escape')
  await page.eval(()=>document.querySelector('button[data-activity-manage]').click())
  await waitFor(page,()=>document.querySelector('form[aria-label="Add project"]')?.innerText.includes('No registered projects.'))
  await clickProjectAction(page,'Register project')
  await waitFor(page,()=>document.querySelector('.clone-form [data-folder-trigger]')?.innerText==='Choose folders')
})

const updateButton = '.update-notice'
const updateAction = name => '.update-panel [data-update-action="'+name+'"]'
const updateText = page => page.eval(()=>document.querySelector('.update-panel')?.innerText)
const clickUpdate = async (page,name) => {
  await waitFor(page,s=>document.querySelector(s),updateAction(name))
  await clickCenter(page,updateAction(name))
}
async function openOffer(t) {
  const page = await desktop(t,'scripted',{updates:true})
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await page.updates({offer:true})
  await waitFor(page,()=>document.querySelector('.update-notice'))
  await clickCenter(page,updateButton)
  await waitFor(page,()=>document.querySelector('.update-panel'))
  return page
}
async function downloadOffer(t,work={}) {
  const page = await openOffer(t)
  await clickUpdate(page,'download')
  await waitFor(page,()=>document.querySelector('.update-notice').innerText==='Baixando 25%')
  await page.updates({work,finish:true})
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=install]'))
  return page
}

test('NOTICE-01 uma versão elegível exibe Nova versão no rodapé sem roubar o foco', async t => {
  const page = await desktop(t,'scripted',{updates:true})
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  await page.type('rascunho da conversa')
  assert.equal(await page.eval(()=>!!document.querySelector('.update-notice')),false)
  await page.updates({offer:true})
  await waitFor(page,()=>document.querySelector('footer .update-notice'))
  assert.deepEqual(await page.eval(()=>[document.querySelector('footer .update-notice').innerText,
    document.activeElement===document.querySelector('.composer-field textarea'),document.activeElement.value,!!document.querySelector('.update-panel')]),
    ['Nova versão 0.3.0',true,'rascunho da conversa',false])
  assert.equal((await page.updates()).downloads,0)
})

test('NOTICE-02 clicar no rodapé abre acima dele versões, plataforma, MB e ações sem sair da conversa', async t => {
  const page = await openOffer(t)
  const text = await updateText(page)
  for (const value of ['Mirai 0.3.0 disponível','Versão instalada · 0.2.0','Windows x64 · .exe · 4 MB',
    'Ver novidades','Lembrar amanhã','Baixar · 4 MB']) assert.ok(text.includes(value),text)
  assert.ok(await page.eval(()=>{
    const panel=document.querySelector('.update-panel'),button=document.querySelector('.update-notice')
    const box=panel.getBoundingClientRect()
    return box.bottom < button.getBoundingClientRect().top && box.left>0 && box.right<=innerWidth && box.top>0 &&
      !panel.matches(':modal') && !!document.querySelector('.composer-field textarea') && !!document.querySelector('footer [aria-label$="Abrir uso das assinaturas"]')
  }))
})

test('NOTICE-03 fechar, Escape e segundo clique devolvem foco ao aviso sem adiar', async t => {
  const page = await openOffer(t)
  for (const method of ['button','Escape','toggle']) {
    if (method!=='button') await clickCenter(page,updateButton)
    await waitFor(page,()=>document.activeElement.matches('.update-panel .icon-button'))
    if (method==='button') await clickCenter(page,'.update-panel .icon-button')
    else if (method==='Escape') await page.key('Escape')
    else await clickCenter(page,updateButton)
    await waitFor(page,()=>!document.querySelector('.update-panel'))
    assert.deepEqual(await page.eval(async()=>[document.activeElement.className,(await window.mirai.updates.snapshot()).deferred]),['update-notice',false])
  }
})

test('NOTICE-04 Ver novidades abre a tag oferecida no navegador pelo repositório oficial', async t => {
  const page = await openOffer(t)
  await clickUpdate(page,'notes')
  const result=await page.updates()
  assert.deepEqual(result.notes,['https://github.com/Wuerike/mirai/releases/tag/v0.3.0'])
  assert.equal(result.downloads,0)
  assert.ok((await updateText(page)).includes('Mirai 0.3.0'))
})

test('adiar oculta só a oferta atual e o aviso volta no vencimento sem reabrir', async t => {
  const page = await openOffer(t)
  await clickUpdate(page,'defer')
  await waitFor(page,()=>!document.querySelector('.update-notice'))
  assert.equal(await updateText(page),undefined)
  await page.updates({advance:24*3600000-1})
  assert.equal(await page.eval(()=>!!document.querySelector('.update-notice')),false)
  await page.updates({advance:1})
  await waitFor(page,()=>document.querySelector('.update-notice')?.innerText==='Nova versão 0.3.0')
  assert.equal(await updateText(page),undefined)
  await clickCenter(page,updateButton)
  await clickUpdate(page,'defer')
  await page.updates({version:'0.4.0',offer:true})
  await waitFor(page,()=>document.querySelector('.update-notice')?.innerText==='Nova versão 0.4.0')
})

test('o ensaio de autorização detecta campos ou prompts mesmo quando desaparecem do painel',async t=>{
  const page=await openOffer(t)
  await page.eval(watchAuthorization)
  const status=()=>page.eval(()=>localStorage.getItem('smoke-authorization'))
  await clickUpdate(page,'download')
  await waitFor(page,()=>document.querySelector('.update-panel progress')?.value===1000000)
  await page.updates({finish:true})
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=install]:enabled'))
  assert.equal(await status(),'watching')
  for (const kind of ['text','password','prompt']) {
    await page.eval(kind=>{
      localStorage.setItem('smoke-authorization','watching')
      if (kind==='prompt') return window.prompt()
      const field=document.createElement('input')
      field.type=kind
      const parent=kind==='text' ? document.querySelector('.update-panel') : document.body
      parent.append(field)
      field.remove()
    },kind)
    assert.equal(await status(),'unexpected')
  }
})

test('NOTICE-08 a desconexão do serviço preserva aviso, detalhes e consulta', async t => {
  const page = await openOffer(t)
  await writeFile(join(page.dir,'restart-declined'),'')
  await page.restart()
  await page.updates({offer:true})
  await waitFor(page,()=>document.querySelector('.update-notice') && document.querySelector('.main-notice'))
  assert.equal(await page.eval(()=>!!document.querySelector('.usage-title')),false)
  await clickCenter(page,updateButton)
  await waitFor(page,()=>document.querySelector('.update-panel'))
  assert.match(await updateText(page),/0\.3\.0 disponível/)
  await page.eval(()=>window.mirai.updates.act('check'))
  assert.equal((await page.updates()).checks,3)
  assert.match(await updateText(page),/Baixar · 4 MB/)
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.update-panel'))
  await updateSettings(page)
  await page.updates({version:'0.4.0'})
  await clickCenter(page,'[data-update-check]')
  await waitFor(page,()=>document.querySelector('.settings-detail').innerText.includes('0.4.0 disponível'))
  assert.equal((await page.updates()).checks,4)
  assert.equal(await page.eval(()=>!!document.querySelector('.usage-title')),false)
})

test('FETCH-03 o rodapé mostra percentual e o painel compara bytes recebidos e total', async t => {
  const page = await openOffer(t)
  await clickUpdate(page,'download')
  await waitFor(page,()=>document.querySelector('.update-notice').innerText==='Baixando 25%')
  assert.match(await updateText(page),/25%\s*1 de 4 MB/)
  assert.deepEqual(await page.eval(()=>{const p=document.querySelector('.update-panel progress');return [p.value,p.max]}),[1000000,4000000])
  for (const [received,percent] of [[1159999,28],[1160000,29]]) {
    await page.updates({advance:101,received})
    await waitFor(page,n=>document.querySelector('.update-panel progress')?.value===n,received)
    assert.equal(await page.eval(()=>document.querySelector('.update-panel progress').max),4000000)
    assert.equal(await page.eval(()=>document.querySelector('.update-notice').innerText),'Baixando '+percent+'%')
    assert.equal(await page.eval(()=>document.querySelector('.update-panel strong').innerText),percent+'%')
  }
  assert.equal((await page.updates()).downloads,1)
})

test('o painel comunica o limite do GitHub recebido durante a transferência',async t=>{
  const page=await openOffer(t)
  await page.updates({response:'limited'})
  await clickUpdate(page,'download')
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=retry]'))
  assert.match(await updateText(page),/Limite de consultas do GitHub atingido\. Disponível às .*\d{2}:\d{2}/)
  assert.equal(await page.eval(()=>document.querySelector('.update-panel [data-update-action=retry]').disabled),true)
})

test('FETCH-04 ocultar o painel mantém o download em curso', async t => {
  const page = await openOffer(t)
  await clickUpdate(page,'download')
  await waitFor(page,()=>document.querySelector('.update-notice').innerText==='Baixando 25%')
  await clickUpdate(page,'close')
  await waitFor(page,()=>!document.querySelector('.update-panel'))
  await message(page,'continuar trabalhando')
  await page.updates({finish:true})
  await waitFor(page,()=>document.querySelector('.update-notice').innerText==='Instalar e reiniciar')
  assert.equal(await updateText(page),undefined)
  assert.equal((await page.updates()).downloads,1)
  assert.ok(await page.eval(()=>document.querySelector('.user-bubble').textContent.includes('continuar trabalhando')))
})

test('FETCH-05 cancelar elimina o parcial e restaura a oferta', async t => {
  const page = await openOffer(t)
  await clickUpdate(page,'download')
  await waitFor(page,()=>document.querySelector('.update-notice').innerText==='Baixando 25%')
  const files=()=>readdir(join(page.dir,'electron','updates'))
  assert.ok((await files()).some(file=>file.endsWith('.part')))
  await clickUpdate(page,'cancel')
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=download]'))
  assert.match(await updateText(page),/Baixar · 4 MB/)
  assert.equal((await files()).some(file=>/\.(part|exe)$/.test(file)),false)
})

test('FETCH-09 o pacote verificado aguarda outro clique para instalar', async t => {
  const page = await downloadOffer(t)
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=install]:enabled'))
  assert.match(await updateText(page),/Assinatura e arquivo verificados/)
  assert.deepEqual((await page.updates()).installs,[])
  await clickUpdate(page,'install')
  await waitFor(page,()=>document.querySelector('.update-panel h2').innerText==='Preparando o reinício do Mirai')
  await t.waitFor(async()=>assert.deepEqual((await page.updates()).installs,['0.3.0']))
  assert.equal(await page.eval(()=>!!document.querySelector('[data-update-action=install]')),false)
})

test('SAFE-01 turnos e terminais vivos de todas as atividades bloqueiam e exibem contagens por tipo', async t => {
  const page = await downloadOffer(t,{turns:2,terminals:1})
  await waitFor(page,()=>document.querySelector('.update-panel .attention-text')?.innerText.includes('2 agentes'))
  assert.match(await updateText(page),/2 agentes em execução e 1 terminal aberto/)
  assert.ok(await page.eval(()=>document.querySelector('[data-update-action=install]').disabled))
  await clickUpdate(page,'install')
  assert.deepEqual((await page.updates()).installs,[])
  await page.updates({work:{turns:0,terminals:1}})
  await waitFor(page,()=>document.querySelector('.update-panel .attention-text').innerText==='1 terminal aberto')
  assert.ok(await page.eval(()=>document.querySelector('[data-update-action=install]').disabled))
})

test('SAFE-03 o último impedimento libera o botão sem iniciar a instalação', async t => {
  const page = await downloadOffer(t,{terminals:2})
  await waitFor(page,()=>document.querySelector('.update-panel .attention-text')?.innerText==='2 terminais abertos')
  await page.updates({work:{terminals:0}})
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=install]:enabled'))
  assert.match(await updateText(page),/Mirai 0\.3\.0 pronto para instalar/)
  assert.deepEqual((await page.updates()).installs,[])
})

test('SAFE-04 Agora não e saída normal preservam o pacote sem instalar', async t => {
  const page = await downloadOffer(t)
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=close]')?.innerText==='Agora não')
  await clickUpdate(page,'close')
  await waitFor(page,()=>!document.querySelector('.update-panel'))
  assert.deepEqual((await page.updates()).installs,[])
  await page.restart()
  await waitFor(page,()=>document.querySelector('.update-notice')?.innerText==='Instalar e reiniciar')
  await clickCenter(page,updateButton)
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=install]:enabled'))
  assert.match(await updateText(page),/Assinatura e arquivo verificados/)
  assert.deepEqual((await page.updates()).installs,[])
  assert.equal((await page.updates()).downloads,0)
})

async function updateSettings(page) {
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await page.eval(()=>document.querySelector('.rail-settings').click())
  await waitFor(page,()=>document.querySelector('[data-settings-page=updates]'))
  await settingsScreen(page,'updates')
  await waitFor(page,()=>document.querySelector('[data-update-check]'))
}
const settingsText = page=>page.eval(()=>document.querySelector('.settings-detail').innerText)

test('CHECK-03 a verificação automática permanece ativa sem controle de desativação', async t => {
  const page = await desktop(t,'scripted',{updates:true})
  await updateSettings(page)
  const text = await settingsText(page)
  assert.match(text,/Atualizações/)
  assert.match(text,/ao abrir e a cada 6 horas/)
  assert.match(text,/Nenhuma atualização disponível/)
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.update-settings :is(button,input,select,[role=switch])')].map(el=>el.innerText)),['Verificar agora'])
  await page.updates({advance:6*3600000})
  assert.equal((await page.updates()).checks,2)
})

test('CHECK-04 Verificar agora mostra a consulta pendente e o resultado', async t => {
  const page = await desktop(t,'scripted',{updates:true})
  await updateSettings(page)
  await page.updates({response:'hold',version:'0.3.0'})
  await clickCenter(page,'[data-update-check]')
  await waitFor(page,()=>document.querySelector('[data-update-check]').disabled)
  assert.match(await settingsText(page),/Verificando atualizações/)
  await page.updates({response:'release'})
  await waitFor(page,()=>document.querySelector('.settings-detail [data-update-action=download]'))
  assert.match(await settingsText(page),/Mirai 0\.3\.0 disponível/)
  assert.equal((await settingsText(page)).split("Versão instalada · 0.2.0").length,2)
  assert.equal(await page.eval(()=>document.querySelector('[data-update-check]').disabled),false)
  assert.equal((await page.updates()).downloads,0)
})

test('uma publicação incompatível informa indisponibilidade sem download nem instalação', async t => {
  const page = await desktop(t,'scripted',{updates:true})
  await updateSettings(page)
  await page.updates({response:'missing',version:'0.3.0'})
  await clickCenter(page,'[data-update-check]')
  await waitFor(page,()=>document.querySelector('.settings-detail').innerText.includes('Não há pacote verificado para esta instalação'))
  assert.equal(await page.eval(()=>!!document.querySelector('.update-notice, [data-update-action=download], [data-update-action=install]')),false)
  await page.updates({response:'ok',offer:true})
  await waitFor(page,()=>document.querySelector('.settings-detail [data-update-action=download]'))
  await clickCenter(page,'.settings-detail [data-update-action=download]')
  await waitFor(page,()=>document.querySelector('.settings-detail progress')?.value===1000000)
  await page.updates({finish:true})
  await waitFor(page,()=>document.querySelector('.settings-detail [data-update-action=install]:enabled'))
  await page.updates({response:'missing'})
  await clickCenter(page,'[data-update-check]')
  await waitFor(page,()=>document.querySelector('.settings-detail').innerText.includes('Não há pacote verificado para esta instalação'))
  assert.equal(await page.eval(()=>!!document.querySelector('.update-notice, [data-update-action=install]')),false)
  assert.deepEqual((await page.updates()).installs,[])
})

test('CHECK-09 erro de rede ou 15 s sem resposta mantêm a atividade utilizável e mostram falha', async t => {
  const page = await desktop(t,'scripted',{updates:true})
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  for (const response of ['error','hold']) {
    await updateSettings(page)
    await page.updates({response})
    await clickCenter(page,'[data-update-check]')
    if (response==='hold') {
      await waitFor(page,()=>document.querySelector('[data-update-check]').disabled)
      await page.updates({advance:14999})
      assert.match(await settingsText(page),/Verificando atualizações/)
      await page.updates({advance:1})
    }
    await waitFor(page,()=>document.querySelector('.settings-detail').innerText.includes('Não foi possível verificar'))
    assert.equal(await page.eval(()=>document.querySelector('[data-update-check]').disabled),false)
    await page.eval(()=>document.querySelector('.activity-rail button[aria-label="Atividades"]').click())
    await waitFor(page,()=>document.querySelector('.composer-field textarea'))
    await message(page,'A conversa continua '+response)
    assert.ok(await page.eval(text=>document.querySelector('main').innerText.includes(text),'A conversa continua '+response))
  }
  const cached=await downloadOffer(t)
  await writeFile(join(cached.dir,'fixture-pending'),'')
  await cached.restart()
  await updateSettings(cached)
  await waitFor(cached,()=>document.querySelector('.settings-detail [data-update-action=install]:disabled'))
  await cached.updates({advance:14999})
  assert.match(await settingsText(cached),/Verificando atualizações/)
  await cached.updates({advance:1})
  await waitFor(cached,()=>document.querySelector('.settings-detail').innerText.includes('Não foi possível verificar'))
  assert.equal(await cached.eval(()=>document.querySelector('[data-update-check]').disabled),false)
})

test('NOTICE-06 Configurações mantém acessível a oferta adiada', async t => {
  const page = await openOffer(t)
  await clickUpdate(page,'defer')
  await waitFor(page,()=>!document.querySelector('.update-notice'))
  await updateSettings(page)
  await waitFor(page,()=>document.querySelector('.settings-detail [data-update-action=download]'))
  assert.match(await settingsText(page),/Mirai 0\.3\.0 disponível/)
  assert.equal((await settingsText(page)).split("Versão instalada · 0.2.0").length,2)
  assert.equal(await page.eval(()=>!!document.querySelector('.update-notice, [data-update-action=defer]')),false)
  await page.eval(()=>document.querySelector('.settings-detail [data-update-action=notes]').scrollIntoView({block:'nearest'}))
  await clickCenter(page,'.settings-detail [data-update-action=notes]')
  await t.waitFor(async()=>assert.deepEqual((await page.updates()).notes,['https://github.com/Wuerike/mirai/releases/tag/v0.3.0']))
  await clickCenter(page,'.settings-detail [data-update-action=download]')
  await waitFor(page,()=>document.querySelector('.settings-detail progress')?.value===1000000)
  assert.match(await settingsText(page),/1 de 4 MB/)
  assert.equal(await page.eval(()=>document.querySelector('.update-notice')?.innerText),'Baixando 25%')
  await clickCenter(page,'.settings-detail [data-update-action=cancel]')
  await waitFor(page,()=>document.querySelector('.settings-detail [data-update-action=download]'))
  assert.equal(await page.eval(()=>!!document.querySelector('.update-notice')),false)
})

function visibleActions(page,selector) {
  return page.eval(s=>[...document.querySelectorAll(s)].map(el=>{
    const {x,y,right,bottom,height,width}=el.getBoundingClientRect()
    if (x<0 || y<0 || right>innerWidth || bottom>innerHeight || width<=0 || height<=0 ||
      el.scrollWidth>el.clientWidth || (!el.disabled && !el.contains(document.elementFromPoint(x+width/2,y+height/2)))) return 'clipped'
    return el.innerText
  }),selector)
}

async function focusUpdate(page,action) {
  await page.eval(name=>document.querySelector('.update-panel [data-update-action="'+name+'"]').focus(),action)
  assert.equal(await page.eval(()=>document.activeElement.dataset.updateAction),action)
}

async function keyboardInstall(t,locale,theme,size) {
  const page=await desktop(t,'scripted',{updates:true,locale})
  await updateSettings(page)
  await reviewTheme(page,theme)
  await page.resize(size)
  await page.updates({offer:true,response:'offline'})
  await waitFor(page,([w,h])=>innerWidth===w && innerHeight===h && document.querySelector('.update-notice'),size)
  const pt=locale==='pt-BR'
  const install=pt?'Instalar e reiniciar':'Install and restart'
  const buttons=()=>visibleActions(page,'.update-panel [data-update-action]')
  const header=()=>waitFor(page,()=>document.activeElement.matches('.update-panel .icon-button'))
  await page.eval(()=>document.querySelector('.update-notice').focus())
  await page.key('Enter')
  await header()
  for (const action of ['notes','defer','download']) await focusUpdate(page,action)
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=retry]'))
  assert.deepEqual(await buttons(),[pt?'Tentar de novo':'Try again'])
  await header()
  await focusUpdate(page,'retry')
  await page.updates({response:'ok'})
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.update-panel progress')?.value===1000000)
  assert.equal((await page.updates()).downloads,2)
  await page.updates({work:{turns:1,terminals:1},finish:true})
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=install]:disabled'))
  assert.deepEqual(await buttons(),[pt?'Voltar à atividade':'Back to activity',install])
  await header()
  await focusUpdate(page,'close')
  await page.key('Enter')
  await waitFor(page,()=>document.activeElement.matches('.update-notice'))
  await page.key('Enter')
  await header()
  await page.updates({work:{turns:0,terminals:0}})
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=install]:enabled'))
  assert.deepEqual(await buttons(),[pt?'Agora não':'Not now',install])
  await focusUpdate(page,'close')
  await page.key('Enter')
  await waitFor(page,()=>document.activeElement.matches('.update-notice'))
  assert.deepEqual((await page.updates()).installs,[])
  await page.key('Enter')
  await header()
  await focusUpdate(page,'close')
  await focusUpdate(page,'install')
  await page.key('Enter')
  await t.waitFor(async()=>assert.deepEqual((await page.updates()).installs,['0.3.0']))
}

test('NOTICE-09 teclado, dois idiomas e seis temas mantêm ações acessíveis em 700x480 e 1280x840', async t => {
  const sizes=[[1280,840],[700,480]]
  for (const locale of ['pt-BR','en']) {
    const page = await desktop(t,'scripted',{updates:true,locale})
    await updateSettings(page)
    await page.updates({offer:true})
    const pt=locale==='pt-BR'
    for (const theme of themeIds) {
      await page.resize([1280,840])
      await reviewTheme(page,theme)
      await settingsScreen(page,'updates')
      for (const size of sizes) {
        await page.resize(size)
        await waitFor(page,([w,h])=>innerWidth===w && innerHeight===h &&
          !!document.querySelector('.shell[data-nav-collapsed]')===(w===700) &&
          document.querySelector('.settings-detail [data-update-action=download]'),size)
        const visible = selector=>visibleActions(page,selector)
        const actions=pt ? ['Ver novidades','Lembrar amanhã','Baixar · 4 MB'] : ['Release notes','Remind me tomorrow','Download · 4 MB']
        assert.deepEqual(await visible('.update-settings button'),[pt?'Verificar agora':'Check now',...actions])
        assert.deepEqual(await visible('.update-notice'),[pt?'Nova versão 0.3.0':'New version 0.3.0'])
        await page.eval(()=>document.querySelector('.update-notice').focus())
        await page.key('Enter')
        await waitFor(page,()=>document.activeElement.matches('#update-settings'))
        await page.resize([1280,840])
        await settingsScreen(page,'appearance')
        await page.resize(size)
        await waitFor(page,()=>document.querySelector('.update-notice[aria-haspopup=dialog]'))
        await page.eval(()=>document.querySelector('.update-notice').focus())
        await page.key('Enter')
        await waitFor(page,()=>document.activeElement.matches('.update-panel .icon-button'))
        assert.deepEqual(await visible('.update-panel [data-update-action]'),actions)
        for (const action of ['notes','defer','download']) await focusUpdate(page,action)
        await page.key('Enter')
        await waitFor(page,()=>document.querySelector('.update-panel progress')?.value===1000000)
        assert.deepEqual(await visible('.update-panel [data-update-action]'),pt?['Cancelar','Ocultar']:['Cancel','Hide'])
        await waitFor(page,()=>document.activeElement.matches('.update-panel .icon-button'))
        await focusUpdate(page,'cancel')
        await page.key('Enter')
        await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=download]'))
        await page.key('Escape')
        await waitFor(page,()=>document.activeElement.matches('.update-notice'))
        await page.resize([1280,840])
        await settingsScreen(page,'updates')
        await t.test([locale,theme,...size].join(' '),child=>keyboardInstall(child,locale,theme,size))
      }
    }
    assert.equal((await page.updates()).downloads,themeIds.length*sizes.length)
  }
})

async function returnedUpdate(t,attempt) {
  const page = await downloadOffer(t)
  await page.updates({attempt})
  await waitFor(page,()=>document.querySelector('[data-update-action=install]:enabled'))
  await clickUpdate(page,'install')
  await t.waitFor(async()=>assert.deepEqual((await page.updates()).installs,['0.3.0']))
  await page.restart()
  await updateSettings(page)
  return page
}

test('APPLY-07 só versão e serviço confirmados removem o aviso e mostram sucesso em Configurações', async t => {
  const page = await returnedUpdate(t,{installed:'0.3.0',service:'matching',result:'success'})
  await waitFor(page,()=>document.querySelector('.update-success'))
  assert.match(await settingsText(page),/Mirai 0\.3\.0 atualizado com sucesso/)
  assert.equal(await page.eval(()=>!!document.querySelector('.update-notice, [data-update-action=retry], [data-update-action=install]')),false)
  const files=await readdir(join(page.dir,'electron','updates'))
  assert.equal(files.some(file=>file==='attempt.json' || file==='ready.json' || file.endsWith('.exe')),false)
})

test('RECOVER-02 recusa, falha, versão errada ou serviço incompatível mostram a causa sem sucesso', async t => {
  for (const [result,installed,service,reason] of [
    ['denied','0.2.0','matching',/negou a autorização/],
    ['failed','0.2.0','matching',/instalador não concluiu/],
    ['success','0.2.0','matching',/versão.*diferente/i],
    ['success','0.3.0','old',/serviço.*diferente/i],
    ['success','0.3.0','offline',/confirmar o serviço/],
  ]) {
    const page = await returnedUpdate(t,{installed,service,result})
    await waitFor(page,()=>document.querySelector('.settings-detail [data-update-action=retry]'))
    const text=await settingsText(page)
    assert.match(text,reason)
    assert.doesNotMatch(text,/atualizado com sucesso/)
    assert.equal(await page.eval(()=>!!document.querySelector('[data-update-action=install]')),false)
    if (result==='denied') {
      await clickCenter(page,'.settings-detail [data-update-action=retry]')
      await waitFor(page,()=>document.querySelector('.settings-detail [data-update-action=install]:enabled'))
      assert.equal((await page.updates()).downloads,0)
      assert.deepEqual((await page.updates()).installs,['0.3.0'])
    }
  }
})

async function packMessages(page, language) {
  const titles = language === 'en' ? ['Session 1', 'Session 2'] : ['Sessão 1', 'Sessão 2']
  const active = name => waitFor(page, expected =>
    document.querySelector('.workspace-tab[data-selected=true] [role=tab]')?.textContent === expected, name)
  const select = async name => {
    await page.eval(expected => [...document.querySelectorAll('.workspace-tab [role=tab]')].find(tab => tab.textContent === expected).click(), name)
    await active(name)
  }
  await active(titles[0])
  await page.eval(label => document.querySelector(`button[aria-label="${label}"]`).click(), language === 'en' ? 'New tab' : 'Nova aba')
  await waitFor(page, () => document.querySelector('.new-tab-menu [role=menuitem]'))
  await page.eval(label => [...document.querySelectorAll('.new-tab-menu [role=menuitem]')].find(el => el.textContent === label).click(),
    language === 'en' ? 'New session' : 'Nova sessão')
  await active(titles[1])
  await message(page, 'PACK manter turno aberto')
  await waitFor(page, () => !!document.querySelector('.working-row'))
  await select(titles[0])
  await message(page, 'PACK enviar para ' + titles[1])
  await select(titles[1])
  const label = language === 'en' ? 'From session Session 1' : 'Da sessão Sessão 1'
  await waitFor(page, expected => [...document.querySelectorAll('.queue-row')].some(row =>
    row.textContent.includes(expected) && row.textContent.includes('Resumo de outra sessão')), label)
  const queue = await page.eval(() => {
    const row = [...document.querySelectorAll('.queue-row')].find(entry => entry.textContent.includes('Resumo de outra sessão'))
    return { buttons: [...row.querySelectorAll('button')].map(button => button.getAttribute('aria-label')),
      delivered: [...document.querySelectorAll('.user-message')].some(entry => entry.textContent.includes('Resumo de outra sessão')) }
  })
  assert.deepEqual(queue, { buttons: [language === 'en' ? 'Remove' : 'Remover'], delivered: false })
  await writeFile(join(page.dir, 'pack-release'), '')
  await waitFor(page, expected => [...document.querySelectorAll('.user-message strong')].some(el => el.textContent === expected), label)
  await waitFor(page, () => !document.querySelector('.queue-row'))

  return async () => {
    await active(titles[1])
    const expected = [
      { sender: null, text: 'PACK manter turno aberto', humanActions: 1 },
      { sender: label, text: 'Resumo de outra sessão', humanActions: 1 },
    ]
    let history = []
    for (let attempt = 0; attempt < 40 && history.length !== expected.length; attempt++) {
      history = await page.eval(() => [...document.querySelectorAll('.user-message')].map(entry => {
        const body = entry.querySelector('.user-bubble')
        return { sender: body.querySelector('strong')?.textContent ?? null,
          text: [...body.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join(''),
          humanActions: entry.querySelectorAll('.user-actions button').length }
      }))
      if (history.length !== expected.length) await new Promise(resolve => setTimeout(resolve, 25))
    }
    assert.deepEqual(history, expected)
  }
}

test('PACK-013 Fila e histórico distinguem remetente de pessoa', async t => {
  const page = await desktop(t)
  const assertHistory = await packMessages(page, 'pt-BR')
  await page.restart()
  await assertHistory()
})

test('PACK autoria da sessão aparece em inglês na janela mínima', async t => {
  const page = await desktop(t, 'scripted', { locale: 'en' })
  await page.resize([700, 480])
  await waitFor(page, () => window.innerWidth === 700 && window.innerHeight === 480)
  const assertHistory = await packMessages(page, 'en')
  const viewport=await page.eval(()=>document.querySelector('.history-scroll').getBoundingClientRect().toJSON())
  assert.ok(viewport.width>=480 && viewport.height>0,`Área do histórico em 700×480 ${JSON.stringify(viewport)}`)
  await assertHistory()
})

async function openMenuFixture(t){
  const page=await desktop(t)
  await waitFor(page,()=>document.getElementById('workspace-main'))
  await loadComposerFixture(page)
  await page.eval(()=>window.miraiComposerFixture.mountMenu())
  const trigger='#composer-fixture .menu-trigger'
  await waitFor(page,selector=>document.querySelector(selector),trigger)
  await clickCenter(page,trigger)
  await waitFor(page,()=>document.activeElement?.getAttribute('aria-label')==='Buscar')
  return page
}

test('PKT19 Esc na revisão devolve o foco à busca no mesmo diálogo',async t=>{
  const page=await openMenuFixture(t)
  await clickCenter(page,'#composer-fixture [role=dialog] button')
  await waitFor(page,()=>document.activeElement?.textContent==='Transferência')
  await page.key('Escape')
  await waitFor(page,()=>document.activeElement?.getAttribute('aria-label')==='Buscar')
  assert.equal(await page.eval(()=>!!document.querySelector('#composer-fixture [role=dialog]:popover-open')),true)
})

test('PKT19 Esc no catálogo fecha o diálogo e devolve foco ao botão',async t=>{
  const page=await openMenuFixture(t)
  await page.key('Escape')
  await waitFor(page,()=>document.activeElement?.classList.contains('menu-trigger'))
  assert.equal(await page.eval(()=>!!document.querySelector('#composer-fixture [role=dialog]:popover-open')),false)
})

test('PKT19 clique fora fecha a superfície composta',async t=>{
  const page=await openMenuFixture(t)
  await clickCenter(page,'#menu-outside')
  await waitFor(page,()=>!document.querySelector('#composer-fixture [role=dialog]:popover-open'))
})

const picker='.model-catalog-menu:popover-open'
const pickerTrigger='#composer-fixture .picker-trigger'
const pickerSearch=picker+' input[type=search]'
const pickerModels=picker+' .picker-model-row'
const pickerModel=(provider,model)=>pickerModels+`[data-provider="${provider}"][data-model="${model}"] .picker-model-select`
const pickerFilter=id=>picker+` [data-filter="${id}"]`
const pickerEffort=level=>picker+` [data-effort="${level}"]`
const pickerNames=page=>page.eval(selector=>[...document.querySelectorAll(selector)].map(row=>row.querySelector('strong').textContent),pickerModels)
const pickerSelected=page=>page.eval(selector=>{
  const row=document.querySelector(selector+'[data-selected=true]')
  return row?[row.dataset.provider,row.dataset.model]:null
},pickerModels)
const selectedEffort=page=>page.eval(selector=>document.querySelector(selector+' [role=radio][aria-checked=true]')?.dataset.effort,picker)
const pick=async(page,selector)=>{await clickCenter(page,selector)}
const pickerCapture=async(page,name,width=872)=>{
  if(process.env.MIRAI_PICKER_CAPTURES){
    await page.moveAt(width-4,5)
    await page.eval(async name=>{
      document.querySelector('.picker-search input')?.blur()
      const frame=document.querySelector('.picker-demo-frame[data-started]')
      if(frame)frame.scrollTop=/handoff-(resumo-enviado|erro-)/.test(name)?10:0
      if(name==='handoff-resumo-enviado'){
        const scroll=document.querySelector('.picker-demo .history-scroll')
        const receipt=document.querySelector('.picker-handoff-status[data-state=delivered]')
        if(scroll&&receipt)scroll.scrollTop=Math.max(0,receipt.getBoundingClientRect().bottom-scroll.getBoundingClientRect().bottom+4)
      }
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      const buttons=document.querySelectorAll('.model-catalog-menu .picker-footer button')
      await Promise.all([...buttons].flatMap(button=>button.getAnimations()).map(animation=>animation.finished.catch(()=>{})))
      await new Promise(resolve=>requestAnimationFrame(resolve))
    },name)
    await page.capture({path:resolve('.specs/features/picker-unificado/captures',name+'.running.png'),rect:{x:0,y:0,width,height:width===368?575:name==='selecao-aplicada'?170:590}})
  }
}

async function openPickerDemo(t,options={}){
  const page=await desktop(t)
  await page.resize([900,620])
  await waitFor(page,()=>document.getElementById('workspace-main'))
  await loadComposerFixture(page)
  await page.eval(options=>window.miraiComposerFixture.mountPicker(options),options)
  await waitFor(page,selector=>document.querySelector(selector),pickerTrigger)
  if(options.started)await page.eval(selector=>document.querySelector(selector).click(),pickerTrigger)
  else await pick(page,pickerTrigger)
  await waitFor(page,selector=>document.activeElement?.matches(selector),pickerSearch)
  return page
}

test('PKT20 painel largo e agentes com rolagem própria',async t=>{
  const page=await openPickerDemo(t,{fav:'ready'})
  await pickerCapture(page,'painel-lateral')
  await page.key('Escape')
  await page.eval(()=>window.miraiComposerFixture.mountPicker({eight:true,fav:'ready'}))
  await waitFor(page,()=>document.querySelector('#composer-fixture .picker-trigger'))
  await pick(page,pickerTrigger)
  await waitFor(page,selector=>document.querySelector(selector),pickerSearch)
  const sizes=await page.eval(()=>{
    const rail=document.querySelector('.picker-wide-agents'),fixed=document.querySelector('.picker-common-filters')
    const y=fixed.getBoundingClientRect().top
    rail.scrollTop=100
    return {buttons:rail.querySelectorAll('button').length,scrolled:rail.scrollTop>0,fixed:fixed.getBoundingClientRect().top===y}
  })
  assert.deepEqual(sizes,{buttons:8,scrolled:true,fixed:true})
  await page.eval(()=>{document.querySelector('.picker-wide-agents').scrollTop=0})
  await pickerCapture(page,'painel-lateral-oito-agentes')
})

test('PICKER-C02 Painel estreito preserva o cabeçalho e exibe agentes no menu compacto',async t=>{
  const page=await openPickerDemo(t,{width:368,fav:'ready',eight:true})
  assert.deepEqual(await page.eval(selector=>{
    const design=document.querySelector(selector),box=design.getBoundingClientRect()
    const heading=document.querySelector('.picker-demo .session-title-heading').getBoundingClientRect()
    const trigger=document.querySelector('#composer-fixture .picker-trigger').getBoundingClientRect()
    const send=document.querySelector('#composer-fixture .composer-send').getBoundingClientRect()
    const sameRow=send.top<trigger.bottom&&trigger.top<send.bottom
    const fields=[...document.querySelectorAll('#composer-fixture .picker-trigger > :is(b,span)')]
    const readable=fields.every(field=>field.scrollWidth<=field.clientWidth+1)
    const composer=design.closest('.chat-composer').getBoundingClientRect()
    return [box.left===composer.left&&box.right===composer.right,box.left>=0,box.right<=368,box.top>=heading.bottom-1,sameRow,readable,
      getComputedStyle(design.querySelector('.picker-wide-agents')).display]
  },picker),[true,true,true,true,true,true,'none'])
  await pickerCapture(page,'painel-lateral-estreito',368)
  await pick(page,picker+' .picker-narrow-agents')
  await waitFor(page,()=>document.querySelectorAll('.narrow-agent-options:popover-open button').length===8)
  await pick(page,picker+' .narrow-agent-options [data-filter=codex]')
  await waitFor(page,()=>document.querySelector('.picker-narrow-agents[aria-expanded=false]')&&!!document.querySelector('.picker-model-list'))
  assert.deepEqual(await pickerNames(page),['GPT-5.4'])
})

test('PICKER-C03 Marca o modelo pendente por agente e ID',async t=>{
  const page=await openPickerDemo(t)
  await pick(page,pickerModel('codex','gpt'))
  assert.deepEqual(await pickerSelected(page),['codex','gpt'])
  assert.equal(await page.eval(()=>document.querySelectorAll('.picker-model-row[data-selected=true]').length),1)
})
test('PICKER-C04 Mostra a configuração confirmada durante mudanças',async t=>{
  const page=await pickerConversation(t)
  await openRealPicker(page)
  await selectRealModel(page,'claude','opus')
  await applyPicker(page)
  await waitFor(page,()=>document.querySelector('.picker-trigger').textContent.includes('Opus 4.6'))
  await openRealPicker(page)
  await selectRealModel(page,'codex','gpt')
  assert.match(await triggerText(page),/Claude Code\s*·\s*Opus 4.6\s*·\s*Alto/)
  assert.equal(await selectedEffort(page),'xhigh')
})
test('PICKER-C12 Filtra modelos pelo agente selecionado',async t=>{
  const page=await openPickerDemo(t)
  await pick(page,pickerFilter('codex'))
  assert.deepEqual(await pickerNames(page),['GPT-5.4'])
})
test('PICKER-C13 Todos busca no catálogo de cada agente',async t=>{
  const page=await openPickerDemo(t)
  await pick(page,pickerFilter('codex'))
  await pick(page,pickerFilter('all'))
  assert.deepEqual(await pickerNames(page),['Opus 4.6','Sonnet 4.6','GPT-5.4','Open Mini'])
  await pick(page,pickerSearch)
  await page.type('code')
  assert.deepEqual(await pickerNames(page),['Opus 4.6','Sonnet 4.6','GPT-5.4','Open Mini'])
  await page.selectAll()
  await page.type('gpt')
  assert.deepEqual(await pickerNames(page),['GPT-5.4'])
})
test('PICKER-C15 Informa busca sem resultados',async t=>{
  const page=await openPickerDemo(t)
  await page.type('modelo inexistente')
  await waitFor(page,()=>document.querySelector('.picker-note')?.textContent==='Nenhum modelo encontrado.')
  assert.deepEqual(await pickerNames(page),[])
})
test('PICKER-C17 Abre em favoritos com um item utilizável',async t=>{
  const page=await openPickerDemo(t,{fav:'ready'})
  assert.equal(await page.eval(selector=>document.querySelector(selector).getAttribute('aria-pressed'),pickerFilter('favorites')),'true')
  assert.deepEqual(await pickerNames(page),['Opus 4.6','Sonnet 4.6','GPT-5.4'])
})
test('PICKER-C18 Abre em todos quando favoritos estão indisponíveis',async t=>{
  const page=await openPickerDemo(t,{fav:'unavailable',codex:'unavailable'})
  assert.equal(await page.eval(selector=>document.querySelector(selector).getAttribute('aria-pressed'),pickerFilter('all')),'true')
  assert.deepEqual(await pickerNames(page),['Opus 4.6','Sonnet 4.6','Open Mini'])
})
test('PICKER-C19 Exibe somente favoritos correspondentes à busca',async t=>{
  const page=await openPickerDemo(t,{fav:'ready'})
  await page.type('opus')
  await waitFor(page,()=>document.querySelectorAll('.picker-model-row').length===1)
  assert.deepEqual(await pickerNames(page),['Opus 4.6'])
  assert.equal(await page.eval(()=>!!document.querySelector('[data-picker-legacy]')),false)
})
test('PICKER-C21 Expande modelos anteriores preservando busca e filtro',async t=>{
  const page=await openPickerDemo(t)
  await pick(page,pickerFilter('codex'))
  await pick(page,pickerSearch)
  await page.type('gpt')
  await pick(page,picker+' [data-picker-legacy]')
  assert.deepEqual(await pickerNames(page),['GPT-5.4','GPT anterior'])
  await pick(page,picker+' [data-picker-legacy]')
  assert.deepEqual(await pickerNames(page),['GPT-5.4'])
  assert.equal(await page.eval(selector=>document.querySelector(selector).value,pickerSearch),'gpt')
  assert.equal(await page.eval(selector=>document.querySelector(selector).getAttribute('aria-pressed'),pickerFilter('codex')),'true')
})
test('PICKER-C22 Bloqueia modelos indisponíveis com o motivo',async t=>{
  const page=await openPickerDemo(t)
  await pick(page,pickerFilter('copilot'))
  assert.deepEqual(await pickerNames(page),[])
  assert.equal(await page.eval(()=>document.querySelector('.picker-note').textContent),'Copilot · Login pendente')
})
test('PICKER-C23 Indica catálogo carregando',async t=>{
  const page=await openPickerDemo(t,{codex:'loading'})
  await pick(page,pickerFilter('codex'))
  assert.equal(await page.eval(()=>document.querySelector('.picker-note[role=status]').textContent),'Carregando modelos…')
})
test('PICKER-C24 Retenta somente o catálogo que falhou',async t=>{
  const page=await openPickerDemo(t,{codex:'error'})
  assert.match(await page.eval(()=>document.querySelector('.picker-note [role=alert]').textContent),/Catálogo offline/)
  assert.equal(await page.eval(selector=>document.querySelector(selector).textContent,picker+' [data-retry=codex]'),'Tentar novamente')
  await pick(page,picker+' [data-retry=codex]')
  assert.deepEqual(await pickerNames(page),['Opus 4.6','Sonnet 4.6','GPT-5.4','Open Mini'])
})
test('PICKER-C25 Setas saltam resultados indisponíveis',async t=>{
  const page=await openPickerDemo(t,{codex:'unavailable'})
  for(const name of ['Opus 4.6','Sonnet 4.6','Open Mini']){
    await page.chord('ArrowDown')
    assert.equal(await page.eval(()=>document.activeElement.querySelector('strong').textContent),name)
  }
  await page.chord('ArrowUp')
  assert.equal(await page.eval(()=>document.activeElement.querySelector('strong').textContent),'Sonnet 4.6')
})
test('PICKER-C26 Enter torna o modelo focado a seleção pendente',async t=>{
  const page=await openPickerDemo(t)
  await page.chord('ArrowDown')
  await page.chord('ArrowDown')
  await page.key('Enter')
  assert.deepEqual(await pickerSelected(page),['claude','sonnet'])
})
test('PICKER-C27 Oferece somente níveis anunciados para o modelo',async t=>{
  const page=await openPickerDemo(t)
  await pick(page,pickerModel('codex','gpt'))
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('[data-effort]')].map(e=>e.dataset.effort)),['low','medium','high','xhigh'])
})
test('PICKER-C28 Mantém a coluna de esforço ao trocar de agente e de modelo',async t=>{
  const page=await openPickerDemo(t)
  const width=()=>page.eval(()=>document.querySelector('.picker-model-list').getBoundingClientRect().width)
  const before=await width()
  await pick(page,pickerFilter('opencode'))
  assert.equal(await page.eval(()=>document.querySelector('.picker-effort p').innerText),'Escolha um modelo')
  assert.equal(await width(),before)
  await pick(page,pickerModel('opencode','mini'))
  assert.equal(await page.eval(()=>document.querySelector('.picker-effort p').innerText),'Não disponível')
  assert.deepEqual(await effortLevelsShown(page),[])
  assert.equal(await width(),before)
})

test('PICKER-C29 O menu acompanha as duas bordas do compositor ao redimensionar',async t=>{
  const page=await openPickerDemo(t)
  await pick(page,pickerFilter('codex'))
  for(const width of [872,620,556,555,368,872]){
    const layout=await page.eval(async width=>{
      const panel=document.querySelector('.model-catalog-menu:popover-open')
      panel.closest('.picker-demo-frame').style.width=width+'px'
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      const menu=panel.getBoundingClientRect(),composer=panel.closest('.chat-composer').getBoundingClientRect()
      return [menu.left-composer.left,menu.right-composer.right,menu.width,
        !!panel.querySelector('.picker-effort').getClientRects().length]
    },width)
    assert.deepEqual(layout,[0,0,Math.min(width-24,730),width>555])
  }
})
test('PICKER-C30 Marca o nível escolhido no grupo de esforço',async t=>{
  const page=await openPickerDemo(t)
  await pick(page,pickerEffort('low'))
  assert.equal(await selectedEffort(page),'low')
  assert.equal(await page.eval(()=>document.querySelectorAll('[role=radio][aria-checked=true]').length),1)
})
test('PICKER-C31 Percorre níveis de esforço por teclado',async t=>{
  const page=await openPickerDemo(t)
  await pick(page,pickerEffort('high'))
  await page.chord('ArrowDown')
  assert.equal(await selectedEffort(page),'max')
  await page.chord('ArrowRight')
  assert.equal(await selectedEffort(page),'low')
  await page.chord('ArrowLeft')
  assert.equal(await selectedEffort(page),'max')
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('[data-effort][tabindex="0"]')]
    .map(button=>[button.dataset.effort,button===document.activeElement,button.getAttribute('aria-checked')])),[['max',true,'true']])
})
test('PICKER-C32 Respeita o padrão do modelo e restaura esforço confirmado',async t=>{
  const page=await openPickerDemo(t)
  await pick(page,pickerEffort('low'))
  await pick(page,pickerModel('claude','sonnet'))
  assert.equal(await selectedEffort(page),'medium')
  await pick(page,pickerModel('claude','opus'))
  assert.equal(await selectedEffort(page),'high')
})

const pickerReview='.picker-review',reviewButton='.picker-catalog .picker-footer button'
async function openReviewDemo(t,options={}){
  const page=await openPickerDemo(t,{...options,started:true})
  await selectRealModel(page,'codex','gpt')
  return page
}
test('PICKER-C38 Revisão mantém posição largura e altura',async t=>{
  for(const width of [872,368]){
    const page=await openReviewDemo(t,{width,fav:'ready'})
    const box=()=>page.eval(selector=>document.querySelector(selector).getBoundingClientRect().toJSON(),picker)
    const before=await box()
    assert.equal(await page.eval(selector=>document.querySelector(selector).textContent,reviewButton),'Revisar troca')
    if(width===872)await pickerCapture(page,'handoff-aviso')
    await pick(page,reviewButton)
    await waitFor(page,()=>document.activeElement?.textContent==='Revisar troca de agente')
    assert.deepEqual(await box(),before)
    if(width===368)assert.ok(await page.eval(selector=>
      document.querySelector(selector).getBoundingClientRect().top>=document.querySelector('.picker-demo .session-title-heading').getBoundingClientRect().bottom-1,picker))
    await pick(page,width===368?pickerReview+' input[value=history]':pickerReview+' input[value=summary]')
    await pickerCapture(page,width===872?'handoff-revisao':'handoff-revisao-estreita',width)
  }
})
test('PICKER-C39 Voltar conserva busca filtro modelo esforço e rolagem',async t=>{
  const page=await openReviewDemo(t,{long:true})
  await pick(page,pickerFilter('codex'))
  await pick(page,pickerEffort('high'))
  await pick(page,pickerSearch)
  await page.type('gpt')
  await page.eval(()=>{document.querySelector('.picker-model-list').scrollTop=170})
  const state=()=>page.eval(()=>({
    filter:document.querySelector('[data-filter=codex][aria-pressed=true]')?.dataset.filter,
    query:document.querySelector('.picker-search input').value,
    model:document.querySelector('.picker-model-row[data-selected=true]').dataset.model,
    effort:document.querySelector('[role=radio][aria-checked=true]').dataset.effort,
    scroll:document.querySelector('.picker-model-list').scrollTop,
  }))
  const before=await state()
  assert.deepEqual(before,{filter:'codex',query:'gpt',model:'gpt',effort:'high',scroll:170})
  for(const back of [()=>pick(page,pickerReview+' header button'),()=>page.key('Escape')]){
    await pick(page,reviewButton)
    await back()
    await waitFor(page,selector=>document.activeElement?.matches(selector),pickerSearch)
    assert.deepEqual(await state(),before)
  }
})
test('PICKER-C40 Só habilita confirmação de troca após escolher modo',async t=>{
  const page=await openReviewDemo(t)
  await pick(page,reviewButton)
  assert.equal(await page.eval(()=>document.querySelector('.picker-review footer button').disabled),true)
  assert.equal(await page.eval(()=>document.querySelectorAll('.picker-review input:checked').length),0)
})
test('PICKER-C41 Oferece os dois modos sem estimar limites do provider',async t=>{
  const page=await openReviewDemo(t)
  await pick(page,reviewButton)
  for(const mode of ['summary','history']){
    await pick(page,`.picker-review input[value=${mode}]`)
    assert.equal(await page.eval(()=>document.querySelector('.picker-review input:checked').value),mode)
    assert.equal(await page.eval(()=>document.querySelector('.picker-review footer button').disabled),false)
  }
  assert.equal(await page.eval(()=>!!document.querySelector('.picker-review textarea, .picker-review pre')),false)
})

async function handoffOutcomeDemo(t,outcome){
  const page=await desktop(t)
  await page.resize([900,620])
  await waitFor(page,()=>document.getElementById('workspace-main'))
  await loadComposerFixture(page)
  await page.eval(outcome=>window.miraiComposerFixture.mountPicker({outcome,started:true}),outcome)
  await waitFor(page,()=>document.querySelector('.picker-handoff-status'))
  return page
}
const handoffButton=(page,label)=>page.eval(label=>{
  const button=[...document.querySelectorAll('.picker-handoff-status button')].find(button=>button.textContent===label)
  if(!button||button.disabled)throw Error('Ação de handoff indisponível '+label)
  button.click()
},label)
const pendingReviewMode=page=>page.eval(()=>document.querySelector('.picker-review input:checked')?.value)
test('PICKER-C51 Tenta resumo novamente no destino original',async t=>{
  const page=await handoffOutcomeDemo(t,'summary')
  assert.match(await page.eval(()=>document.querySelector('.picker-handoff-status').textContent),/informou que está sem cota.*Claude Code continua ativo/)
  await pickerCapture(page,'handoff-erro-resumo')
  await handoffButton(page,'Tentar resumo novamente')
  await waitFor(page,()=>document.querySelector('.picker-handoff-status[data-state=pending]'))
  assert.equal(await page.eval(()=>document.querySelector('output').textContent),'codex · gpt · xhigh')
})
test('PICKER-C52 Abre revisão em histórico após falha do resumo',async t=>{
  const page=await handoffOutcomeDemo(t,'summary')
  await handoffButton(page,'Usar histórico')
  await waitFor(page,()=>document.querySelector('.picker-review'))
  assert.equal(await pendingReviewMode(page),'history')
  assert.equal(await page.eval(()=>document.querySelector('.picker-review footer button').disabled),false)
})
test('PICKER-C54 Abre revisão em resumo após rejeição do histórico',async t=>{
  const page=await handoffOutcomeDemo(t,'history')
  assert.match(await page.eval(()=>document.querySelector('.picker-handoff-status').textContent),/excede a janela de contexto.*Claude Code continua ativo/)
  await pickerCapture(page,'handoff-erro-historico')
  await handoffButton(page,'Usar resumo')
  await waitFor(page,()=>document.querySelector('.picker-review'))
  assert.equal(await pendingReviewMode(page),'summary')
  assert.equal(await page.eval(()=>document.querySelector('.picker-review footer button').disabled),false)
})
test('PICKER-C55 Escolher outro modelo abre o filtro do destino',async t=>{
  const page=await handoffOutcomeDemo(t,'history')
  await handoffButton(page,'Escolher outro modelo')
  await waitFor(page,selector=>document.querySelector(selector+'[aria-pressed=true]'),pickerFilter('codex'))
  assert.deepEqual(await pickerNames(page),['GPT-5.4'])
  assert.equal(await page.eval(()=>!!document.querySelector('.picker-review')),false)
})
test('PICKER-C61 Falha de retomada oferece revisar nova conversa',async t=>{
  const page=await handoffOutcomeDemo(t,'resume_failed')
  await handoffButton(page,'Revisar nova conversa')
  await waitFor(page,()=>document.querySelector('.picker-review'))
  assert.match(await page.eval(()=>document.querySelector('.picker-review-route').textContent),/Nova conversaCodexGPT-5.4 · Muito alto/)
  assert.equal(await pendingReviewMode(page),undefined)
  await page.key('Escape')
  await page.key('Escape')
  assert.equal(await page.eval(()=>!!document.querySelector('.picker-review')),false)
  await page.eval(()=>window.miraiComposerFixture.mountPicker({outcome:'delivered',started:true}))
  await waitFor(page,()=>document.querySelector('.picker-handoff-status[data-state=delivered] blockquote'))
  await pickerCapture(page,'handoff-resumo-enviado')
})

const realPickerTrigger='.conversation-body .picker-trigger'
async function pickerConversation(t,options={}){
  const page=await desktop(t,'picker',options)
  await waitFor(page,()=>!!document.querySelector('.picker-trigger:not(:disabled)'))
  return page
}
async function openRealPicker(page){
  await waitFor(page,()=>document.querySelector('.picker-trigger:not(:disabled)'))
  await page.eval(()=>{if(!document.querySelector('.model-catalog-menu:popover-open'))document.querySelector('.picker-trigger').click()})
  await waitFor(page,selector=>document.querySelector(selector),pickerSearch)
}
async function choosePickerFilter(page,id){
  const panel='.model-catalog-menu:popover-open '
  const wide=await page.eval(s=>!!document.querySelector(s+'.picker-wide-agents').getClientRects().length,panel)
  if(!wide)await pick(page,panel+'.picker-narrow-agents')
  const selector=panel+(wide?'.picker-wide-agents':'.narrow-agent-options:popover-open')+' [data-filter="'+id+'"]'
  await waitFor(page,s=>document.querySelector(s),selector)
  await page.eval(s=>document.querySelector(s).click(),selector)
}
async function selectRealModel(page,provider,id){
  const selector=pickerModel(provider,id)
  try{await waitFor(page,selector=>document.querySelector(selector),selector)}
  catch(error){
    const catalog=await page.eval(()=>document.querySelector('.model-catalog-menu:popover-open')?.textContent)
    throw Error(`Modelo ${provider}/${id} ausente no catálogo: ${catalog}`,{cause:error})
  }
  await page.eval(selector=>{const button=document.querySelector(selector);button.scrollIntoView({block:'nearest'});button.click()},selector)
}
async function applyPicker(page){
  await waitFor(page,selector=>document.querySelector(selector)?.disabled===false,reviewButton)
  await pick(page,reviewButton)
}
async function openRealReview(page,provider='codex',model='gpt'){
  await openRealPicker(page)
  await selectRealModel(page,provider,model)
  await applyPicker(page)
  await waitFor(page,()=>document.querySelector('.picker-review'))
}
async function confirmRealReview(page,mode){
  if(mode)await pick(page,`.picker-review input[value=${mode}]`)
  await waitFor(page,()=>document.querySelector('.picker-review .primary')?.disabled===false)
  await pick(page,'.picker-review .primary')
}
const triggerText=page=>page.eval(selector=>document.querySelector(selector).getAttribute('aria-label'),realPickerTrigger)
const selectedConversation=page=>withStore(page,store=>store.events(0).findLast(event=>event.kind==='session.opened').target)

async function catalogActions(page,provider,action){
  try{
    const trace=await readFile(join(page.dir,'agent-transport.jsonl'),'utf8')
    return trace.trim().split('\n').map(line=>JSON.parse(line)).filter(row=>row.agent===provider&&row.action===action&&row.kind==='models')
  }catch(error){if(error.code==='ENOENT')return [];throw error}
}

async function waitCatalogActions(page,provider,action,count){
  for(let attempt=0;attempt<250;attempt++){
    if((await catalogActions(page,provider,action)).length>=count)return
    await new Promise(resolve=>setTimeout(resolve,25))
  }
  throw Error(`Catálogo ${provider} não alcançou ${action} ${count}`)
}

test('CAT-19 agente lento não bloqueia busca, seleção e esforço dos demais',async t=>{
  const page=await pickerConversation(t,{detectionPending:'antigravity'})
  const hold=join(page.dir,'segurar-deteccao-antigravity')
  t.after(()=>removeFile(hold,{force:true}))
  await openRealPicker(page)
  await selectRealModel(page,'claude','opus')
  await waitFor(page,()=>document.querySelector('[data-effort=high][aria-checked=true]'))
  assert.equal(await page.eval(()=>!!document.querySelector('[data-filter=antigravity]')),false)
  await page.eval(()=>document.querySelector('.picker-search input').focus())
  await page.type('opus')
  await removeFile(hold)
  await waitFor(page,()=>document.querySelector('[data-filter=antigravity]'))
  assert.deepEqual(await pickerNames(page),['Opus 4.6'])
  assert.equal(await selectedEffort(page),'high')
  assert.equal(await page.eval(()=>document.activeElement.matches('.picker-search input')),true)
  await closeModelCatalog(page)
  assert.equal((await catalogActions(page,'claude','catalog-start')).length,1)
})

test('CAT-20 prepara catálogos isolados com seletor fechado e reaproveita a sonda de esforço',async t=>{
  const page=await pickerConversation(t,{catalogPending:'claude'})
  t.after(()=>writeFile(join(page.dir,'liberar-catalogo-claude'),'').catch(()=>{}))
  await waitCatalogActions(page,'copilot','catalog-end',1)
  assert.equal((await catalogActions(page,'claude','catalog-end')).length,0)
  assert.equal(await page.eval(()=>!!document.querySelector('.picker-catalog')),false)
  await openRealPicker(page)
  await selectRealModel(page,'opencode','enhanced')
  await waitFor(page,()=>document.querySelector('[data-effort=high]'))
  assert.deepEqual(await effortLevelsShown(page),['medium','high'])
  await selectRealModel(page,'opencode','fast')
  await waitFor(page,()=>document.querySelector('[data-effort=low]'))
  assert.equal((await transport(page)).filter(row=>row.action==='probe-open'&&row.agent==='opencode').length,1)
  assert.equal((await catalogActions(page,'codex','catalog-start')).length,1)
  await writeFile(join(page.dir,'liberar-catalogo-claude'),'')
})

test('CAT-01 inicia o catálogo da conversa restaurada com seletor fechado',async t=>{
  const page=await pickerConversation(t,{catalogPending:'claude'})
  t.after(()=>writeFile(join(page.dir,'liberar-catalogo-claude'),'').catch(()=>{}))
  await waitCatalogActions(page,'claude','catalog-start',1)
  assert.equal(await page.eval(()=>!!document.querySelector('.model-catalog-menu:popover-open')),false)
  assert.equal((await catalogActions(page,'claude','catalog-end')).length,0)
  await writeFile(join(page.dir,'liberar-catalogo-claude'),'')
})

test('CAT-02 permite editar mensagem durante o pré-carregamento',async t=>{
  const page=await pickerConversation(t,{catalogPending:'claude'})
  t.after(()=>writeFile(join(page.dir,'liberar-catalogo-claude'),'').catch(()=>{}))
  await waitCatalogActions(page,'claude','catalog-start',1)
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  await page.type('Rascunho durante a descoberta')
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'Rascunho durante a descoberta')
  assert.equal((await catalogActions(page,'claude','catalog-end')).length,0)
  await writeFile(join(page.dir,'liberar-catalogo-claude'),'')
})

test('CAT-08 mostra lista persistida após reiniciar o processo do serviço',async t=>{
  const page=await pickerConversation(t)
  await openRealPicker(page)
  await waitFor(page,()=>document.querySelector('[data-model=opus]'))
  const traceBefore=(await catalogActions(page,'claude','catalog-end')).length
  await writeFile(join(page.dir,'segurar-catalogo-claude'),'')
  t.after(()=>writeFile(join(page.dir,'liberar-catalogo-claude'),'').catch(()=>{}))
  const {previous,current}=await page.restartService()
  assert.notEqual(current,previous)
  await openRealPicker(page)
  await waitFor(page,()=>document.querySelector('[data-model=opus]'))
  assert.equal((await catalogActions(page,'claude','catalog-end')).length,traceBefore)
  await writeFile(join(page.dir,'liberar-catalogo-claude'),'')
})

const catalogClockStart=1_800_000_000_000
async function setCatalogClock(page,elapsed){
  const now=catalogClockStart+elapsed
  await writeFile(join(page.dir,'catalog-clock'),String(now))
  await page.eval(now=>{Date.now=()=>now},now)
}
async function closeModelCatalog(page){
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.model-catalog-menu:popover-open, .picker-catalog'))
}

const effortLevelsShown=page=>page.eval(()=>[...document.querySelectorAll('.picker-effort-options [data-effort]')].map(option=>option.dataset.effort))
const effortLookups=async(page,action)=>(await transport(page)).filter(row=>row.action===action).map(row=>row.model)

async function waitEffortLookup(page,action,model){
  for(let attempt=0;attempt<250;attempt++){
    if((await effortLookups(page,action)).includes(model))return
    await new Promise(resolve=>setTimeout(resolve,25))
  }
  throw Error(`Esforço de ${model} não alcançou ${action}`)
}

async function selectEnhanced(page){
  await openRealPicker(page)
  await selectRealModel(page,'opencode','enhanced')
}

test('EFF-01 mostra níveis conhecidos na primeira renderização após restaurar o cache',async t=>{
  const page=await pickerConversation(t)
  await selectEnhanced(page)
  await waitFor(page,()=>document.querySelector('[data-effort=high]'))
  const before=await effortLookups(page,'effort-start')
  assert.deepEqual(before,['enhanced'])
  const {previous,current}=await page.restartService()
  assert.notEqual(current,previous)
  await openRealPicker(page)
  const selector=pickerModel('opencode','enhanced')
  await waitFor(page,selector=>document.querySelector(selector),selector)
  const firstFrame=await page.eval(selector=>new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{observer.disconnect();reject(Error('O modelo não foi selecionado'))},3000)
    const observer=new MutationObserver(()=>{
      if(document.querySelector(selector)?.closest('.picker-model-row').dataset.selected!=='true')return
      clearTimeout(timeout)
      observer.disconnect()
      resolve([...document.querySelectorAll('.picker-effort-options [data-effort]')].map(option=>option.dataset.effort))
    })
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-selected']})
    document.querySelector(selector).click()
  }),selector)
  assert.deepEqual(firstFrame,['medium','high'])
  assert.deepEqual(await effortLookups(page,'effort-start'),before)
})

test('EFF-06 sinaliza níveis desatualizados às vinte e quatro horas',async t=>{
  const page=await pickerConversation(t,{catalogClock:catalogClockStart})
  await selectEnhanced(page)
  await waitFor(page,()=>document.querySelector('[data-effort=high]'))
  await closeModelCatalog(page)
  await setCatalogClock(page,24*60*60_000)
  await writeFile(join(page.dir,'segurar-effort-enhanced'),'')
  t.after(()=>writeFile(join(page.dir,'liberar-effort-enhanced'),'').catch(()=>{}))
  await selectEnhanced(page)
  await waitFor(page,()=>document.querySelector('[data-effort-stale]'))
  assert.deepEqual(await effortLevelsShown(page),['medium','high'])
  assert.deepEqual(await effortLookups(page,'effort-end'),['enhanced'])
  await writeFile(join(page.dir,'liberar-effort-enhanced'),'')
  await waitFor(page,()=>!document.querySelector('[data-effort-stale]'))
})

test('EFF-12 trocar de agente limpa esforço e impede aplicar o modelo anterior',async t=>{
  const page=await pickerConversation(t)
  await openRealPicker(page)
  await choosePickerFilter(page,'opencode')
  await selectRealModel(page,'opencode','enhanced')
  await waitFor(page,()=>document.querySelector('[data-effort=high]'))
  await pick(page,pickerEffort('high'))
  assert.equal(await selectedEffort(page),'high')
  await choosePickerFilter(page,'codex')
  assert.deepEqual(await effortLevelsShown(page),[])
  assert.equal(await page.eval(()=>document.querySelector('.picker-effort').hasAttribute('data-awaiting-model')),true)
  assert.equal(await page.eval(selector=>document.querySelector(selector).disabled,reviewButton),true)
  assert.equal(await pickerSelected(page),null)
  await selectRealModel(page,'codex','gpt')
  assert.equal(await selectedEffort(page),'xhigh')
  await choosePickerFilter(page,'opencode')
  assert.equal(await pickerSelected(page),null)
  await selectRealModel(page,'opencode','enhanced')
  assert.equal(await selectedEffort(page),'medium')
  await closeModelCatalog(page)
  assert.match(await triggerText(page),/Claude Code/)
})

test('EFF-13 a espera pelo esforço não pisca nem reaparece em outro agente',async t=>{
  const page=await pickerConversation(t)
  await writeFile(join(page.dir,'segurar-effort-enhanced'),'')
  t.after(()=>writeFile(join(page.dir,'liberar-effort-enhanced'),'').catch(()=>{}))
  await openRealPicker(page)
  await selectRealModel(page,'claude','opus')
  await waitFor(page,()=>document.querySelector('[data-model=enhanced]'))
  const width=await page.eval(()=>document.querySelector('.picker-model-list').clientWidth)
  const frame=await page.eval(()=>new Promise(resolve=>{
    const observer=new MutationObserver(()=>{
      if(!document.querySelector('[data-model=enhanced][data-selected=true]'))return
      observer.disconnect()
      resolve([document.querySelector('.picker-model-list').clientWidth,document.querySelector('.picker-effort')?.textContent,
        !!document.querySelector('[data-effort]'),document.querySelector('.picker-footer button').disabled])
    })
    observer.observe(document.querySelector('.picker-catalog'),{attributes:true,subtree:true,childList:true})
    document.querySelector('[data-model=enhanced] .picker-model-select').click()
  }))
  assert.deepEqual(frame,[width,'Esforço',false,true])
  await waitFor(page,()=>document.querySelector('.picker-effort [role=status]')?.textContent==='Carregando…')
  await choosePickerFilter(page,'codex')
  await writeFile(join(page.dir,'liberar-effort-enhanced'),'')
  await waitEffortLookup(page,'effort-end','enhanced')
  assert.deepEqual(await effortLevelsShown(page),[])
  assert.equal(await page.eval(()=>document.querySelector('.picker-effort').hasAttribute('data-awaiting-model')),true)
  await selectRealModel(page,'codex','mini')
  assert.deepEqual(await effortLevelsShown(page),['low','medium'])
  assert.equal(await selectedEffort(page),'medium')
})

test('EFF-14 o filtro de outro agente oculta o esforço confirmado sem alterar a conversa',async t=>{
  const page=await pickerConversation(t)
  await selectEnhanced(page)
  await waitFor(page,()=>document.querySelector('[data-effort=high]'))
  await pick(page,pickerEffort('high'))
  await applyPicker(page)
  await waitFor(page,()=>!document.querySelector('.picker-catalog')&&document.querySelector('.picker-trigger b')?.textContent==='Enhanced')
  const applied=await triggerText(page)
  await openRealPicker(page)
  await pick(page,pickerEffort('medium'))
  await pick(page,pickerFilter('favorites'))
  await pick(page,pickerFilter('all'))
  assert.equal(await selectedEffort(page),'medium')
  await choosePickerFilter(page,'codex')
  assert.deepEqual(await effortLevelsShown(page),[])
  assert.equal(await triggerText(page),applied)
  await choosePickerFilter(page,'opencode')
  assert.deepEqual(await pickerSelected(page),['opencode','enhanced'])
  assert.equal(await selectedEffort(page),'high')
  assert.equal(await page.eval(selector=>document.querySelector(selector).disabled,reviewButton),true)
})

test('EFF-07 ignora níveis atrasados de modelo deixado para trás',async t=>{
  const page=await pickerConversation(t)
  await writeFile(join(page.dir,'segurar-effort-enhanced'),'')
  t.after(()=>writeFile(join(page.dir,'liberar-effort-enhanced'),'').catch(()=>{}))
  await selectEnhanced(page)
  await waitEffortLookup(page,'effort-start','enhanced')
  await selectRealModel(page,'opencode','fast')
  await waitFor(page,()=>document.querySelector('[data-effort=low]'))
  await page.eval(()=>{
    window.lateEffortOptions=[]
    const observer=new MutationObserver(()=>{
      if(document.querySelector('.picker-model-row[data-selected=true]')?.dataset.model==='fast'&&document.querySelector('[data-effort=high]'))
        window.lateEffortOptions.push('high')
    })
    observer.observe(document.querySelector('.picker-catalog'),{childList:true,subtree:true})
  })
  await writeFile(join(page.dir,'liberar-effort-enhanced'),'')
  await waitEffortLookup(page,'effort-end','enhanced')
  const target=await selectedConversation(page)
  for(let attempt=0;attempt<100;attempt++){
    const result=await packCommand(page,'chat.models',target,{provider:'opencode',catalogPolicy:'snapshot'})
    if(result.effortConfirmedAt?.enhanced!==undefined)break
    assert.notEqual(attempt,99,'O serviço precisa publicar o resultado atrasado')
    await new Promise(resolve=>setTimeout(resolve,20))
  }
  await page.eval(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  assert.deepEqual(await page.eval(()=>window.lateEffortOptions),[])
  assert.deepEqual(await effortLevelsShown(page),['low'])
  assert.equal(await page.eval(()=>document.querySelector('.picker-model-row[data-selected=true]').dataset.model),'fast')
})

async function failEnhanced(page){
  await writeFile(join(page.dir,'falhar-effort-enhanced'),'')
  await selectEnhanced(page)
  await waitFor(page,()=>document.querySelector('[data-effort-retry]'))
}

test('EFF-08 oferece tentativa e padrão explícito após falha de esforço',async t=>{
  const page=await pickerConversation(t)
  await failEnhanced(page)
  assert.match(await page.eval(()=>document.querySelector('.picker-effort [role=alert]').textContent),/Esforço indisponível/)
  assert.equal(await page.eval(()=>document.querySelector('[data-effort-default]').textContent),'Usar padrão do agente')
  assert.equal(await page.eval(selector=>document.querySelector(selector).disabled,reviewButton),true)
})

test('EFF-09 repete a descoberta de esforço somente para o modelo selecionado',async t=>{
  const page=await pickerConversation(t)
  await failEnhanced(page)
  await removeFile(join(page.dir,'falhar-effort-enhanced'))
  await pick(page,'[data-effort-retry]')
  await waitFor(page,()=>document.querySelector('[data-effort=high]'))
  assert.deepEqual(await effortLookups(page,'effort-start'),['enhanced','enhanced'])
  assert.deepEqual(await effortLevelsShown(page),['medium','high'])
})

test('EFF-10 aplica o modelo com esforço delegado após escolha explícita',async t=>{
  const page=await pickerConversation(t)
  await failEnhanced(page)
  await pick(page,'[data-effort-default]')
  await applyPicker(page)
  await waitFor(page,()=>document.querySelector('.picker-trigger').textContent.includes('Enhanced'))
  const saved=await withStore(page,store=>store.events(0).findLast(event=>event.kind==='chat.model').payload)
  assert.deepEqual([saved.provider,saved.model,saved.effort??null],['opencode','enhanced',null])
  assert.deepEqual(await effortLookups(page,'effort-start'),['enhanced'])
  await message(page,'AUTOR primeiro turno com padrão do agente')
  await waitFor(page,()=>document.querySelector('.assistant-author'))
  const sent=(await transport(page)).findLast(row=>row.action==='send')
  assert.deepEqual([sent.agent,sent.model,sent.effort],['opencode','enhanced',undefined])
})

test('EFF-11 apresenta zero níveis como uma descoberta concluída',async t=>{
  const page=await pickerConversation(t)
  await openRealPicker(page)
  await selectRealModel(page,'opencode','plain')
  await waitFor(page,selector=>document.querySelector(selector)?.disabled===false,reviewButton)
  assert.deepEqual(await effortLevelsShown(page),[])
  assert.equal(await page.eval(()=>!!document.querySelector('[data-effort-retry]')),false)
  await closeModelCatalog(page)
  await openRealPicker(page)
  await selectRealModel(page,'opencode','plain')
  await waitFor(page,selector=>document.querySelector(selector)?.disabled===false,reviewButton)
  assert.deepEqual(await effortLookups(page,'effort-start'),['plain'])
})

test('CAT-03 desenha lista conhecida na primeira renderização do menu',async t=>{
  const page=await pickerConversation(t)
  await openRealPicker(page)
  await waitFor(page,()=>document.querySelector('[data-model=opus]')&&document.querySelector('[data-model=gpt]'))
  await closeModelCatalog(page)
  const firstFrame=await page.eval(()=>new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{observer.disconnect();reject(Error('O catálogo não abriu'))},3000)
    const observer=new MutationObserver(()=>{
      if(!document.querySelector('.picker-catalog'))return
      clearTimeout(timeout)
      observer.disconnect()
      resolve([...document.querySelectorAll('.picker-model-row')].map(row=>row.dataset.model))
    })
    observer.observe(document.body,{childList:true,subtree:true})
    document.querySelector('.picker-trigger').click()
  }))
  assert.ok(firstFrame.includes('opus')&&firstFrame.includes('gpt'))
})

test('CAT-05 indica carregamento quando falta uma lista',async t=>{
  const page=await pickerConversation(t,{catalogPending:'codex'})
  t.after(()=>writeFile(join(page.dir,'liberar-catalogo-codex'),'').catch(()=>{}))
  await openRealPicker(page)
  await choosePickerFilter(page,'codex')
  await waitCatalogActions(page,'codex','catalog-start',1)
  await waitFor(page,()=>document.querySelector('.picker-note[role=status]')?.textContent==='Carregando modelos…')
  assert.deepEqual(await pickerNames(page),[])
  await writeFile(join(page.dir,'liberar-catalogo-codex'),'')
})

test('CAT-06 permite pesquisar a lista que chegou enquanto outro agente aguarda',async t=>{
  const page=await pickerConversation(t,{catalogPending:'codex'})
  t.after(()=>writeFile(join(page.dir,'liberar-catalogo-codex'),'').catch(()=>{}))
  await openRealPicker(page)
  await waitFor(page,()=>document.querySelector('[data-model=opus]'))
  await waitCatalogActions(page,'codex','catalog-start',1)
  await page.eval(()=>document.querySelector('.picker-search input').focus())
  await page.type('opus')
  await waitFor(page,()=>document.querySelectorAll('.picker-model-row').length===1)
  assert.deepEqual(await pickerNames(page),['Opus 4.6'])
  assert.equal((await catalogActions(page,'codex','catalog-end')).length,0)
  await writeFile(join(page.dir,'liberar-catalogo-codex'),'')
})

test('CAT-11 mantém a lista pesquisável quando uma atualização falha',async t=>{
  const page=await pickerConversation(t,{catalogClock:catalogClockStart})
  await openRealPicker(page)
  await waitFor(page,()=>document.querySelector('[data-model=opus]'))
  await closeModelCatalog(page)
  const oldQueries=(await catalogActions(page,'claude','catalog-end')).length
  await writeFile(join(page.dir,'falhar-catalogo-claude'),'')
  await setCatalogClock(page,30*60_000)
  await openRealPicker(page)
  await waitCatalogActions(page,'claude','catalog-end',oldQueries+1)
  await choosePickerFilter(page,'claude')
  await waitFor(page,()=>document.querySelector('[data-retry=claude]'))
  await page.eval(()=>document.querySelector('.picker-search input').focus())
  await page.type('opus')
  await waitFor(page,()=>document.querySelectorAll('.picker-model-row').length===1)
  assert.deepEqual(await pickerNames(page),['Opus 4.6'])
})

test('CAT-12 sinaliza a lista às vinte e quatro horas sem esconder os modelos',async t=>{
  const page=await pickerConversation(t,{catalogClock:catalogClockStart})
  await openRealPicker(page)
  await waitFor(page,()=>document.querySelector('[data-model=opus]'))
  await closeModelCatalog(page)
  await writeFile(join(page.dir,'falhar-catalogo-claude'),'')
  await setCatalogClock(page,24*60*60_000)
  await openRealPicker(page)
  await choosePickerFilter(page,'claude')
  await waitFor(page,()=>document.querySelector('[data-catalog-stale=claude]'))
  assert.ok((await pickerNames(page)).includes('Opus 4.6'))
})

test('CAT-13 substitui lista desatualizada e retira modelo removido',async t=>{
  const page=await pickerConversation(t,{catalogClock:catalogClockStart})
  await openRealPicker(page)
  await waitFor(page,()=>document.querySelector('[data-model=opus]'))
  await closeModelCatalog(page)
  await writeFile(join(page.dir,'catalog-removed-opus'),'')
  await setCatalogClock(page,30*60_000)
  await openRealPicker(page)
  await choosePickerFilter(page,'claude')
  await waitFor(page,()=>!document.querySelector('[data-model=opus]')&&document.querySelector('[data-model=sonnet]'))
  assert.deepEqual(await pickerNames(page),['Sonnet 4.6','Shared Claude'])
})

test('CAT-14 oferece nova tentativa após falha sem lista anterior',async t=>{
  const page=await pickerConversation(t)
  await writeFile(join(page.dir,'falhar-catalogo-codex'),'')
  await openRealPicker(page)
  await choosePickerFilter(page,'codex')
  await waitFor(page,()=>document.querySelector('[data-retry=codex]'))
  assert.equal(await page.eval(()=>document.querySelector('[data-retry=codex]').textContent),'Tentar novamente')
  assert.deepEqual(await pickerNames(page),[])
})

test('CAT-15 tenta novamente somente o catálogo do agente acionado',async t=>{
  const page=await pickerConversation(t)
  await writeFile(join(page.dir,'falhar-catalogo-codex'),'')
  await openRealPicker(page)
  await choosePickerFilter(page,'codex')
  await waitFor(page,()=>document.querySelector('[data-retry=codex]'))
  const others=['claude','opencode','copilot']
  await Promise.all(others.map(provider=>waitCatalogActions(page,provider,'catalog-end',1)))
  const countOther=()=>Promise.all(others.map(async provider=>(await catalogActions(page,provider,'catalog-start')).length))
  const before=await countOther()
  await removeFile(join(page.dir,'falhar-catalogo-codex'))
  await pick(page,'[data-retry=codex]')
  await waitFor(page,()=>document.querySelector('[data-model=gpt]'))
  assert.deepEqual(await countOther(),before)
  assert.equal((await catalogActions(page,'codex','catalog-start')).length,2)
})

test('CAT-16 retira o catálogo anterior do seletor ao detectar outro perfil',async t=>{
  const page=await pickerConversation(t)
  await openRealPicker(page)
  await choosePickerFilter(page,'claude')
  await waitFor(page,()=>document.querySelector('[data-model=opus]'))
  const oldCount=(await catalogActions(page,'claude','catalog-start')).length
  const target=await selectedConversation(page)
  await writeFile(join(page.dir,'segurar-perfil-original'),'')
  await writeFile(join(page.dir,'segurar-perfil-novo'),'')
  t.after(()=>Promise.all(['original','novo'].map(name=>writeFile(join(page.dir,'liberar-perfil-'+name),'').catch(()=>{}))))
  const oldReply=packCommand(page,'chat.models',target,{provider:'claude',catalogPolicy:'retry'})
  await waitCatalogActions(page,'claude','catalog-start',oldCount+1)
  await writeFile(join(page.dir,'catalog-profile'),'novo')
  await packCommand(page,'providers.detect',page.scope)
  await waitFor(page,()=>!document.querySelector('[data-model=opus]'))
  assert.deepEqual(await pickerNames(page),[])
  await writeFile(join(page.dir,'liberar-perfil-novo'),'')
  await waitFor(page,()=>document.querySelector('[data-model=novo-perfil]'))
  await writeFile(join(page.dir,'liberar-perfil-original'),'')
  assert.equal((await oldReply).models,undefined)
  assert.deepEqual(await pickerNames(page),['Modelo Novo Perfil'])
})

test('CAT-10 não sonda por idade enquanto o seletor permanece fechado',async t=>{
  const page=await pickerConversation(t,{catalogClock:catalogClockStart})
  await openRealPicker(page)
  const providers=['claude','codex','opencode','copilot']
  await Promise.all(providers.map(provider=>waitCatalogActions(page,provider,'catalog-end',1)))
  await closeModelCatalog(page)
  const count=()=>Promise.all(providers.map(async provider=>(await catalogActions(page,provider,'catalog-start')).length))
  const before=await count()
  await setCatalogClock(page,24*60*60_000)
  await new Promise(resolve=>setTimeout(resolve,1100))
  assert.deepEqual(await count(),before)
})

test('VAL-03 mostra o padrão efetivo de cada conversa Codex no Compose',async t=>{
  const page=await pickerConversation(t),first=await selectedConversation(page)
  await newTab(page,'Nova sessão')
  await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 2'))
  const second=await selectedConversation(page)
  await withStore(page,store=>{
    for(const [target,thread] of [[first,'catalog-default-a'],[second,'catalog-default-b']]){
      store.sql.prepare("UPDATE chat_sessions SET provider='codex',thread_id=? WHERE id=?").run(thread,target.sessionId)
      store.append({target,operationId:thread},'session.provider',{provider:'codex'})
    }
  })
  await page.restart()
  await openRealPicker(page)
  await waitFor(page,()=>document.querySelector('.picker-trigger b')?.textContent==='GPT-5.4 mini')
  assert.match(await triggerText(page),/GPT-5\.4 mini\s*·\s*Médio/)
  await closeModelCatalog(page)
  const firstTab=tabKey({kind:'session',target:first})
  await page.eval(key=>[...document.querySelectorAll('.workspace-tab')]
    .find(tab=>tab.dataset.tabKey===key).querySelector('[role=tab]').click(),firstTab)
  await waitFor(page,key=>document.querySelector('.workspace-tab[data-selected=true]')?.dataset.tabKey===key,firstTab)
  await openRealPicker(page)
  await waitFor(page,()=>document.querySelector('.picker-trigger b')?.textContent==='GPT-5.4')
  assert.match(await triggerText(page),/GPT-5\.4\s*·\s*Muito alto/)
})

test('PKT23 seleção aplicada e primeiro envio usam o modelo e esforço escolhidos',async t=>{
  const page=await pickerConversation(t)
  await openRealPicker(page)
  await selectRealModel(page,'claude','opus')
  await pick(page,pickerEffort('medium'))
  await applyPicker(page)
  await waitFor(page,()=>!document.querySelector('.model-catalog-menu:popover-open')&&document.querySelector('.picker-trigger').textContent.includes('Opus 4.6'))
  assert.match(await triggerText(page),/Claude Code\s*·\s*Opus 4.6\s*·\s*Médio/)
  const applied=await withStore(page,store=>store.events(0).findLast(event=>event.kind==='chat.model').payload)
  assert.deepEqual([applied.model,applied.modelLabel,applied.effort],['opus','Opus 4.6','medium'])
  await message(page,'AUTOR seleção inicial')
  await waitFor(page,()=>!!document.querySelector('.assistant-author[data-provider=claude]'))
  const sent=(await transport(page)).find(row=>row.text==='AUTOR seleção inicial')
  assert.deepEqual([sent.agent,sent.model,sent.effort],['claude','opus','medium'])
  await openRealPicker(page)
  await selectRealModel(page,'claude','sonnet')
  await applyPicker(page)
  await waitFor(page,()=>document.querySelector('.picker-trigger').textContent.includes('Sonnet 4.6'))
  await message(page,'AUTOR configuração local')
  const log=await transport(page)
  const next=log.find(row=>row.text==='AUTOR configuração local')
  if(!next)await waitFor(page,()=>document.querySelector('.history-scroll')?.textContent.includes('Resposta de configuração local'))
  const updated=(await transport(page)).find(row=>row.text==='AUTOR configuração local')
  assert.deepEqual([updated.thread,updated.model,updated.effort],[sent.thread,'sonnet','medium'])
  if(process.env.MIRAI_PICKER_CAPTURES){
    const target=await selectedConversation(page)
    await page.resize([900,620])
    await loadComposerFixture(page)
    await page.eval((target,applied)=>window.miraiComposerFixture.mountAppliedPicker(target,applied.model,applied.modelLabel,applied.effort),target,applied)
    await waitFor(page,()=>document.querySelector('#composer-fixture .picker-trigger')?.textContent.includes('Médio'))
    await pickerCapture(page,'selecao-aplicada')
  }
})

test('PICKER-C08 Mostra dois campos quando effort está ausente',async t=>{
  const page=await pickerConversation(t)
  await openRealPicker(page)
  await selectRealModel(page,'opencode','modelo-opencode')
  await applyPicker(page)
  await waitFor(page,()=>document.querySelector('.picker-trigger').textContent.includes('Modelo opencode'))
  const text=await triggerText(page)
  assert.match(text,/OpenCode\s*·\s*Modelo opencode$/)
  assert.equal(text.split('·').length,2)
})
test('PICKER-C09 Fechar descarta escolhas pendentes',async t=>{
  const page=await pickerConversation(t)
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  await page.type('rascunho mantido durante a seleção')
  for(const dismiss of [()=>page.key('Escape'),()=>pick(page,'.composer-field textarea')]){
    await openRealPicker(page)
    await selectRealModel(page,'codex','gpt')
    await t.waitFor(async()=>assert.deepEqual(await pickerSelected(page),['codex','gpt']))
    await dismiss()
    await waitFor(page,selector=>!document.querySelector(selector),picker)
    assert.match(await triggerText(page),/Claude Code/)
    await openRealPicker(page)
    await waitFor(page,selector=>document.activeElement.matches(selector),pickerSearch)
    await page.key('Enter')
    assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'rascunho mantido durante a seleção')
    assert.equal(await page.eval(()=>document.querySelectorAll('.user-bubble').length),0)
    assert.notDeepEqual(await pickerSelected(page),['codex','gpt'])
    await page.key('Escape')
    await waitFor(page,selector=>!document.querySelector(selector),picker)
  }
})
test('PICKER-C10 Esc devolve foco ao botão do composer',async t=>{
  const page=await pickerConversation(t)
  await openRealPicker(page)
  await waitFor(page,selector=>document.activeElement.matches(selector),pickerSearch)
  await page.key('Escape')
  assert.equal(await page.eval(selector=>document.activeElement.matches(selector),realPickerTrigger),true)
})
test('PICKER-C16 Estrela persiste por agente modelo e perfil após reabrir',async t=>{
  const page=await pickerConversation(t)
  await openRealPicker(page)
  const star='.picker-model-row[data-provider=codex][data-model=gpt] [data-picker-star]'
  await waitFor(page,selector=>document.querySelector(selector),star)
  await page.eval(selector=>document.querySelector(selector).click(),star)
  assert.equal(await page.eval(selector=>document.querySelector(selector).getAttribute('aria-pressed'),star),'true')
  await page.restart()
  await waitFor(page,selector=>document.querySelector(selector),realPickerTrigger)
  await openRealPicker(page)
  await waitFor(page,selector=>document.querySelector(selector+'[aria-pressed=true]'),pickerFilter('favorites'))
  assert.deepEqual(await pickerNames(page),['GPT-5.4'])
  await pick(page,pickerFilter('all'))
  const shared='.picker-model-row[data-provider=codex][data-model=shared] [data-picker-star]'
  const other='.picker-model-row[data-provider=claude][data-model=shared] [data-picker-star]'
  for(const checked of ['true','false']){
    await page.eval(selector=>document.querySelector(selector).click(),shared)
    assert.equal(await page.eval(selector=>document.querySelector(selector).getAttribute('aria-pressed'),shared),checked)
    assert.equal(await page.eval(selector=>document.querySelector(selector).getAttribute('aria-pressed'),other),'false')
  }
  await page.restart()
  await openRealPicker(page)
  await waitFor(page,selector=>document.querySelector(selector+'[aria-pressed=true]'),pickerFilter('favorites'))
  assert.deepEqual(await pickerNames(page),['GPT-5.4'])
})
test('PICKER-C42 Confirmar fecha picker e mostra andamento no chat',async t=>{
  const page=await pickerConversation(t)
  await message(page,'AUTOR transferência')
  await waitFor(page,()=>document.querySelector('.assistant-author[data-provider=claude]'))
  await writeFile(join(page.dir,'picker-pause-delivery'),'')
  t.after(()=>writeFile(join(page.dir,'picker-release-delivery'),'').catch(()=>{}))
  await openRealReview(page)
  await confirmRealReview(page,'history')
  await waitFor(page,()=>document.querySelector('.picker-handoff-status[data-state=pending]'))
  assert.equal(await page.eval(selector=>!!document.querySelector(selector),picker),false)
  assert.match(await page.eval(()=>document.querySelector('.picker-handoff-status[data-state=pending]').textContent),/Enviando o histórico/)
  await t.waitFor(async()=>assert.match((await transport(page)).find(row=>row.action==='send'&&row.agent==='codex')?.text??'',/Read the preserved conversation/))
  assert.match(await triggerText(page),/Claude Code/)
  await writeFile(join(page.dir,'picker-release-delivery'),'')
  await waitFor(page,()=>document.querySelector('.picker-handoff-status[data-state=delivered]'))
  assert.match(await triggerText(page),/Codex\s*·\s*GPT-5.4\s*·\s*Muito alto/)
})

test('PICKER-C49 Mostra configuração do destino somente após entrega',async t=>{
  const page=await pickerConversation(t)
  await message(page,'AUTOR prepare resumo')
  await waitFor(page,()=>document.querySelector('.assistant-author'))
  await writeFile(join(page.dir,'picker-pause-delivery'),'')
  t.after(()=>writeFile(join(page.dir,'picker-release-delivery'),'').catch(()=>{}))
  await openRealReview(page)
  await confirmRealReview(page,'summary')
  await waitFor(page,()=>document.querySelector('.picker-handoff-status[data-state=pending]'))
  assert.match(await triggerText(page),/Claude Code/)
  await writeFile(join(page.dir,'picker-release-delivery'),'')
  await waitFor(page,()=>document.querySelector('.picker-handoff-status[data-state=delivered] blockquote'))
  assert.match(await triggerText(page),/Codex\s*·\s*GPT-5.4\s*·\s*Muito alto/)
  const sends=(await transport(page)).filter(row=>row.action==='send'&&row.agent==='codex')
  assert.equal(sends.length,1)
  assert.match(sends[0].text,/prepare resumo/)
  assert.deepEqual([sends[0].model,sends[0].effort],['gpt','xhigh'])
})

test('PICKER-C63 Mantém modelo registrado fora do catálogo',async t=>{
  const page=await pickerConversation(t),target=await selectedConversation(page)
  await withStore(page,store=>store.append({target,operationId:'stored-missing-model'},'chat.model',{model:'fora-do-catálogo',effort:'medium'}))
  await waitFor(page,()=>document.querySelector('.picker-trigger').textContent.includes('fora-do-catálogo'))
  await openRealPicker(page)
  await selectRealModel(page,'claude','opus')
  assert.match(await triggerText(page),/Claude Code\s*·\s*fora-do-catálogo\s*·\s*Médio/)
  await page.key('Escape')
  assert.match(await triggerText(page),/fora-do-catálogo/)
})
test('PICKER-C65 Resposta atrasada não afeta outra conversa',async t=>{
  const page=await pickerConversation(t)
  await writeFile(join(page.dir,'segurar-catalogo'),'')
  t.after(()=>writeFile(join(page.dir,'liberar-catalogo'),'').catch(()=>{}))
  await openRealPicker(page)
  await waitFor(page,()=>document.querySelector('.picker-note[role=status]')?.textContent==='Carregando modelos…')
  await page.key('Escape')
  await newTab(page,'Nova sessão')
  await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 2'))
  await writeFile(join(page.dir,'liberar-catalogo'),'')
  assert.match(await triggerText(page),/Claude Code/)
  assert.equal(await page.eval(selector=>!!document.querySelector(selector),picker),false)
  await openRealPicker(page)
  await selectRealModel(page,'codex','gpt')
  await applyPicker(page)
  await waitFor(page,()=>document.querySelector('.picker-trigger').textContent.includes('GPT-5.4'))
  const applied=await withStore(page,store=>store.events(0).filter(event=>event.kind==='chat.model'))
  const sessions=await withStore(page,store=>store.events(0).filter(event=>event.kind==='session.opened'))
  assert.deepEqual(applied.map(event=>event.target.sessionId),[sessions[1].target.sessionId])
})
test('PICKER-C67 Recuperação não reinicia outro catálogo',async t=>{
  const page=await pickerConversation(t)
  await writeFile(join(page.dir,'falhar-catalogo-codex'),'')
  await openRealPicker(page)
  await waitFor(page,()=>document.querySelector('[data-retry=codex]'))
  await waitFor(page,()=>document.querySelector('.picker-model-row[data-provider=claude]'))
  await removeFile(join(page.dir,'falhar-catalogo-codex'))
  await page.eval(()=>document.querySelector('[data-retry=codex]').click())
  await waitFor(page,()=>document.querySelector('.picker-model-row[data-provider=codex]'))
  const requests=(await transport(page)).filter(row=>row.action==='catalog-start'&&row.kind==='models')
  assert.equal(requests.filter(row=>row.agent==='codex').length,2)
  assert.equal(requests.filter(row=>row.agent==='claude').length,1)
})
test('PICKER-C52 Recupera pelo histórico depois de tentar resumo novamente',async t=>{
  const page=await pickerConversation(t)
  await message(page,'AUTOR contexto em disco')
  await waitFor(page,()=>document.querySelector('.assistant-author'))
  await writeFile(join(page.dir,'picker-quota'),'')
  await openRealReview(page)
  await confirmRealReview(page,'summary')
  await waitFor(page,()=>document.querySelector('.picker-handoff-status[data-state=rejected]'))
  assert.match(await triggerText(page),/Claude Code/)
  assert.match(await page.eval(()=>document.querySelector('.picker-handoff-status').textContent),/informou que está sem cota/)
  await handoffButton(page,'Tentar resumo novamente')
  await t.waitFor(async()=>assert.equal((await transport(page)).filter(row=>row.action==='summary').length,2))
  await waitFor(page,()=>document.querySelector('.picker-handoff-status[data-state=rejected]'))
  await handoffButton(page,'Usar histórico')
  await waitFor(page,()=>document.querySelector('.picker-review'))
  assert.equal(await pendingReviewMode(page),'history')
  assert.equal((await transport(page)).filter(row=>row.action==='send'&&row.agent==='codex').length,0)
  await confirmRealReview(page)
  await waitFor(page,()=>document.querySelector('.picker-handoff-status[data-state=delivered]'))
  const log=await transport(page)
  assert.equal(log.filter(row=>row.action==='summary').length,2)
  assert.match(log.find(row=>row.action==='send'&&row.agent==='codex').text,/contexto em disco/)
})

test('PICKER-C61 Retomada aplica o destino escolhido e oferece nova conversa se a retomada falhar',async t=>{
  const page=await pickerConversation(t)
  await message(page,'AUTOR primeira conversa')
  await waitFor(page,()=>document.querySelector('.assistant-author'))
  const initial=(await transport(page)).find(row=>row.action==='open'&&row.agent==='claude')
  await openRealReview(page)
  await confirmRealReview(page,'history')
  await waitFor(page,()=>document.querySelector('.picker-trigger').textContent.includes('GPT-5.4'))
  await openRealReview(page,'claude','sonnet')
  assert.match(await page.eval(()=>document.querySelector('.picker-review-route').textContent),/Retomar conversaClaude CodeSonnet 4.6 · Médio/)
  await writeFile(join(page.dir,'falha-retomada'),'')
  await confirmRealReview(page,'history')
  try{await waitFor(page,()=>document.querySelector('.picker-handoff-status[data-state=resume_failed]'))}
  catch(error){
    const state=await withStore(page,store=>store.events(0).filter(event=>event.kind.startsWith('handoff.')).map(event=>[event.kind,event.payload]))
    const attempts=await withStore(page,store=>store.sql.prepare('SELECT state,requested_thread FROM agent_handoffs').all())
    const alert=await page.eval(()=>[...document.querySelectorAll('[role=alert]')].map(node=>node.textContent))
    const log=(await transport(page)).slice(-9).map(row=>[row.action,row.agent,row.resume])
    throw Error(JSON.stringify({state,attempts,alert,log}),{cause:error})
  }
  assert.match(await triggerText(page),/Codex/)
  await handoffButton(page,'Revisar nova conversa')
  await waitFor(page,()=>document.querySelector('.picker-review-route')?.textContent.includes('Nova conversa'))
  assert.equal(await pendingReviewMode(page),undefined)
  await confirmRealReview(page,'history')
  await waitFor(page,()=>document.querySelector('.picker-trigger').textContent.includes('Sonnet 4.6'))
  const log=await transport(page)
  const attempts=log.filter(row=>row.agent==='claude'&&row.action==='openAttempt')
  const output=log.filter(row=>row.agent==='claude'&&row.action==='send').at(-1)
  assert.deepEqual(attempts.map(row=>row.resume),[null,initial.thread,null])
  assert.deepEqual([output.model,output.effort],['sonnet','medium'])
  assert.notEqual(output.thread,initial.thread)
  await page.restart()
  await waitFor(page,()=>document.querySelector('.picker-trigger')?.textContent.includes('Sonnet 4.6'))
  assert.match(await page.eval(()=>document.querySelector('.conversation-body').textContent),/AUTOR primeira conversa/)
})
test('PKT23 entrega incerta reinicia bloqueada e só concede troca após comprovante',async t=>{
  const page=await pickerConversation(t)
  await message(page,'AUTOR entrega com recibo tardio')
  await waitFor(page,()=>document.querySelector('.assistant-author'))
  await writeFile(join(page.dir,'picker-drop-receipt'),'')
  await openRealReview(page)
  await confirmRealReview(page,'history')
  await waitFor(page,()=>document.querySelector('.picker-handoff-status[data-state=uncertain]'))
  await page.restart()
  await waitFor(page,()=>document.querySelector('.picker-handoff-status[data-state=uncertain]'))
  assert.match(await triggerText(page),/Claude Code/)
  assert.equal(await page.eval(selector=>document.querySelector(selector).disabled,realPickerTrigger),true)
  await handoffButton(page,'Conferir entrega')
  await waitFor(page,()=>document.querySelector('.picker-handoff-status [role=alert]'))
  await writeFile(join(page.dir,'comprovante-disponivel'),'')
  await handoffButton(page,'Conferir entrega')
  await waitFor(page,()=>document.querySelector('.picker-trigger').textContent.includes('GPT-5.4'))
  assert.equal((await transport(page)).filter(row=>row.action==='send'&&row.agent==='codex').length,1)
})
test('PKT23 revisão vencida reabre com o destino e exige novo modo',async t=>{
  const page=await pickerConversation(t)
  await message(page,'AUTOR revisão com novos registros')
  await waitFor(page,()=>document.querySelector('.assistant-author'))
  await openRealReview(page)
  const target=await selectedConversation(page)
  await withStore(page,store=>store.append({target,operationId:'review-context-update'},'chat.message',{role:'user',text:'Novo contexto confirmado'}))
  await confirmRealReview(page,'history')
  await waitFor(page,()=>document.querySelector('.picker-review .primary')?.disabled===true&&document.querySelector('.picker-review input:checked')===null)
  assert.match(await page.eval(()=>document.querySelector('.picker-review-route').textContent),/CodexGPT-5.4 · Muito alto/)
  assert.equal((await transport(page)).filter(row=>row.action==='send'&&row.agent==='codex').length,0)
  await confirmRealReview(page,'history')
  await waitFor(page,()=>document.querySelector('.picker-trigger').textContent.includes('GPT-5.4'))
  const send=(await transport(page)).find(row=>row.action==='send'&&row.agent==='codex')
  assert.match(send.text,/Novo contexto confirmado/)
})

test('PICKER-C32 Restaura níveis do modelo ACP confirmado ao reabrir',async t=>{
  const page=await desktop(t,'picker-acp')
  await openRealPicker(page)
  await selectRealModel(page,'opencode','enhanced')
  await waitFor(page,()=>document.querySelector('[data-effort=medium][aria-checked=false]'))
  await pick(page,pickerEffort('medium'))
  await applyPicker(page)
  await waitFor(page,()=>document.querySelector('.picker-trigger').textContent.includes('Enhanced'))
  await page.restart()
  await openRealPicker(page)
  await waitFor(page,()=>document.querySelector('[data-effort=medium][aria-checked=true]'))
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('[data-effort]')].map(option=>option.dataset.effort)),['medium','high'])
  await pick(page,pickerEffort('high'))
  await applyPicker(page)
  await waitFor(page,()=>document.querySelector('.picker-trigger').textContent.includes('Alto'))
  const target=await selectedConversation(page)
  const {current,currentEffort}=await packCommand(page,'chat.models',target,{provider:'opencode',model:'enhanced'})
  assert.deepEqual([current,currentEffort],['enhanced','high'])
})

test('PICKER-C33 Corrige no picker depois da rejeição do esforço',async t=>{
  const page=await pickerConversation(t)
  await openRealPicker(page)
  await selectRealModel(page,'claude','opus')
  await applyPicker(page)
  await waitFor(page,()=>document.querySelector('.picker-trigger').textContent.includes('Opus 4.6'))
  await message(page,'AUTOR esforço ajustável')
  await waitFor(page,()=>document.querySelector('.assistant-author'))
  await writeFile(join(page.dir,'picker-reject-effort'),'')
  await openRealPicker(page)
  await pick(page,pickerEffort('low'))
  await applyPicker(page)
  await waitFor(page,()=>document.querySelector('.picker-footer [role=alert]')?.textContent.includes('rejeitou o esforço'))
  assert.match(await triggerText(page),/Opus 4.6\s*·\s*Alto/)
  await removeFile(join(page.dir,'picker-reject-effort'))
  await pick(page,pickerEffort('medium'))
  await applyPicker(page)
  await waitFor(page,()=>document.querySelector('.picker-trigger').textContent.includes('Médio'))
})

test('PICKER-C54 Recupera uma rejeição de histórico pelo catálogo ou pelo resumo',async t=>{
  const page=await pickerConversation(t)
  await message(page,'AUTOR histórico acima da janela')
  await waitFor(page,()=>document.querySelector('.assistant-author'))
  await writeFile(join(page.dir,'picker-context'),'')
  await openRealReview(page)
  await confirmRealReview(page,'history')
  await waitFor(page,()=>document.querySelector('.picker-handoff-status[data-state=rejected]'))
  assert.match(await page.eval(()=>document.querySelector('.picker-handoff-status').textContent),/excede a janela de contexto/)
  const attempted=(await transport(page)).filter(row=>row.action==='send'&&row.agent==='codex').length
  await handoffButton(page,'Escolher outro modelo')
  await waitFor(page,selector=>document.querySelector(selector+'[aria-pressed=true]'),pickerFilter('codex'))
  await waitFor(page,()=>document.querySelector('.picker-model-row[data-provider=codex]'))
  assert.deepEqual(await pickerNames(page),['GPT-5.4','GPT-5.4 mini','Shared Codex'])
  await waitFor(page,()=>document.activeElement.matches('.picker-search input'))
  await page.key('Escape')
  await waitFor(page,selector=>!document.querySelector(selector),picker)
  await handoffButton(page,'Usar resumo')
  await waitFor(page,()=>document.querySelector('.picker-review'))
  assert.equal(await pendingReviewMode(page),'summary')
  assert.equal((await transport(page)).filter(row=>row.action==='send'&&row.agent==='codex').length,attempted)
  await removeFile(join(page.dir,'picker-context'))
  await confirmRealReview(page)
  await waitFor(page,()=>document.querySelector('.picker-handoff-status[data-state=delivered] blockquote'))
})

test('PICKER-C65 Configuração atrasada é aplicada apenas à conversa de origem',async t=>{
  const page=await pickerConversation(t)
  const original=await selectedConversation(page)
  await openRealPicker(page)
  await selectRealModel(page,'codex','gpt')
  await writeFile(join(page.dir,'segurar-catalogo'),'')
  t.after(()=>writeFile(join(page.dir,'liberar-catalogo'),'').catch(()=>{}))
  await applyPicker(page)
  await waitFor(page,selector=>document.querySelector(selector)?.textContent.includes('Carregando'),reviewButton)
  await pick(page,'.composer-field textarea')
  await newTab(page,'Nova sessão')
  await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 2'))
  await writeFile(join(page.dir,'liberar-catalogo'),'')
  await t.waitFor(async()=>{
    const confirmed=await withStore(page,store=>store.events(0).filter(event=>event.kind==='chat.model'))
    assert.deepEqual(confirmed.map(event=>event.target.sessionId),[original.sessionId])
  })
  assert.match(await triggerText(page),/Claude Code/)
  assert.equal(await page.eval(selector=>!!document.querySelector(selector),picker),false)
})

test('PICKER-C66 Composer desconectado mantém a configuração e bloqueia o picker',async t=>{
  const page=await pickerConversation(t),target=await selectedConversation(page)
  await loadComposerFixture(page)
  await page.eval(target=>window.miraiComposerFixture.mountAppliedPicker(target,'opus','Opus 4.6','medium',false),target)
  await waitFor(page,selector=>document.querySelector(selector+':disabled'),pickerTrigger)
  await page.eval(selector=>document.querySelector(selector).click(),pickerTrigger)
  assert.equal(await page.eval(selector=>!!document.querySelector(selector),picker),false)
  assert.match(await page.eval(selector=>document.querySelector(selector).textContent,pickerTrigger),/Claude Code·Opus 4.6·Médio/)
})

async function activeSessionFixture(t){
  const {page,origin}=await packActivityPage(t,'native-commands')
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  return {page,origin}
}

const visibleTranscript=(page,expected)=>waitFor(page,values=>{
  const rows=[...document.querySelectorAll('.timeline-row')]
  const text=rows.map(row=>(row.querySelector('.user-bubble')??row.querySelector('.md-block')??row).textContent.trim())
  const found=values.map(value=>text.indexOf(value))
  return found.every((position,i)=>position>=0&&(i===0||position>found[i-1])) && values.every(value=>text.filter(row=>row===value).length===1)
},expected)

const activityEntry=title=>`.nav-activity:has(.nav-activity-link:is([title="${title}"],[title^="${title} (Alt+"]))`
const activityButton=title=>activityEntry(title)+' .nav-activity-link'
async function waitActivityExpansion(page,title,expanded){
  await waitFor(page,(selector,expanded)=>document.querySelector(selector)?.getAttribute('aria-expanded')===String(expanded),activityButton(title),expanded)
}

test('Abas do explorador acompanham a largura e preservam o foco ao reabrir',async t=>{
  const page=await desktop(t)
  await page.resize([1600,840])
  await waitFor(page,()=>document.querySelector('.explorer-resizer') && document.querySelector('.workspace-tab[data-selected=true]'))
  const state=()=>page.eval(()=>{
    const tab=document.querySelector('.explorer-tab[aria-selected=true]')
    const center=document.querySelector('.workspace-tab[data-selected=true]')
    const rect=el=>el.getBoundingClientRect()
    return {
      labels:[...document.querySelectorAll('.explorer-tab-label')].filter(el=>el.getClientRects().length).map(el=>el.textContent),
      aligned:rect(tab).top===rect(center).top && rect(tab).bottom===rect(center).bottom,
      attached:rect(tab).bottom===rect(document.querySelector('.explorer-scroll')).top,
      curved:['::before','::after'].every(side=>getComputedStyle(tab,side).backgroundImage.startsWith('radial-gradient(')),
      fixed:document.querySelectorAll('.explorer-tabs button').length===3 && !document.querySelector('.explorer-tabs .tab-close'),
    }
  })
  const expected={aligned:true,attached:true,curved:true,fixed:true}
  assert.deepEqual(await state(),{...expected,labels:['Arquivos']})
  await clickCenter(page,'.explorer-tab[title="Arquivos"]')
  await page.chord('Mod+F')
  await waitFor(page,()=>document.activeElement.matches('.explorer-search input'))
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.explorer-search') && document.activeElement.matches('.tree-head-toggle'))
  for(const [key,width,labels] of [['Home','560',['Arquivos','Alterações','Verificações']],['End','240',['Arquivos']]]){
    await page.eval(()=>document.querySelector('.explorer-resizer').focus())
    await page.chord(key)
    await waitFor(page,w=>document.querySelector('.explorer-resizer').ariaValueNow===w,width)
    assert.deepEqual(await state(),{...expected,labels})
  }
  await clickCenter(page,'.explorer-tab[title="Alterações"]')
  await waitFor(page,()=>document.querySelector('.explorer-tab[title="Alterações"][aria-selected=true]'))
  assert.deepEqual(await state(),{...expected,labels:['Alterações']})
  await page.chord('ArrowRight')
  const active='.explorer-tab[title="Verificações"][aria-selected=true]:focus'
  await waitFor(page,s=>document.querySelector(s),active)
  assert.deepEqual(await state(),{...expected,labels:['Verificações']})
  await clickCenter(page,'.window-titlebar [data-explorer-toggle]')
  await waitFor(page,()=>document.querySelector('[data-explorer-toggle][aria-expanded=false]'))
  await clickCenter(page,'[data-explorer-toggle]')
  await waitFor(page,s=>document.querySelector(s),active)
  const [x,y]=await page.eval(()=>{
    const box=document.querySelector('.explorer-tab[title="Arquivos"]').getBoundingClientRect()
    return [box.left+box.width/2,box.top+box.height/2]
  })
  await page.clickAt(x,y,1,'right')
  await waitFor(page,()=>document.querySelector('.context-menu:popover-open [role=menuitem]:focus'))
  await page.key('Enter')
  await waitFor(page,()=>document.activeElement.matches('.explorer-search input'))
  assert.ok(await page.eval(()=>document.querySelector('.explorer-tab[aria-selected=true]').title==='Arquivos'))
})

test('As linhas selecionadas de atividade, sessão e terminal mantêm o destaque ao passar o mouse',async t=>{
  const page=await desktop(t)
  const paint=selector=>page.eval(selector=>{
    const button=document.querySelector(selector)
    const style=getComputedStyle(button)
    return [style.color,style.backgroundColor,getComputedStyle(button.parentElement).backgroundColor]
  },selector)
  async function hover(selector){
    const [x,y]=await page.eval(selector=>{
      const rect=document.querySelector(selector).getBoundingClientRect()
      return [rect.x+rect.width/2,rect.y+rect.height/2]
    },selector)
    await page.moveAt(x,y)
    await waitFor(page,s=>document.querySelector(s).matches(':hover'),selector)
    await page.eval(s=>Promise.all(document.querySelector(s).getAnimations().map(a=>a.finished)).then(()=>true),selector)
  }
  async function check(link){
    const current=link+'[aria-current=page]'
    await waitFor(page,s=>document.querySelector(s),current)
    const before=await paint(current)
    await hover(current)
    assert.deepEqual(await paint(current),before)
    await page.moveAt(1,1)
  }
  await check('.nav-activity-link')
  await check(sessionLink)
  await sidebarTerminal(page)
  await check(terminalLink)
  const inactive=await paint(sessionLink)
  await hover(sessionLink)
  assert.notDeepEqual(await paint(sessionLink),inactive)
})

test('NAV-10 exibir a atividade no topo preserva a ordem manual ao trocar e reabrir',async t=>{
  const page=await desktop(t)
  const position='[data-preference="activityPosition"]'
  const entries=()=>page.eval(()=>[...document.querySelectorAll('.nav-activity-title')].map(el=>el.textContent))
  const saved=()=>page.eval(()=>localStorage.getItem('mirai.activityOrder.v1'))
  const showActivities=()=>page.eval(()=>document.querySelector('.activity-rail button[title^="Atividades"]').click())
  for(const title of ['Pesquisa','Revisão']){
    await packCommand(page,'workspace.create',{environmentId:page.scope.environmentId},{title,selection:[],accessMode:'full-access'})
  }
  await waitFor(page,()=>document.querySelectorAll('.nav-activity-title').length===3)
  const [a,b,c]=await entries()
  await openFixtureActivity(page,b)
  const original=await saved()
  await appearance(page)
  await waitFor(page,s=>document.querySelector(s)?.value==='list',position)
  await selectDefaultControl(page,position,'top')
  await showActivities()
  await waitFor(page,()=>document.querySelector('.nav-other-activities'))
  assert.deepEqual(await entries(),[b,a,c])
  assert.equal(await saved(),original)
  assert.equal(await page.eval(()=>document.querySelector('.nav-activity-link').draggable),false)
  await clickCenter(page,'[data-nav-add]')
  await waitFor(page,()=>document.querySelector('#activity-title'))
  assert.deepEqual(await entries(),[b,a,c])
  assert.equal(await page.eval(()=>document.querySelector('.nav-activity[data-current] .nav-activity-title')?.textContent),b)
  await clickCenter(page,activityButton(b))
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await page.eval(s=>document.querySelector(s).focus(),activityButton(c))
  await page.chord('Alt+ArrowUp')
  await waitFor(page,title=>document.querySelectorAll('.nav-activity-title')[1]?.textContent===title,c)
  const reordered=await saved()
  assert.notEqual(reordered,original)
  await openFixtureActivity(page,a)
  assert.deepEqual(await entries(),[a,c,b])
  assert.equal(await saved(),reordered)
  await page.restart()
  await waitFor(page,()=>document.querySelector('.nav-other-activities'))
  assert.deepEqual(await entries(),[a,c,b])
  await appearance(page)
  await selectDefaultControl(page,position,'list')
  await showActivities()
  await waitFor(page,()=>document.querySelectorAll('.nav-activity-title').length===3)
  assert.deepEqual(await entries(),[c,b,a])
  assert.equal(await saved(),reordered)
  assert.equal(await page.eval(()=>document.querySelectorAll('.nav-activity-link[draggable=true]').length),3)
})

test('Trocar de atividade após rolar um grupo longo mantém o título visível',async t=>{
  const page=await activityWithSessions(t,8)
  await page.resize([1280,480])
  for(let i=1;i<=18;i++){
    await packCommand(page,'workspace.create',{environmentId:page.scope.environmentId},{title:'Atividade '+i,selection:[],accessMode:'full-access'})
  }
  await waitFor(page,()=>document.querySelectorAll('.nav-activity-link').length===19)
  const title=await page.eval(()=>{
    const next=document.querySelector('.nav-activity:not([data-current]) .nav-activity-link')
    next.closest('nav').scrollTop=230
    return next.querySelector('.nav-activity-title').textContent
  })
  await clickCenter(page,activityButton(title))
  await waitActivityExpansion(page,title,true)
  await waitPaneSelections(page,'Sessão 1')
  assert.ok(await page.eval(()=>{
    const row=document.querySelector('.nav-activity[data-current] .nav-activity-row')
    const nav=row.closest('nav')
    return row.getBoundingClientRect().top>=nav.querySelector('.nav-heading').getBoundingClientRect().bottom-1 &&
      row.getBoundingClientRect().bottom<=nav.getBoundingClientRect().bottom
  }))
})

test('NAV-01 recolhe pela linha da atividade preservando a aba e a barra direita',async t=>{
  const page=await desktop(t)
  await page.resize([1280,840])
  const {path}=await packCommand(page,'files.list',page.scope)
  await writeFile(join(path,'aba-preservada.txt'),'Arquivo visível ao recolher a atividade.')
  await waitFor(page,()=>[...document.querySelectorAll('.tree-name')].some(node=>node.textContent==='aba-preservada.txt'))
  await clickAgentControl(page,'.tree-name','aba-preservada.txt')
  await waitPaneSelections(page,'aba-preservada.txt')
  await clickCenter(page,'.explorer-tab[title="Verificações"]')
  const rightTab='.explorer-tabs [aria-selected=true]'
  await waitFor(page,s=>document.querySelector(s)?.title==='Verificações',rightTab)
  const tabs=await readTabs(page)
  await waitActivityExpansion(page,'Desktop test',true)
  const button=activityButton('Desktop test')
  const openFolder=await page.eval(s=>document.querySelector(s+' .icon path').getAttribute('d'),button)
  assert.equal(await page.eval(s=>document.querySelector(s).parentElement.querySelectorAll(':scope > button').length,button),1)
  assert.equal(await page.eval(s=>{
    const link=document.querySelector(s)
    return getComputedStyle(link.parentElement).backgroundColor!=='rgba(0, 0, 0, 0)' &&
      getComputedStyle(link).backgroundColor==='rgba(0, 0, 0, 0)'
  },button),true)
  await clickCenter(page,button)
  await waitActivityExpansion(page,'Desktop test',false)
  assert.notEqual(await page.eval(s=>document.querySelector(s+' .icon path').getAttribute('d'),button),openFolder)
  assert.equal(await page.eval(s=>!!document.querySelector(s+' .nav-sessions'),activityEntry('Desktop test')),false)
  assert.equal(await page.eval(s=>document.querySelector(s)?.title,rightTab),'Verificações')
  assert.deepEqual(await readTabs(page),tabs)
  await waitPaneSelections(page,'aba-preservada.txt')
  await clickCenter(page,button)
  await waitFor(page,s=>document.querySelector(s+' .nav-sessions .nav-session'),activityEntry('Desktop test'))
  await waitPaneSelections(page,'aba-preservada.txt')
})

test('T21 expande uma atividade por vez com mouse e teclado',async t=>{
  const page=await desktop(t,'scripted',{secondaryAgents:'scripted'})
  await page.resize([1280,840])
  const {tabs:[first]}=await readTabs(page)
  const {tabs:[second]}=await packCommand(page,'tabs.read',page.secondary.scope)
  await packCommand(page,'session.rename',first.target,{title:'Sessão local'})
  await packCommand(page,'session.rename',second.target,{title:'Sessão remota'})
  await openFixtureActivity(page,'Desktop test')
  await waitActivityExpansion(page,'Desktop test',true)
  await waitActivityExpansion(page,'Outro ambiente',false)
  await waitPaneSelections(page,'Sessão local')
  const inactiveRow=activityEntry('Outro ambiente')+' .nav-activity-row'
  const [x,y]=await page.eval(s=>{
    const row=document.querySelector(s)
    const icon=row.querySelector('[data-activity-manage]').getBoundingClientRect()
    return [icon.x+icon.width/2,icon.y+icon.height/2]
  },inactiveRow)
  await page.moveAt(x,y)
  await waitFor(page,s=>getComputedStyle(document.querySelector(s)).backgroundColor!=='rgba(0, 0, 0, 0)',inactiveRow)
  await openFixtureActivity(page,'Outro ambiente')
  await waitActivityExpansion(page,'Desktop test',false)
  await waitActivityExpansion(page,'Outro ambiente',true)
  await waitPaneSelections(page,'Sessão remota')
  const before=await packCommand(page,'tabs.read',page.secondary.scope)
  await page.eval(s=>document.querySelector(s).focus(),activityButton('Outro ambiente'))
  await page.chord('ArrowLeft')
  await waitActivityExpansion(page,'Desktop test',false)
  await waitActivityExpansion(page,'Outro ambiente',false)
  await waitPaneSelections(page,'Sessão remota')
  assert.deepEqual(await packCommand(page,'tabs.read',page.secondary.scope),before)
  await page.eval(s=>document.querySelector(s).focus(),activityButton('Desktop test'))
  await page.chord('ArrowRight')
  await waitActivityExpansion(page,'Desktop test',true)
  await waitActivityExpansion(page,'Outro ambiente',false)
  await waitPaneSelections(page,'Sessão local')
  await openFixtureActivity(page,'Outro ambiente')
  await waitActivityExpansion(page,'Desktop test',false)
  await waitActivityExpansion(page,'Outro ambiente',true)
  assert.deepEqual(await packCommand(page,'tabs.read',page.secondary.scope),before)
  await waitPaneSelections(page,'Sessão remota')
})

const nestedTasks=title=>`.nav-sessions > .nav-item-section > div:has(> .session-row .nav-session[title="${title}"]) .nav-subagents`
const nestedToggle=title=>nestedTasks(title)+' .nav-subagents-toggle'
const endSessionButton=title=>`.session-row:has(.nav-session[title="${title}"]) [data-end-session]`

async function setNestedTask(page,target,taskId,state,description=taskId){
  await withStore(page,store=>{
    store.append({target,operationId:crypto.randomUUID()},'chat.task',
      {taskId,toolUseId:taskId,description,state,at:2,startedAt:1,...state==='completed'&&{endedAt:2}})
  })
}

test('NAV-02 expande e recolhe só os subagentes da sessão',async t=>{
  const page=await activityWithSessions(t,2)
  await page.resize([1280,840])
  const {tabs:[first,second]}=await readTabs(page)
  await setNestedTask(page,first.target,'audit','completed','Revisar registros')
  await setNestedTask(page,second.target,'check','completed','Verificar relatório')
  await waitFor(page,()=>document.querySelectorAll('.nav-subagents li').length===2)
  await clickCenter(page,nestedToggle('Sessão 1'))
  await waitFor(page,s=>document.querySelector(s)?.getAttribute('aria-expanded')==='false',nestedToggle('Sessão 1'))
  assert.equal(await page.eval(s=>document.querySelector(s+' ul').hidden,nestedTasks('Sessão 1')),true)
  assert.equal(await page.eval(s=>document.querySelector(s+' ul').hidden,nestedTasks('Sessão 2')),false)
  await page.chord('ArrowRight')
  await waitFor(page,s=>document.querySelector(s)?.getAttribute('aria-expanded')==='true',nestedToggle('Sessão 1'))
  await waitPaneSelections(page,'Sessão 2')
})

test('NAV-03 sinaliza subagente ativo no grupo recolhido',async t=>{
  const page=await activityWithSessions(t,1)
  await page.resize([1280,840])
  const {tabs:[session]}=await readTabs(page)
  await setNestedTask(page,session.target,'active','running','Processar fila')
  await waitFor(page,s=>document.querySelector(s),nestedToggle('Sessão 1'))
  await clickCenter(page,nestedToggle('Sessão 1'))
  const badge=nestedTasks('Sessão 1')+' .nav-subagent-running'
  assert.equal(await page.eval(s=>document.querySelector(s+' .sr-only')?.textContent,badge),'1 subagente rodando')
  await clickCenter(page,activityButton('Desktop test'))
  const activityBadge=activityEntry('Desktop test')+' .nav-activity-running'
  await waitFor(page,s=>document.querySelector(s+' .sr-only')?.textContent==='1 subagente rodando',activityBadge)
  await setNestedTask(page,session.target,'active','completed','Processar fila')
  await waitFor(page,s=>!document.querySelector(s),activityBadge)
  await clickCenter(page,activityButton('Desktop test'))
  await waitFor(page,s=>document.querySelector(s)?.getAttribute('aria-expanded')==='false',nestedToggle('Sessão 1'))
  assert.equal(await page.eval(s=>!!document.querySelector(s),badge),false)
})

test('NAV-04 encerra e retira sessão com subagentes',async t=>{
  const page=await activityWithSessions(t,2)
  await page.resize([1280,840])
  const {tabs:[first,second]}=await readTabs(page)
  await setNestedTask(page,first.target,'finished','completed','Subagente encerrado')
  await setNestedTask(page,second.target,'other','completed','Subagente vizinho')
  await waitFor(page,()=>document.querySelectorAll('.nav-subagents li').length===2)
  await clickCenter(page,endSessionButton('Sessão 1'))
  await waitFor(page,()=>!document.querySelector('.nav-session[title="Sessão 1"]')&&!document.querySelector('.nav-ended-session')&&
    ![...document.querySelectorAll('.nav-subagents li')].some(row=>row.textContent.includes('Subagente encerrado')))
  assert.ok(await page.eval(s=>document.querySelector(s)?.textContent.includes('Subagente vizinho'),nestedTasks('Sessão 2')))
})

test('NAV-08 mostra bloqueio de encerramento na árvore',async t=>{
  const page=await activityWithSessions(t,1)
  await page.resize([1280,840])
  const {tabs:[session]}=await readTabs(page)
  await setNestedTask(page,session.target,'hold','running','Subagente em execução')
  await waitFor(page,s=>document.querySelector(s+' li.running'),nestedTasks('Sessão 1'))
  await clickCenter(page,endSessionButton('Sessão 1'))
  await waitFor(page,()=>document.querySelector('.session-end-issue[role=alert]')?.textContent.match(/tarefa|subagente/i))
  assert.ok(await page.eval(s=>document.querySelector(s)?.textContent.includes('Subagente em execução'),nestedTasks('Sessão 1')))
  await waitPaneSelections(page,'Sessão 1')
  await setNestedTask(page,session.target,'hold','completed','Subagente em execução')
  await clickCenter(page,endSessionButton('Sessão 1'))
  await waitFor(page,()=>!document.querySelector('.nav-session[title="Sessão 1"]')&&!document.querySelector('.nav-subagents'))
})

const activityResume=title=>activityEntry(title)+' [data-activity-resume]'
const activityResumeDialog='dialog[aria-label="Sessões encerradas"]'
async function resumeFromActivity(page,title){
  const button=activityResume(title)
  await waitFor(page,s=>document.querySelector(s+':enabled'),button)
  await clickCenter(page,button)
  await waitFor(page,s=>document.querySelector(s+'[open]'),activityResumeDialog)
}

test('NAV-05 retoma com todas as abas fechadas',async t=>{
  const page=await activityWithSessions(t,1)
  await page.resize([1280,840])
  const {tabs:[original]}=await readTabs(page)
  await clickCenter(page,endSessionButton('Sessão 1'))
  await waitPaneSelections(page)
  assert.deepEqual((await readTabs(page)).tabs,[])
  assert.equal(await page.eval(()=>document.querySelectorAll('.nav-sessions .session-row').length),0)
  await waitFor(page,s=>document.querySelector(s)?.title==='Sessões encerradas' && getComputedStyle(document.querySelector(s)).opacity==='1',activityResume('Desktop test'))
  await resumeFromActivity(page,'Desktop test')
  assert.equal(await page.eval(s=>document.querySelector(s+' .picker-items button span')?.textContent,activityResumeDialog),'Sessão 1')
  await clickCenter(page,activityResumeDialog+' .picker-items button')
  await waitPaneSelections(page,'Sessão 1')
  assert.deepEqual((await readTabs(page)).tabs,[original])
})

test('NAV-06 lista encerradas da atividade de origem',async t=>{
  const page=await desktop(t,'scripted',{secondaryAgents:'scripted'})
  await page.resize([1280,840])
  await openFixtureActivity(page,'Desktop test')
  const {tabs:[active]}=await readTabs(page)
  await packCommand(page,'session.rename',active.target,{title:'Aberta nesta atividade'})
  const closedTitles=['Encerrada alfa','Encerrada beta']
  for(const title of closedTitles){
    const {target}=await packCommand(page,'session.create',page.scope)
    await packCommand(page,'session.rename',target,{title})
    await packCommand(page,'session.end',target)
  }
  const {target:localActivity}=await packCommand(page,'workspace.create',{environmentId:page.scope.environmentId},
    {title:'Outra atividade local',selection:[],accessMode:'full-access'})
  assert.equal(localActivity.environmentId,page.scope.environmentId)
  assert.notEqual(localActivity.workspaceId,page.scope.workspaceId)
  const {tabs:[local]}=await packCommand(page,'tabs.read',localActivity)
  await packCommand(page,'session.rename',local.target,{title:'Encerrada em outra atividade local'})
  await packCommand(page,'session.end',local.target)
  const {tabs:[other]}=await packCommand(page,'tabs.read',page.secondary.scope)
  await packCommand(page,'session.rename',other.target,{title:'Encerrada em outro ambiente'})
  await packCommand(page,'session.end',other.target)
  const inactiveButton=activityResume('Outra atividade local')
  await waitFor(page,s=>document.querySelector(s)?.getAttribute('aria-label')==='Sessões encerradas em Outra atividade local',inactiveButton)
  const [x,y]=await page.eval(s=>{
    const bounds=document.querySelector(s).getBoundingClientRect()
    return [bounds.x+bounds.width/2,bounds.y+bounds.height/2]
  },inactiveButton)
  await page.moveAt(x,0)
  await waitFor(page,s=>getComputedStyle(document.querySelector(s)).opacity==='0',inactiveButton)
  await page.moveAt(x,y)
  await waitFor(page,s=>getComputedStyle(document.querySelector(s)).opacity==='1',inactiveButton)
  for(const [activity,expected] of [
    ['Desktop test',closedTitles],
    ['Outra atividade local',['Encerrada em outra atividade local']],
    ['Outro ambiente',['Encerrada em outro ambiente']],
  ]){
    await resumeFromActivity(page,activity)
    const choices=await page.eval(s=>[...document.querySelectorAll(s+' .picker-items button span')]
      .map(el=>el.textContent).sort(),activityResumeDialog)
    assert.deepEqual(choices,expected,activity)
    await page.key('Escape')
    await waitFor(page,s=>!document.querySelector(s+'[open]'),activityResumeDialog)
  }
})

test('NAV-07 reabre conversa e histórico dos subagentes',async t=>{
  const page=await activityWithSessions(t,1)
  await page.resize([1280,840])
  const {tabs:[original]}=await readTabs(page)
  await message(page,'AUTOR conversa original')
  await visibleTranscript(page,['AUTOR conversa original','Resposta de conversa original'])
  await setNestedTask(page,original.target,'detail','completed','Subagente do histórico')
  await withStore(page,store=>store.append({target:original.target,operationId:crypto.randomUUID()},'chat.item',
    {kind:'text',itemId:'task-reply',parentId:'detail',text:'Trecho produzido pelo subagente',streaming:false,at:2}))
  await waitFor(page,s=>document.querySelector(s+' li'),nestedTasks('Sessão 1'))
  await clickCenter(page,endSessionButton('Sessão 1'))
  await waitPaneSelections(page)
  await resumeFromActivity(page,'Desktop test')
  await clickCenter(page,activityResumeDialog+' .picker-items button')
  await waitPaneSelections(page,'Sessão 1')
  await visibleTranscript(page,['AUTOR conversa original','Resposta de conversa original'])
  assert.deepEqual((await readTabs(page)).tabs,[original])
  await clickCenter(page,nestedTasks('Sessão 1')+' li button')
  await waitPaneSelections(page,'Subagente do histórico')
  await waitFor(page,()=>document.querySelector('.workspace-pane-content')?.textContent.includes('Trecho produzido pelo subagente'))
})

test('NAV-09 mantém diálogo e permite retomar após falha',async t=>{
  const page=await activityWithSessions(t,1)
  await page.resize([1280,840])
  const {tabs:[original]}=await readTabs(page)
  await packCommand(page,'session.end',original.target)
  await waitPaneSelections(page)
  await writeFile(join(page.dir,'session-resume-failure'),'')
  await resumeFromActivity(page,'Desktop test')
  await clickCenter(page,activityResumeDialog+' .picker-items button')
  await waitFor(page,s=>document.querySelector(s+'[open] [role=alert]')?.textContent.includes('Retomada interrompida no ensaio'),activityResumeDialog)
  assert.deepEqual((await readTabs(page)).tabs,[])
  await removeFile(join(page.dir,'session-resume-failure'))
  await clickCenter(page,activityResumeDialog+' .picker-items button')
  await waitPaneSelections(page,'Sessão 1')
  assert.equal(await page.eval(s=>!!document.querySelector(s+'[open]'),activityResumeDialog),false)
  assert.deepEqual((await readTabs(page)).tabs,[original])
})

async function legacyHistoryPage(t){
  const {page,origin}=await packActivityPage(t)
  const {legacyConversation}=await import('../../service/test/fixtures/legacy-conversation.ts')
  const target=await withStore(page,store=>{
    const first=legacyConversation(store,origin,'/new','Histórico guardado pelo antigo new')
    return legacyConversation(store,first,'/clear','Histórico guardado pelo antigo clear')
  })
  await page.restartService()
  await waitFor(page,()=>document.querySelector('.previous-conversations summary'))
  await clickCenter(page,'.previous-conversations summary')
  return {page,target}
}

test('HIST-06 abre histórico legado de new e clear',async t=>{
  const {page,target}=await legacyHistoryPage(t)
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.previous-conversations .user-bubble')].map(el=>el.textContent)),
    ['Histórico guardado pelo antigo new','Histórico guardado pelo antigo clear'])
  assert.equal(await page.eval(()=>document.querySelectorAll('.previous-conversations textarea,.previous-conversations .composer-send').length),0)
  assert.equal((await readTabs(page)).tabs[0].target.sessionId,target.sessionId)
})

test('T24 leitura na tela mantém a autorização do agente separada',async t=>{
  const {page,target}=await legacyHistoryPage(t)
  const permission=()=>withStore(page,store=>store.sql.prepare('SELECT conversation FROM history_consent WHERE conversation=?').get(target.conversationId))
  assert.equal(await permission(),undefined)
  await clickAgentControl(page,'.chat-notice button','Permitir leitura')
  await t.waitFor(async()=>assert.equal((await permission())?.conversation,target.conversationId))
  assert.equal(await page.eval(()=>document.querySelectorAll('.previous-conversations .user-bubble').length),2)
})

test('T25 encaminha nomes nativos e conserva controles da atividade',async t=>{
  const {page,origin}=await activeSessionFixture(t)
  const names=['new','clear','resume']
  await writeFile(join(page.dir,'native-commands-claude'),JSON.stringify(names.map(name=>({name,description:'Nativo '+name,argumentHint:''}))))
  await message(page,'AUTOR histórico antes dos comandos')
  await visibleTranscript(page,['AUTOR histórico antes dos comandos','Resposta de histórico antes dos comandos'])
  const before=await readTabs(page)
  for(const name of names){
    await clickCenter(page,'.composer-field textarea')
    await page.type('/'+name)
    await page.key('Escape')
    await page.key('Enter')
    await t.waitFor(async()=>{
      const log=await readFile(join(page.dir,'agent-transport.jsonl'),'utf8')
      assert.ok(log.trim().split('\n').map(row=>JSON.parse(row)).some(row=>row.action==='nativeCommand'&&row.text==='/'+name))
    })
  }
  assert.equal(await page.eval(s=>!!document.querySelector(s),activityResumeDialog),false)
  assert.deepEqual(await readTabs(page),before)
  await visibleTranscript(page,['AUTOR histórico antes dos comandos','Resposta de histórico antes dos comandos'])
  await newTab(page,'Nova sessão')
  await waitPaneSelections(page,'Sessão 2')
  await packCommand(page,'session.end',origin)
  await resumeFromActivity(page,'Desktop test')
  await waitFor(page,s=>document.querySelector(s+' .picker-items button span')?.textContent==='Sessão 1',activityResumeDialog)
})

const slashMenu='.composer-menu[aria-label="Comandos"]'
const slashLabels=page=>page.eval(s=>[...document.querySelectorAll(s+' [role=option] strong')].map(el=>el.textContent),slashMenu)
const commandFixture=(page,provider,records)=>writeFile(join(page.dir,'native-commands-'+provider),JSON.stringify(records))
const commandItem=(name,description='',argumentHint='')=>({name,description,argumentHint})

async function invokeSlashMenu(page){
  await clickCenter(page,'.composer-field textarea')
  await page.chord('Mod+A')
  await page.chord('Backspace')
  await page.type('/')
  await waitFor(page,s=>document.querySelector(s),slashMenu)
}

test('CMD-01 lista comandos do contexto atual',async t=>{
  const {page,origin}=await activeSessionFixture(t)
  const {target:second}=await packCommand(page,'session.create',page.scope,{provider:'claude',accessMode:'full-access'})
  const {target:third}=await packCommand(page,'session.create',page.scope,{provider:'codex',accessMode:'full-access'})
  await packCommand(page,'session.rename',second,{title:'Outra sessão Claude'})
  await packCommand(page,'session.rename',third,{title:'Sessão Codex'})
  const connect=async target=>(await packCommand(page,'chat.commands',target,{connect:true})).context.threadId
  const seed=async(agent,thread,mode,...names)=>writeFile(join(page.dir,`native-commands-${agent}-${thread}-${mode}`),
    JSON.stringify(names.map(name=>commandItem(name))))
  const firstThread=await connect(origin)
  await seed('claude',firstThread,'full-access','analisar','compact')
  await seed('claude',firstThread,'ask-for-approval','verificar')
  await seed('claude',await connect(second),'full-access','revisar-segunda')
  await seed('codex',await connect(third),'full-access','inspecionar-codex','plan','compact','goal','rename','logout')

  async function expectCommands(...names){
    await invokeSlashMenu(page)
    await t.waitFor(async()=>assert.deepEqual(await slashLabels(page),names.map(name=>'/'+name)))
    await page.key('Escape')
  }
  await expectCommands('analisar','compact')
  await packSelectAccess(page,'Pedir aprovação')
  await packWaitAccess(page,'Pedir aprovação')
  await expectCommands('verificar')
  await packOpenSession(page,'Outra sessão Claude')
  await expectCommands('revisar-segunda')
  await packOpenSession(page,'Sessão Codex')
  const hold=join(page.dir,'native-command-hold-codex')
  await writeFile(hold,'')
  await invokeSlashMenu(page)
  await waitFor(page,s=>document.querySelector(s+' [role=status]')?.textContent==='Carregando…',slashMenu)
  assert.deepEqual(await slashLabels(page),['/mcp','/skills','/status'])
  assert.equal(await page.eval(s=>document.querySelector(s+' [role=status]').previousElementSibling.querySelector('strong').textContent,slashMenu),'/status')
  await removeFile(hold)
  await t.waitFor(async()=>assert.deepEqual(await slashLabels(page),['/mcp','/skills','/status','/inspecionar-codex']))
  assert.equal(await page.eval(s=>!!document.querySelector(s+' [role=status]'),slashMenu),false)
  assert.deepEqual(await page.eval(s=>[...document.querySelectorAll(s+' [role=option] small')].map(el=>el.textContent),slashMenu),[
    'Gerenciar conexões e ferramentas da sessão','Procurar e inserir uma skill','Ver sessão, contexto e limites',
  ])
  await page.key('Escape')
  await page.type('compact')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.chat-composer .composer-error')?.textContent.includes('não está disponível'))
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'/compact')
})

test('CODEX-COMPOSER navega skills e abre os painéis sem criar mensagens',async t=>{
  const {page}=await activeSessionFixture(t)
  const {target}=await packCommand(page,'session.create',page.scope,{provider:'codex',accessMode:'full-access'})
  await packCommand(page,'session.rename',target,{title:'Painéis Codex'})
  await writeFile(join(page.dir,'codex-composer-skills'),JSON.stringify([
    {name:'qa',path:'/fixture/qa/SKILL.md',scope:'repo',description:'Verificar o projeto'},
    {name:'design-review',path:'/fixture/design-review/SKILL.md',scope:'user',description:'Revisar a interface'},
  ]))
  await packOpenSession(page,'Painéis Codex')
  const composer='.composer-field textarea'
  await clickCenter(page,composer)
  await page.type('/skills')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.codex-skills input[type=search]')===document.activeElement)
  assert.equal(await page.eval(()=>document.querySelector('.codex-skills header small')?.textContent),'Procurar e inserir uma skill')
  await waitFor(page,()=>document.querySelectorAll('.codex-skills [role=option]').length===2)
  const originIcons=await page.eval(()=>Object.fromEntries([...document.querySelectorAll('.codex-skills .codex-list button')].map(row=>{
    const icon=row.querySelector('strong [role=img]')
    return [icon.getAttribute('aria-label'),icon.querySelector('path').getAttribute('d')]
  })))
  assert.deepEqual(Object.keys(originIcons),['Projeto','Pessoal'])
  assert.notEqual(originIcons.Projeto,originIcons.Pessoal)
  await clickCenter(page,'.codex-skill-origin-filter')
  await waitFor(page,()=>document.activeElement?.matches('.codex-skill-origins [aria-selected=true]'))
  assert.deepEqual(await page.eval(()=>Object.fromEntries([...document.querySelectorAll('.codex-skill-origins [role=option]')]
    .filter(option=>['Projeto','Pessoal'].includes(option.textContent))
    .map(option=>[option.textContent,option.querySelector('path').getAttribute('d')]))),originIcons)
  await page.chord('ArrowDown')
  await page.chord('ArrowDown')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.codex-skill-origin-filter')?.getAttribute('aria-label').endsWith('Pessoal'))
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.codex-skills .codex-list strong')].map(item=>item.textContent)),['design-review'])
  assert.equal(await page.eval(()=>document.querySelector('.codex-skill-origin-filter path').getAttribute('d')),originIcons.Pessoal)
  await clickCenter(page,'.codex-skill-origin-filter')
  await waitFor(page,()=>document.activeElement?.matches('.codex-skill-origins [aria-selected=true]'))
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.codex-skill-origins:popover-open'))
  assert.equal(await page.eval(()=>!!document.querySelector('.codex-skills')),true)
  await clickCenter(page,'.codex-skill-origin-filter')
  await waitFor(page,()=>document.activeElement?.matches('.codex-skill-origins [aria-selected=true]'))
  await page.chord('Home')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelectorAll('.codex-skills .codex-list [role=option]').length===2)
  await clickCenter(page,'.codex-skills input[type=search]')
  await page.chord('ArrowDown')
  await page.chord('ArrowDown')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.codex-skills .codex-detail h3')?.textContent==='design-review')
  assert.equal(await page.eval(()=>document.querySelector('.codex-skills .codex-detail h3 [role=img] path').getAttribute('d')),originIcons.Pessoal)
  assert.equal(await page.eval(s=>document.querySelector(s).value,composer),'')
  await page.key('Enter')
  await waitFor(page,s=>document.querySelector(s).value==='/design-review ',composer)
  assert.equal(await page.eval(()=>document.querySelector('.composer-marks mark')?.textContent),'/design-review')
  await page.chord('Mod+A')
  await page.type('Use /q')
  await waitFor(page,()=>[...document.querySelectorAll('.composer-menu [role=option] strong')].some(el=>el.textContent==='/qa'))
  assert.equal(await page.eval(()=>document.querySelector('.composer-menu [role=option] strong [title="Projeto"] path').getAttribute('d')),originIcons.Projeto)
  await page.key('Enter')
  await waitFor(page,s=>document.querySelector(s).value==='Use /qa ',composer)
  await page.chord('Mod+A')
  await page.type('/status detalhes')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.composer-error')?.textContent.includes('abrir o painel'))
  assert.equal(await page.eval(s=>document.querySelector(s).value,composer),'/status detalhes')
  await page.chord('Mod+A')
  await page.type('/status')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.codex-status')?.textContent.includes('0.178.0')).catch(async error=>{
    const view=await page.eval(s=>({draft:document.querySelector(s)?.value,focus:document.activeElement?.outerHTML,
      panel:document.querySelector('.codex-panel')?.textContent}),composer)
    t.diagnostic(JSON.stringify({view,transport:await transport(page)}))
    throw error
  })
  assert.equal(await page.eval(()=>document.querySelector('.codex-status details')),null)
  await page.key('Escape')
  await page.type('/mcp')
  await page.key('Enter')
  const mcpFooter='.codex-mcp footer'
  await waitFor(page,s=>!!document.querySelector(s+' button:enabled'),mcpFooter)
  assert.deepEqual(await page.eval(s=>[...document.querySelectorAll(s+' button')].map(button=>button.textContent),mcpFooter),['Atualizar'])
  const indicators=await page.eval(()=>[...document.querySelectorAll('.codex-mcp .codex-list button')].map(row=>{
    const dot=row.querySelector('.codex-mcp-dot')
    const name=dot.nextElementSibling.getBoundingClientRect()
    const indicator=dot.getBoundingClientRect()
    const {borderLeftWidth,paddingLeft}=getComputedStyle(row)
    const left=row.getBoundingClientRect().left+parseFloat(borderLeftWidth)+parseFloat(paddingLeft)
    return {state:dot.dataset.state,color:getComputedStyle(dot).backgroundColor,label:dot.getAttribute('aria-label'),
      aligned:Math.abs(indicator.left-left)<1&&indicator.right<name.left}
  }))
  assert.deepEqual(indicators.map(({state,label})=>[state,label]),[
    ['failed','Falha na conexão'],['connected','Conectado'],['notStarted','Ainda não iniciado'],
  ])
  assert.ok(indicators.every(indicator=>indicator.aligned))
  assert.equal(new Set(indicators.map(indicator=>indicator.color)).size,3)
  assert.equal(await page.eval(()=>getComputedStyle(document.querySelector('.codex-mcp h3 .codex-mcp-dot')).backgroundColor),indicators[0].color)
  const mcpActions=async()=>(await transport(page)).filter(row=>row.action.startsWith('mcp.')).map(row=>row.action)
  const beforeReload=(await mcpActions()).length
  const holdReload=join(page.dir,'hold-codex-composer-mcp.reload')
  await writeFile(holdReload,'')
  await clickAgentControl(page,mcpFooter+' button','Atualizar')
  await t.waitFor(async()=>assert.deepEqual((await mcpActions()).slice(beforeReload),['mcp.reload']))
  assert.equal(await page.eval(s=>document.querySelector(s+' button').disabled,mcpFooter),true)
  await removeFile(holdReload)
  await t.waitFor(async()=>assert.deepEqual((await mcpActions()).slice(beforeReload),['mcp.reload','mcp.list']))
  await waitFor(page,s=>!!document.querySelector(s+' button:enabled'),mcpFooter)
  await clickAgentControl(page,'.codex-mcp .codex-detail button','Tentar reconectar')
  await t.waitFor(async()=>assert.deepEqual((await mcpActions()).slice(beforeReload),['mcp.reload','mcp.list','mcp.reload','mcp.list']))
  await clickAgentControl(page,'.codex-mcp .codex-list button','fixture-search')
  await waitFor(page,()=>document.querySelector('.codex-mcp h3 .codex-mcp-dot')?.dataset.state==='connected')
  assert.equal(await page.eval(()=>getComputedStyle(document.querySelector('.codex-mcp h3 .codex-mcp-dot')).backgroundColor),indicators[1].color)
  const beforeShortcut=(await mcpActions()).length
  await page.key('Escape')
  await page.type('/mcp reconnect')
  await page.key('Enter')
  await t.waitFor(async()=>assert.deepEqual((await mcpActions()).slice(beforeShortcut),['mcp.list','mcp.reload','mcp.list']))
  assert.equal((await transport(page)).filter(row=>row.agent==='codex'&&row.action==='send').length,0)
})

test('CODEX-COMPOSER distingue carregamento, atualização e dados indisponíveis',async t=>{
  const {page}=await activeSessionFixture(t)
  const {target}=await packCommand(page,'session.create',page.scope,{provider:'codex',accessMode:'ask-for-approval'})
  await packCommand(page,'session.rename',target,{title:'Carregamento Codex'})
  const hold=action=>join(page.dir,'hold-codex-composer-'+action)
  const actions=['skills.list','status.read','mcp.list']
  await Promise.all(actions.map(action=>writeFile(hold(action),'')))
  await writeFile(join(page.dir,'codex-composer-skills'),JSON.stringify([
    {name:'qa',path:'/fixture/qa/SKILL.md',scope:'repo',description:'Verificar o projeto'},
    {name:'design-review',path:'/fixture/design-review/SKILL.md',scope:'user',description:'Revisar a interface'},
  ]))
  await packOpenSession(page,'Carregamento Codex')
  const initial=async name=>{
    await page.type('/'+name)
    await page.key('Enter')
    await waitFor(page,s=>document.querySelector(s+' .codex-loading')?.textContent==='Carregando…','.codex-'+name)
    assert.equal(await page.eval(s=>!!document.querySelector(s+' footer kbd'),'.codex-'+name),false)
  }
  const refreshing=panel=>waitFor(page,s=>document.querySelector(s+' footer [role=status]')?.textContent==='Atualizando…',panel)
  await clickCenter(page,'.composer-field textarea')
  await initial('skills')
  assert.equal(await page.eval(()=>document.activeElement===document.querySelector('.codex-skills input[type=search]')),true)
  await page.type('qa')
  await removeFile(hold('skills.list'))
  await waitFor(page,()=>document.querySelector('.codex-skills .codex-list strong')?.textContent==='qa')
  assert.equal(await page.eval(()=>{
    const row=document.querySelector('.codex-skills .codex-list button')
    const style=getComputedStyle(row)
    const left=row.getBoundingClientRect().left+parseFloat(style.borderLeftWidth)+parseFloat(style.paddingLeft)
    return [...row.children].every(child=>Math.abs(child.getBoundingClientRect().left-left)<1)
  }),true)
  await writeFile(hold('skills.list'),'')
  await clickAgentControl(page,'.codex-skills footer button','Atualizar')
  await refreshing('.codex-skills')
  assert.equal(await page.eval(()=>document.querySelector('.codex-skills .codex-list strong')?.textContent),'qa')
  await removeFile(hold('skills.list'))
  await page.key('Escape')
  await initial('mcp')
  assert.equal(await page.eval(()=>document.querySelector('.codex-mcp').textContent.includes('Nenhum servidor')),false)
  await removeFile(hold('mcp.list'))
  await waitFor(page,()=>!!document.querySelector('.codex-mcp .codex-list button'))
  await page.key('Escape')
  await initial('status')
  assert.equal(await page.eval(()=>document.querySelector('.codex-status').textContent.match(/indisponível/i)),null)
  assert.equal(await page.eval(()=>!!document.querySelector('.codex-status-grid')),false)
  await removeFile(hold('status.read'))
  await waitFor(page,()=>document.querySelector('.codex-status-grid')?.textContent.includes('0.178.0'))
  assert.match(await page.eval(()=>document.querySelector('.codex-status-grid').textContent),/Cotas da conta indisponíveis/)
  await writeFile(hold('status.read'),'')
  await clickAgentControl(page,'.codex-status footer button','Atualizar')
  await refreshing('.codex-status')
  assert.match(await page.eval(()=>document.querySelector('.codex-status-grid').textContent),/0\.178\.0/)
  await removeFile(hold('status.read'))
  await waitFor(page,()=>document.querySelector('.codex-status footer [role=status]')?.textContent.includes('Leitura de'))
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.codex-status'))
})

test('CMD-02 substitui catálogo vazio por atualização',async t=>{
  const {page}=await activeSessionFixture(t)
  await commandFixture(page,'claude',[])
  await invokeSlashMenu(page)
  await waitFor(page,s=>document.querySelector(s+' .composer-menu-note')?.textContent.includes('Nenhum comando'),slashMenu)
  await commandFixture(page,'claude',[commandItem('atualizado')])
  await writeFile(join(page.dir,'native-command-change-claude'),'um')
  await waitFor(page,s=>document.querySelector(s+' [role=option] strong')?.textContent==='/atualizado',slashMenu)
  assert.deepEqual(await slashLabels(page),['/atualizado'])
})

test('CMD-03 mostra nome descrição e argumento',async t=>{
  const {page}=await activeSessionFixture(t)
  await commandFixture(page,'claude',[commandItem('revisar','Revisa as mudanças do agente','<arquivo> [modo]')])
  await invokeSlashMenu(page)
  await waitFor(page,s=>document.querySelector(s+' [role=option]'),slashMenu)
  assert.deepEqual(await page.eval(s=>[...document.querySelectorAll(s+' [role=option] :is(strong,small)')].map(el=>el.textContent),slashMenu),
    ['/revisar','Revisa as mudanças do agente','<arquivo> [modo]'])
})

test('CMD-08 mostra descoberta pendente',async t=>{
  const {page}=await activeSessionFixture(t)
  const hold=join(page.dir,'native-command-hold-claude')
  await commandFixture(page,'claude',[commandItem('concluido')])
  await writeFile(hold,'')
  await invokeSlashMenu(page)
  await waitFor(page,s=>document.querySelector(s+' .composer-menu-note')?.textContent.includes('Carregando'),slashMenu)
  assert.deepEqual(await slashLabels(page),[])
  await removeFile(hold)
  await waitFor(page,s=>document.querySelector(s+' [role=option] strong')?.textContent==='/concluido',slashMenu)
})

test('CMD-09 distingue catálogo vazio de falha',async t=>{
  const {page}=await activeSessionFixture(t)
  await commandFixture(page,'claude',[])
  await invokeSlashMenu(page)
  await waitFor(page,s=>document.querySelector(s+' .composer-menu-note')?.textContent.includes('Nenhum comando'),slashMenu)
  await writeFile(join(page.dir,'native-command-error-claude'),'')
  await writeFile(join(page.dir,'native-command-change-claude'),'falha')
  await waitFor(page,s=>document.querySelector(s+' .composer-menu-note')?.textContent==='Catálogo da sessão indisponível no ensaio',slashMenu)
  assert.deepEqual(await slashLabels(page),[])
})

test('ERR-05 ignora catálogo atrasado de contexto anterior',async t=>{
  const {page,origin}=await activeSessionFixture(t)
  const {target:second}=await packCommand(page,'session.create',page.scope,{provider:'claude'})
  await packCommand(page,'session.rename',second,{title:'Outro catálogo'})
  const thread=async target=>(await packCommand(page,'chat.commands',target,{connect:true})).context.threadId
  const firstThread=await thread(origin)
  const secondThread=await thread(second)
  const fixture=async(id,name)=>writeFile(join(page.dir,`native-commands-claude-${id}-full-access`),
    JSON.stringify([commandItem(name)]))
  await fixture(firstThread,'primeira-sessao')
  await fixture(secondThread,'segunda-sessao')
  await commandFixture(page,'codex',[commandItem('novo-provider')])
  const delivered=join(page.dir,'native-command-replies')
  await writeFile(delivered,'')
  const replies=async()=> (await readFile(delivered,'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse)
  async function arrivingLate(id,change,expected,oldReply){
    const hold=join(page.dir,'native-command-hold-claude-'+id)
    await writeFile(hold,'')
    try{
      await invokeSlashMenu(page)
      await t.waitFor(async()=>assert.ok((await transport(page)).some(row=>row.action==='commandHeld'&&row.thread===id)))
      await change()
      await invokeSlashMenu(page)
      await t.waitFor(async()=>assert.deepEqual(await slashLabels(page),expected))
    }finally{
      await removeFile(hold)
    }
    await t.waitFor(async()=>assert.ok((await replies()).some(oldReply)))
    await page.eval(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    assert.deepEqual(await slashLabels(page),expected)
    await page.key('Escape')
  }
  await arrivingLate(firstThread,()=>packOpenSession(page,'Outro catálogo'),['/segunda-sessao'],
    row=>row.ok&&row.threadId===firstThread)
  await arrivingLate(secondThread,()=>packCommand(page,'session.selectProvider',second,{provider:'codex'}),['/mcp','/skills','/status','/novo-provider'],
    row=>!row.ok&&row.sessionId===second.sessionId)
})

test('ACPX-UI ACP-08 conserva a entrada quando o agente ou login falta',async t=>{
  const {page}=await activeSessionFixture(t)
  const unavailable=join(page.dir,'acpx-open-unavailable')
  const draft='/review arquivo de teste.md'
  for(const [status,title] of [['missing','Agente indisponível'],['login','Agente sem login']]){
    await writeFile(unavailable,status)
    const {target}=await packCommand(page,'session.create',page.scope,{provider:'claude'})
    await packCommand(page,'session.rename',target,{title})
    await packOpenSession(page,title)
    await clickCenter(page,'.composer-field textarea')
    await page.chord('Mod+A')
    await page.type(draft)
    await page.key('Enter')
    await waitFor(page,()=>document.querySelector('.composer-field textarea').value.includes('/review'))
    await t.waitFor(async()=>assert.ok((await transport(page)).some(row=>row.action==='acpxOpenRejected'&&row.status===status)))
    await waitFor(page,expected=>[...document.querySelectorAll('.workspace-pane-content[data-focused=true] [role=alert]')]
      .some(alert=>alert.textContent.includes(expected)),
      status==='missing'?'Claude Code indisponível no ensaio':'Claude Code sem login no ensaio')
    assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),draft)
  }
})

test('ACPX-UI CMD-01 abre o catálogo completo no modo da sessão',async t=>{
  const {page,origin}=await activeSessionFixture(t)
  const {context}=await packCommand(page,'chat.commands',origin,{connect:true})
  const ids=Array.from({length:24},(_,n)=>'comando-'+(n+1))
  await writeFile(join(page.dir,`native-commands-claude-${context.threadId}-full-access`),JSON.stringify([...ids,ids[0]].map(name=>commandItem(name))))
  await invokeSlashMenu(page)
  await t.waitFor(async()=>assert.deepEqual(await slashLabels(page),ids.map(name=>'/'+name)))
  await page.key('Escape')
  await writeFile(join(page.dir,`native-commands-claude-${context.threadId}-ask-for-approval`),
    JSON.stringify([commandItem('consulta')]))
  await packSelectAccess(page,'Pedir aprovação')
  await packWaitAccess(page,'Pedir aprovação')
  await invokeSlashMenu(page)
  await t.waitFor(async()=>assert.deepEqual(await slashLabels(page),['/consulta']))
})

test('ACPX-UI CMD-02 atualiza o menu aberto quando o agente muda o catálogo',async t=>{
  const {page}=await activeSessionFixture(t)
  await commandFixture(page,'claude',[commandItem('existente'),commandItem('remover')])
  await invokeSlashMenu(page)
  await t.waitFor(async()=>assert.deepEqual(await slashLabels(page),['/existente','/remover']))
  await commandFixture(page,'claude',[commandItem('existente'),commandItem('adicionado')])
  await writeFile(join(page.dir,'native-command-change-claude'),'acpx-catalog')
  await t.waitFor(async()=>assert.deepEqual(await slashLabels(page),['/existente','/adicionado']))
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'/')
})

test('ACPX-UI CMD-03 mostra descrição e dica de argumento',async t=>{
  const {page}=await activeSessionFixture(t)
  await commandFixture(page,'claude',[commandItem('review','Revisar mudanças','<arquivo>')])
  await invokeSlashMenu(page)
  await waitFor(page,s=>document.querySelector(s+' [role=option]'),slashMenu)
  assert.deepEqual(await page.eval(s=>[...document.querySelectorAll(s+' [role=option] :is(strong,small)')].map(el=>el.textContent),slashMenu),
    ['/review','Revisar mudanças','<arquivo>'])
  await page.key('Tab')
  await page.type('arquivo de teste.md')
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'/review arquivo de teste.md')
})

test('ACPX-UI CMD-04 executa comando e mostra resultado no chat',async t=>{
  const {page,origin}=await activeSessionFixture(t)
  await commandFixture(page,'claude',[commandItem('review','Revisar mudanças','<arquivo>')])
  await invokeSlashMenu(page)
  await waitFor(page,s=>document.querySelector(s+' [role=option]'),slashMenu)
  await page.key('Tab')
  await page.type('arquivo.md')
  await page.key('Enter')
  await visibleTranscript(page,['Revisão de arquivo.md concluída'])
  await t.waitFor(async()=>assert.ok((await transport(page)).some(row=>row.action==='nativeCommand'&&row.text==='/review arquivo.md')))
  assert.ok((await transport(page)).every(row=>row.action!=='send'||row.text!=='/review arquivo.md'))
  await commandFixture(page,'claude',[])
  await packCommand(page,'chat.send',origin,{text:'/review arquivo.md'})
  await visibleTranscript(page,['Revisão de arquivo.md concluída','Texto recebido: /review arquivo.md'])
  assert.equal((await transport(page)).filter(row=>row.action==='nativeCommand'&&row.text==='/review arquivo.md').length,1)
})

test('ACPX-UI CMD-06 envia caminho absoluto como texto',async t=>{
  const {page}=await activeSessionFixture(t)
  const text='/home/usuario/documentos/planilha.csv'
  await commandFixture(page,'claude',[commandItem('home')])
  await clickCenter(page,'.composer-field textarea')
  await page.type(text)
  await page.key('Enter')
  await t.waitFor(async()=>assert.ok((await transport(page)).some(row=>row.action==='send'&&row.text===text)))
  assert.ok((await transport(page)).every(row=>row.action!=='nativeCommand'||row.text!==text))
})

test('ACPX-UI ERR-01 ignora atualização de um contexto anterior',async t=>{
  const {page,origin}=await activeSessionFixture(t)
  const {target:next}=await packCommand(page,'session.create',page.scope,{provider:'claude'})
  await packCommand(page,'session.rename',next,{title:'Catálogo atual'})
  const first=(await packCommand(page,'chat.commands',origin,{connect:true})).context.threadId
  const second=(await packCommand(page,'chat.commands',next,{connect:true})).context.threadId
  const seed=async(thread,name)=>writeFile(join(page.dir,`native-commands-claude-${thread}-full-access`),JSON.stringify([commandItem(name)]))
  await seed(first,'antigo')
  await seed(second,'atual')
  await packOpenSession(page,'Catálogo atual')
  await invokeSlashMenu(page)
  await t.waitFor(async()=>assert.deepEqual(await slashLabels(page),['/atual']))
  const cursor=await withStore(page,store=>store.events(0).at(-1)?.sequence??0)
  await seed(first,'atrasado')
  await writeFile(join(page.dir,`native-command-change-claude-${first}`),'atrasado')
  await t.waitFor(async()=>assert.ok(await withStore(page,store=>store.events(cursor).some(event=>
    event.kind==='chat.commands.changed'&&event.target.sessionId===origin.sessionId&&event.payload.context.threadId===first))))
  await page.eval(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  assert.deepEqual(await slashLabels(page),['/atual'])
  await seed(second,'atual-revisado')
  await writeFile(join(page.dir,`native-command-change-claude-${second}`),'atual-revisado')
  await t.waitFor(async()=>assert.deepEqual(await slashLabels(page),['/atual-revisado']))
})

test('ACPX-UI POL-02 envia o formulário com o campo opcional em branco',async t=>{
  const {page,origin}=await activeSessionFixture(t)
  await packCommand(page,'chat.send',origin,{text:'AGUARDAR FORMULÁRIO ACP'})
  const card='.request-card.question.pending'
  await waitFor(page,selector=>document.querySelector(selector)?.textContent.includes('Sufixo (opcional)'),card)
  assert.equal(await page.eval(selector=>document.querySelector(selector+' .request-actions button').disabled,card),true)
  await clickCenter(page,card+' .request-option:first-child')
  const submit=card+' .request-actions button:enabled'
  await page.eval(selector=>document.querySelector(selector).scrollIntoView({block:'nearest'}),submit)
  await waitFor(page,selector=>{
    const button=document.querySelector(selector),rect=button.getBoundingClientRect()
    return button.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))
  },submit)
  await clickCenter(page,submit)
  const thread=(await packCommand(page,'chat.commands',origin)).context.threadId
  const answered=async()=>(await transport(page)).filter(row=>row.action==='formAnswer')
  await t.waitFor(async()=>assert.equal((await answered()).length,1),{timeout:5000}).catch(async error=>{
    const requests=await withStore(page,store=>store.events(0).filter(event=>event.kind==='chat.request').map(event=>event.payload))
    throw Error(JSON.stringify(requests),{cause:error})
  })
  assert.deepEqual((await answered()).map(row=>[row.thread,row.answers]),[[thread,{Formato:'JSON'}]])
})

test('FINDING-042 A preferência inválida é identificada antes de gravar o JSONC',async t=>{
 const page=await settingsPage(t)
 const original='{"editor.fontSize":800}'
 await writeFile(page.settings,original)
 await waitFor(page,()=>document.querySelector('.settings-detail [role=alert]')?.textContent.includes('editor.fontSize'))
 await page.eval(()=>document.querySelector('[data-settings-page=advanced]').click())
 await page.eval(()=>document.querySelector('[data-json=settings]').click())
 await waitFor(page,()=>document.querySelector('.settings-code .view-line')?.textContent.includes('800'))
 await page.eval(()=>document.querySelector('.settings-file .primary').click())
 await waitFor(page,()=>document.querySelector('.json-save-error [role=alert]')?.textContent.includes('editor.fontSize'))
 assert.match(await page.eval(()=>document.querySelector('.json-save-error').textContent),/8.*64/)
 assert.equal(await readFile(page.settings,'utf8'),original)
 await page.eval(()=>document.querySelector('[data-close-json]').click())
 await waitFor(page,()=>!document.querySelector('.json-save-error'))
})
async function settingsPage(t){
 const page=await desktop(t)
 await waitFor(page,()=>document.querySelector('.rail-settings'))
 await page.eval(()=>document.querySelector('.rail-settings').click())
 await page.eval(()=>document.querySelector('[data-settings-page=preferences]').click())
 await waitFor(page,()=>document.getElementById('editor.fontSize'))
 page.settings=join(page.dir,'electron','settings.json')
 return page
}
test('FINDING-029 O menu de contexto do editor acompanha o idioma sem recarregar',async t=>{
 const page=await settingsPage(t)
 await page.eval(()=>document.querySelector('[data-settings-page=advanced]').click())
 await page.eval(()=>document.querySelector('[data-json=settings]').click())
 await waitFor(page,()=>document.querySelector('.settings-code .view-line'))
 for(const [language,expected] of [['pt-BR',/Alterar todas as ocorrências.*Recortar.*Copiar.*Colar.*Paleta de comandos/],['en',/Change All Occurrences.*Cut.*Copy.*Paste.*Command Palette/]]){
  await page.eval(language=>{
   localStorage.setItem('mirai.locale.v1',language)
   window.dispatchEvent(new Event('mirai-locale'))
   const line=document.querySelector('.settings-code .view-line')
   const box=line.getBoundingClientRect()
   line.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,button:2,clientX:box.left+8,clientY:box.top+6}))
  },language)
  await waitFor(page,()=>document.activeElement.shadowRoot?.querySelector('.monaco-menu'))
  assert.match(await page.eval(()=>document.activeElement.shadowRoot.querySelector('.monaco-menu').textContent),expected)
  await page.chord('Escape')
  await waitFor(page,()=>!document.activeElement.shadowRoot?.querySelector('.monaco-menu'))
 }
})
async function evidence(page,name){
 if(process.env.MIRAI_EVIDENCE){
  await mkdir(process.env.MIRAI_EVIDENCE,{recursive:true})
  await new Promise(resolve=>setTimeout(resolve,300))
  await page.capture(join(process.env.MIRAI_EVIDENCE,name+'.png'))
 }
}
async function setControl(page,id,value){
 await page.eval((id,value)=>{
  const e=document.getElementById(id)
  e.focus()
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,value)
  e.dispatchEvent(new Event('input',{bubbles:true}))
 },id,value)
 await page.eval(id=>document.getElementById(id).dispatchEvent(new FocusEvent('focusout',{bubbles:true})),id)
}
for(const ac of ['01','03','04','06','07'])test('VSC-03 AC-'+ac+' Concurrent edits',async t=>{
 const page=await settingsPage(t)
 await writeFile(page.settings,'{"editor.fontSize":18}')
 await waitFor(page,()=>document.getElementById('editor.fontSize')?.value==='18')
 if(ac==='01'){
  assert.equal(await page.eval(()=>document.getElementById('editor.fontSize').value),'18')
  await page.secondWindow()
  const second={eval:page.secondEval,evaluate:page.secondEvaluate}
  await waitFor(second,()=>document.querySelector('.rail-settings'))
  await second.eval(()=>document.querySelector('.rail-settings').click())
  await second.eval(()=>document.querySelector('[data-settings-page=preferences]').click())
  await waitFor(second,()=>document.getElementById('editor.fontSize')?.value==='18')
  await writeFile(page.settings,'{"editor.fontSize":21}')
  await waitFor(page,()=>document.getElementById('editor.fontSize')?.value==='21')
  await waitFor(second,()=>document.getElementById('editor.fontSize')?.value==='21')
  await setControl(page,'editor.fontSize','23')
  await waitFor(second,()=>document.getElementById('editor.fontSize')?.value==='23')
  const keys=join(page.dir,'electron','keybindings.json')
  const rules='[{"key":"f7","command":"mirai.app.toggleNavigation"}]'
  await writeFile(keys,rules)
  await page.eval(()=>document.querySelector('[data-settings-page=shortcuts]').click())
  await second.eval(()=>document.querySelector('[data-settings-page=shortcuts]').click())
  for(const host of [page,second])await waitFor(host,()=>document.querySelector('[data-command="app.toggleNavigation"]')?.textContent.includes('F7'))
  await page.eval(async rules=>{await window.mirai.savePreferenceFile('keys',rules,rules.replace('f7','f8'))},rules)
  for(const host of [page,second])await waitFor(host,()=>document.querySelector('[data-command="app.toggleNavigation"]')?.textContent.includes('F8'))
  await evidence(page,'04-editor')
 }else if(ac==='03'||ac==='04'){
  await page.eval(()=>window.mirai.savePreferenceFile('settings','{"editor.fontSize":18}','{"editor.fontSize":20}'))
  const r=await page.eval(()=>window.mirai.savePreferenceFile('settings','{"editor.fontSize":18}','{"editor.fontSize":22}'))
  assert.deepEqual(r.conflicts,['editor.fontSize'])
  assert.equal(JSON.parse(r.text)['editor.fontSize'],20)
  await writeFile(page.settings,'{"editor.fontSize":18,"terminal.integrated.fontSize":13}')
  await waitFor(page,()=>document.getElementById('editor.fontSize')?.value==='18')
  await page.eval(()=>document.querySelector('[data-settings-page=advanced]').click())
  await page.eval(()=>document.querySelector('[data-json=settings]').click())
  await waitFor(page,()=>document.querySelector('.monaco-editor .view-lines'))
  await page.eval(()=>document.querySelector('.monaco-editor [role=textbox]')?.focus())
  await page.selectAll()
  await page.chord('Backspace')
  await page.type('{"editor.fontSize":22,"terminal.integrated.fontSize":16}')
  await writeFile(page.settings,'{"editor.fontSize":20,"terminal.integrated.fontSize":15}')
  await page.eval(()=>document.querySelector('.settings-file .primary').click())
  await waitFor(page,()=>document.querySelector('input[name="editor.fontSize"][type=radio]'))
  assert.match(await page.eval(()=>[...document.querySelectorAll('.field-group[role=alert] fieldset')][0].textContent),/18.*22.*20/)
  assert.match(await page.eval(()=>[...document.querySelectorAll('.field-group[role=alert] fieldset')][1].textContent),/13.*16.*15/)
  if(ac==='04'){
   await page.eval(()=>{document.querySelector('input[name="editor.fontSize"]').click();[...document.querySelectorAll('input[name="terminal.integrated.fontSize"]')][1].click();document.querySelector('.field-group[role=alert] > button').click()})
   await waitFor(page,()=>!document.querySelector('input[name="editor.fontSize"][type=radio]'))
   assert.deepEqual(JSON.parse(await readFile(page.settings,'utf8')),{"editor.fontSize":22,"terminal.integrated.fontSize":15})

   assert.equal(JSON.parse(await readFile(page.settings,'utf8'))['editor.fontSize'],22)
   await themeClick(page,'[data-close-json]')
   const keys=join(page.dir,'electron','keybindings.json')
   const first={key:'f7',command:'workbench.action.nextEditor'},second={key:'f8',command:'workbench.action.previousEditor',custom:true}
   const base='[\n '+JSON.stringify(first)+',\n // preserved\n '+JSON.stringify(second)+'\n]'
   await writeFile(keys,base)
   await themeClick(page,'[data-settings-page=shortcuts]')
   await waitFor(page,()=>document.querySelector('[data-command-id="workbench.action.nextEditor"] [data-key-display="F7"]'))
   await themeClick(page,'[data-settings-page=advanced]')
   await themeClick(page,'[data-json=keys]')
   await waitFor(page,()=>document.querySelector('.monaco-editor .view-lines'))
   await page.eval(()=>document.querySelector('.monaco-editor [role=textbox]').focus())
   await page.selectAll();await page.chord('Backspace');await page.type('[]')
   await waitFor(page,()=>document.querySelector('.settings-code .view-line')?.textContent.trim()==='[]')
   const updated={...second,key:'f9'}
   await writeFile(keys,base.replace('"f8"','"f9"'))
   await themeClick(page,'.settings-file .primary')
   await waitFor(page,()=>document.querySelector('input[name="rules:1:2"]'))
   assert.equal(await page.eval(()=>document.querySelectorAll('.field-group[role=alert] fieldset').length),1)
   assert.match(await page.eval(()=>document.querySelector('.field-group[role=alert] fieldset').textContent),/f8.*f9/)
   await themeClick(page,'[data-settings-page=shortcuts]')
   assert.equal(await page.eval(()=>!!document.querySelector('.field-group[role=alert]')),false)
   await themeClick(page,'.shortcut-filter-trigger')
   await waitFor(page,()=>document.querySelector('[data-filter-state]'))
   await page.eval(()=>{const filter=document.querySelector('[data-filter-state]');filter.value='conflict';filter.dispatchEvent(new Event('change',{bubbles:true}))})
   await themeClick(page,'[data-close-shortcut-filters]')
   await waitFor(page,()=>document.querySelector('[data-command-id="workbench.action.previousEditor"] [data-shortcut-state=conflict]'))
   assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('[data-command-id]')].map(row=>row.dataset.commandId)),['workbench.action.previousEditor'])
   await themeClick(page,'[data-settings-page=advanced]')
   await waitFor(page,()=>document.querySelector('input[name="rules:1:2"]'))
   await page.eval(()=>{document.querySelectorAll('input[name="rules:1:2"]')[1].click();document.querySelector('.field-group[role=alert] > button').click()})
   await waitFor(page,()=>!document.querySelector('input[name="rules:1:2"]'))
   const result=await readFile(keys,'utf8')
   assert.match(result,/preserved/)
   assert.deepEqual(JSON.parse(result.replace(/\/\/[^\n]*/g,'')),[updated])
  }
 }else{
  await writeFile(page.settings,'{\n "editor.fontSize": }')
  assert.equal(await page.eval(()=>document.getElementById('editor.fontSize').value),'18')
  await themeClick(page,'[data-settings-page=advanced]')
  await waitFor(page,()=>document.querySelector('.settings-detail [role=alert]')?.textContent.includes('2:'))
  assert.match(await page.eval(()=>document.querySelector('.settings-detail [role=alert]').textContent),/2:\d+/)
 }
})
for(const ac of ['01','02','03','04','05','06','07','08','11','12'])test('VSC-05 AC-'+ac+' Settings and migration',async t=>{
 const page=await settingsPage(t)
 if(ac==='01'||ac==='02'){
  // Wait for the current renderer to finish discovering its command catalog before
  // simulating an old profile. Otherwise asynchronous catalog updates can replace
  // the legacy localStorage values before the next renderer reads them.
  await themeClick(page,'[data-settings-page=shortcuts]')
  await waitFor(page,()=>document.querySelector('[data-command="app.toggleNavigation"]'))
  await themeClick(page,'[data-settings-page=preferences]')
  const keys=join(page.dir,'electron','keybindings.json')
  await removeFile(keys);await removeFile(page.settings)
  await themeClick(page,'[data-settings-page=advanced]')
  await waitFor(page,()=>document.querySelector('.settings-detail [role=alert]')?.textContent.includes('Missing profile document'))
  await page.eval(()=>{localStorage.setItem('mirai.shortcuts.v1',JSON.stringify({'app.tabNext':'Alt+A','app.tabNextNeighbor':'Alt+B'}));localStorage.setItem('mirai.sessionDefaults.v1','{"archiveDays":26,"provider":"codex","accessMode":"ask-for-approval","toolCalls":"expanded"}');localStorage.setItem('mirai.locale.v1','en');localStorage.setItem('mirai.appearance','{"preset":"light","colors":{"accent":"#123456"}}')})
  await page.reload()
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  const first=await readFile(keys,'utf8')
  assert.deepEqual(JSON.parse(first).filter(x=>!x.command.startsWith('-')).map(x=>x.key),['Alt+A','Alt+B'])
  assert.deepEqual(JSON.parse(first).filter(x=>!x.command.startsWith('-')).map(x=>x.command),['workbench.action.nextEditor','workbench.action.nextEditor'])
  assert.deepEqual(JSON.parse(first).filter(x=>!x.command.startsWith('-')).map(x=>x.when),['mirai.scope.app || terminalFocus','mirai.scope.app'])
  assert.deepEqual(JSON.parse(first).filter(x=>x.command.startsWith('-')).map(x=>x.when),['mirai.scope.app || terminalFocus','mirai.scope.app'])
  const migrated=JSON.parse(await readFile(page.settings,'utf8'))
  assert.equal(migrated['mirai.sessions.archiveDays'],26)
  assert.equal(migrated['mirai.sessions.defaultAgent'],'codex')
  assert.equal(migrated['mirai.sessions.accessMode'],'ask-for-approval')
  assert.equal(migrated['mirai.sessions.toolCalls'],'expanded')
  assert.equal(migrated['mirai.locale'],'en')
  assert.equal(migrated['workbench.colorTheme'],'light')
  assert.deepEqual(migrated['mirai.colors'],{accent:'#123456'})
  const changedSettings=JSON.stringify({...migrated,'editor.fontSize':17})
  const changedKeys=ac==='02'?first.replace('Alt+A','Alt+C'):first
  if(ac==='02'){await writeFile(page.settings,changedSettings);await writeFile(keys,changedKeys)}
  await page.reload();await waitFor(page,()=>document.querySelector('.rail-settings'))
  assert.equal(await readFile(keys,'utf8'),changedKeys)
  if(ac==='02')assert.equal(await readFile(page.settings,'utf8'),changedSettings)
 }else if(ac==='04'){
  await setControl(page,'terminal.integrated.fontSize','19')
  await setControl(page,'terminal.integrated.fontFamily','monospace')
  await waitFor(page,()=>document.getElementById('terminal.integrated.fontSize')?.value==='19')
  await page.eval(()=>document.querySelector('.activity-rail button[title^="Atividades"]').click())
  await newTab(page,'Novo terminal')
  await waitFor(page,()=>document.querySelector('.xterm-rows'))
  assert.equal(await page.eval(()=>getComputedStyle(document.querySelector('.xterm-rows')).fontSize),'19px')
  assert.match(await page.eval(()=>getComputedStyle(document.querySelector('.xterm-rows')).fontFamily),/monospace/)
  await writeFile(page.settings,'{"terminal.integrated.fontSize":21,"terminal.integrated.fontFamily":"Courier New"}')
  await waitFor(page,()=>getComputedStyle(document.querySelector('.xterm-rows')).fontSize==='21px')
  assert.match(await page.eval(()=>getComputedStyle(document.querySelector('.xterm-rows')).fontFamily),/Courier New/)

 }else if(ac==='03'||ac==='05'){
  await setControl(page,'editor.fontSize','18')
  await waitFor(page,()=>document.getElementById('editor.fontSize')?.value==='18')
  if(ac==='03'){
   await setControl(page,'editor.fontFamily','Courier New')
   for(const [id,value] of [['editor.fontLigatures','true'],['editor.wordWrap','on'],['editor.minimap.enabled','false']]){
    await page.eval((id,value)=>{const control=document.getElementById(id);control.value=value;control.dispatchEvent(new Event('change',{bubbles:true}))},id,value)
    await waitFor(page,(id,value)=>document.getElementById(id)?.value===value,id,value)
   }
  }
  await waitFor(page,()=>document.querySelector('[data-restore="editor.fontSize"]'))
  await page.eval(()=>document.querySelector('[data-settings-page=advanced]').click())
  await evidence(page,'advanced')
  await page.eval(()=>document.querySelector('[data-json=settings]').click())
  await waitFor(page,()=>document.querySelector('.monaco-editor .view-lines'))
  assert.equal(await page.eval(()=>getComputedStyle(document.querySelector('.view-lines')).fontSize),'18px')
  if(ac==='03'){
   await waitFor(page,()=>document.querySelector('.code-editor')?.dataset.wrap==='true')
   assert.match(await page.eval(()=>getComputedStyle(document.querySelector('.view-lines')).fontFamily),/Courier New/)
   assert.equal(await page.eval(()=>document.querySelector('.minimap').getBoundingClientRect().width),0)
   const features=await page.eval(()=>getComputedStyle(document.querySelector('.view-lines')).fontFeatureSettings)
   await writeFile(page.settings,'{"editor.fontSize":20,"editor.fontFamily":"monospace","editor.fontLigatures":false,"editor.wordWrap":"off","editor.minimap.enabled":true}')
   await waitFor(page,()=>getComputedStyle(document.querySelector('.view-lines')).fontSize==='20px'&&document.querySelector('.code-editor')?.dataset.wrap==='false')
   assert.match(await page.eval(()=>getComputedStyle(document.querySelector('.view-lines')).fontFamily),/monospace/)
   assert.notEqual(await page.eval(()=>getComputedStyle(document.querySelector('.view-lines')).fontFeatureSettings),features)
   assert.ok(await page.eval(()=>document.querySelector('.minimap').getBoundingClientRect().width>0))
  }else{
   await page.eval(()=>document.querySelector('.monaco-editor [role=textbox]').focus())
   await page.chord('Ctrl+Space')
   await waitFor(page,()=>document.querySelector('.suggest-widget.visible'))
   assert.match(await page.eval(()=>document.querySelector('.suggest-widget.visible').textContent),/editor\.fontSize/)
   assert.match(await page.eval(()=>document.querySelector('.suggest-widget.visible').textContent),/number/)
   await page.chord('Escape')
  }

  await waitFor(page,()=>[...document.querySelectorAll('.settings-code .view-line')].some(line=>line.textContent.includes('editor.fontSize')&&line.getBoundingClientRect().height>0))
  assert.ok(await page.eval(()=>document.querySelector('.settings-code .monaco-editor').clientHeight>=180))
  await evidence(page,'04-jsonc')
  await page.eval(()=>document.querySelector('[data-close-json]').click())
  await page.eval(()=>document.querySelector('[data-json=keys]').click())
  await waitFor(page,()=>document.querySelector('.monaco-editor'))
  await waitFor(page,()=>document.querySelector('.settings-code .view-line')?.textContent.includes('['))
  assert.ok(await page.eval(()=>document.querySelector('.settings-code .monaco-editor').clientHeight>=180))
  await evidence(page,'keybindings')
  assert.equal(await page.eval(()=>document.querySelector('.settings-detail h3').textContent),'keybindings.json')
  if(ac==='05'){
   await page.eval(()=>document.querySelector('.monaco-editor [role=textbox]').focus())
   await page.chord('Ctrl+Space')
   await waitFor(page,()=>document.querySelector('.suggest-widget.visible'))
   assert.match(await page.eval(()=>document.querySelector('.suggest-widget.visible').textContent),/command|when|key/)
   await page.chord('Escape')
   await page.selectAll();await page.chord('Backspace');await page.type('[{"command": "workbench.action.toggleSidebarVisibility')
   await page.chord('Ctrl+Space')
   await waitFor(page,()=>document.querySelector('.suggest-widget.visible')?.textContent.includes('workbench.action.toggleSidebarVisibility'))
   await page.chord('Escape')
   await page.selectAll();await page.chord('Backspace');await page.type('[{"when": "mirai.scope.app')
   await page.chord('Ctrl+Space')
   await waitFor(page,()=>document.querySelector('.suggest-widget.visible')?.textContent.includes('mirai.scope.app'))
   await page.chord('Escape')
  }

 }else if(ac==='06'){
  assert.equal(await page.eval(()=>document.querySelectorAll(".preferences-panel input[type=search],.nav-group input[type=search]").length),1)
  assert.equal(await page.eval(()=>document.querySelectorAll(".preference-row").length),7)
  assert.ok(await page.eval(()=>!!document.getElementById("editor.fontSize")))
  await evidence(page,"editor-terminal")
 }else if(ac==='07'){
  await setControl(page,'editor.fontSize','18')
  await waitFor(page,()=>document.querySelector('[data-restore="editor.fontSize"]'))
  for(const width of [1600,700]){
   await page.resize([width,840])
   await waitFor(page,()=> {
    const field=document.getElementById('editor.fontSize').getBoundingClientRect()
    const button=document.querySelector('[data-restore="editor.fontSize"]')
    const rect=button.getBoundingClientRect()
    return rect.left>field.right&&Math.abs(rect.top+rect.height/2-field.top-field.height/2)<2&&rect.right<=innerWidth
   })
   assert.ok(await page.eval(()=>document.querySelector('[data-restore] svg')&&!!document.querySelector('[data-restore]').getAttribute('aria-label')))
   assert.ok(await page.eval(()=>{
    const panel=document.querySelector('.settings-detail').getBoundingClientRect()
    const content=document.querySelector('.preferences-panel').getBoundingClientRect()
    return content.width<=800 && Math.abs(content.left-panel.left-(panel.right-content.right))<1
   }))
   await evidence(page,'restore-'+width)
  }
  await page.eval(()=>document.querySelector('[data-restore="editor.fontSize"]').click())
  await waitFor(page,()=>document.getElementById('editor.fontSize')?.value==='13')
  assert.equal(JSON.parse(await readFile(page.settings,'utf8'))['editor.fontSize'],undefined)
 }else if(ac==='08'){
  await writeFile(page.settings,'{"editor.fontSize":"bad"}')
  await waitFor(page,()=>document.querySelector('.settings-detail [role=alert]')?.textContent.includes('editor.fontSize'))
  assert.equal(await page.eval(()=>document.getElementById('editor.fontSize').value),'13')
 }else if(ac==='11'){
  const before=await readFile(page.settings,'utf8')
  await assert.rejects(page.eval(text=>window.mirai.savePreferenceFile('settings',text,'{'),before))
  assert.equal(await readFile(page.settings,'utf8'),before)
  await writeFile(join(page.dir,'fail-preference-save'),'')
  await setControl(page,'editor.fontSize','19')
  await waitFor(page,()=>document.querySelector('.save-failure [role=alert],.save-failure'))
  assert.equal(await readFile(page.settings,'utf8'),before)
  await removeFile(join(page.dir,'fail-preference-save'))
  await page.eval(()=>document.querySelector('.save-failure button').click())
  await waitFor(page,()=>document.getElementById('editor.fontSize')?.value==='19')
 }else{
  assert.equal(await page.eval(()=>document.querySelector('[id^="workbench."],[id^="mirai.sessions."]')),null)
  await page.eval(()=>document.querySelector('[data-settings-page=archive]').click())
  await setControl(page,'mirai.sessions.archiveDays','24')
  await waitFor(page,()=>JSON.parse(localStorage.getItem('mirai.sessionDefaults.v1')).archiveDays===24)
  await page.eval(()=>document.querySelector('[data-settings-page=advanced]').click())
  assert.equal(await page.eval(async()=>JSON.parse((await window.mirai.openPreferences('{}','[]')).settings)['mirai.sessions.archiveDays']),24)
  assert.equal(JSON.parse(await readFile(page.settings,'utf8'))['mirai.sessions.archiveDays'],24)
 }
})
for(const ac of ['03','04','05','06','07'])test('VSC-01 AC-'+ac+' Import preview',async t=>{
 const page=await settingsPage(t)
 const base='{"editor.fontSize":18,"editor.wordWrap":"off"}'
 await writeFile(page.settings,base)
 await waitFor(page,()=>document.getElementById('editor.fontSize').value==='18')
 await page.eval(()=>document.querySelector('[data-settings-page=advanced]').click())
 const original='{"editor.fontSize":20,"editor.wordWrap":"on","editor.fontLigatures":true,"missing":1}'
 await page.eval(text=>{
  const input=document.querySelector('[data-import-file]')
  const data=new DataTransfer()
  data.items.add(new File([text],'settings.json'))
  input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}))
 },original)
 await waitFor(page,()=>document.querySelector('[data-import-item]'))
 const choices=()=>page.eval(()=>[...document.querySelectorAll('[data-import-item]')].map(i=>i.checked))
 assert.deepEqual(await choices(),[false,false,true,false])
 if(ac==='03'){
  await page.eval(()=>document.querySelector('[data-import-item]').click())
  assert.deepEqual(await choices(),[true,false,true,false])
  await evidence(page,'07-importacao')
 }
 if(ac==='06')await page.eval(()=>document.querySelector('[data-import-item]').click())
 if(ac==='04'){
  await page.eval(()=>document.querySelector('[data-replace-all]').click())
  assert.deepEqual(await choices(),[true,true,true,false])
  await page.eval(()=>document.querySelector('[data-keep-all]').click())
  assert.deepEqual(await choices(),[false,false,true,false])
 }
 await page.eval(()=>document.querySelector('[data-apply-import]').click())
 await waitFor(page,()=>document.querySelector('[data-undo-import]'))
 assert.deepEqual(JSON.parse(await readFile(page.settings,'utf8')),{'editor.fontSize':ac==='03'||ac==='06'?20:18,'editor.wordWrap':'off','editor.fontLigatures':true})
 if(ac==='06'){
  await page.eval(()=>document.querySelector('[data-undo-import]').click())
  await waitFor(page,()=>!document.querySelector('[data-undo-import]'))
  assert.equal(await readFile(page.settings,'utf8'),base)
 }
 assert.equal(await page.eval(()=>document.querySelector('[data-import-file]').files[0].text()),original)
})
test('VSC-05 AC-10 Settings and migration',async t=>{
 const page=await settingsPage(t)
 assert.equal(await page.eval(()=>document.querySelector('[id^="workbench."],[id^="mirai.sessions."]')),null)
 await page.eval(()=>document.querySelector('[data-settings-page=archive]').click())
 await setControl(page,'mirai.sessions.archiveDays','33')
 await waitFor(page,()=>JSON.parse(localStorage.getItem('mirai.sessionDefaults.v1')).archiveDays===33)
 await page.eval(()=>document.querySelector('[data-settings-page=advanced]').click())
 assert.equal(await page.eval(async()=>JSON.parse((await window.mirai.openPreferences('{}','[]')).settings)['mirai.sessions.archiveDays']),33)
 await page.eval(()=>document.querySelector('.preference-transfer summary').click());await page.eval(()=>document.querySelector('[data-export-preview]').click());await waitFor(page,()=>document.querySelector('[data-omitted]'))
 assert.match(await page.eval(()=>document.querySelector('[data-omitted]').textContent),/mirai.sessions.archiveDays/)
 const keyfile=join(page.dir,'electron','keybindings.json')
 const rules=[{key:'f7',command:'workbench.action.nextEditor'},{key:'f8',command:'mirai.markdown.bold'},{key:'f9',command:'workbench.action.nextEditor',when:'mirai.markdownFocus'}]
 await writeFile(keyfile,JSON.stringify(rules))
 await themeClick(page,'[data-settings-page=shortcuts]')
 await waitFor(page,()=>document.querySelector('[data-command-id="workbench.action.nextEditor"] [data-key-display="F7"]'))
 await themeClick(page,'[data-settings-page=advanced]')
 await page.eval(()=>{const transfer=document.querySelector('.preference-transfer');if(!transfer.open)transfer.querySelector('summary').click()})
 await page.eval(()=>document.querySelector('[data-export-preview=keys]').click())
 await waitFor(page,()=>document.querySelector('a[download="keybindings.json"]'))
 const exported=await page.eval(()=>JSON.parse(decodeURIComponent(document.querySelector('a[download="keybindings.json"]').href.split(',')[1])))
 assert.deepEqual(exported,[rules[0]])
 assert.match(await page.eval(()=>document.querySelector('[data-omitted]').textContent),/mirai.markdown.bold/)
})

const themeClick=async(page,selector)=>assert.ok(await page.eval(s=>{const element=document.querySelector(s);if(!element)return false;element.click();return true},selector),selector)
test('VSC-05 AC-13 Settings and migration',async t=>{
 const page=await settingsPage(t)
 await writeFile(page.settings,'{"workbench.colorCustomizations":{"editor.background":"#243423"}}')
 await waitFor(page,()=>document.documentElement.style.getPropertyValue('--canvas')==='#243423')
 assert.equal(await page.eval(()=>document.documentElement.style.getPropertyValue('--code')),'#243423')
})

test('settings defaults are separate, complete and read-only',async t=>{
 const page=await settingsPage(t)
 const dir=join(page.dir,'electron')
 await writeFile(page.settings,'{"editor.fontSize":21}')
 await waitFor(page,()=>document.getElementById('editor.fontSize')?.value==='21')
 await page.eval(()=>document.querySelector('[data-settings-page=advanced]').click())
 await evidence(page,'advanced-defaults')
 for(const doc of ['settings','keys']){
  await page.eval(d=>document.querySelector('[data-defaults='+d+']').click(),doc)
  await waitFor(page,()=>document.querySelector('.settings-code .view-line'))
  const name=doc==='settings'?'default-settings.json':'default-keybindings.json'
  assert.equal(await page.eval(()=>document.querySelector('.settings-file h3').textContent),name)
  assert.equal(await page.eval(()=>!!document.querySelector('.settings-file .primary')),false)
  const values=JSON.parse(await readFile(join(dir,name),'utf8'))
  if(doc==='settings'){
   assert.equal(values['editor.fontSize'],13)
   assert.equal(values['editor.wordWrap'],'on')
   assert.equal(values['workbench.colorTheme'],'dark')
   assert.ok(!Object.hasOwn(values,'workbench.iconTheme'))
   assert.equal(values['mirai.sessions.archiveDays'],15)
  }else{
   for(const scope of ['app','markdown','monaco','native'])assert.ok(values.some(row=>row.scope===scope&&row.key&&row.command),scope)
  }
  await evidence(page,'defaults-'+doc)
  await page.eval(()=>document.querySelector('[data-close-json]').click())
 }
 assert.equal(await readFile(page.settings,'utf8'),'{"editor.fontSize":21}')
 assert.deepEqual(JSON.parse(await readFile(join(dir,'keybindings.json'),'utf8')),[])
})

test('Editor e terminal salva quebra de linha e booleanos com seus valores JSON',async t=>{
 const page=await settingsPage(t)
 for(const [key,index,expected] of [
  ['editor.wordWrap',0,'off'],['editor.wordWrap',1,'on'],
  ['editor.fontLigatures',0,true],['editor.minimap.enabled',1,false]
 ]){
  await page.eval((name,i)=>{
   const select=document.getElementById(name)
   select.selectedIndex=i
   select.dispatchEvent(new Event('change',{bubbles:true}))
  },key,index)
  const saved=await page.eval(async()=>JSON.parse((await window.mirai.openPreferences('{}','[]')).settings))
  assert.equal(saved[key],expected,key)
  await waitFor(page,(name,value)=>document.getElementById(name).value===String(value),key,expected)
  assert.equal(await page.eval(()=>document.querySelector('.settings-detail [role=alert]')?.textContent??''),'')
 }
})

test('Feedback de salvamento automático mostra espera, falha e nova tentativa',async t=>{
 const page=await settingsPage(t)
 const flag=join(page.dir,'fail-preference-save')
 const initial=await readFile(page.settings,'utf8')
 assert.match(await page.eval(()=>document.querySelector('.settings-detail .page-lede').textContent),/automaticamente/)
 await writeFile(flag,'')
 await setControl(page,'editor.fontSize','19')
 await waitFor(page,()=>document.querySelector('[data-save-state=saving]'))
 await waitFor(page,()=>document.querySelector('.preference-row [role=alert] button'))
 assert.equal(await readFile(page.settings,'utf8'),initial)
 await evidence(page,'autosave-error')
 await removeFile(flag)
 await page.eval(()=>document.querySelector('.preference-row [role=alert] button').click())
 await waitFor(page,()=>document.querySelector('[data-save-state=saved]'))
 assert.equal(JSON.parse(await readFile(page.settings,'utf8'))['editor.fontSize'],19)
 assert.equal(await page.eval(()=>!!document.querySelector('.save-failure')),false)
 await evidence(page,'autosave-success')
})

test('SET layout mantém cabeçalho e conteúdo alinhados ao trocar de seção',async t=>{
 const page=await desktop(t,'scripted',{updates:true})
 await waitFor(page,()=>document.querySelector('.rail-settings'))
 await themeClick(page,'.rail-settings')
 await waitFor(page,()=>document.querySelector('[data-settings-page=preferences]'))
 const sections=await page.eval(()=>[...document.querySelectorAll('[data-settings-page]')].map(el=>el.dataset.settingsPage))
 for(const [width,height] of [[1600,760],[960,640],[700,480]]){
  await page.resize([width,height])
  await waitFor(page,width=>Math.abs(innerWidth-width)<5&&document.querySelector('.shell').hasAttribute('data-nav-collapsed')===(width===700),width)
  let reference
  for(const section of sections){
   await settingsScreen(page,section)
   await waitFor(page,id=>document.querySelector(`[data-settings-page="${id}"][aria-current=page]`),section)
   if(section==='updates')await waitFor(page,()=>document.querySelector('[data-update-check]'))
   const layout=await page.eval(async()=>{
    await document.fonts.ready
    const main=document.querySelector('main'),panel=main.getBoundingClientRect()
    const detail=main.querySelector('.settings-detail')
    const box=s=>detail.querySelector(s).getBoundingClientRect()
    const header=box('.page-header'),title=box('.page-title h1')
    const aligned=[...detail.querySelectorAll('.page-header + *, .settings-card')].every(el=>{
     if(!el.getClientRects().length)return true
     const rect=el.getBoundingClientRect()
     return Math.abs(rect.left-header.left)<1&&Math.abs(rect.right-header.right)<1
    })
    return {
     aligned,centered:Math.abs(header.left-panel.left-(panel.right-header.right))<1,
     overflow:detail.scrollWidth>detail.clientWidth||main.scrollWidth>main.clientWidth,
     geometry:{left:title.left,top:title.top-panel.top,width:header.width,height:title.height,row:box('.page-title').height},
    }
   })
   const context=section+' · '+width
   assert.ok(layout.centered&&layout.aligned&&!layout.overflow,context)
   assert.ok(layout.geometry.width<=768&&layout.geometry.top>0,context)
   reference??=layout.geometry
   assert.deepEqual(layout.geometry,reference,context)
   await page.eval(()=>{document.querySelector('.settings-detail').scrollTop=160})
  }
 }
})

test('SET layout cards focus and narrow window',async t=>{
 const page=await settingsPage(t)
 assert.equal(await page.eval(()=>document.querySelectorAll('.settings-group .settings-card').length),2)
 assert.equal(await page.eval(()=>document.querySelectorAll('.settings-card .settings-row').length),7)
 assert.ok(await page.eval(()=>[...document.querySelectorAll('.settings-card')].every(card=>card.previousElementSibling?.querySelector('h3'))))
 await setControl(page,'editor.fontSize','18')
 await waitFor(page,()=>document.querySelector('[data-restore="editor.fontSize"]'))
 for(const [width,height] of [[1600,840],[960,640],[700,480]]){
  await page.resize([width,height])
  await waitFor(page,width=>Math.abs(innerWidth-width)<5&&document.querySelector('.shell').hasAttribute('data-nav-collapsed')===(width===700),width)
  await page.eval(()=>document.getElementById('editor.fontSize').focus())
  const measurement=await page.eval(()=>{
   const row=document.querySelector('[data-setting-key="editor.fontSize"]'),copy=row.querySelector('.settings-row-copy').getBoundingClientRect(),control=row.querySelector('.settings-row-control').getBoundingClientRect()
   return {copy:copy.toJSON(),control:control.toJSON(),width:row.clientWidth,overflow:row.scrollWidth>row.clientWidth,opacity:getComputedStyle(row.querySelector('.settings-row-actions')).opacity}
  })
  assert.equal(measurement.overflow,false)
  assert.equal(measurement.opacity,'1')
  if(width===960){assert.ok(measurement.width<512);assert.ok(measurement.control.top>=measurement.copy.bottom)}
  else assert.ok(measurement.control.left>=measurement.copy.right)
  await evidence(page,'settings-layout-'+width)
 }
 const reset='[data-restore="editor.fontSize"]'
 await page.eval(()=>document.getElementById('editor.fontSize').focus())
 await page.chord('Tab')
 await waitFor(page,reset=>document.activeElement.matches(reset),reset)
 assert.match(await page.eval(reset=>document.querySelector(reset).getAttribute('aria-label'),reset),/Restaurar/i)
 const before=await page.eval(reset=>document.querySelector(reset).getBoundingClientRect().toJSON(),reset)
 await page.eval(()=>document.activeElement.blur())
 await page.moveAt(1,1)
 await page.emulateTouch(true)
 await waitFor(page,()=>matchMedia('(hover: none)').matches)
 assert.equal(await page.eval(reset=>getComputedStyle(document.querySelector(reset).parentElement).opacity,reset),'1')
 assert.deepEqual(await page.eval(reset=>document.querySelector(reset).getBoundingClientRect().toJSON(),reset),before)
 await page.emulateTouch(false)
})
test('SET-APPEARANCE cards keep theme and color controls',async t=>{
 const page=await settingsPage(t)
 await themeClick(page,'[data-settings-page=appearance]')
 await waitFor(page,()=>document.querySelector('select[data-preference=theme]'))
 assert.ok(await page.eval(()=>document.querySelector('select[data-preference=theme]').labels[0]?.textContent==='Tema'))
 assert.ok(await page.eval(()=>!!document.querySelector('[data-setting-key="mirai.colors.accent"] input[type=color]')))
 assert.ok(await page.eval(()=>!!document.querySelector('[data-settings-group=colors] .settings-card')))
 assert.equal(await page.eval(()=>document.querySelectorAll('[data-setting-key="workbench.iconTheme"], [data-setting-key="workbench.colorCustomizations"]').length),0)
 assert.equal(await page.eval(()=>document.querySelectorAll('[data-settings-group=theme] input').length),0)
 await clickCenter(page,'select[data-preference=theme]')
 await waitFor(page,()=>document.querySelector('select[data-preference=theme]:open'))
 await page.chord('ArrowUp')
 await page.key('Enter')
 await waitFor(page,()=>document.documentElement.dataset.theme==='light')
 assert.ok(await page.eval(()=>document.activeElement.matches('select[data-preference=theme]')))
})
test('SET-SESSION-ROWS render shared preference controls',async t=>{
 const page=await settingsPage(t)
 await themeClick(page,'[data-settings-page=sessions]')
 assert.ok(await page.eval(()=>!!document.querySelector('[data-setting-key="mirai.sessions.accessMode"] select')))
 assert.ok(await page.eval(()=>!!document.querySelector('[data-setting-key="mirai.sessions.defaultAgent"] input[type=radio]')))
 await themeClick(page,'[data-settings-page=archive]')
 assert.ok(await page.eval(()=>!!document.querySelector('[data-setting-key="mirai.sessions.archiveDays"] input')))
})
test('SET operational settings states preserve controls',async t=>{
 const page=await settingsPage(t)
 await themeClick(page,'[data-settings-page=advanced]')
 assert.ok(await page.eval(()=>!!document.querySelector('.settings-card [data-json=settings]')))
 assert.ok(await page.eval(()=>!!document.querySelector('.settings-card [data-defaults=keys]')))
 await writeFile(join(page.dir,'fail-defaults'),'')
 await themeClick(page,'[data-defaults=keys]')
 await waitFor(page,()=>document.querySelector('.settings-file [role=alert]'))
 assert.match(await page.eval(()=>document.querySelector('.settings-file [role=alert]').textContent),/padrões/i)
 await removeFile(join(page.dir,'fail-defaults'))
 await themeClick(page,'[data-defaults=keys]')
 await waitFor(page,()=>document.querySelector('.settings-file h3')?.textContent==='default-keybindings.json')
 await themeClick(page,'[data-close-json]')
 await themeClick(page,'[data-settings-page=updates]')
 assert.match(await page.eval(()=>document.querySelector('.settings-detail').textContent),/aplicativo instalado/i)
})

test('SET individual reset and access confirmation without global feedback',async t=>{
 const page=await settingsPage(t)
 const height=()=>page.eval(()=>document.querySelector('[data-setting-key="editor.fontSize"]').getBoundingClientRect().height)
 const initialHeight=await height()
 await setControl(page,'editor.fontSize','18')
 await waitFor(page,()=>document.querySelector('[data-restore="editor.fontSize"]'))
 const reset='[data-restore="editor.fontSize"]'
 assert.equal(await height(),initialHeight)
 assert.match(await page.eval(reset=>document.querySelector(reset).title,reset),/13/)
 await themeClick(page,reset)
 await waitFor(page,()=>document.getElementById('editor.fontSize')?.value==='13')
 assert.equal(await page.eval(()=>!!document.querySelector('[data-undo-reset],.settings-reset-feedback')),false)
 await themeClick(page,'[data-settings-page=archive]')
 assert.equal(await page.eval(()=>!!document.querySelector('[data-undo-reset],.settings-reset-feedback,[data-save-state]')),false)
 await themeClick(page,'[data-settings-page=appearance]')
 const defaultAccent=await page.eval(()=>document.querySelector('[data-color=accent]').value)
 await writeFile(page.settings,'{"mirai.colors":{"accent":"#123456","text":"#abcdef"},"mirai.sessions.accessMode":"ask-for-approval"}')
 await waitFor(page,()=>document.querySelector('[data-restore="mirai.colors.accent"]'))
 await themeClick(page,'[data-restore="mirai.colors.accent"]')
 await waitFor(page,()=>!document.querySelector('[data-restore="mirai.colors.accent"]'))
 assert.deepEqual(JSON.parse(await readFile(page.settings,'utf8'))['mirai.colors'],{text:'#abcdef'})
 assert.equal(await page.eval(()=>document.querySelector('[data-color=accent]').value),defaultAccent)
 assert.equal(await page.eval(()=>document.querySelector('[data-color=text]').value),'#abcdef')
 await themeClick(page,'[data-settings-page=sessions]')
 await waitFor(page,()=>document.querySelector('[data-restore="mirai.sessions.accessMode"]'))
 await themeClick(page,'[data-restore="mirai.sessions.accessMode"]')
 await waitFor(page,()=>document.querySelector('dialog[open] [role=alert]'))
 assert.match(await page.eval(()=>document.querySelector('dialog[open] [role=alert]').textContent),/Acesso completo/i)
 await page.eval(()=>document.querySelector('dialog[open] .dialog-actions button:not(.primary)').click())
 assert.equal(JSON.parse(await readFile(page.settings,'utf8'))['mirai.sessions.accessMode'],'ask-for-approval')
 await themeClick(page,'[data-restore="mirai.sessions.accessMode"]')
 await waitFor(page,()=>document.querySelector('dialog[open] .primary'))
 await themeClick(page,'dialog[open] .primary')
 await waitFor(page,()=>JSON.parse(localStorage.getItem('mirai.sessionDefaults.v1')).accessMode==='full-access')
 assert.equal(await page.eval(()=>!!document.querySelector('[data-undo-reset],.settings-reset-feedback')),false)
 await writeFile(page.settings,'{"mirai.locale":"en"}')
 await waitFor(page,()=>document.documentElement.lang==='en')
 await page.restart()
 await waitFor(page,()=>document.querySelector('.rail-settings'))
 await themeClick(page,'.rail-settings')
 await themeClick(page,'[data-settings-page=appearance]')
 await waitFor(page,()=>document.querySelector('[data-restore="mirai.locale"]'))
 await themeClick(page,'[data-restore="mirai.locale"]')
 await waitFor(page,()=>document.documentElement.lang==='pt-BR')
 assert.equal(JSON.parse(await readFile(page.settings,'utf8'))['mirai.locale'],undefined)
})
test('SET scoped and global reset with rollback',async t=>{
 const page=await settingsPage(t)
 const keys=join(page.dir,'electron','keybindings.json')
 const unknown={key:'f8',command:'extension.missing'},command='workbench.action.nextEditor',removed='workbench.action.previousEditor'
 const unknownMeta={'extension.missing':{primary:'unknown-id'}}
 const meta={...unknownMeta,[command]:{primary:JSON.stringify([command,'f7','',null]),order:[JSON.stringify([command,'f7','',null])],disabled:[{key:'f9',command}]},[removed]:{unassigned:true}}
 const projects=await seedProjects(page,['ResetPreserve'],{'README.md':'keep this project'})
 await writeFile(page.settings,JSON.stringify({'editor.fontSize':18,'terminal.integrated.fontSize':19,'unknown.preference':true,'mirai.keybindingsPresentation':meta}))
 await writeFile(keys,JSON.stringify([{key:'f7',command},{key:'',command:'-'+removed},unknown]))
 await waitFor(page,()=>document.getElementById('editor.fontSize')?.value==='18')
 assert.equal(await page.eval(()=>document.querySelectorAll('[data-reset-scope=group], [data-reset-scope=global]').length),0)
 await themeClick(page,'[data-restore="editor.fontSize"]')
 await waitFor(page,()=>document.getElementById('editor.fontSize')?.value==='13')
 assert.equal(JSON.parse(await readFile(page.settings,'utf8'))['terminal.integrated.fontSize'],19)
 await themeClick(page,'.settings-page-menu .menu-trigger')
 await waitFor(page,()=>document.querySelector('[data-reset-scope=page]'))
 await themeClick(page,'[data-reset-scope=page]')
 await waitFor(page,()=>document.querySelector('[data-reset-count]'))
 assert.equal(await page.eval(()=>document.querySelector('[data-reset-count]').textContent),'1 configurações alteradas serão restauradas.')
 await themeClick(page,'dialog[open] .primary')
 await waitFor(page,()=>document.getElementById('terminal.integrated.fontSize')?.value==='13')
 await setControl(page,'terminal.integrated.fontSize','19')
 await waitFor(page,()=>document.getElementById('terminal.integrated.fontSize')?.value==='19')
 await themeClick(page,'[data-settings-page=appearance]')
 await selectTheme(page,'light')
 await themeClick(page,'[data-settings-page=advanced]')
 await themeClick(page,'[data-reset-scope=global]')
 await waitFor(page,()=>document.querySelector('dialog[open] [data-reset-count]'))
 assert.equal(await page.eval(()=>document.querySelector('[data-reset-count]').textContent),'4 configurações alteradas serão restauradas.')
 const beforeSettings=await readFile(page.settings,'utf8'),beforeKeys=await readFile(keys,'utf8')
 await writeFile(join(page.dir,'fail-preference-keys'),'')
 await themeClick(page,'dialog[open] .primary')
 await waitFor(page,()=>!document.querySelector('dialog[open]'))
 assert.equal(JSON.parse(await readFile(page.settings,'utf8'))['terminal.integrated.fontSize'],19)
 await waitFor(page,()=>document.querySelector('[data-reset-failure]'))
 assert.match(await page.eval(()=>document.querySelector('[data-reset-failure]').textContent),/não foi possível|falha/i)
 assert.equal(await readFile(page.settings,'utf8'),beforeSettings)
 assert.equal(await readFile(keys,'utf8'),beforeKeys)
 await removeFile(join(page.dir,'fail-preference-keys'))
 await themeClick(page,'[data-reset-failure] button')
 await waitFor(page,()=>document.querySelector('[data-reset-scope=global]')?.disabled&&!document.querySelector('[data-reset-failure]'))
 await themeClick(page,'[data-settings-page=preferences]')
 await waitFor(page,()=>document.getElementById('terminal.integrated.fontSize')?.value==='13')
 assert.deepEqual(JSON.parse(await readFile(page.settings,'utf8')),{'unknown.preference':true,'mirai.keybindingsPresentation':unknownMeta,'mirai.colors':{}})
 const current=await page.eval(scope=>window.mirai.command({version:1,action:'workspace.projects',target:scope,payload:{},operationId:crypto.randomUUID()}),page.scope)
 assert.deepEqual(current.projects.map(project=>[project.name,project.path]),projects.map(project=>[project.name,project.path]))
 assert.deepEqual(current.projects.map(project=>project.name),['ResetPreserve'])
 assert.deepEqual(JSON.parse(await readFile(keys,'utf8')),[unknown])
})

test('SET editable global search and filters',async t=>{
 const page=await settingsPage(t)
 await page.eval(()=>{const field=document.querySelector('[data-settings-search]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,'terminal');field.dispatchEvent(new Event('input',{bubbles:true}))})
 await waitFor(page,()=>document.querySelector('[data-result-category=preferences]')&&document.querySelector('[data-result-category=shortcuts]'))
 assert.ok(await page.eval(()=>Number(document.querySelector('[data-settings-count=shortcuts]').textContent)>0))
 await page.eval(()=>{const field=document.querySelector('[data-settings-search]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,'TIPOGRAFÍA');field.dispatchEvent(new Event('input',{bubbles:true}))})
 await waitFor(page,()=>document.querySelector('[data-result-category=preferences] [id="editor.fontFamily"]'))
 await page.eval(()=>{const field=document.querySelector('[data-settings-search]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,'TAMANHO DA FONTE');field.dispatchEvent(new Event('input',{bubbles:true}))})
 await waitFor(page,()=>document.querySelector('[data-result-category=preferences] #editor\\.fontSize'))
 assert.ok(await page.eval(()=>!!document.querySelector('[data-result-category=preferences] #terminal\\.integrated\\.fontSize')))
 assert.equal(await page.eval(()=>document.querySelector('[data-settings-count=preferences]').textContent),'2')
 await evidence(page,'settings-search')
 await setControl(page,'editor.fontSize','18')
 await waitFor(page,()=>document.querySelector('[data-restore="editor.fontSize"]'))
 await themeClick(page,'.settings-filter-trigger')
 await waitFor(page,()=>document.querySelector('[data-settings-filter=modified]'))
 await themeClick(page,'[data-settings-filter=modified]')
 await waitFor(page,()=>document.querySelector('[data-settings-count=preferences]').textContent==='1')
 assert.equal(await page.eval(()=>!!document.querySelector('[id="terminal.integrated.fontSize"]')),false)
 await page.eval(()=>{const field=document.querySelector('[data-settings-search]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,'zzzz-no-results');field.dispatchEvent(new Event('input',{bubbles:true}))})
 await waitFor(page,()=>document.querySelector('.settings-search-results [role=status]'))
 assert.equal(await page.eval(()=>document.querySelector('[data-settings-count=preferences]').textContent),'0')
 await page.eval(()=>document.querySelector('.settings-search-results button').click())
 await waitFor(page,()=>!document.querySelector('.settings-search-results'))
 await themeClick(page,'[data-settings-page=shortcuts]')
 await waitFor(page,()=>document.querySelector('[data-settings-search]'))
 await page.eval(()=>{const field=document.querySelector('[data-settings-search]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,'workbench.action.toggleSidebarVisibility');field.dispatchEvent(new Event('input',{bubbles:true}))})
 const command='[data-result-category=shortcuts] [data-command-id="workbench.action.toggleSidebarVisibility"]'
 await waitFor(page,command=>document.querySelector(command+' [data-add-shortcut]'),command)
 assert.equal(await page.eval(()=>document.querySelector('[data-settings-count=shortcuts]').textContent),'1')
 await themeClick(page,command+' [data-add-shortcut]')
 await waitFor(page,()=>document.activeElement?.hasAttribute('data-key-capture'))
 await page.chord('Ctrl+F')
 assert.equal(await page.eval(()=>document.querySelector('[data-key-capture]').value),'Ctrl+F')
 await page.chord('Escape')
 await waitFor(page,()=>!document.querySelector('[data-shortcut-editor]'))
 assert.equal(await page.eval(()=>document.querySelector('[data-settings-search]').value),'workbench.action.toggleSidebarVisibility')
 await waitFor(page,()=>document.activeElement?.hasAttribute('data-add-shortcut'))
 await themeClick(page,command+' [data-add-shortcut]')
 await page.chord('F7');await page.chord('Enter')
 await waitFor(page,command=>document.querySelector(command+' [data-key-display="F7"]'),command)
 assert.ok(JSON.parse(await readFile(join(page.dir,'electron','keybindings.json'),'utf8')).some(rule=>rule.command==='workbench.action.toggleSidebarVisibility'&&rule.key==='F7'))
 await themeClick(page,'.settings-filter-trigger')
 await waitFor(page,()=>document.querySelector('[data-settings-filter=modified]'))
 await themeClick(page,'[data-settings-filter=modified]')
 await waitFor(page,command=>document.querySelector(command+' [data-shortcut-state=modified]'),command)
 await themeClick(page,'[data-settings-page=preferences]')
 assert.equal(await page.eval(()=>document.querySelector('[data-settings-search]').value),'')
 assert.equal(await page.eval(()=>!!document.querySelector('.settings-search-entry')),false)
 await themeClick(page,'.settings-filter-trigger')
 await waitFor(page,()=>document.querySelector('[data-settings-filter=modified]'))
 assert.equal(await page.eval(()=>document.querySelector('[data-settings-filter=all]').getAttribute('aria-selected')),'true')
 await themeClick(page,'[data-settings-filter=modified]')
 await waitFor(page,()=>document.querySelector('.settings-filter-trigger.active')&&document.querySelector('[data-result-category=preferences] [data-setting-key="editor.fontSize"]'))
 assert.equal(await page.eval(()=>document.querySelector('[data-settings-search]').value),'')
 await themeClick(page,'.settings-filter-trigger')
 await waitFor(page,()=>document.querySelector('[data-settings-filter=all]'))
 assert.equal(await page.eval(()=>document.querySelector('[data-settings-filter=modified]').getAttribute('aria-selected')),'true')
 await themeClick(page,'[data-settings-filter=all]')
 await waitFor(page,()=>!document.querySelector('.settings-search-results')&&!document.querySelector('.settings-filter-trigger.active'))
})
test('SET global search focus keyboard and priority',async t=>{
 const page=await settingsPage(t)
 await page.eval(()=>document.getElementById('editor.fontSize').focus())
 await page.chord('Ctrl+F')
 await waitFor(page,()=>document.activeElement?.hasAttribute('data-settings-search'))
 await page.type('fonte')
 await waitFor(page,()=>document.querySelector('.settings-search-results'))
 await page.chord('Escape')
 await waitFor(page,()=>!document.querySelector('.settings-search-results'))
 assert.equal(await page.eval(()=>document.querySelectorAll('.preferences-panel .preference-row').length),7)
 await themeClick(page,'[data-settings-page=advanced]')
 await themeClick(page,'[data-json=settings]')
 await waitFor(page,()=>document.querySelector('.settings-code .monaco-editor [role=textbox]'))
 await page.eval(()=>document.querySelector('.settings-code .monaco-editor [role=textbox]').focus())
 await page.chord('Ctrl+F')
 await waitFor(page,()=>document.querySelector('.settings-code .find-widget.visible'))
 assert.equal(await page.eval(()=>document.querySelector('[data-settings-search]').value),'')
 await page.chord('Escape')
 await waitFor(page,()=>!document.querySelector('.settings-code .find-widget.visible'))
 assert.ok(await page.eval(()=>!!document.querySelector('[data-close-json]')))
})

const modelSettingsFile=page=>join(page.dir,'electron','settings.json')
async function modelDefaultsOnDisk(page,patch){
 const file=modelSettingsFile(page),current=JSON.parse(await readFile(file,'utf8'))
 await writeFile(file,JSON.stringify({...current,...patch},null,2))
 const provider=patch['mirai.sessions.defaultAgent']??current['mirai.sessions.defaultAgent']??'claude'
 const model=patch[`mirai.sessions.defaultModel.${provider}`]??current[`mirai.sessions.defaultModel.${provider}`]
 const effort=patch[`mirai.sessions.defaultEffort.${provider}`]??current[`mirai.sessions.defaultEffort.${provider}`]
 await waitFor(page,(provider,model,effort)=>{
  const value=JSON.parse(localStorage.getItem('mirai.sessionDefaults.v1')??'{}')
  return value.provider===provider&&(value.model??'default')===(model??'default')&&(value.effort??'default')===(effort??'default')
 },provider,model??'default',effort??'default')
}
const storedModelConfiguration=(page,target)=>withStore(page,store=>({...store.sql.prepare('SELECT provider,model,effort,accessMode FROM chat_sessions WHERE id=?').get(target.sessionId)}))

test('MOD-CREATION herança e configuração independente',async t=>{
 const page=await pickerConversation(t)
 const global={provider:'codex',model:'gpt',effort:'high',accessMode:'ask-for-approval'}
 await modelDefaultsOnDisk(page,{'mirai.sessions.defaultAgent':'codex','mirai.sessions.defaultModel.codex':'gpt','mirai.sessions.defaultEffort.codex':'high','mirai.sessions.accessMode':'ask-for-approval'})
 let regular,activity,latest
 await t.test('MOD-03 AC-01',async()=>{
  await newTab(page,'Nova sessão')
  await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 2'))
  regular=await selectedConversation(page)
  assert.deepEqual(await storedModelConfiguration(page,regular),global)
  assert.match(await triggerText(page),/Codex/)
 })
 await t.test('MOD-03 AC-02',async()=>{
  await openActivityForm(page,'Configured new activity')
  await waitFor(page,()=>document.querySelector('.form [type=submit]')?.disabled===false)
  await clickAgentControl(page,'.form [type=submit]')
  await waitFor(page,()=>document.querySelector('.nav-activity-link[aria-current=page] .nav-activity-title')?.textContent==='Configured new activity')
  activity=await selectedConversation(page)
  assert.notEqual(activity.workspaceId,regular.workspaceId)
  assert.deepEqual(await storedModelConfiguration(page,activity),global)
 })
 await t.test('MOD-03 AC-04',async()=>{
  await openRealPicker(page)
  await selectRealModel(page,'codex','mini')
  await applyPicker(page)
  await waitFor(page,()=>!document.querySelector('.model-catalog-menu:popover-open')&&document.querySelector('.picker-trigger')?.textContent.includes('mini'))
  assert.deepEqual(await storedModelConfiguration(page,activity),{...global,model:'mini',effort:'medium'})
  assert.deepEqual(await storedModelConfiguration(page,regular),global)
  assert.equal(JSON.parse(await readFile(modelSettingsFile(page),'utf8'))['mirai.sessions.defaultModel.codex'],'gpt')
  assert.equal(JSON.parse(await readFile(modelSettingsFile(page),'utf8'))['mirai.sessions.defaultEffort.codex'],'high')
  await newTab(page,'Nova sessão')
  await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 2'))
  assert.deepEqual(await storedModelConfiguration(page,await selectedConversation(page)),global)
 })
 await t.test('MOD-03 AC-05',async()=>{
  await modelDefaultsOnDisk(page,{'mirai.sessions.defaultAgent':'claude','mirai.sessions.defaultModel.claude':'sonnet','mirai.sessions.defaultEffort.claude':'high'})
  assert.deepEqual(await storedModelConfiguration(page,regular),global)
  assert.equal((await storedModelConfiguration(page,activity)).model,'mini')
  await newTab(page,'Nova sessão')
  await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 3'))
  latest=await selectedConversation(page)
  assert.deepEqual(await storedModelConfiguration(page,latest),{provider:'claude',model:'sonnet',effort:'high',accessMode:'ask-for-approval'})
 })
 await t.test('MOD-03 AC-06',async()=>{
  await modelDefaultsOnDisk(page,{'mirai.sessions.defaultAgent':'codex','mirai.sessions.defaultModel.codex':'mini','mirai.sessions.defaultEffort.codex':'low'})
  await page.reload()
  await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 3')&&/Sonnet|sonnet/.test(document.querySelector('.picker-trigger')?.textContent??''))
  assert.deepEqual(await storedModelConfiguration(page,latest),{provider:'claude',model:'sonnet',effort:'high',accessMode:'ask-for-approval'})
  assert.match(await triggerText(page),/Claude Code.*Alto/)
 })
})

const settingsModel='select[aria-label="Modelo padrão"]',settingsEffort='select[aria-label="Raciocínio padrão"]'
const optionValues=(page,selector)=>page.eval(s=>[...document.querySelector(s).options].filter(option=>!option.disabled).map(option=>option.value),selector)
async function selectDefaultControl(page,selector,value){
 await waitFor(page,(s,v)=>!!document.querySelector(s)&&!document.querySelector(s).disabled&&[...document.querySelector(s).options].some(option=>option.value===v&&!option.disabled),selector,value)
 await page.eval((s,v)=>{const element=document.querySelector(s);element.value=v;element.dispatchEvent(new Event('change',{bubbles:true}))},selector,value)
 await waitFor(page,(s,v)=>document.querySelector(s)?.value===v&&!document.querySelector('.settings-detail [data-save-state="saving"]'),selector,value)
}
async function selectDefaultAgent(page,provider){
 const selector=settingsAgentList+` input[value="${provider}"]`
 await waitFor(page,s=>document.querySelector(s)?.disabled===false,selector)
 await themeClick(page,selector)
 await waitFor(page,s=>document.querySelector(s)?.checked&&!document.querySelector(s).disabled,selector)
}
const selectDefaultModel=(page,model)=>selectDefaultControl(page,settingsModel,model)
const selectDefaultEffort=(page,effort)=>selectDefaultControl(page,settingsEffort,effort)
const defaultValue=(page,selector)=>page.eval(s=>document.querySelector(s).value,selector)
const waitDefaultOptions=(page,selector,values)=>waitFor(page,(s,values)=>JSON.stringify([...document.querySelector(s)?.options??[]].filter(o=>!o.disabled).map(o=>o.value))===JSON.stringify(values),selector,values)

test('MOD-SETTINGS escolhas por agente e origem',async t=>{
 const page=await pickerConversation(t)
 await openAgentSettings(page)
 await t.test('MOD-01 AC-01',async()=>{
  assert.ok(await page.eval(s=>!!document.querySelector(s+' input[type=radio]')&&!document.querySelector(s+' select'),settingsAgentRow))
  assert.ok(await page.eval(s=>!!document.querySelector(s)?.closest('[data-setting-key]'),settingsModel))
  assert.ok(await page.eval(s=>!!document.querySelector(s)?.closest('[data-setting-key]'),settingsEffort))
 })
 await t.test('MOD-01 AC-02',async()=>{
  await waitDefaultOptions(page,settingsModel,['default','opus','sonnet','shared'])
  assert.deepEqual(await optionValues(page,settingsModel),['default','opus','sonnet','shared'])
 })
 await t.test('MOD-01 AC-03',async()=>{
  await selectDefaultModel(page,'opus')
  await waitDefaultOptions(page,settingsEffort,['default','low','medium','high','max'])
  assert.deepEqual(await optionValues(page,settingsEffort),['default','low','medium','high','max'])
 })
 await t.test('MOD-01 AC-04',async()=>{
  await selectDefaultModel(page,'shared')
  await waitDefaultOptions(page,settingsEffort,['default'])
  assert.equal(await defaultValue(page,settingsEffort),'default')
 })
 await selectDefaultModel(page,'opus');await selectDefaultEffort(page,'high')
 await t.test('MOD-01 AC-05',async()=>{
  await selectDefaultAgent(page,'codex')
  await waitDefaultOptions(page,settingsModel,['default','gpt','mini','shared'])
  assert.equal(await defaultValue(page,settingsModel),'default')
  assert.equal(await defaultValue(page,settingsEffort),'default')
 })
 await t.test('MOD-01 AC-06',async()=>{
  await selectDefaultAgent(page,'claude')
  await waitFor(page,(m,e)=>document.querySelector(m)?.value==='opus'&&document.querySelector(e)?.value==='high',settingsModel,settingsEffort)
  assert.equal(await defaultValue(page,settingsModel),'opus');assert.equal(await defaultValue(page,settingsEffort),'high')
 })
 await t.test('MOD-01 AC-07',async()=>{
  await selectDefaultEffort(page,'max');await selectDefaultModel(page,'sonnet')
  await waitFor(page,s=>document.querySelector(s)?.value==='default',settingsEffort)
  assert.equal(await defaultValue(page,settingsEffort),'default')
 })
 await t.test('MOD-01 AC-08',async()=>{
  await selectDefaultEffort(page,'high');await selectDefaultModel(page,'opus')
  assert.equal(await defaultValue(page,settingsEffort),'high')
 })
 await selectDefaultAgent(page,'codex');await selectDefaultModel(page,'gpt')
 await t.test('MOD-01 AC-09',async()=>{
  await selectDefaultModel(page,'default')
  await waitFor(page,()=>document.querySelector('select[aria-label="Modelo padrão"]')?.title.includes('GPT-5.4 mini'))
  assert.match(await page.eval(()=>document.querySelector('select[aria-label="Modelo padrão"]').title),/Padrão do provedor.*GPT-5.4 mini/)
  assert.match(await page.eval(()=>document.querySelector('select[aria-label="Raciocínio padrão"]').title),/Padrão do provedor.*Médio/)
 })
 await t.test('MOD-01 AC-10',async()=>{
  await selectDefaultModel(page,'gpt');await selectDefaultEffort(page,'high')
  assert.equal(await page.eval(()=>document.querySelector('select[aria-label="Modelo padrão"]').title),'Escolha do usuário')
  assert.equal(await page.eval(()=>document.querySelector('select[aria-label="Raciocínio padrão"]').title),'Escolha do usuário')
 })
})

test('MOD-SETTINGS persistência e restauração',async t=>{
 const page=await pickerConversation(t)
 const existing=await selectedConversation(page)
 await modelDefaultsOnDisk(page,{'mirai.sessions.accessMode':'ask-for-approval','mirai.sessions.archiveDays':23,'mirai.sessions.toolCalls':'expanded'})
 await openAgentSettings(page)
 const settings=modelSettingsFile(page)
 await t.test('MOD-02 AC-09',async()=>{
  assert.equal(await defaultValue(page,defaultAgent),'claude')
  assert.equal(await defaultValue(page,settingsModel),'default');assert.equal(await defaultValue(page,settingsEffort),'default')
  assert.deepEqual(await storedModelConfiguration(page,existing),{provider:'claude',model:null,effort:null,accessMode:'full-access'})
  await waitFor(page,()=>document.querySelector('.settings-detail select[aria-label="Modo de acesso padrão"]')?.value==='ask-for-approval')
  assert.equal(await defaultValue(page,'.settings-detail select[aria-label="Modo de acesso padrão"]'),'ask-for-approval')
  const saved=JSON.parse(await readFile(settings,'utf8'));assert.equal(saved['mirai.sessions.archiveDays'],23);assert.equal(saved['mirai.sessions.toolCalls'],'expanded')
 })
 await t.test('MOD-02 AC-01',async()=>{
  await selectDefaultModel(page,'opus');await selectDefaultEffort(page,'medium')
  await selectDefaultAgent(page,'codex');await selectDefaultModel(page,'gpt');await selectDefaultEffort(page,'high')
  const stored=JSON.parse(await readFile(settings,'utf8'))
  assert.equal(stored['mirai.sessions.defaultModel.claude'],'opus');assert.equal(stored['mirai.sessions.defaultEffort.claude'],'medium')
  assert.equal(stored['mirai.sessions.defaultModel.codex'],'gpt');assert.equal(stored['mirai.sessions.defaultEffort.codex'],'high')
 })
 await t.test('MOD-02 AC-02',async()=>{
  await modelDefaultsOnDisk(page,{'mirai.sessions.defaultModel.codex':'mini','mirai.sessions.defaultEffort.codex':'low'})
  await waitFor(page,(m,e)=>document.querySelector(m)?.value==='mini'&&document.querySelector(e)?.value==='low',settingsModel,settingsEffort)
  await page.eval(()=>document.querySelector('button[aria-label^="Atividades"]').click())
  await newTab(page,'Nova sessão')
  await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 2'))
  assert.deepEqual(await storedModelConfiguration(page,await selectedConversation(page)),{provider:'codex',model:'mini',effort:'low',accessMode:'ask-for-approval'})
  await openAgentSettings(page)
 })
 await t.test('MOD-02 AC-03',async()=>{
  for(const [query,key,label] of [['modelo','mirai.sessions.defaultModel.codex','Modelo padrão'],['raciocínio','mirai.sessions.defaultEffort.codex','Raciocínio padrão']]){
   await page.eval(()=>document.querySelector('[data-settings-search]').focus());await page.type(query)
   await waitFor(page,key=>document.querySelector(`.settings-search-results [data-setting-key="${key}"]`),key)
   assert.ok(await page.eval(label=>!!document.querySelector(`.settings-search-results select[aria-label="${label}"]`),label))
   await page.key('Escape')
   await waitFor(page,()=>!document.querySelector('.settings-search-results'))
  }
 })
 await selectDefaultModel(page,'gpt');await selectDefaultEffort(page,'high')
 await t.test('MOD-02 AC-04',async()=>{
  await themeClick(page,'[data-restore="mirai.sessions.defaultEffort.codex"]')
  await waitFor(page,(m,e)=>document.querySelector(m)?.value==='gpt'&&document.querySelector(e)?.value==='default',settingsModel,settingsEffort)
  const effortReset=JSON.parse(await readFile(settings,'utf8'))
  assert.equal(effortReset['mirai.sessions.defaultModel.codex'],'gpt')
  assert.equal(Object.hasOwn(effortReset,'mirai.sessions.defaultEffort.codex'),false)
  assert.equal(effortReset['mirai.sessions.defaultModel.claude'],'opus')
  assert.equal(effortReset['mirai.sessions.defaultEffort.claude'],'medium')
  await selectDefaultEffort(page,'high')
  await themeClick(page,'[data-restore="mirai.sessions.defaultModel.codex"]')
  await waitFor(page,(m,e)=>document.querySelector(m)?.value==='default'&&document.querySelector(e)?.value==='default',settingsModel,settingsEffort)
  const stored=JSON.parse(await readFile(settings,'utf8'))
  assert.equal(Object.hasOwn(stored,'mirai.sessions.defaultModel.codex'),false)
  assert.equal(Object.hasOwn(stored,'mirai.sessions.defaultEffort.codex'),false)
  assert.equal(stored['mirai.sessions.defaultModel.claude'],'opus')
 })
 await selectDefaultModel(page,'gpt');await selectDefaultEffort(page,'high')
 await t.test('MOD-02 AC-05',async()=>{
  await page.restart();await waitFor(page,()=>document.querySelector('.picker-trigger'))
  await openAgentSettings(page)
  assert.equal(await defaultValue(page,settingsModel),'gpt');assert.equal(await defaultValue(page,settingsEffort),'high')
  await selectDefaultAgent(page,'claude')
  assert.equal(await defaultValue(page,settingsModel),'opus');assert.equal(await defaultValue(page,settingsEffort),'medium')
 })
 await t.test('MOD-02 AC-06',async()=>{
  const valid=await readFile(settings,'utf8')
  for(const [key,bad] of [['mirai.sessions.defaultModel.claude',7],['mirai.sessions.defaultEffort.claude','unsupported']]){
   await writeFile(settings,JSON.stringify({...JSON.parse(valid),[key]:bad}))
   await waitFor(page,key=>[...document.querySelectorAll('.settings-detail [role=alert]')].some(e=>e.textContent.includes(key)),key)
   assert.equal(await defaultValue(page,settingsModel),'opus');assert.equal(await defaultValue(page,settingsEffort),'medium')
   if(key.includes('defaultEffort')){
    await page.eval(()=>document.querySelector('button[aria-label^="Atividades"]').click())
    await newTab(page,'Nova sessão');await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 3'))
    assert.deepEqual(await storedModelConfiguration(page,await selectedConversation(page)),{provider:'claude',model:'opus',effort:'medium',accessMode:'ask-for-approval'})
    await writeFile(settings,valid);await openAgentSettings(page)
   }else await writeFile(settings,valid)
   await waitFor(page,key=>![...document.querySelectorAll('.settings-detail [role=alert]')].some(e=>e.textContent.includes(key)),key)
  }
 })
 await t.test('MOD-02 AC-07',async()=>{
  const fault=join(page.dir,'fail-preference-save');await writeFile(fault,'')
  await waitFor(page,s=>[...document.querySelector(s).options].some(o=>o.value==='sonnet'),settingsModel)
  await page.eval(s=>{const el=document.querySelector(s);el.value='sonnet';el.dispatchEvent(new Event('change',{bubbles:true}))},settingsModel)
  await waitFor(page,()=>document.querySelector('.settings-detail [data-save-state="saving"]'))
  assert.ok(await page.eval((...selectors)=>selectors.every(s=>document.querySelector(s)?.disabled),defaultAgent,settingsModel,settingsEffort,'[data-restore="mirai.sessions.defaultModel.claude"]'))
  await waitFor(page,()=>document.querySelector('.settings-detail [data-save-state="failed"]'))
  await themeClick(page,'[data-settings-page=archive]')
  assert.equal(await page.eval(()=>!!document.querySelector('.settings-detail [data-save-state],.settings-detail .save-failure')),false)
  await themeClick(page,'[data-settings-page=updates]')
  assert.equal(await page.eval(()=>!!document.querySelector('.settings-detail [data-save-state],.settings-detail .save-failure')),false)
  await themeClick(page,'[data-settings-page=sessions]')
  await waitFor(page,()=>document.querySelector('.settings-detail [data-save-state="failed"]'))
  assert.equal(JSON.parse(await readFile(settings,'utf8'))['mirai.sessions.defaultModel.claude'],'opus')
  await removeFile(fault);await themeClick(page,'.settings-detail .save-failure button')
  await waitFor(page,s=>document.querySelector(s)?.value==='sonnet',settingsModel)
  assert.equal(JSON.parse(await readFile(settings,'utf8'))['mirai.sessions.defaultModel.claude'],'sonnet')
 })
})

test('MOD-SETTINGS carregamento e recuperação de consulta',async t=>{
 const page=await pickerConversation(t,{catalogPending:'claude'})
 t.after(()=>Promise.all(['claude','codex'].map(provider=>writeFile(join(page.dir,'liberar-catalogo-'+provider),'').catch(()=>{}))))
 await openAgentSettings(page)
 await t.test('MOD-01 AC-11',async()=>{
  await waitFor(page,()=>[...document.querySelectorAll('.settings-detail [role=status]')].some(el=>el.textContent.includes('Consultando modelos')))
  assert.deepEqual(await optionValues(page,settingsModel),['default'])
  await writeFile(join(page.dir,'liberar-catalogo-claude'),'')
  await waitDefaultOptions(page,settingsModel,['default','opus','sonnet','shared'])
  await modelDefaultsOnDisk(page,{'mirai.sessions.defaultModel.codex':'gpt'})
  await writeFile(join(page.dir,'segurar-catalogo-codex'),'')
  await selectDefaultAgent(page,'codex')
  await waitFor(page,()=>[...document.querySelectorAll('.settings-detail [role=status]')].some(el=>el.textContent.includes('Consultando modelos')))
  assert.deepEqual(await optionValues(page,settingsModel),['default'])
  assert.ok(!(await page.eval(s=>[...document.querySelector(s).options].map(o=>o.value),settingsModel)).some(value=>['opus','sonnet'].includes(value)))
  await writeFile(join(page.dir,'falhar-catalogo-codex'),'')
  await writeFile(join(page.dir,'liberar-catalogo-codex'),'')
 })
 await t.test('MOD-01 AC-12',async()=>{
  await waitFor(page,()=>[...document.querySelectorAll('.settings-detail [role=alert]')].some(el=>el.textContent.includes('Não foi possível consultar modelos')))
  assert.equal(await defaultValue(page,settingsModel),'gpt')
  assert.equal(JSON.parse(await readFile(modelSettingsFile(page),'utf8'))['mirai.sessions.defaultModel.codex'],'gpt')
  await removeFile(join(page.dir,'falhar-catalogo-codex'))
  await themeClick(page,'[data-setting-key="mirai.sessions.defaultModel.codex"] .save-failure button')
  await waitDefaultOptions(page,settingsModel,['default','gpt','mini','shared'])
  assert.equal(await defaultValue(page,settingsModel),'gpt')
 })
})

const rescanModelAgents=rescanAgents

test('MOD-RECOVERY modelo indisponível e correção na sessão',async t=>{
 const page=await pickerConversation(t)
 await openAgentSettings(page)
 await selectDefaultModel(page,'opus');await selectDefaultEffort(page,'high')
 await writeFile(join(page.dir,'catalog-profile'),'removed-choice')
 await rescanModelAgents(page)
 const file=modelSettingsFile(page)
 await t.test('MOD-04 AC-01',async()=>{
  await waitFor(page,()=>[...document.querySelectorAll('.settings-detail [role=alert]')].some(el=>el.textContent.includes('O modelo configurado não está disponível')))
  assert.equal(await defaultValue(page,settingsModel),'opus')
  assert.equal(JSON.parse(await readFile(file,'utf8'))['mirai.sessions.defaultModel.claude'],'opus')
 })
 let unavailable
 await t.test('MOD-04 AC-02',async()=>{
  await page.eval(()=>document.querySelector('button[aria-label^="Atividades"]').click())
  await newTab(page,'Nova sessão')
  await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 2'))
  unavailable=await selectedConversation(page)
  assert.deepEqual(await storedModelConfiguration(page,unavailable),{provider:'claude',model:'opus',effort:'high',accessMode:'full-access'})
 })
 await t.test('MOD-04 AC-03',async()=>{
  await waitFor(page,()=>document.querySelector('.picker-trigger.picker-unavailable'))
  const highlight=await page.eval(()=>{const button=document.querySelector('.picker-trigger');const message=document.getElementById(button.getAttribute('aria-describedby'));return {text:message?.textContent,bg:getComputedStyle(button).backgroundColor,hasIcon:!!button.querySelector('.picker-issue-icon')}})
  assert.match(highlight.text,/O modelo configurado não está disponível/)
  assert.notEqual(highlight.bg,'rgba(0, 0, 0, 0)');assert.equal(highlight.hasIcon,true)
 })
 await t.test('MOD-04 AC-04',async()=>{
  await page.eval(()=>document.querySelector('.composer-field textarea').focus());await page.type('Mensagem preservada');await page.key('Enter')
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'Mensagem preservada')
  assert.equal(await page.eval(()=>!!document.querySelector('.user-bubble')),false)
  await assert.rejects(packCommand(page,'chat.send',unavailable,{text:'não entregar'}),/Modelo inválido|Invalid model/)
  assert.equal((await transport(page)).some(row=>row.text==='não entregar'),false)
 })
 await t.test('MOD-04 AC-05',async()=>{
  await openRealPicker(page);await selectRealModel(page,'claude','default');await applyPicker(page)
  await waitFor(page,()=>!document.querySelector('.picker-trigger.picker-unavailable')&&!document.querySelector('.model-catalog-menu:popover-open'))
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'Mensagem preservada')
  assert.equal(JSON.parse(await readFile(file,'utf8'))['mirai.sessions.defaultModel.claude'],'opus')
  await page.eval(()=>document.querySelector('.composer-field textarea').focus());await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.user-bubble')?.textContent.includes('Mensagem preservada'))
 })
 await newTab(page,'Nova sessão')
 await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 3')&&document.querySelector('.picker-trigger.picker-unavailable'))
 const stillUnavailable=await selectedConversation(page)
 await openAgentSettings(page)
 await t.test('MOD-04 AC-07',async()=>{
  await writeFile(join(page.dir,'catalog-profile'),'temporary-failure')
  await writeFile(join(page.dir,'falhar-catalogo-claude'),'')
  await rescanModelAgents(page)
  await waitFor(page,()=>[...document.querySelectorAll('.settings-detail [role=alert]')].some(el=>el.textContent.includes('Não foi possível consultar modelos')))
  assert.equal(await defaultValue(page,settingsModel),'opus')
  assert.equal(await page.eval(()=>[...document.querySelectorAll('.settings-detail [role=alert]')].some(el=>el.textContent.includes('O modelo configurado não está disponível'))),false)
  assert.equal(JSON.parse(await readFile(file,'utf8'))['mirai.sessions.defaultModel.claude'],'opus')
 })
 await t.test('MOD-04 AC-06',async()=>{
  await removeFile(join(page.dir,'falhar-catalogo-claude'));await writeFile(join(page.dir,'catalog-profile'),'original')
  await rescanModelAgents(page)
  await waitDefaultOptions(page,settingsModel,['default','opus','sonnet','shared'])
  assert.equal(await defaultValue(page,settingsModel),'opus')
  assert.equal(await page.eval(()=>[...document.querySelectorAll('.settings-detail [role=alert]')].some(el=>el.textContent.includes('O modelo configurado não está disponível'))),false)
  await page.eval(()=>document.querySelector('button[aria-label^="Atividades"]').click())
  await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 3')&&!document.querySelector('.picker-trigger.picker-unavailable'))
  assert.equal((await storedModelConfiguration(page,stillUnavailable)).model,'opus')
 })
})
test('MOD-RECOVERY orientação de agente ausente',async t=>{
 const page=await desktop(t,'setup')
 await continueWithoutAgent(page);await openAgentSettings(page)
 await t.test('MOD-04 AC-08',async()=>{
  await waitFor(page,()=>[...document.querySelectorAll('.settings-detail [role=alert]')].some(el=>el.textContent.includes('O agente configurado não está disponível')))
  assert.ok(await page.eval(s=>!!document.querySelector(s+' [data-install-agent="claude"]:not(:disabled)'),settingsAgentRow))
  assert.ok(await page.eval(s=>!!document.querySelector(s+':not(:disabled)'),detectAgents))
 })
})

test('MOD-RECOVERY raciocínio confirmado incompatível',async t=>{
 const page=await pickerConversation(t)
 await modelDefaultsOnDisk(page,{'mirai.sessions.defaultModel.claude':'sonnet','mirai.sessions.defaultEffort.claude':'max'})
 await openAgentSettings(page)
 await waitFor(page,()=>[...document.querySelectorAll('.settings-detail [role=alert]')].some(el=>el.textContent.includes('O nível de raciocínio configurado não está disponível')))
 assert.equal(await defaultValue(page,settingsEffort),'max')
 await page.eval(()=>document.querySelector('button[aria-label^="Atividades"]').click())
 await newTab(page,'Nova sessão')
 await waitFor(page,()=>document.querySelector('.picker-trigger.picker-unavailable'))
 assert.match(await page.eval(()=>document.querySelector('.composer-configuration-issue').textContent),/nível de raciocínio/)
 const target=await selectedConversation(page)
 assert.deepEqual(await storedModelConfiguration(page,target),{provider:'claude',model:'sonnet',effort:'max',accessMode:'full-access'})
 await page.eval(()=>document.querySelector('.composer-field textarea').focus());await page.type('AUTOR preservar raciocínio');await page.key('Enter')
 assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'AUTOR preservar raciocínio')
 await assert.rejects(packCommand(page,'chat.send',target,{text:'esforço inválido'}),/esforço indisponível|Effort level unavailable/i)
 assert.equal((await transport(page)).some(row=>row.text==='esforço inválido'),false)
 await openRealPicker(page)
 await waitFor(page,()=>document.querySelector('.picker-effort-options [data-effort="high"]'))
 await pick(page,'.picker-effort-options [data-effort="high"]');await applyPicker(page)
 await waitFor(page,()=>!document.querySelector('.picker-trigger.picker-unavailable')&&!document.querySelector('.model-catalog-menu:popover-open'))
 assert.deepEqual(await storedModelConfiguration(page,target),{provider:'claude',model:'sonnet',effort:'high',accessMode:'full-access'})
 assert.equal(JSON.parse(await readFile(modelSettingsFile(page),'utf8'))['mirai.sessions.defaultEffort.claude'],'max')
 assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'AUTOR preservar raciocínio')
})

const guideDialog='dialog.first-use-guide[open]',guideAgent=guideDialog+' input[name="first-use-agent"]',guideModel=guideDialog+' select[aria-label="Modelo padrão"]',guideEffort=guideDialog+' select[aria-label="Raciocínio padrão"]',guideAccess=guideDialog+' select[aria-label="Modo de acesso padrão"]'
const guideAgentValue=page=>page.eval(s=>document.querySelector(s+':checked')?.value,guideAgent)
const readyGuideAgents=page=>page.eval(s=>[...document.querySelectorAll(s+':not(:disabled)')].map(el=>el.value),guideAgent)
const waitGuideAgent=(page,provider)=>waitFor(page,(s,v)=>document.querySelector(s+`[value="${v}"]:not(:disabled)`),guideAgent,provider)
async function chooseGuideAgent(page,provider){
 await waitGuideAgent(page,provider)
 await themeClick(page,guideAgent+`[value="${provider}"]`)
 await waitFor(page,(s,v)=>document.querySelector(s+':checked')?.value===v&&!document.querySelector(s+':checked').disabled,guideAgent,provider)
}
const guideStep=(page,n)=>waitFor(page,(dialog,n)=>document.querySelector(`${dialog} [data-guide-step="${n}"]`),guideDialog,n)
async function guideNext(page,n){
 await waitFor(page,s=>document.querySelector(s+' [data-guide-next]')?.disabled===false,guideDialog)
 await themeClick(page,guideDialog+' [data-guide-next]');if(n)await guideStep(page,n)
}
async function guideBack(page,n){await themeClick(page,guideDialog+' [data-guide-back]');await guideStep(page,n)}
async function guideSkip(page){await themeClick(page,guideDialog+' [data-guide-skip]');await waitFor(page,s=>!document.querySelector(s),guideDialog)}
async function guideOpenManually(page){
 await openAgentSettings(page);await themeClick(page,'[data-open-first-use]');await guideStep(page,1)
}
async function guideToProject(page){await guideNext(page,2);await guideNext(page,3);await guideNext(page,4)}

test('MOD-GUIDE novo perfil e conclusão',async t=>{
 const page=await desktop(t,'picker',{freshProfile:true,catalogPending:'codex'})
 t.after(()=>writeFile(join(page.dir,'liberar-catalogo-codex'),'').catch(()=>{}))
 await t.test('MOD-05 AC-01',async()=>{
  await guideStep(page,1)
  assert.equal(await page.eval(s=>!!document.querySelector(s),guideDialog),true)
  assert.equal(await page.eval(()=>!!document.querySelector('dialog.agent-setup[open]')),false)
 })
 await t.test('MOD-05 AC-03',async()=>{
  assert.deepEqual(await page.eval(s=>[...document.querySelectorAll(s+' .first-use-steps li')].map(li=>li.textContent.slice(1)),guideDialog),['Agente','Modelo e raciocínio','Aprovação','Primeiro projeto'])
  await waitGuideAgent(page,'claude')
  assert.equal(await guideAgentValue(page),'claude')
  assert.equal(await page.eval(s=>document.querySelectorAll(s+':checked').length,guideAgent),1)
  assert.ok(await page.eval(s=>!!document.querySelector(s+' [data-guide-language]'),guideDialog))
  await selectDefaultControl(page,guideDialog+' [data-guide-language]','en')
  await waitFor(page,()=>document.documentElement.lang==='en')
  await selectDefaultControl(page,guideDialog+' [data-guide-language]','pt-BR')
  await waitFor(page,()=>document.documentElement.lang==='pt-BR')
  for(const provider of await readyGuideAgents(page))await waitCatalogActions(page,provider,'catalog-start',1)
  await t.waitFor(async()=>assert.ok((await transport(page)).some(row=>row.action==='effort-end'&&row.agent==='opencode'&&row.model==='enhanced')),{timeout:5000})
  await chooseGuideAgent(page,'codex')
  await guideNext(page,2)
 })
 await t.test('MOD-05 AC-07',async()=>{
  await waitFor(page,s=>[...document.querySelectorAll(s+' [role=status]')].some(el=>el.textContent.includes('Consultando modelos')),guideDialog)
  await writeFile(join(page.dir,'falhar-catalogo-codex'),'');await writeFile(join(page.dir,'liberar-catalogo-codex'),'')
  await waitFor(page,s=>[...document.querySelectorAll(s+' [role=alert]')].some(el=>el.textContent.includes('Não foi possível consultar modelos')),guideDialog)
  await removeFile(join(page.dir,'falhar-catalogo-codex'))
  await themeClick(page,guideDialog+' [data-setting-key="mirai.sessions.defaultModel.codex"] .save-failure button')
  await waitDefaultOptions(page,guideModel,['default','gpt','mini','shared'])
  await selectDefaultControl(page,guideModel,'gpt');await waitDefaultOptions(page,guideEffort,['default','medium','high','xhigh'])
  await selectDefaultControl(page,guideEffort,'high')
 })
 await t.test('MOD-05 AC-09',async()=>{
  await guideBack(page,1);assert.equal(await guideAgentValue(page),'codex')
  assert.match(await page.eval(s=>document.querySelector(s+' [aria-current=step]').textContent,guideDialog),/Agente/)
  await guideNext(page,2);assert.match(await page.eval(s=>document.querySelector(s+' [aria-current=step]').textContent,guideDialog),/Modelo e raciocínio/);assert.equal(await defaultValue(page,guideModel),'gpt');assert.equal(await defaultValue(page,guideEffort),'high')
  await guideNext(page,3)
  assert.match(await page.eval(s=>document.querySelector(s+' [aria-current=step]').textContent,guideDialog),/Aprovação/)
 })
 await t.test('MOD-05 AC-08',async()=>{
  assert.deepEqual(await optionValues(page,guideAccess),['ask-for-approval','full-access'])
  assert.equal(await defaultValue(page,guideAccess),'full-access')
  assert.match(await page.eval(s=>document.querySelector(s+' .first-use-content').textContent,guideDialog),/O agente poderá rodar qualquer ferramenta sem pedir/)
  await selectDefaultControl(page,guideAccess,'ask-for-approval')
  await waitFor(page,s=>document.querySelector(s+' .first-use-content')?.textContent.includes('Pede aprovação para editar'),guideDialog)
 })
 await t.test('MOD-05 AC-06',async()=>{
  const file=JSON.parse(await readFile(modelSettingsFile(page),'utf8'))
  assert.equal(file['mirai.sessions.defaultAgent'],'codex')
  assert.equal(file['mirai.sessions.defaultModel.codex'],'gpt');assert.equal(file['mirai.sessions.defaultEffort.codex'],'high')
  assert.equal(file['mirai.sessions.accessMode'],'ask-for-approval')
  await guideNext(page,4)
 })
 const repo=await projectRepository(page,'primeiro-projeto'),invalid=join(page.dir,'pasta-sem-git')
 await mkdir(invalid,{recursive:true})
 await t.test('MOD-06 AC-01',async()=>{
  await waitFor(page,s=>document.querySelector(s+' .clone-form [data-folder-trigger]'),guideDialog)
  await page.folders([repo,invalid]);await themeClick(page,guideDialog+' .clone-form [data-folder-trigger]')
  await waitFor(page,s=>document.querySelectorAll(s+' .clone-entry').length===2,guideDialog)
  assert.match(await page.eval(s=>document.querySelector(s+' .clone-form').textContent,guideDialog),/primeiro-projeto/)
  assert.ok(await page.eval(s=>!!document.querySelector(s+' .clone-entry .choice-trigger'),guideDialog))
 })
 await t.test('MOD-06 AC-04',async()=>{
  assert.equal(await page.eval(s=>!!document.querySelector(s+' .clone-form [type=submit]'),guideDialog),false)
  await guideNext(page)
  await waitFor(page,s=>document.querySelector(s+' .first-use-projects')?.textContent.includes('primeiro-projeto')&&document.querySelector(s+' .clone-entry [role=alert]'),guideDialog)
  assert.ok(await page.eval(s=>!!document.querySelector(s+' .clone-entry [role=alert]'),guideDialog))
  assert.match(await page.eval(s=>document.querySelector(s+' .first-use-projects').textContent,guideDialog),/primeiro-projeto/)
  await themeClick(page,guideDialog+' .clone-entry button.ghost-button')
  await waitFor(page,s=>!document.querySelector(s+' .clone-entry [role=alert]'),guideDialog)
  git(invalid,'init','-q','-b','main');git(invalid,'commit','--allow-empty','-qm','base')
  await page.folders([invalid]);await themeClick(page,guideDialog+' .clone-form [data-folder-trigger]')
  await waitFor(page,s=>document.querySelector(s+' .clone-entry .choice-trigger'),guideDialog)
  await guideNext(page)
  await waitFor(page,s=>!document.querySelector(s),guideDialog)
  const projects=(await packCommand(page,'catalog.list',projectEnvironment(page))).projects
  assert.ok(projects.some(project=>project.path===repo)&&projects.some(project=>project.path===invalid&&project.reference==='main'))
 })
 await t.test('MOD-06 AC-02',async()=>{
  const projects=(await packCommand(page,'catalog.list',projectEnvironment(page))).projects
  assert.ok(projects.some(project=>project.path===repo&&project.reference==='main'))
 })
 await t.test('MOD-GUIDE projeto salvo preservado ao pular',async()=>{
  await guideOpenManually(page);await guideSkip(page)
  assert.ok((await packCommand(page,'catalog.list',projectEnvironment(page))).projects.some(project=>project.path===repo))
  assert.equal(JSON.parse(await readFile(modelSettingsFile(page),'utf8'))['mirai.sessions.defaultEffort.codex'],'high')
  await guideOpenManually(page);assert.equal(await guideAgentValue(page),'codex')
  await guideNext(page,2);assert.equal(await defaultValue(page,guideModel),'gpt');assert.equal(await defaultValue(page,guideEffort),'high')
  await guideNext(page,3);assert.equal(await defaultValue(page,guideAccess),'ask-for-approval')
  await guideNext(page,4);await waitFor(page,s=>document.querySelector(s+' .first-use-projects')?.textContent.includes('primeiro-projeto'),guideDialog)
 })
 await t.test('MOD-05 AC-12',async()=>{
  await guideNext(page);await waitFor(page,s=>!document.querySelector(s),guideDialog)
  await page.eval(()=>document.querySelector('button[aria-label^="Atividades"]').click())
  await waitFor(page,()=>document.querySelector('.picker-trigger'))
  await newTab(page,'Nova sessão')
  await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 2'))
  assert.deepEqual(await storedModelConfiguration(page,await selectedConversation(page)),{provider:'codex',model:'gpt',effort:'high',accessMode:'ask-for-approval'})
  assert.equal(JSON.parse(await readFile(join(page.dir,'electron','first-use.json'),'utf8')).status,'completed')
  await page.restart();await waitFor(page,()=>document.querySelector('.picker-trigger'))
  assert.equal(await page.eval(s=>!!document.querySelector(s),guideDialog),false)
 })
})

test('MOD-GUIDE agentes indisponíveis, pular e reabrir',async t=>{
 const page=await desktop(t,'setup',{freshProfile:true})
 await guideStep(page,1)
 await t.test('MOD-05 AC-05',async()=>{
  await waitFor(page,s=>document.querySelectorAll(s+' [data-agent-status="missing"]').length===5,guideDialog)
  assert.deepEqual(await readyGuideAgents(page),[])
  assert.equal(await page.eval(s=>document.querySelector(s+' [data-guide-next]').disabled,guideDialog),true)
 })
 await t.test('MOD-05 AC-10',async()=>{
  await writeFile(join(page.dir,'agent-status-claude'),'failed');await writeFile(join(page.dir,'agent-status-opencode'),'login');await writeFile(join(page.dir,'agent-status-copilot'),'incompatible')
  await themeClick(page,guideDialog+' [data-guide-detect]')
  await waitFor(page,s=>!!document.querySelector(s+' [data-agent-status="failed"]')&&!!document.querySelector(s+' [data-agent-status="login"]'),guideDialog)
  assert.ok(await page.eval(s=>!document.querySelector(s+' [data-guide-skip]').disabled&&!document.querySelector(s+' [data-guide-detect]').disabled,guideDialog))
  assert.deepEqual(await readyGuideAgents(page),[])
 })
 await t.test('MOD-05 AC-04',async()=>{
  assert.ok(await page.eval(s=>!!document.querySelector(s+' [data-agent-status="incompatible"]')&&!!document.querySelector(s+' [data-agent-status="missing"]'),guideDialog))
  assert.ok(await page.eval(s=>!!document.querySelector(s+' [data-install-agent="codex"]:not(:disabled)'),guideDialog))
  assert.match(await page.eval(s=>document.querySelector(s).textContent,guideDialog),/Entrar em OpenCode|Autenticar OpenCode/)
  assert.equal(await page.eval(()=>!!document.querySelector('dialog.agent-setup[open]')),false)
  await themeClick(page,guideDialog+' [data-install-agent="codex"]')
  await waitAgentText(page,'Instalar Codex neste ambiente?')
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('dialog.agent-setup[open]'))
  assert.ok(await page.eval(s=>!!document.querySelector(s),guideDialog))
  assert.deepEqual(await agentAttempts(page),[])
  await themeClick(page,guideDialog+' [data-install-agent="codex"]')
  await waitAgentText(page,'Instalar Codex neste ambiente?')
  await clickAgentButton(page,'Instalar Codex')
  await waitFor(page,()=>!document.querySelector('dialog.agent-setup[open]'))
  await waitGuideAgent(page,'codex')
  await waitFor(page,s=>document.querySelector(s+':checked')?.value==='codex',guideAgent)
  await waitFor(page,s=>!document.querySelector(s+' [data-guide-next]').disabled,guideDialog)
 })
 await t.test('MOD-05 AC-11',async()=>{
  await guideSkip(page)
  assert.equal(JSON.parse(await readFile(modelSettingsFile(page),'utf8'))['mirai.sessions.defaultAgent'],'codex')
  assert.equal(await page.eval(()=>!!document.querySelector('dialog.agent-setup[open]')),false)
  await waitFor(page,()=>document.querySelector('button[aria-label="Nova aba"]'))
  await newTab(page,'Nova sessão');await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 2'))
  assert.equal((await storedModelConfiguration(page,await selectedConversation(page))).provider,'codex')
 })
 await t.test('MOD-05 AC-13',async()=>{
  await page.restart();await waitFor(page,()=>document.querySelector('.picker-trigger'))
  assert.equal(await page.eval(s=>!!document.querySelector(s),guideDialog),false)
  assert.equal(JSON.parse(await readFile(join(page.dir,'electron','first-use.json'),'utf8')).status,'skipped')
 })
 await t.test('MOD-05 AC-14',async()=>{
  await guideOpenManually(page)
  assert.equal(await guideAgentValue(page),'codex')
  await guideNext(page,2)
  assert.equal(await defaultValue(page,guideModel),'default')
  assert.equal(await defaultValue(page,guideEffort),'default')
  await guideSkip(page)
 })
 await t.test('MOD-06 AC-05',async()=>{
  assert.deepEqual((await packCommand(page,'catalog.list',projectEnvironment(page))).projects,[])
  await clickAgentControl(page,'.activity-rail button[aria-label="Projetos"]')
  await waitFor(page,()=>document.querySelector('.clone-form [data-folder-trigger]'))
  assert.ok(await page.eval(()=>!!document.querySelector('.clone-form [data-folder-trigger]')))
 })
})

test('MOD-GUIDE perfil anterior e projeto cadastrado',async t=>{
 const page=await pickerConversation(t)
 await t.test('MOD-05 AC-02',async()=>{
  assert.equal(await page.eval(s=>!!document.querySelector(s),guideDialog),false)
  await guideOpenManually(page);assert.ok(await page.eval(s=>!!document.querySelector(s),guideDialog))
 })
 await guideSkip(page)
 const repo=await projectRepository(page,'projeto-existente')
 await packCommand(page,'project.save',projectEnvironment(page),{path:repo,reference:'main'})
 // The guide reads the existing catalog again when re-opened.
 await themeClick(page,'[data-open-first-use]');await guideStep(page,1)
 await guideToProject(page)
 await t.test('MOD-06 AC-03',async()=>{
  await waitFor(page,s=>document.querySelector(s+' .first-use-projects')?.textContent.includes('projeto-existente'),guideDialog)
  assert.equal(await page.eval(s=>document.querySelector(s+' [data-guide-next]').disabled,guideDialog),false)
  await guideNext(page);await waitFor(page,s=>!document.querySelector(s),guideDialog)
 })
})

test('MOD-GUIDE controles responsivos e idiomas',async t=>{
 const page=await desktop(t,'picker',{freshProfile:true})
 await guideStep(page,1);await guideNext(page,2)
 await t.test('MOD-06 AC-06',async()=>{
  async function focusReachable(selectors,size){
   for(const selector of selectors){
    await waitFor(page,s=>document.querySelector(s)&&!document.querySelector(s).disabled,selector)
    const reachable=await page.eval(s=>{const el=document.querySelector(s);el.scrollIntoView({block:'nearest'});el.focus();const r=el.getBoundingClientRect();return document.activeElement===el&&r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth},selector)
    assert.equal(reachable,true,selector+' '+size)
   }
   await page.eval(s=>document.querySelector(s).focus(),selectors[0]);await page.chord('Tab')
   assert.ok(await page.eval(s=>document.querySelector(s).contains(document.activeElement),guideDialog))
  }
  for(const size of [[1280,840],[700,480]]){
   await page.resize(size);await guideBack(page,1)
   await focusReachable([guideDialog+' [data-guide-language]',guideAgent+':checked',guideDialog+' [data-guide-detect]',guideDialog+' [data-guide-skip]',guideDialog+' [data-guide-next]'],size)
   await evidence(page,`guia-agentes-${size[0]}`)
   await guideNext(page,2)
   await focusReachable([guideModel,guideEffort,guideDialog+' [data-guide-back]',guideDialog+' [data-guide-skip]',guideDialog+' [data-guide-next]'],size)
   await evidence(page,`guia-configuracao-${size[0]}`)
   await guideNext(page,3)
   await focusReachable([guideAccess,guideDialog+' [data-guide-back]',guideDialog+' [data-guide-next]'],size)
   await guideNext(page,4)
   await focusReachable([guideDialog+' .clone-form [data-folder-trigger]',guideDialog+' [data-guide-back]',guideDialog+' [data-guide-skip]'],size)
   await guideBack(page,3);await guideBack(page,2)
  }
 })
 await t.test('MOD-06 AC-07',async()=>{
  const file=modelSettingsFile(page),values=JSON.parse(await readFile(file,'utf8'))
  await writeFile(file,JSON.stringify({...values,'mirai.locale':'en'}))
  await waitFor(page,s=>document.documentElement.lang==='en'&&document.querySelector(s)?.getAttribute('aria-label')==='Initial setup',guideDialog)
  assert.ok(await page.eval(s=>!!document.querySelector(s+' select[aria-label="Default model"]')&&!!document.querySelector(s+' select[aria-label="Default reasoning"]'),guideDialog))
  assert.equal(await page.eval(s=>document.querySelector(s+' [data-guide-skip]').textContent,guideDialog),'Skip guide')
  await writeFile(file,JSON.stringify({...values,'mirai.locale':'pt-BR'}))
  await waitFor(page,s=>document.querySelector(s)?.getAttribute('aria-label')==='Configuração inicial',guideDialog)
  await guideSkip(page)
 })
})


test('MOD-GUIDE retry de descoberta do ambiente',async t=>{
 const page=await desktop(t,'picker',{freshProfile:true,environmentUnavailable:true})
 await guideStep(page,1)
 await waitFor(page,s=>document.querySelector(s+' .first-use-content')?.textContent.includes('Aguardando um ambiente disponível'),guideDialog)
 assert.equal(await page.eval(s=>document.querySelector(s+' [data-guide-skip]').disabled,guideDialog),false)
 await removeFile(join(page.dir,'environment-unavailable'))
 await themeClick(page,guideDialog+' .first-use-content button')
 await waitGuideAgent(page,'claude')
 await guideNext(page,2);await guideSkip(page)
})

test('MOD-GUIDE Settings e correção acessíveis em janela estreita',async t=>{
 const page=await pickerConversation(t)
 await openAgentSettings(page);await selectDefaultModel(page,'opus');await selectDefaultEffort(page,'high')
 const modelReset='[data-restore="mirai.sessions.defaultModel.claude"]',effortReset='[data-restore="mirai.sessions.defaultEffort.claude"]'
 for(const size of [[1280,840],[700,480]]){
  await page.resize(size)
  for(const selector of [defaultAgent,settingsModel,settingsEffort,modelReset,effortReset]){
   assert.ok(await page.eval(s=>{const el=document.querySelector(s);el.scrollIntoView({block:'nearest'});el.focus();const r=el.getBoundingClientRect();return document.activeElement===el&&r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth},selector))
  }
  for(const [control,reset] of [[settingsModel,modelReset],[settingsEffort,effortReset]]){
   await page.eval(s=>document.querySelector(s).focus(),control);await page.chord('Tab')
   assert.ok(await page.eval(s=>document.activeElement?.matches(s),reset))
  }
 }
 await page.resize([1280,840]);await modelDefaultsOnDisk(page,{'mirai.sessions.defaultModel.claude':'removed'})
 await page.eval(()=>document.querySelector('button[aria-label^="Atividades"]').click())
 for(const size of [[1280,840],[700,480]]){
  await page.resize([1280,840]);await newTab(page,'Nova sessão');await waitFor(page,()=>document.querySelector('.picker-trigger.picker-unavailable'))
  const target=await selectedConversation(page)
  await page.resize(size);await evidence(page,`picker-configuracao-indisponivel-${size[0]}`)
  await page.eval(()=>document.querySelector('.picker-trigger').focus());await page.key('Enter')
  await waitFor(page,s=>document.activeElement?.matches(s),pickerSearch)
  assert.ok(await page.eval(()=>{const r=document.querySelector('.model-catalog-menu:popover-open').getBoundingClientRect();return r.top>=-1&&r.bottom<=innerHeight+1&&r.left>=-1&&r.right<=innerWidth+1}))
  await page.type('Sonnet 4.6');await waitFor(page,s=>document.querySelector(s),pickerModel('claude','sonnet'))
  await page.chord('ArrowDown');assert.ok(await page.eval(s=>document.activeElement?.matches(s),pickerModel('claude','sonnet')))
  await page.key('Enter')
  await waitFor(page,s=>document.querySelector(s)?.disabled===false,reviewButton)
  for(let index=0;index<30&&!(await page.eval(s=>document.activeElement?.matches(s),reviewButton));index++)await page.chord('Tab')
  assert.ok(await page.eval(s=>document.activeElement?.matches(s),reviewButton))
  await page.key('Enter')
  await waitFor(page,()=>!document.querySelector('.picker-trigger.picker-unavailable')&&!document.querySelector('.model-catalog-menu:popover-open'))
  assert.equal((await storedModelConfiguration(page,target)).model,'sonnet')
 }
})


test('MOD-GUIDE pular sem ambiente e reiniciar',async t=>{
 const page=await desktop(t,'setup',{freshProfile:true,environmentUnavailable:true})
 await guideStep(page,1);await guideSkip(page)
 await removeFile(join(page.dir,'environment-unavailable'));await page.restart()
 await waitFor(page,()=>document.querySelector('.picker-trigger'))
 await openAgentSettings(page)
 await waitFor(page,()=>[...document.querySelectorAll('.settings-detail [role=alert]')].some(el=>el.textContent.includes('O agente configurado não está disponível')))
 assert.equal(await page.eval(()=>!!document.querySelector('dialog.agent-setup[open],dialog.first-use-guide[open]')),false)
})


test('MOD-SETTINGS alias padrão permite raciocínio confirmado',async t=>{
 const page=await pickerConversation(t,{catalogPending:'claude'})
 t.after(()=>writeFile(join(page.dir,'liberar-catalogo-claude'),'').catch(()=>{}))
 await writeFile(join(page.dir,'catalog-default-alias-claude'),'');await writeFile(join(page.dir,'liberar-catalogo-claude'),'')
 await openAgentSettings(page)
 await waitDefaultOptions(page,settingsEffort,['default','medium','high'])
 assert.equal(await defaultValue(page,settingsModel),'default')
 assert.match(await page.eval(()=>document.querySelector('select[aria-label="Modelo padrão"]').title),/Padrão do provedor.*Claude padrão/)
 await selectDefaultEffort(page,'high')
 await page.eval(()=>document.querySelector('button[aria-label^="Atividades"]').click())
 await newTab(page,'Nova sessão');await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 2'))
 assert.deepEqual(await storedModelConfiguration(page,await selectedConversation(page)),{provider:'claude',model:null,effort:'high',accessMode:'full-access'})
 await message(page,'AUTOR modelo padrão com raciocínio')
 await waitFor(page,()=>document.querySelector('.assistant-author[data-provider="claude"]'))
 assert.equal((await transport(page)).find(row=>row.text==='AUTOR modelo padrão com raciocínio')?.effort,'high')
})

test('MOD-RECOVERY agente explícito indisponível, correção e retorno',async t=>{
 const page=await pickerConversation(t)
 await openAgentSettings(page);await selectDefaultAgent(page,'codex');await selectDefaultModel(page,'gpt');await selectDefaultEffort(page,'high')
 const marker=join(page.dir,'agent-status-codex')
 await writeFile(marker,'missing');await rescanModelAgents(page)
 await waitFor(page,()=>[...document.querySelectorAll('.settings-detail [role=alert]')].some(el=>el.textContent.includes('O agente configurado não está disponível')))
 assert.equal(await defaultValue(page,defaultAgent),'codex')
 assert.ok(await page.eval(s=>document.querySelector(s+' [data-agent-provider=codex][data-agent-status=missing] input:checked')?.disabled,settingsAgentList))
 const saved=JSON.parse(await readFile(modelSettingsFile(page),'utf8'))
 assert.equal(saved['mirai.sessions.defaultAgent'],'codex');assert.equal(saved['mirai.sessions.defaultModel.codex'],'gpt');assert.equal(saved['mirai.sessions.defaultEffort.codex'],'high')
 // The configuration action must also offer authentication when the state changes.
 await writeFile(marker,'login');await rescanModelAgents(page)
 assert.ok(await page.eval(s=>document.querySelector(s+' [data-agent-provider=codex][data-agent-status=login] input:checked')?.disabled,settingsAgentList))
 assert.ok(await page.eval(s=>[...document.querySelectorAll(s+' button')].some(b=>b.textContent==='Entrar em Codex'&&!b.disabled),settingsAgentList))
 await page.eval(()=>document.querySelector('button[aria-label^="Atividades"]').click())
 await newTab(page,'Nova sessão')
 await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 2')&&document.querySelector('.picker-trigger.picker-unavailable'))
 const unavailable=await selectedConversation(page)
 assert.deepEqual(await storedModelConfiguration(page,unavailable),{provider:'codex',model:'gpt',effort:'high',accessMode:'full-access'})
 assert.match(await page.eval(()=>document.querySelector('.composer-configuration-issue').textContent),/O agente configurado não está disponível/)
 const highlight=await page.eval(()=>{const button=document.querySelector('.picker-trigger');return document.getElementById(button.getAttribute('aria-describedby'))?.textContent})
 assert.match(highlight,/O agente configurado não está disponível/)
 await page.eval(()=>document.querySelector('.composer-field textarea').focus());await page.type('AUTOR agente corrigido');await page.key('Enter')
 assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'AUTOR agente corrigido')
 await assert.rejects(packCommand(page,'chat.send',unavailable,{text:'não executar agente'}),/Provedor indisponível|Provider unavailable/)
 assert.equal((await transport(page)).some(row=>row.text==='não executar agente'),false)
 await openRealPicker(page);await selectRealModel(page,'claude','opus');await applyPicker(page)
 await waitFor(page,()=>!document.querySelector('.picker-trigger.picker-unavailable')&&!document.querySelector('.model-catalog-menu:popover-open'))
 assert.equal((await storedModelConfiguration(page,unavailable)).provider,'claude')
 assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'AUTOR agente corrigido')
 await page.eval(()=>document.querySelector('.composer-field textarea').focus());await page.key('Enter')
 await waitFor(page,()=>document.querySelector('.assistant-author[data-provider="claude"]'))
 assert.equal((await transport(page)).find(row=>row.text==='AUTOR agente corrigido')?.agent,'claude')
 await newTab(page,'Nova sessão');await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 3')&&document.querySelector('.picker-trigger.picker-unavailable'))
 const waiting=await selectedConversation(page)
 assert.equal((await storedModelConfiguration(page,waiting)).provider,'codex')
 await openAgentSettings(page);await removeFile(marker);await rescanModelAgents(page)
 await waitDefaultOptions(page,settingsModel,['default','gpt','mini','shared'])
 assert.equal(await defaultValue(page,defaultAgent),'codex')
 assert.equal(await defaultValue(page,settingsModel),'gpt');assert.equal(await defaultValue(page,settingsEffort),'high')
 assert.equal(await page.eval(()=>[...document.querySelectorAll('.settings-detail [role=alert]')].some(el=>el.textContent.includes('O agente configurado não está disponível'))),false)
 await page.eval(()=>document.querySelector('button[aria-label^="Atividades"]').click())
 await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 3')&&!document.querySelector('.picker-trigger.picker-unavailable'))
 assert.deepEqual(await storedModelConfiguration(page,waiting),{provider:'codex',model:'gpt',effort:'high',accessMode:'full-access'})
})

test('MOD-RECOVERY falha transitória de inventário e catálogo na sessão',async t=>{
 const page=await pickerConversation(t)
 await openAgentSettings(page);await selectDefaultModel(page,'opus');await selectDefaultEffort(page,'high')
 const detector=join(page.dir,'agent-detection-failure');await writeFile(detector,'')
 await themeClick(page,detectAgents)
 await waitFor(page,()=>document.querySelector('[data-agent-detection-error]')?.textContent.includes('Falha de detecção no ensaio'))
 assert.equal(await page.eval(()=>document.querySelector('[data-agent-detection-error]').getAttribute('role')),'status')
 assert.ok(await page.eval(()=>document.querySelector('[data-agent-detection-error]').closest('.settings-row').contains(document.querySelector('[data-agent-detect-retry]'))))
 await themeClick(page,'[data-settings-page=appearance]')
 await waitFor(page,()=>document.querySelector('.appearance-settings'))
 assert.equal(await page.eval(()=>!!document.querySelector('[data-agent-detection-error]')),false)
 await themeClick(page,'[data-settings-page=sessions]')
 await waitFor(page,s=>document.querySelector(s),settingsAgentList)
 assert.equal(await defaultValue(page,settingsModel),'opus')
 assert.equal(await defaultValue(page,defaultAgent),'claude')
 assert.equal(await page.eval(()=>[...document.querySelectorAll('.settings-detail [role=alert]')].some(el=>el.textContent.includes('O agente configurado não está disponível'))),false)
 await removeFile(detector)
 await writeFile(join(page.dir,'catalog-profile'),'temporary-failure')
 await writeFile(join(page.dir,'falhar-catalogo-claude'),'')
 await themeClick(page,'[data-agent-detect-retry]')
 await waitFor(page,()=>[...document.querySelectorAll('.settings-detail [role=alert]')].some(el=>el.textContent.includes('Não foi possível consultar modelos')))
 assert.equal(await defaultValue(page,settingsModel),'opus')
 await page.eval(()=>document.querySelector('button[aria-label^="Atividades"]').click())
 await newTab(page,'Nova sessão');await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes('Sessão 2'))
 await waitFor(page,()=>document.querySelector('.composer-configuration-query')?.textContent.includes('Não foi possível consultar modelos'))
 assert.equal(await page.eval(()=>!!document.querySelector('.picker-trigger.picker-unavailable')),false)
 const target=await selectedConversation(page)
 assert.deepEqual(await storedModelConfiguration(page,target),{provider:'claude',model:'opus',effort:'high',accessMode:'full-access'})
 await removeFile(join(page.dir,'falhar-catalogo-claude'))
 await themeClick(page,'.composer-configuration-query button')
 await waitFor(page,()=>!document.querySelector('.composer-configuration-query')&&document.querySelector('.picker-trigger.picker-unavailable'))
 assert.equal(JSON.parse(await readFile(modelSettingsFile(page),'utf8'))['mirai.sessions.defaultModel.claude'],'opus')
})

test('MOD-GUIDE fechar por Escape conserva escolhas explícitas',async t=>{
 const page=await desktop(t,'picker',{freshProfile:true})
 await guideStep(page,1);await guideNext(page,2)
 await selectDefaultControl(page,guideModel,'sonnet');await selectDefaultControl(page,guideEffort,'high')
 await waitFor(page,s=>!document.querySelector(s+' [data-guide-next]').disabled,guideDialog)
 await page.key('Escape');await waitFor(page,s=>!document.querySelector(s),guideDialog)
 assert.equal(JSON.parse(await readFile(modelSettingsFile(page),'utf8'))['mirai.sessions.defaultModel.claude'],'sonnet')
 assert.equal(JSON.parse(await readFile(modelSettingsFile(page),'utf8'))['mirai.sessions.defaultEffort.claude'],'high')
 await page.restart();await waitFor(page,()=>document.querySelector('.picker-trigger'))
 assert.equal(await page.eval(s=>!!document.querySelector(s),guideDialog),false)
 await guideOpenManually(page);await guideNext(page,2)
 assert.equal(await defaultValue(page,guideModel),'sonnet');assert.equal(await defaultValue(page,guideEffort),'high')
 await guideSkip(page)
})

test('MOD-GUIDE localização das etapas, carregamento e diagnósticos',async t=>{
 const page=await desktop(t,'picker',{freshProfile:true,catalogPending:'claude'})
 t.after(()=>writeFile(join(page.dir,'liberar-catalogo-claude'),'').catch(()=>{}))
 const file=modelSettingsFile(page)
 const translate=async language=>{
  const values=JSON.parse(await readFile(file,'utf8'));await writeFile(file,JSON.stringify({...values,'mirai.locale':language}))
  await waitFor(page,language=>document.documentElement.lang===language,language)
 }
 await guideStep(page,1)
 await waitGuideAgent(page,'claude')
 assert.match(await page.eval(s=>document.querySelector(s+' .first-use-content').textContent,guideDialog),/Escolha um agente disponível/)
 await translate('en')
 assert.match(await page.eval(s=>document.querySelector(s+' .first-use-content').textContent,guideDialog),/Choose an available agent/)
 assert.deepEqual(await page.eval(s=>[...document.querySelectorAll(s+' .first-use-steps li')].map(li=>li.textContent.slice(1)),guideDialog),['Agent','Model and reasoning','Approval','First project'])
 await guideNext(page,2)
 await waitFor(page,s=>[...document.querySelectorAll(s+' [role=status]')].some(e=>e.textContent.includes('Loading models')),guideDialog)
 await translate('pt-BR')
 assert.match(await page.eval(s=>document.querySelector(s+' .first-use-content').textContent,guideDialog),/Consultando modelos/)
 await writeFile(join(page.dir,'falhar-catalogo-claude'),'');await writeFile(join(page.dir,'liberar-catalogo-claude'),'')
 await waitFor(page,s=>[...document.querySelectorAll(s+' [role=alert]')].some(e=>e.textContent.includes('Não foi possível consultar modelos')),guideDialog)
 await translate('en')
 assert.match(await page.eval(s=>document.querySelector(s+' [role=alert]').textContent,guideDialog),/Could not load models.*Try again/)
 await removeFile(join(page.dir,'falhar-catalogo-claude'));await themeClick(page,guideDialog+' [role=alert] button')
 await waitDefaultOptions(page,guideDialog+' select[aria-label="Default model"]',['default','opus','sonnet','shared'])
 await guideNext(page,3)
 assert.match(await page.eval(s=>document.querySelector(s+' .first-use-content').textContent,guideDialog),/The agent will be able to run any tool without asking/)
 await translate('pt-BR')
 assert.match(await page.eval(s=>document.querySelector(s+' .first-use-content').textContent,guideDialog),/O agente poderá rodar qualquer ferramenta sem pedir/)
 await guideNext(page,4)
 await waitFor(page,s=>document.querySelector(s+' .clone-form button[data-folder-trigger]'),guideDialog)
 assert.match(await page.eval(s=>document.querySelector(s+' .first-use-content').textContent,guideDialog),/Cadastre uma pasta de projeto.*Escolher pastas/)
 await translate('en')
 assert.match(await page.eval(s=>document.querySelector(s+' .first-use-content').textContent,guideDialog),/Register a project folder.*Choose folders/)
 await translate('pt-BR');await guideSkip(page)
 await modelDefaultsOnDisk(page,{'mirai.sessions.defaultModel.claude':'retired-language'})
 await openAgentSettings(page)
 await waitFor(page,()=>[...document.querySelectorAll('.settings-detail [role=alert]')].some(el=>el.textContent.includes('O modelo configurado não está disponível')))
 await translate('en')
 assert.ok(await page.eval(()=>!!document.querySelector('.settings-detail select[aria-label="Default model"]')&&!!document.querySelector('.settings-detail select[aria-label="Default reasoning"]')))
 assert.match(await page.eval(()=>document.querySelector('.settings-detail [role=alert]').textContent),/The configured model is unavailable/)
 await translate('pt-BR');await page.eval(()=>document.querySelector('button[aria-label^="Atividades"]').click())
 await newTab(page,'Nova sessão');await waitFor(page,()=>document.querySelector('.picker-trigger.picker-unavailable'))
 assert.match(await page.eval(()=>document.querySelector('.composer-configuration-issue').textContent),/O modelo configurado não está disponível/)
 await translate('en')
 assert.match(await page.eval(()=>document.querySelector('.composer-configuration-issue').textContent),/The configured model is unavailable/)
})

test('Foco limita busca e seleção aos chats em painéis divididos',async t=>{
  const page=await activityWithSessions(t,2)
  await message(page,'mensagem exclusiva direita')
  await clickTabLabel(page,'Sessão 1')
  await message(page,'mensagem exclusiva esquerda')
  await clickTabLabel(page,'Sessão 2')
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 1','Sessão 2')
  for(const [pane,word,other] of [['primary','esquerda','direita'],['secondary','direita','esquerda']]){
    await page.eval(pane=>document.querySelector('.workspace-pane-content[data-pane="'+pane+'"]').focus(),pane)
    await page.chord('Mod+A')
    const selection=await page.eval(()=>window.getSelection().toString())
    assert.ok(selection.includes('mensagem exclusiva '+word))
    assert.ok(!selection.includes('mensagem exclusiva '+other))
    await page.chord('Mod+F')
    await waitFor(page,pane=>document.activeElement?.closest('.workspace-pane-content')?.dataset.pane===pane&&document.activeElement.matches('.content-find input'),pane)
    await page.type('mensagem exclusiva '+word)
    await waitFor(page,()=>/^1\/[1-9]\d*$/.test(document.querySelector('.content-find [role=status]')?.textContent??''))
    await page.key('Escape')
  }
  await page.eval(()=>{window.getSelection().removeAllRanges();document.querySelector('.rail-settings').focus()})
  await page.chord('Mod+A')
  assert.equal(await page.eval(()=>window.getSelection().toString()),'')
})

const nameOptions=['Busca nos chats','Correção da autenticação OAuth','Nomeação de sessões']
const offerNames=page=>page.eval(()=>[...document.querySelectorAll('.title-suggestion .request-option')].map(button=>button.textContent))
const nameCard=page=>waitFor(page,()=>document.querySelector('.title-suggestion'))
const noNameCard=page=>waitFor(page,()=>!document.querySelector('.title-suggestion'))
async function namingPage(t,prompt='NAME three'){
  const {page,origin}=await packActivityPage(t,'naming')
  await message(page,prompt)
  await nameCard(page)
  return {page,origin}
}
async function clickName(page,name){
  const point=await page.eval(name=>{
    const button=[...document.querySelectorAll('.title-suggestion button')].find(button=>button.textContent===name)
    if(!button)throw Error('Missing name control '+name)
    button.scrollIntoView({block:'nearest'})
    const r=button.getBoundingClientRect()
    return [r.x+r.width/2,r.y+r.height/2]
  },name)
  await page.clickAt(...point)
}
function nameRow(page,target){
  return withStore(page,store=>({...store.sql.prepare('SELECT title,title_is_default,title_suggestion FROM chat_sessions WHERE id=?').get(target.sessionId)}))
}

test('NAME-06 AC-01 card com três opções aparece após a conclusão acima do composer',async t=>{
  const {page,origin}=await packActivityPage(t,'naming')
  await modelDefaultsOnDisk(page,{'mirai.sessions.toolCalls':'expanded'})
  await waitFor(page,()=>JSON.parse(localStorage.getItem('mirai.sessionDefaults.v1')).toolCalls==='expanded')
  await message(page,'NAME hold')
  await waitFor(page,()=>document.querySelector('.history-scroll')?.textContent.includes('Resposta do agente'))
  assert.equal(await page.eval(()=>!!document.querySelector('.title-suggestion')),false)
  assert.equal(await page.eval(names=>names.some(name=>document.querySelector('.history-scroll').textContent.includes(name)),nameOptions),false)
  assert.equal((await nameRow(page,origin)).title_suggestion,null)
  assert.ok(await withStore(page,store=>store.events(0,2048).some(e=>e.kind==='chat.item'&&e.payload.name==='mcp__mirai__mirai_suggest_session_names'&&e.payload.state==='completed')))
  await writeFile(join(page.dir,'release-name-offer'),'')
  await nameCard(page)
  assert.deepEqual(await offerNames(page),nameOptions)
  assert.deepEqual(await page.eval(()=>{
    const card=document.querySelector('.title-suggestion'),composer=document.querySelector('.chat-composer'),history=document.querySelector('.history-scroll')
    return [card.matches('.request-card.question.pending'),!!card.closest('.pending-dock'),history.compareDocumentPosition(card)&Node.DOCUMENT_POSITION_FOLLOWING,
      card.getBoundingClientRect().bottom<=composer.getBoundingClientRect().top,
      [...card.querySelectorAll('.request-actions button')].map(button=>button.textContent)]
  }),[true,true,4,true,['Definir outro nome','Dispensar']])
  assert.deepEqual(JSON.parse((await nameRow(page,origin)).title_suggestion).names,nameOptions)
})

test('NAME-06 AC-02 clique em opção aplica nome exato de uma única vez em aba e lateral',async t=>{
  const {page,origin}=await namingPage(t,'NAME three')
  await clickName(page,nameOptions[1])
  await verifyTitle(page,nameOptions[1])
  await noNameCard(page)
  assert.deepEqual(await nameRow(page,origin),{title:nameOptions[1],title_is_default:0,title_suggestion:''})
  const decisions=await withStore(page,store=>store.events(0,2048).filter(event=>event.target.sessionId===origin.sessionId&&event.kind==='session.titleDecided'))
  assert.equal(decisions.length,1)
  assert.equal(decisions[0].payload.decision,'accept')
})

test('NAME-06 AC-03 definir outro nome abre campo e controles de salvar/cancelar',async t=>{
  const {page}=await namingPage(t,'NAME one')
  assert.deepEqual(await offerNames(page),[nameOptions[0]])
  await clickName(page,'Definir outro nome')
  assert.deepEqual(await page.eval(()=>{const input=document.querySelector('.title-suggestion input')
    return [input?.value,document.activeElement===input,[...document.querySelectorAll('.title-suggestion button')].map(b=>b.textContent)]}),
    [nameOptions[0],true,['Salvar','Cancelar']])
})

test('NAME-06 AC-04 Enter e Salvar persistem nome próprio e fecham a oferta',async t=>{
  const {page,origin}=await namingPage(t)
  await clickName(page,'Definir outro nome')
  await page.type('Minha pesquisa técnica')
  await page.key('Enter')
  await verifyTitle(page,'Minha pesquisa técnica')
  await noNameCard(page)
  assert.deepEqual(await nameRow(page,origin),{title:'Minha pesquisa técnica',title_is_default:0,title_suggestion:''})
  await newTab(page,'Nova sessão')
  await verifyTitle(page,'Sessão 2')
  await message(page,'NAME one')
  await nameCard(page)
  await clickName(page,'Definir outro nome')
  await page.type('Revisão própria')
  await clickName(page,'Salvar')
  await verifyTitle(page,'Revisão própria')
  await noNameCard(page)
})

test('NAME-06 AC-05 Escape e Cancelar retornam às mesmas opções sem renomear',async t=>{
  const {page,origin}=await namingPage(t)
  const before=await nameRow(page,origin)
  for (const control of ['Esc','Cancelar']){
    await clickName(page,'Definir outro nome')
    await page.type('Nome não confirmado')
    if(control==='Esc')await page.key('Escape')
    else await clickName(page,control)
    await waitFor(page,()=>document.activeElement.textContent==='Definir outro nome')
    assert.deepEqual(await offerNames(page),nameOptions)
    await verifyTitle(page,'Sessão 1')
    assert.deepEqual(await nameRow(page,origin),before)
  }
})

test('NAME-06 AC-06 dispensar fecha a oferta e mantém o título atual',async t=>{
  const {page,origin}=await namingPage(t,'NAME one')
  await clickName(page,'Dispensar')
  await noNameCard(page)
  await verifyTitle(page,'Sessão 1')
  assert.deepEqual(await nameRow(page,origin),{title:'Sessão 1',title_is_default:1,title_suggestion:''})
})

test('NAME-06 AC-07 pergunta e aprovação do agente têm prioridade sobre oferta válida',async t=>{
  const {page,origin}=await packActivityPage(t,'naming')
  await message(page,'NAME question')
  await waitFor(page,()=>document.querySelector('.pending-dock .request-card.question:not(.title-suggestion)'))
  await t.waitFor(async()=>assert.ok((await nameRow(page,origin)).title_suggestion))
  assert.equal(await page.eval(()=>!!document.querySelector('.title-suggestion')),false)
  await clickCenter(page,'.pending-dock .request-option')
  await nameCard(page)
  assert.deepEqual(await offerNames(page),[nameOptions[0]])
  await newTab(page,'Nova sessão')
  await verifyTitle(page,'Sessão 2')
  const second=(await readTabs(page)).tabs.find(tab=>tab.target.sessionId!==origin.sessionId).target
  await packCommand(page,'session.setAccessMode',second,{accessMode:'ask-for-approval'})
  await message(page,'NAME approval')
  await waitFor(page,()=>document.querySelector('.pending-dock .request-card.approval'))
  await t.waitFor(async()=>assert.ok((await nameRow(page,second)).title_suggestion))
  assert.equal(await page.eval(()=>!!document.querySelector('.title-suggestion')),false)
  await clickCenter(page,'.pending-dock .approval .request-actions .primary')
  await nameCard(page)
  assert.deepEqual(await offerNames(page),[nameOptions[0]])
})

test('NAME-06 AC-08 composer aceita composição e envio enquanto oferta está pendente',async t=>{
  const {page,origin}=await namingPage(t)
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  await page.type('Continue com a investigação')
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'Continue com a investigação')
  assert.deepEqual(await offerNames(page),nameOptions)
  await page.key('Enter')
  await waitFor(page,()=>[...document.querySelectorAll('.user-message:not([data-pending]) .user-bubble')].some(el=>el.textContent==='Continue com a investigação'))
  await noNameCard(page)
  await verifyTitle(page,'Sessão 1')
  assert.equal((await nameRow(page,origin)).title_suggestion,'')
})

test('NAME-06 AC-09 aceitar, salvar e dispensar devolvem foco ao composer',async t=>{
  const page=await titlePage(t)
  await titleDecisions(page,async(status)=>{
    await waitFor(page,status=>document.activeElement===document.querySelector('.composer-field textarea')&&
      [...document.querySelectorAll('.conversation-body [role=status]')].some(e=>e.textContent===status),status)
  })
})

test('NAME-06 AC-10 PT-BR e EN mantêm todos os controles navegáveis em janela mínima e painéis divididos',async t=>{
  const {page}=await namingPage(t)
  await resizeView(page,1280,840)
  await newTab(page,'Nova sessão')
  await verifyTitle(page,'Sessão 2')
  await splitByDrag(page)
  await waitPaneSelections(page,'Sessão 1','Sessão 2')
  await clickTabLabel(page,'Sessão 1')
  await nameCard(page)
  async function checkEditor({another,save,cancel,label}){
    await page.eval(another=>[...document.querySelectorAll('.title-suggestion button')].find(button=>button.textContent===another).focus(),another)
    await page.key('Enter')
    await waitFor(page,()=>document.activeElement.matches('.title-name-form input'))
    assert.equal(await page.eval(()=>document.activeElement.value),nameOptions[0])
    assert.equal(await page.eval(()=>document.activeElement.closest('label').textContent.trim()),label)
    const longName='Revisão de uma atividade com um nome manual longo '.repeat(3).trim()
    await page.type(longName)
    assert.equal(await page.eval(()=>document.activeElement.value),longName)
    const visible=()=>page.eval(()=>{
      const el=document.activeElement,r=el.getBoundingClientRect(),pane=el.closest('[role=tabpanel]').getBoundingClientRect(),dock=el.closest('.pending-dock').getBoundingClientRect()
      return r.width>0&&r.height>0&&r.left>=pane.left-1&&r.right<=pane.right+1&&r.top>=dock.top-1&&r.bottom<=dock.bottom+1&&r.top>=0&&r.bottom<=innerHeight+1
    })
    assert.equal(await visible(),true)
    for(const name of [save,cancel]){
      await page.chord('Tab');await waitFor(page,name=>document.activeElement.textContent===name,name)
      assert.equal(await visible(),true)
    }
    await page.key('Enter')
    await waitFor(page,another=>document.activeElement.textContent===another,another)
    assert.deepEqual(await offerNames(page),nameOptions)
  }
  for(const [width,height] of [[1280,840],[700,480]]){
    await resizeView(page,width,height)
    assert.deepEqual(await offerNames(page),nameOptions)
    const buttons=await page.eval(()=>[...document.querySelectorAll('.title-suggestion button')].map(b=>b.textContent))
    assert.deepEqual(buttons,[...nameOptions,'Definir outro nome','Dispensar'])
    await page.eval(()=>document.querySelector('.title-suggestion').closest('.conversation-body').querySelector('.composer-field textarea').focus())
    await page.chord('Escape')
    await page.chord('Shift+Tab')
    await waitFor(page,()=>document.activeElement.textContent==='Dispensar')
    for(const name of buttons.slice(0,-1).reverse()){
      await page.chord('Shift+Tab')
      await waitFor(page,name=>document.activeElement.textContent===name,name)
    }
    for(const name of buttons){
      await waitFor(page,name=>document.activeElement.textContent===name,name)
      assert.equal(await page.eval(()=>{
        const el=document.activeElement,box=el.getBoundingClientRect(),r=el.closest('[role=tabpanel]').getBoundingClientRect()
        return box.width>0&&box.left>=r.left&&box.right<=r.right+1&&box.top>=0&&box.bottom<=innerHeight+1
      }),true)
      await page.chord('Tab')
    }
    if(width===700)await checkEditor({another:'Definir outro nome',save:'Salvar',cancel:'Cancelar',label:'Nome da sessão'})
  }
  await resizeView(page,1440,840)
  await languageSettings(page)
  await selectEnglish(page)
  await page.eval(()=>document.querySelector('[aria-label="Activities"]').click())
  await waitFor(page,()=>document.querySelector('[aria-label="Rename your session"]'))
  for(const [width,height] of [[1280,840],[700,480]]){
    await resizeView(page,width,height)
    assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.title-suggestion button')].map(b=>b.textContent)),
      [...nameOptions,'Set another name','Dismiss'])
    await page.eval(()=>document.querySelector('.title-suggestion button').focus())
    for(const name of [...nameOptions,'Set another name','Dismiss']){
      await waitFor(page,name=>document.activeElement.textContent===name,name)
      assert.equal(await page.eval(()=>{
        const el=document.activeElement,r=el.getBoundingClientRect(),pane=el.closest('[role=tabpanel]').getBoundingClientRect()
        return r.width>0&&r.left>=pane.left&&r.right<=pane.right+1&&r.top>=0&&r.bottom<=innerHeight+1
      }),true)
      await page.chord('Tab')
    }
    if(width===700)await checkEditor({another:'Set another name',save:'Save',cancel:'Cancel',label:'Session name'})
  }
  await clickName(page,'Set another name')
  assert.equal(await page.eval(()=>document.activeElement.value),nameOptions[0])
  await page.key('Escape')
  assert.equal(await page.eval(()=>document.activeElement.textContent),'Set another name')
})

test('NAME-06 AC-11 conversa sem contexto, proposta inválida ou turno falho não mostra card nem banner',async t=>{
  const {page,origin}=await packActivityPage(t,'naming')
  const empty=()=>page.eval(()=>!document.querySelector('.title-suggestion,.session-title-heading'))
  assert.equal(await empty(),true)
  for(const [index,prompt] of ['NAME none','NAME invalid','NAME fail'].entries()){
    await message(page,prompt)
    await t.waitFor(async()=>assert.equal(await withStore(page,store=>store.events(0,2048).filter(e=>e.kind==='turn.completed').length),index+1))
    assert.equal(await empty(),true)
    assert.equal((await nameRow(page,origin)).title_suggestion,null)
  }
  await message(page,'NAME one')
  await nameCard(page)
  await clickName(page,'Dispensar')
  await noNameCard(page)
  assert.equal(await empty(),true)
  await newTab(page,'Nova sessão');await verifyTitle(page,'Sessão 2')
  const held=(await readTabs(page)).tabs.find(tab=>tab.kind==='session'&&tab.target.sessionId!==origin.sessionId).target
  await message(page,'NAME hold')
  await waitFor(page,()=>document.querySelector('.history-scroll')?.textContent.includes('Resposta do agente'))
  assert.equal(await empty(),true)
  assert.ok(await withStore(page,store=>store.events(0,2048).some(e=>e.target.sessionId===held.sessionId&&e.kind==='chat.item'&&e.payload.name==='mcp__mirai__mirai_suggest_session_names'&&e.payload.state==='completed')))
  assert.equal(await withStore(page,store=>store.events(0,2048).some(e=>e.target.sessionId===held.sessionId&&e.kind==='turn.completed')),false)
  assert.equal((await nameRow(page,held)).title_suggestion,null)
  await writeFile(join(page.dir,'release-name-offer'),'')
  await nameCard(page);await clickName(page,'Dispensar');await noNameCard(page)
  assert.equal(await empty(),true)
})

test('NAME-07 AC-04 trocar aba, reabrir janela e reiniciar serviço preserva as opções sem outro turno',async t=>{
  const {page,origin}=await namingPage(t)
  const before=await nameRow(page,origin)
  await newTab(page,'Nova sessão')
  await verifyTitle(page,'Sessão 2')
  await noNameCard(page)
  await clickTabLabel(page,'Sessão 1')
  await nameCard(page)
  assert.deepEqual(await offerNames(page),nameOptions)
  await page.restart()
  await nameCard(page)
  assert.deepEqual(await offerNames(page),nameOptions)
  await page.restartService()
  await nameCard(page)
  assert.deepEqual(await offerNames(page),nameOptions)
  assert.deepEqual(await nameRow(page,origin),before)
  assert.equal((await readFile(join(page.dir,'naming-proposals.jsonl'),'utf8')).trim().split('\n').length,1)
})

test('NAME-07 AC-06 sessões encerradas e atividades arquivadas ocultam oferta e restauram ao retomar',async t=>{
  const {page,origin}=await namingPage(t)
  const before=await nameRow(page,origin)
  await page.eval(()=>document.querySelector('.session-row:has([title="Sessão 1"]) [data-end-session]').click())
  await waitFor(page,()=>!document.querySelector('.nav-session[title="Sessão 1"]'))
  await noNameCard(page)
  assert.deepEqual(await nameRow(page,origin),before)
  await resumePicker(page,'Sessão 1')
  await page.eval(()=>[...document.querySelectorAll('dialog .picker-items button')].find(b=>b.textContent.includes('Sessão 1')).click())
  await nameCard(page)
  assert.deepEqual(await offerNames(page),nameOptions)
  const preview=await packCommand(page,'archive.preview',page.scope)
  const archived=await packCommand(page,'workspace.archive',page.scope,{days:15,token:preview.token})
  await page.eval(()=>document.querySelector('[aria-label="Arquivo"]').click())
  await waitFor(page,()=>document.querySelector('.nav-activity-link'))
  await page.eval(()=>{const link=document.querySelector('.nav-activity-link');if(link.getAttribute('aria-expanded')!=='true')link.click()})
  await waitFor(page,()=>document.querySelector('.nav-session[title="Sessão 1"]'))
  await page.eval(()=>document.querySelector('.nav-session[title="Sessão 1"]').click())
  await waitFor(page,()=>document.querySelector('.archived-mode'))
  await noNameCard(page)
  assert.deepEqual(await nameRow(page,origin),before)
  await packCommand(page,'workspace.restore',page.scope,{generation:archived.generation})
  await page.eval(()=>document.querySelector('[aria-label="Atividades"]').click())
  await packOpenSession(page,'Sessão 1')
  await nameCard(page)
  assert.deepEqual(await offerNames(page),nameOptions)
})

test('NAME-EDGE-03 NAME-CARD falha de persistência conserva card, erro e nome até nova tentativa',async t=>{
  const {page,origin}=await namingPage(t)
  const before=await nameRow(page,origin)
  await withStore(page,store=>store.sql.exec(`CREATE TRIGGER fail_naming BEFORE INSERT ON events WHEN NEW.kind='session.titleDecided'
    BEGIN SELECT RAISE(ABORT,'Falha de gravação no ensaio'); END`))
  try{
    await clickName(page,nameOptions[1])
    await waitFor(page,()=>document.querySelector('.title-suggestion [role=alert]')?.textContent.includes('Falha de gravação no ensaio'))
    assert.deepEqual(await nameRow(page,origin),before)
    assert.deepEqual(await offerNames(page),nameOptions)
    await verifyTitle(page,'Sessão 1')
  }finally{await withStore(page,store=>store.sql.exec('DROP TRIGGER fail_naming'))}
  await clickName(page,nameOptions[1])
  await verifyTitle(page,nameOptions[1])
  await noNameCard(page)
})

test('NAME-EDGE-03 dispensa falha sem consumir oferta e permite nova tentativa',async t=>{
  const {page,origin}=await namingPage(t),before=await nameRow(page,origin)
  await withStore(page,store=>store.sql.exec(`CREATE TRIGGER fail_dismiss BEFORE INSERT ON events WHEN NEW.kind='session.titleDecided'
    BEGIN SELECT RAISE(ABORT,'Falha ao dispensar sugestão'); END`))
  try{
    await clickName(page,'Dispensar')
    await waitFor(page,()=>document.querySelector('.title-suggestion [role=alert]')?.textContent.includes('Falha ao dispensar sugestão'))
    assert.deepEqual(await nameRow(page,origin),before)
    assert.deepEqual(await offerNames(page),nameOptions)
    await verifyTitle(page,'Sessão 1')
  }finally{await withStore(page,store=>store.sql.exec('DROP TRIGGER fail_dismiss'))}
  await clickName(page,'Dispensar');await noNameCard(page);await verifyTitle(page,'Sessão 1')
  assert.deepEqual(await nameRow(page,origin),{title:'Sessão 1',title_is_default:1,title_suggestion:''})
})

test('NAME-EDGE-06 desconexão desabilita decisões e reabertura recupera oferta persistida',async t=>{
  const {page,origin}=await namingPage(t)
  const before=await nameRow(page,origin),count=await sessionCount(page),title=await activityName(page)
  const {path:root}=await packCommand(page,'files.list',page.scope),files=await readdir(root)
  const terminal=await sidebarTerminal(page)
  await clickTabLabel(page,'Sessão 1');await nameCard(page)
  const terminalsBefore=await withStore(page,store=>store.events(0,2048).filter(e=>e.kind==='terminal.created'||e.kind==='terminal.renamed'))
  await page.stopService()
  await waitFor(page,()=>document.querySelector('.title-suggestion')&&[...document.querySelectorAll('.title-suggestion button')].every(b=>b.disabled))
  assert.deepEqual(await nameRow(page,origin),before)
  await waitFor(page,()=>document.querySelector('.nav-activity-row [data-rename-item]')?.disabled&&document.querySelector('.session-row [data-rename-item]')?.disabled&&!document.querySelector('.new-tab-menu'))
  assert.equal(await page.eval(()=>!!document.querySelector('[aria-label="Terminais abertos"] .nav-session')),false)
  for(const selector of ['.nav-activity-link',sessionLink,selectedTab,'.workspace-tab [role=tab][aria-label^="Terminal"]']){
    await waitFor(page,selector=>document.querySelector(selector),selector)
    await page.eval(selector=>document.querySelector(selector).focus(),selector);await page.chord('F2')
    assert.equal(await page.eval(()=>!!document.querySelector('.session-rename')),false)
  }
  await openActivityMenu(page,'.nav-activity-link')
  assert.deepEqual((await activityMenuItems(page)).map(([,disabled])=>disabled),[true,true,true,true,true])
  await page.key('Escape');await waitFor(page,()=>!document.querySelector('.context-menu:popover-open'))
  for(const key of ['1','2','3']){
    await page.chord('Mod+N');await page.key(key)
    assert.equal(await page.eval(()=>!!document.querySelector('.new-tab-menu:popover-open,.new-file-form')),false)
  }
  assert.deepEqual(await nameRow(page,origin),before)
  assert.equal(await sessionCount(page),count)
  assert.equal(await withStore(page,store=>store.sql.prepare('SELECT title FROM workspaces WHERE id=?').get(page.scope.workspaceId).title),title)
  assert.deepEqual(await withStore(page,store=>store.events(0,2048).filter(e=>e.kind==='terminal.created'||e.kind==='terminal.renamed')),terminalsBefore)
  assert.deepEqual(await readdir(root),files)
  await page.resumeService()
  await waitFor(page,()=>document.querySelector('.title-suggestion')&&[...document.querySelectorAll('.title-suggestion button')].every(b=>!b.disabled))
  assert.deepEqual(await offerNames(page),nameOptions)
  assert.deepEqual(await nameRow(page,origin),before)
  await waitFor(page,()=>document.querySelector('.new-tab-menu')&&!document.querySelector('.nav-activity-row [data-rename-item]').disabled)
  await focusedRename(page,'.nav-activity-link');await assertSelectedName(page,title);await page.key('Escape')
  await focusedRename(page,sessionLink);await assertSelectedName(page,'Sessão 1');await page.key('Escape')
  await composerFocus(page);await createWithKey(page,'2');await waitFor(page,()=>document.querySelector('.xterm-helper-textarea'))
  const {terminals}=await packCommand(page,'terminal.list',page.scope)
  const recovered=terminals.find(item=>item.id!==terminal.id);assert.ok(recovered)
  await focusedRename(page,selectedTab);await assertSelectedName(page,recovered.name);await page.key('Escape')
  assert.deepEqual(await nameRow(page,origin),before)
})

test('NAME-CARD duas janelas recebem a oferta e respeitam o primeiro nome confirmado',async t=>{
  const {page,origin}=await namingPage(t)
  await page.secondWindow()
  const second={eval:page.secondEval,evaluate:page.secondEvaluate}
  await nameCard(second)
  assert.deepEqual(await offerNames(second),nameOptions)
  await clickName(page,nameOptions[0])
  await verifyTitle(page,nameOptions[0])
  await verifyTitle(second,nameOptions[0])
  await noNameCard(second)
  assert.equal((await nameRow(page,origin)).title,nameOptions[0])
})

async function creationMenu(page,prefix='Mod+N'){
 await page.chord(prefix)
 await waitFor(page,()=>document.querySelector('.new-tab-menu:popover-open [role=menuitem]'))
}
const creationOptions=page=>page.eval(()=>[...document.querySelectorAll('.new-tab-menu:popover-open [data-shortcut]')].map(item=>[item.textContent,item.dataset.shortcut]))
const composerFocus=page=>page.eval(()=>document.querySelector('.composer-field textarea').focus())
const sessionCount=page=>withStore(page,store=>store.events(0).filter(event=>event.kind==='session.opened').length)
async function creationPage(t){return activityWithSessions(t,1)}
async function createWithKey(page,key){await creationMenu(page);await page.key(key)}

test('NAME-01 AC-01 prefixo abre mesmo menu ancorado ao + sem criar recurso inclusive no terminal',async t=>{
 const page=await creationPage(t)
 const count=await sessionCount(page)
 await composerFocus(page);await creationMenu(page)
 assert.equal(await page.eval(()=>document.querySelector('.workspace-tabs[data-focused=true] .new-tab-menu').matches(':popover-open')),true)
 assert.equal(await sessionCount(page),count)
 await page.key('Escape');await newTab(page,'Novo terminal')
 await waitFor(page,()=>document.querySelector('.xterm-helper-textarea'))
 await page.eval(()=>document.querySelector('.xterm-helper-textarea').focus());await creationMenu(page)
 assert.equal(await page.eval(()=>document.querySelector('.workspace-tabs[data-focused=true] .new-tab-menu').matches(':popover-open')),true)
 assert.equal((await packCommand(page,'terminal.list',page.scope)).terminals.length,1)
})
test('NAME-01 AC-02 opções ordenadas e atalhos no mesmo menu com painéis divididos',async t=>{
 const page=await activityWithSessions(t,2);await splitByDrag(page)
 await waitPaneSelections(page,'Sessão 1','Sessão 2')
 await page.eval(()=>document.querySelector('.workspace-pane-content[data-pane=primary] textarea').focus())
 await creationMenu(page)
 const expected=[['Nova sessão','1'],['Novo terminal','2'],['Novo arquivo','3']]
 assert.deepEqual(await creationOptions(page),expected)
 assert.equal(await page.eval(()=>document.querySelector('.workspace-tabs[data-pane=primary] .new-tab-menu').matches(':popover-open')),true)
 await page.key('Escape');await clickCenter(page,'.workspace-tabs[data-pane=secondary] button[aria-label="Nova aba"]')
 await waitFor(page,()=>document.querySelector('.new-tab-menu:popover-open [data-shortcut]'))
 assert.deepEqual(await creationOptions(page),expected)
 assert.equal(await page.eval(()=>[...document.querySelectorAll('.new-tab-menu:popover-open [data-shortcut]')].every(item=>!item.disabled)),true)
})
test('NAME-CREATE números selecionam ações ao abrir menu pelo botão +',async t=>{
 const page=await activityWithSessions(t,2);await splitByDrag(page)
 await waitPaneSelections(page,'Sessão 1','Sessão 2')
 async function choose(key){
  await clickCenter(page,'.workspace-tabs[data-pane=secondary] button[aria-label="Nova aba"]')
  await waitFor(page,()=>document.querySelector('.workspace-tabs[data-pane=secondary] .new-tab-menu:popover-open [data-shortcut]'))
  assert.deepEqual(await creationOptions(page),[['Nova sessão','1'],['Novo terminal','2'],['Novo arquivo','3']])
  await page.key(key)
 }
 await choose('1');await waitPaneSelections(page,'Sessão 1','Sessão 3')
 assert.equal(await sessionCount(page),3)
 await choose('2');await waitFor(page,()=>document.querySelector('.workspace-pane-content[data-pane=secondary] .xterm-helper-textarea'))
 const {terminals}=await packCommand(page,'terminal.list',page.scope)
 assert.equal(terminals.length,1)
 await waitPaneSelections(page,'Sessão 1','Terminal · '+terminals[0].name)
 await choose('3');await firstFileSave(page)
 const folder=await page.eval(()=>document.querySelector('.new-file-form code').textContent)
 await page.type('menu-numerico.txt');await page.key('Enter')
 await waitPaneSelections(page,'Sessão 1','menu-numerico.txt')
 assert.equal(await readFile(join(folder,'menu-numerico.txt'),'utf8'),'')
 await page.eval(()=>document.querySelector('.workspace-pane-content[data-pane=primary] textarea').focus())
 await page.key('1')
 assert.equal(await page.eval(()=>document.querySelector('.workspace-pane-content[data-pane=primary] textarea').value),'1')
 assert.equal(await sessionCount(page),3)
})
test('NAME-01 AC-03 sequência e clique criam sessões únicas com preferências no painel de origem',async t=>{
 const page=await activityWithSessions(t,2);await splitByDrag(page)
 await waitPaneSelections(page,'Sessão 1','Sessão 2')
 const {path:root}=await packCommand(page,'files.list',page.scope)
 const originalSessions=(await readTabs(page)).tabs.filter(tab=>tab.kind==='session')
 const originalConfigurations=await Promise.all(originalSessions.map(tab=>storedModelConfiguration(page,tab.target)))
 assert.deepEqual(originalConfigurations,Array(originalSessions.length).fill(originalConfigurations[0]))
 await modelDefaultsOnDisk(page,{'mirai.sessions.defaultAgent':'codex','mirai.sessions.defaultModel.codex':'gpt','mirai.sessions.defaultEffort.codex':'high','mirai.sessions.accessMode':'ask-for-approval'})
 await waitFor(page,()=>JSON.parse(localStorage.getItem('mirai.sessionDefaults.v1')).accessMode==='ask-for-approval')
 await page.eval(()=>document.querySelector('.workspace-pane-content[data-pane=primary] textarea').focus())
 const count=await sessionCount(page)
 await createWithKey(page,'1');await waitPaneSelections(page,'Sessão 3','Sessão 2')
 assert.equal(await sessionCount(page),count+1)
 await chooseFromTabMenu(page,'Nova sessão','.workspace-tabs[data-pane=primary]');await waitPaneSelections(page,'Sessão 4','Sessão 2')
 assert.equal(await sessionCount(page),count+2)
 const sessions=(await readTabs(page)).tabs.filter(tab=>tab.kind==='session')
 const configurations=await Promise.all(sessions.map(tab=>storedModelConfiguration(page,tab.target)))
 const originalIds=new Set(originalSessions.map(tab=>tab.target.sessionId))
 assert.deepEqual(originalSessions.map(tab=>configurations[sessions.findIndex(item=>item.target.sessionId===tab.target.sessionId)]),originalConfigurations)
 assert.deepEqual(configurations.filter((_,index)=>!originalIds.has(sessions[index].target.sessionId)),Array(2).fill({provider:'codex',model:'gpt',effort:'high',accessMode:'ask-for-approval'}))
 assert.deepEqual(await withStore(page,store=>sessions.map(tab=>store.sql.prepare('SELECT cwd FROM chat_sessions WHERE id=?').get(tab.target.sessionId).cwd)),Array(sessions.length).fill(root))
 assert.ok(sessions.every(tab=>tab.target.workspaceId===page.scope.workspaceId&&!tab.target.worktreeId))
})
test('NAME-01 AC-04 sequência e clique criam um terminal no mesmo painel e diretório',async t=>{
 const page=await activityWithSessions(t,2);await splitByDrag(page)
 await waitPaneSelections(page,'Sessão 1','Sessão 2')
 const {path:root}=await packCommand(page,'files.list',page.scope)
 const selectedTerminal=()=>page.eval(()=>document.querySelector('.workspace-tabs[data-pane=primary] .workspace-tab[data-selected=true]')?.dataset.tabKey)
 const selectedKey=async id=>tabKey((await readTabs(page)).tabs.find(tab=>tab.kind==='terminal'&&tab.terminalId===id))
 await page.eval(()=>document.querySelector('.workspace-pane-content[data-pane=primary] textarea').focus())
 await createWithKey(page,'2');await waitFor(page,()=>document.querySelector('.workspace-pane-content[data-pane=primary] .xterm'))
 const {terminals:[first]}=await packCommand(page,'terminal.list',page.scope)
 assert.equal(first.path,root)
 await t.waitFor(async()=>assert.equal(await selectedTerminal(),await selectedKey(first.id)))
 await chooseFromTabMenu(page,'Novo terminal','.workspace-tabs[data-pane=primary]')
 await t.waitFor(async()=>assert.equal((await packCommand(page,'terminal.list',page.scope)).terminals.length,2))
 const {terminals}=await packCommand(page,'terminal.list',page.scope)
 assert.equal(terminals[1].path,first.path)
 const second=terminals.find(item=>item.id!==first.id)
 assert.ok(second);assert.equal(second.path,root)
 await t.waitFor(async()=>assert.equal(await selectedTerminal(),await selectedKey(second.id)))
 assert.equal((await paneSelections(page))[1],'Sessão 2')
})
test('NAME-01 AC-05 terceira opção cria documento sem título e solicita nome no primeiro salvamento',async t=>{
 const page=await creationPage(t),{path:root}=await packCommand(page,'files.list',page.scope),before=await readdir(root)
 await composerFocus(page);await createWithKey(page,'3');await waitPaneSelections(page,'Sem título-1')
 await waitFor(page,()=>document.querySelector('.monaco-editor [role=textbox]'))
 assert.equal(await page.eval(()=>!!document.querySelector('.new-file-form')),false)
 assert.deepEqual(await readdir(root),before)
 await firstFileSave(page)
 const {folder,name}=await page.eval(()=>({folder:document.querySelector('.new-file-form code').textContent,name:document.querySelector('.new-file-form input').value}))
 assert.equal(folder,root);assert.ok(name);assert.equal((await readdir(folder)).includes(name),false)
 assert.equal(await page.eval(()=>document.querySelector('.new-file-form input').readOnly),false)
 assert.equal((await readTabs(page)).tabs.length,2)
 await page.key('Escape');await waitFor(page,()=>!document.querySelector('.new-file-form'))
 await waitPaneSelections(page,'Sem título-1')
 await clickCenter(page,'.workspace-tabs button[aria-label="Nova aba"]')
 await waitFor(page,()=>document.querySelector('.new-tab-menu:popover-open [role=menuitem]'))
 await clickCenter(page,'.new-tab-menu:popover-open [role=menuitem]:nth-child(3)')
 await waitPaneSelections(page,'Sem título-2')
 await firstFileSave(page)
 const clicked=await page.eval(()=>({folder:document.querySelector('.new-file-form code').textContent,name:document.activeElement.value,selected:document.activeElement.selectionEnd-document.activeElement.selectionStart}))
 assert.equal(clicked.folder,root);assert.ok(clicked.name);assert.equal(clicked.selected,clicked.name.length)
 assert.deepEqual(await readdir(root),before)
 assert.equal((await readTabs(page)).tabs.length,3)
})
test('NAME-01 AC-06 confirmação cria arquivo com nome digitado e abre no painel',async t=>{
 const page=await activityWithSessions(t,2);await splitByDrag(page)
 await waitPaneSelections(page,'Sessão 1','Sessão 2')
 await page.eval(()=>document.querySelector('.workspace-pane-content[data-pane=primary] textarea').focus())
 await createWithKey(page,'3');await firstFileSave(page)
 const folder=await page.eval(()=>document.querySelector('.new-file-form code').textContent)
 await page.type("invalido/arquivo");await page.key("Enter")
 await waitFor(page,()=>{
   const field=document.querySelector(".new-file-form input[aria-invalid=true]")
   return field && document.getElementById(field.getAttribute("aria-describedby"))?.matches("[role=alert]")
 })
 await page.chord("Mod+A")
 await page.type('criacao.txt');await page.key('Enter');await waitPaneSelections(page,'criacao.txt','Sessão 2')
 assert.equal(await readFile(join(folder,'criacao.txt'),'utf8'),'')
})
test('NAME-01 AC-07 cancelar primeiro salvamento mantém documento sem título',async t=>{
 const page=await creationPage(t);await composerFocus(page);await createWithKey(page,'3');await firstFileSave(page)
 const folder=await page.eval(()=>document.querySelector('.new-file-form code').textContent),before=await readdir(folder)
 await page.key('Escape');await waitFor(page,()=>!document.querySelector('.new-file-form'))
 assert.deepEqual(await readdir(folder),before);assert.equal((await readTabs(page)).tabs.length,2)
 await waitPaneSelections(page,'Sem título-1')
})
test('UNTITLED edita, recupera após reiniciar, salva no mesmo painel e confirma fechamento',async t=>{
 const page=await creationPage(t),{path:root}=await packCommand(page,'files.list',page.scope)
 await mkdir(join(root,'notas'))
 const before=await readdir(root)
 await createWithKey(page,'3');await waitPaneSelections(page,'Sem título-1')
 await waitFor(page,()=>document.activeElement.closest('.monaco-editor'))
 await page.type('Minha nota');await page.key('Enter');await page.type('segunda linha')
 await waitPaneSelections(page,'Minha nota')
 await waitFor(page,()=>document.querySelector('.workspace-tab[data-selected=true][data-dirty=true]'))
 assert.deepEqual(await readdir(root),before)
 await t.waitFor(async()=>assert.equal((await packCommand(page,'draft.list',page.scope)).untitled[0]?.title,'Minha nota'))
 await page.restart();await waitPaneSelections(page,'Minha nota')
 await waitFor(page,()=>document.querySelector('.monaco-editor .view-lines')?.textContent.includes('segunda'))
 assert.deepEqual(await readdir(root),before)
 await clickTabLabel(page,'Minha nota');await page.chord('Mod+W')
 await waitFor(page,()=>document.querySelector('dialog[open] .dialog-actions .danger'))
 await page.eval(()=>[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Cancelar').click())
 await waitFor(page,()=>!document.querySelector('dialog[open]'))
 await page.eval(()=>document.querySelector('.monaco-editor [role=textbox]').focus())
 await page.chord('ArrowDown');await page.chord('End')
 const cursor=await page.eval(()=>[...document.querySelectorAll('.file-status span')].find(span=>span.textContent.startsWith('Ln ')).textContent)
 await firstFileSave(page)
 await page.eval(()=>{const select=document.querySelector('.new-file-form select');select.value='notas';select.dispatchEvent(new Event('change',{bubbles:true}))})
 await waitFor(page,path=>document.querySelector('.new-file-form code')?.textContent===path,join(root,'notas'))
 await page.eval(()=>document.querySelector('.new-file-form input').focus())
 await page.type('minha-nota.txt');await page.key('Enter');await waitPaneSelections(page,'minha-nota.txt')
 assert.equal(await readFile(join(root,'notas','minha-nota.txt'),'utf8'),['Minha nota','segunda linha'].join(EOL))
 await waitFor(page,cursor=>[...document.querySelectorAll('.file-status span')].some(span=>span.textContent===cursor),cursor)
 assert.equal((await readTabs(page)).tabs.filter(tab=>tab.kind==='untitled').length,0)
 await createWithKey(page,'3');await waitPaneSelections(page,'Sem título-1')
 await waitFor(page,()=>document.activeElement.closest('.monaco-editor'))
 await page.type('descartar');await waitPaneSelections(page,'descartar')
 await page.chord('Mod+W');await waitFor(page,()=>document.querySelector('dialog[open] .dialog-actions .danger'))
 await page.eval(()=>document.querySelector('dialog[open] .dialog-actions .danger').click())
 await waitPaneSelections(page,'minha-nota.txt')
 await createWithKey(page,'3');await waitPaneSelections(page,'Sem título-1')
 await waitFor(page,()=>document.activeElement.closest('.monaco-editor'))
 await page.type('salvar ao fechar');await waitPaneSelections(page,'salvar ao fechar')
 await page.chord('Mod+W');await waitFor(page,()=>document.querySelector('dialog[open] .dialog-actions .primary'))
 await page.eval(()=>document.querySelector('dialog[open] .dialog-actions .primary').click())
 await waitFor(page,()=>document.querySelector('.new-file-form input:focus'))
 await page.type('ao-fechar.txt');await page.key('Enter');await waitPaneSelections(page,'minha-nota.txt')
 assert.equal(await readFile(join(root,'ao-fechar.txt'),'utf8'),'salvar ao fechar')
 await createWithKey(page,'3');await waitPaneSelections(page,'Sem título-1')
 await waitFor(page,()=>document.activeElement.closest('.monaco-editor'))
 await page.type('apagar');await page.chord('Mod+A');await page.chord('Backspace')
 await waitPaneSelections(page,'Sem título-1')
 await page.chord('Mod+W');await waitPaneSelections(page,'minha-nota.txt')
 assert.equal(await page.eval(()=>!!document.querySelector('dialog[open]')),false)
 assert.deepEqual((await readdir(root)).sort(),[...before,'ao-fechar.txt'].sort())
})
test('NAME-01 AC-08 Escape cancela sequência e restaura foco sem criação',async t=>{
 const page=await creationPage(t),count=await sessionCount(page),{path:root}=await packCommand(page,'files.list',page.scope),files=await readdir(root)
 await composerFocus(page);await creationMenu(page)
 await page.key('Escape');await waitFor(page,()=>document.activeElement.matches('.composer-field textarea'))
 await page.key('1');assert.equal(await page.eval(()=>document.activeElement.value),'1')
 assert.equal((await readTabs(page)).tabs.length,1)
 for(const selector of ['.workspace-tabs button[aria-label="Nova aba"]','.workspace-tabs .tab-strip']){
  await creationMenu(page);await clickCenter(page,selector)
  await waitFor(page,()=>!document.querySelector('.new-tab-menu:popover-open')&&document.activeElement.matches('.composer-field textarea'))
  await page.key('2');await page.key('3')
 }
 assert.equal(await page.eval(()=>document.activeElement.value),'12323')
 assert.equal(await sessionCount(page),count)
 assert.equal((await packCommand(page,'terminal.list',page.scope)).terminals.length,0)
 assert.deepEqual(await readdir(root),files)
 assert.equal((await readTabs(page)).tabs.length,1)
})
test('NAME-01 AC-09 ausência de atividade editável impede criação',async t=>{
 const page=await desktop(t,'scripted',{startHome:true})
 await waitFor(page,()=>document.querySelector('.home'))
 const count=await sessionCount(page),{path:root}=await packCommand(page,'files.list',page.scope),files=await readdir(root)
 async function noCreation(){
  for(const key of ['1','2','3']){
   await page.chord('Mod+N');await page.key(key)
   assert.equal(await page.eval(()=>!!document.querySelector('.new-tab-menu:popover-open,.new-file-form')),false)
  }
  assert.equal(await sessionCount(page),count)
  assert.equal((await packCommand(page,'terminal.list',page.scope)).terminals.length,0)
  assert.deepEqual(await readdir(root),files)
  assert.equal((await readTabs(page)).tabs.length,1)
 }
 await noCreation()
 await clickCenter(page,'.rail-settings');await waitFor(page,()=>document.querySelector('.settings-detail'))
 await noCreation()
 const preview=await packCommand(page,'archive.preview',page.scope)
 await packCommand(page,'workspace.archive',page.scope,{days:15,token:preview.token})
 await page.eval(()=>document.querySelector('[aria-label="Arquivo"]').click())
 await waitFor(page,()=>document.querySelector('.nav-activity-link'))
 await page.eval(()=>document.querySelector('.nav-activity-link').click())
 await waitFor(page,()=>document.querySelector('.archived-mode'))
 assert.equal(await page.eval(()=>!!document.querySelector('.new-tab-menu')),false)
 await noCreation()
})
test('NAME-01 AC-10 sequência é consumida no terminal e Ctrl+T continua no shell',async t=>{
 const page=await creationPage(t);await newTab(page,'Novo terminal')
 await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('MIRAI>'))
 const {terminals:[terminal]}=await packCommand(page,'terminal.list',page.scope)
 const output=join(page.dir,'creation-input.txt')
 await packCommand(page,'terminal.write',page.scope,{id:terminal.id,input:`"${process.execPath}" "${resolve('apps/desktop/test/terminal-input.cjs')}" "${output}" "echo"\r`})
 await waitFor(page,()=>document.querySelector('.xterm-rows').textContent.includes('READYecho'))
 await page.eval(()=>document.querySelector('.xterm-helper-textarea').focus());await creationMenu(page);await page.key('Escape')
 await waitFor(page,()=>document.activeElement.matches('.xterm-helper-textarea'))
 const mod=process.platform==='darwin'?'Cmd':'Ctrl',keys=join(page.dir,'electron','keybindings.json')
 await writeFile(keys,JSON.stringify([{key:mod+'+N 1',command:'workbench.action.nextEditor',when:'terminalFocus'},{key:mod+'+N 1',command:'mirai.app.newSession',when:'mirai.scope.creation'}]))
 await waitFor(page,()=>JSON.parse(localStorage.getItem('mirai.shortcuts.v1'))['app.tabNext']?.endsWith('N 1'))
 const count=await sessionCount(page)
 const before=await readTabs(page),competingSelection=tabKey(before.tabs.find(tab=>tab.kind==='session'))
 const saves=()=>withStore(page,store=>store.sql.prepare("SELECT id,request FROM operations WHERE json_extract(request,'$.action')='tabs.save' ORDER BY rowid").all())
 const previousSaves=new Set((await saves()).map(row=>row.id))
 await createWithKey(page,'1');await waitPaneSelections(page,'Sessão 2')
 assert.equal(await sessionCount(page),count+1)
 const created=await withStore(page,store=>store.events(0).findLast(e=>e.kind==='session.opened').target)
 const createdSelection=tabKey({kind:'session',target:created})
 await t.waitFor(async()=>assert.equal((await readTabs(page)).selected,createdSelection))
 const newSelections=(await saves()).filter(row=>!previousSaves.has(row.id)).map(row=>JSON.parse(row.request).payload.selected)
 assert.ok(newSelections.includes(createdSelection));assert.ok(!newSelections.includes(competingSelection),'the competing next-tab command was not executed')
 await clickTabLabel(page,'Terminal · '+terminal.name)
 await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.includes('READYecho'))
 await page.eval(()=>document.querySelector('.xterm-helper-textarea').focus())
 await page.chord('Ctrl+T');await page.key('a');await page.key('Enter')
 await waitFor(page,()=>document.querySelector('.xterm-rows').textContent.includes('DONEecho'))
 assert.equal(await readFile(output,'utf8'),'\x14a')
})
test('NAME-01 AC-12 remapeamento e remoção atualizam prefixos, ações e indicação',async t=>{
 const page=await creationPage(t),keys=join(page.dir,'electron','keybindings.json')
 const removed=['Session','Terminal','File'].map(kind=>({key:'',command:'-mirai.app.new'+kind}))
 await writeFile(keys,JSON.stringify([...removed,{key:'Ctrl+J S',command:'mirai.app.newSession'}]))
 await waitFor(page,()=>JSON.parse(localStorage.getItem('mirai.shortcuts.v1'))['app.newSession']==='Ctrl+J S')
 await composerFocus(page);await page.chord('Mod+N');assert.equal(await page.eval(()=>!!document.querySelector('.new-tab-menu:popover-open')),false)
 await creationMenu(page,'Ctrl+J');assert.deepEqual(await creationOptions(page),[['Nova sessão','S'],['Novo terminal',''],['Novo arquivo','']])
 await page.key('s');await waitPaneSelections(page,'Sessão 2')
 const remapped=[...removed,{key:'Ctrl+J S',command:'mirai.app.newSession'},{key:'Ctrl+J T',command:'mirai.app.newTerminal',when:'mirai.scope.creation'},
  {key:'Ctrl+J F',command:'workbench.action.nextEditor',when:'terminalFocus'},{key:'Ctrl+J F',command:'mirai.app.newFile',when:'terminalFocus'}]
 await writeFile(keys,JSON.stringify(remapped))
 await waitFor(page,()=>JSON.parse(localStorage.getItem('mirai.shortcuts.v1'))['app.newFile']==='Ctrl+J F')
 await composerFocus(page);await creationMenu(page,'Ctrl+J')
 assert.deepEqual(await creationOptions(page),[['Nova sessão','S'],['Novo terminal','T'],['Novo arquivo','']])
 await page.key('f');assert.equal(await page.eval(()=>!!document.querySelector('.new-file-form')),false)
 assert.deepEqual(await paneSelections(page),['Sessão 2'])
 await page.key('t');await waitFor(page,()=>document.querySelector('.xterm-helper-textarea'))
 const {terminals}=await packCommand(page,'terminal.list',page.scope);assert.equal(terminals.length,1)
 assert.equal((await paneSelections(page))[0],'Terminal · '+terminals[0].name)
 await page.eval(()=>document.querySelector('.xterm-helper-textarea').focus());await creationMenu(page,'Ctrl+J')
 assert.deepEqual(await creationOptions(page),[['Nova sessão','S'],['Novo terminal','T'],['Novo arquivo','F']])
 await page.key('f');await firstFileSave(page)
 const folder=await page.eval(()=>document.querySelector('.new-file-form code').textContent)
 await page.type('remapeado.txt');await page.key('Enter');await waitPaneSelections(page,'remapeado.txt')
 assert.equal(await readFile(join(folder,'remapeado.txt'),'utf8'),'')
 await writeFile(keys,'[]');await waitFor(page,()=>!JSON.parse(localStorage.getItem('mirai.shortcuts.v1'))['app.newSession'])
 await clickTabLabel(page,'Sessão 2');await composerFocus(page);await createWithKey(page,'1');await waitPaneSelections(page,'Sessão 3')
})
test('NAME-CREATE catálogo registra as três sequências com edição',async t=>{
 const page=await creationPage(t);await openShortcutSettings(page)
 for(const [kind,index] of [['Session',1],['Terminal',2],['File',3]]){
  const row=`[data-command="app.new${kind}"]`
  await waitFor(page,row=>document.querySelector(row+' .shortcut-chip'),row)
  assert.equal(await page.eval(row=>document.querySelector(row+' [data-key-display]').dataset.keyDisplay,row),(process.platform==='darwin'?'Cmd':'Ctrl')+'+N '+index)
 }
})

test('NAME-CREATE sequências preservam diretório da worktree do painel e raiz para sessão',async t=>{
 const page=await creationPage(t),{path:root}=await packCommand(page,'files.list',page.scope)
 const [{path}]=await seedProjects(page,['Atalhos'],{'origem.txt':'conteúdo'})
 await page.eval(()=>document.querySelector('[data-explorer-toggle][aria-expanded=false]')?.click())
 await waitFor(page,()=>document.querySelector('[role=tab][title="Arquivos"]'))
 await page.eval(()=>document.querySelector('[role=tab][title="Arquivos"]').click())
 await expandProject(page,'Atalhos')
 await waitFor(page,()=>[...document.querySelectorAll('.tree-name')].some(item=>item.textContent==='origem.txt'))
 await page.eval(()=>[...document.querySelectorAll('.tree-name')].find(item=>item.textContent==='origem.txt').click())
 await waitPaneSelections(page,'origem.txt')
 await waitFor(page,()=>document.querySelector('.monaco-editor [role=textbox]'))
 await page.eval(()=>document.querySelector('.monaco-editor [role=textbox]').focus())
 await createWithKey(page,'3');await firstFileSave(page)
 assert.equal(await page.eval(()=>document.querySelector('.new-file-form code').textContent),path)
 const proposed=await page.eval(()=>document.querySelector('.new-file-form input').value)
 assert.equal((await readdir(path)).includes(proposed),false)
 await page.key('Escape');await waitFor(page,()=>!document.querySelector('.new-file-form'))
 await clickCenter(page,'.workspace-tabs button[aria-label="Nova aba"]')
 await waitFor(page,()=>document.querySelector('.new-tab-menu:popover-open [role=menuitem]'))
 await clickCenter(page,'.new-tab-menu:popover-open [role=menuitem]:nth-child(3)')
 await firstFileSave(page)
 assert.equal(await page.eval(()=>document.querySelector('.new-file-form code').textContent),path)
 assert.equal((await readdir(path)).includes(await page.eval(()=>document.activeElement.value)),false)
 await waitFor(page,()=>document.querySelectorAll('.new-file-form select').length===2)
 await page.eval(()=>{const select=document.querySelector('.new-file-form select');select.value='';select.dispatchEvent(new Event('change',{bubbles:true}))})
 await waitFor(page,root=>document.querySelector('.new-file-form code')?.textContent===root,root)
 await page.eval(()=>document.querySelector('.new-file-form input').focus())
 await page.type('na-raiz.txt');await page.key('Enter');await waitPaneSelections(page,'na-raiz.txt')
 assert.equal(await readFile(join(root,'na-raiz.txt'),'utf8'),'')
 assert.equal((await readdir(path)).includes('na-raiz.txt'),false)
 await page.chord('Mod+W');await waitPaneSelections(page,'Sem título-1')
 await page.chord('Mod+W');await waitPaneSelections(page,'origem.txt')
 await waitFor(page,()=>document.querySelector('.monaco-editor [role=textbox]'))
 await page.eval(()=>document.querySelector('.monaco-editor [role=textbox]').focus());await createWithKey(page,'2')
 await waitFor(page,()=>document.querySelector('.xterm-helper-textarea'))
 const {terminals:[terminal]}=await packCommand(page,'terminal.list',page.scope)
 assert.equal(terminal.path,path);assert.ok(terminal.target.worktreeId)
 await waitPaneSelections(page,'Terminal · '+terminal.name)
 await clickTabLabel(page,'origem.txt');await chooseFromTabMenu(page,'Novo terminal')
 await t.waitFor(async()=>assert.equal((await packCommand(page,'terminal.list',page.scope)).terminals.length,2))
 const second=(await packCommand(page,'terminal.list',page.scope)).terminals.find(item=>item.id!==terminal.id)
 assert.equal(second.path,path);assert.equal(second.target.worktreeId,terminal.target.worktreeId)
 await waitPaneSelections(page,'Terminal · '+second.name)
 await waitFor(page,()=>document.querySelector('.xterm-helper-textarea'))
 await page.eval(()=>document.querySelector('.xterm-helper-textarea').focus());await createWithKey(page,'1')
 await waitPaneSelections(page,'Sessão 2')
 const session=(await readTabs(page)).tabs.filter(tab=>tab.kind==='session').at(-1)
 assert.equal(session.target.worktreeId,undefined)
 assert.equal(await withStore(page,store=>store.sql.prepare('SELECT cwd FROM chat_sessions WHERE id=?').get(session.target.sessionId).cwd),root)
 for(const {id,target} of [terminal,second])await packCommand(page,'terminal.close',target,{id})
})
test('NAME-CREATE Cmd+N no perfil macOS abre e executa sequência',async t=>{
 const page=await desktop(t,'scripted',{navigatorPlatform:'MacIntel'})
 await waitFor(page,()=>document.querySelector('.composer-field textarea'))
 await composerFocus(page);await creationMenu(page,'Cmd+N')
 assert.deepEqual(await creationOptions(page),[['Nova sessão','1'],['Novo terminal','2'],['Novo arquivo','3']])
 await page.key('1');await waitPaneSelections(page,'Sessão 2')
})

const activityPencil='.nav-activity-row [data-rename-item]'
async function editActivityName(page){
 await clickCenter(page,activityPencil)
 await waitFor(page,()=>document.activeElement.matches('.nav-activity-row .session-rename input'))
}
async function activityName(page){return page.eval(()=>document.querySelector('.nav-activity[data-current] .nav-activity-title')?.firstChild.textContent)}

test('NAME-ACTIVITY lápis edita e salva o nome da atividade na navegação',async t=>{
 const page=await creationPage(t),original=await activityName(page)
 await editActivityName(page)
 assert.deepEqual(await page.eval(()=>[document.activeElement.value,document.activeElement.selectionStart,document.activeElement.selectionEnd]),[original,0,original.length])
 assert.equal(await page.eval(()=>!!document.querySelector('dialog[open]')),false)
 await page.type('Atividade renomeada');await page.key('Enter')
 await waitFor(page,()=>document.querySelector('.nav-activity-title')?.textContent==='Atividade renomeada')
 assert.ok(await page.eval(()=>document.querySelector('.nav-activity-link[aria-current=page]').title.startsWith('Atividade renomeada')))
 assert.equal(await withStore(page,store=>store.sql.prepare('SELECT title FROM workspaces WHERE id=?').get(page.scope.workspaceId).title),'Atividade renomeada')
})
test('NAME-ACTIVITY cancelar e vazio mantêm título e restauram foco',async t=>{
 const page=await creationPage(t),original=await activityName(page)
 await editActivityName(page);await page.type('   ')
 assert.equal(await page.eval(()=>document.querySelector('.nav-activity-row .session-rename button[type=submit]').disabled),true)
 await page.key('Enter');assert.equal(await page.eval(()=>!!document.querySelector('.nav-activity-row .session-rename')),true)
 await page.key('Escape');await waitFor(page,()=>document.activeElement.matches('.nav-activity-row [data-rename-item]'))
 assert.equal(await activityName(page),original)
 await editActivityName(page);await page.type('Descartar')
 await clickCenter(page,'.nav-activity-row .session-rename button[type=button]')
 await waitFor(page,()=>document.activeElement.matches('.nav-activity-row [data-rename-item]'))
 assert.equal(await activityName(page),original)
})
test('NAME-ACTIVITY falha de persistência conserva título e permite repetir',async t=>{
 const page=await creationPage(t),original=await activityName(page)
 await withStore(page,store=>store.sql.exec(`CREATE TRIGGER fail_activity_name BEFORE INSERT ON events WHEN NEW.kind='workspace.renamed' BEGIN SELECT RAISE(ABORT,'Falha ao salvar atividade'); END`))
 try{
  await editActivityName(page);await page.type('Nova atividade');await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.nav-activity-row [role=alert]')?.textContent.includes('Falha ao salvar atividade'))
  assert.equal(await withStore(page,store=>store.sql.prepare('SELECT title FROM workspaces WHERE id=?').get(page.scope.workspaceId).title),original)
  assert.equal(await page.eval(()=>document.querySelector('.nav-activity-row .session-rename input').value),'Nova atividade')
 }finally{await withStore(page,store=>store.sql.exec('DROP TRIGGER fail_activity_name'))}
 await clickCenter(page,'.nav-activity-row .session-rename button[type=submit]')
 await waitFor(page,()=>document.querySelector('.nav-activity-title')?.textContent==='Nova atividade')
})

async function twoNamingActivities(t){
 const page=await creationPage(t)
 const original=await activityName(page)
 const other=await packCommand(page,'workspace.create',{environmentId:page.scope.environmentId},{title:'Atividade de destino',selection:[],accessMode:'full-access'})
 await waitFor(page,()=>document.querySelector('.nav-activity-link:is([title="Atividade de destino"],[title^="Atividade de destino (Alt+"])'))
 return {page,original,other}
}
const otherActivity='.nav-activity:has(.nav-activity-link:is([title="Atividade de destino"],[title^="Atividade de destino (Alt+"]))'
const otherActivityLink=otherActivity+' .nav-activity-link'
async function openActivityMenu(page,selector=otherActivityLink,key){
 if(key){await page.eval(selector=>document.querySelector(selector).focus(),selector);await page.chord(key)}
 else{
  const [x,y]=await page.eval(selector=>{const r=document.querySelector(selector).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]},selector)
  await page.clickAt(x,y,1,'right')
 }
 try{await waitFor(page,()=>document.querySelector('.context-menu:popover-open'))}
 catch(cause){throw Error(`Menu de atividade não abriu com ${key??'clique direito'}`,{cause})}
}
const activityMenuItems=page=>page.eval(()=>[...document.querySelectorAll('.context-menu:popover-open [role=menuitem]')].map(button=>[button.textContent,button.disabled]))
async function activityMenuAction(page,label){
 const index=(await activityMenuItems(page)).findIndex(([name])=>name===label)
 assert.ok(index>=0,label)
 await clickCenter(page,`.context-menu:popover-open > button:nth-child(${index+1})`)
}
async function otherSession(page,other){return withStore(page,store=>store.events(0).find(e=>e.kind==='session.opened'&&e.target.workspaceId===other.target.workspaceId).target)}
async function endOtherSession(page,other){await packCommand(page,'session.end',await otherSession(page,other));await waitFor(page,selector=>document.querySelector(selector+' [data-activity-resume]'),otherActivity)}

test('NAME-02 AC-01 menu por clique direito, Shift+F10 e tecla Menu de contexto',async t=>{
 const {page,original}=await twoNamingActivities(t)
 const expected=[['Nova sessão',false],['Novo terminal',false],['Ver sessões encerradas',true],['Renomear atividade',false],['Gerenciar atividade',false]]
 for(const key of [undefined,'Shift+F10','ContextMenu']){
  await openActivityMenu(page,otherActivityLink,key)
  assert.deepEqual(await activityMenuItems(page),expected)
  assert.equal(await activityName(page),original)
  await page.key('Escape');await waitFor(page,()=>!document.querySelector('.context-menu:popover-open'))
 }
 // Reopen at the same anchor before the previous popover's asynchronous close notification.
 await openActivityMenu(page,otherActivityLink,'Shift+F10')
 const closed=await page.eval(selector=>{
  document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))
  const closed=!document.querySelector('.context-menu:popover-open')
  const link=document.querySelector(selector);link.focus()
  link.dispatchEvent(new KeyboardEvent('keydown',{key:'ContextMenu',bubbles:true,cancelable:true}))
  return closed
 },otherActivityLink)
 assert.equal(closed,true,'Escape closes the previous popover synchronously')
 await waitFor(page,()=>document.querySelector('.context-menu:popover-open'))
 assert.deepEqual(await activityMenuItems(page),expected)
 assert.equal(await activityName(page),original)
})
test('NAME-02 AC-02 sessão criada na atividade inativa com preferências e aba selecionada',async t=>{
 const {page,other}=await twoNamingActivities(t)
 await modelDefaultsOnDisk(page,{'mirai.sessions.defaultAgent':'codex','mirai.sessions.defaultModel.codex':'gpt','mirai.sessions.accessMode':'ask-for-approval'})
 const before=await sessionCount(page)
 await openActivityMenu(page);await activityMenuAction(page,'Nova sessão')
 await waitPaneSelections(page,'Sessão 2')
 assert.equal(await sessionCount(page),before+1)
 const tabs=(await packCommand(page,'tabs.read',other.target)).tabs
 const created=await withStore(page,store=>store.events(0).findLast(e=>e.kind==='session.opened').target)
 assert.equal(created.workspaceId,other.target.workspaceId)
 assert.ok(tabs.some(tab=>tab.kind==='session'&&tab.target.sessionId===created.sessionId))
 const config=await storedModelConfiguration(page,created)
 assert.deepEqual([config.provider,config.model,config.accessMode],['codex','gpt','ask-for-approval'])
 const folder=await withStore(page,store=>store.sql.prepare('SELECT cwd FROM chat_sessions WHERE id=?').get(created.sessionId).cwd)
 assert.equal(folder,other.path)
})
test('NAME-02 AC-03 terminal criado na raiz da atividade inativa e aba aberta',async t=>{
 const {page,other}=await twoNamingActivities(t)
 await openActivityMenu(page);await activityMenuAction(page,'Novo terminal')
 await waitFor(page,()=>document.querySelector('.xterm-helper-textarea'))
 const {terminals}=await packCommand(page,'terminal.list',other.target)
 assert.equal(terminals.length,1);assert.equal(terminals[0].path,other.path)
 assert.equal((await packCommand(page,'terminal.list',page.scope)).terminals.length,0)
 assert.equal((await packCommand(page,'tabs.read',other.target)).tabs.find(tab=>tab.kind==='terminal')?.terminalId,terminals[0].id)
})
test('NAME-02 AC-04 menu abre consulta de sessões encerradas da atividade clicada',async t=>{
 const {page,other}=await twoNamingActivities(t);await endOtherSession(page,other)
 await openActivityMenu(page);await activityMenuAction(page,'Ver sessões encerradas')
 await waitFor(page,()=>document.querySelector('dialog[open] [role=alert],dialog[open] .picker-items'))
 assert.ok(await page.eval(()=>document.querySelector('dialog[open]').textContent.includes('Atividade de destino')))
 await clickCenter(page,'dialog[open] .picker-items button');await waitFor(page,()=>!document.querySelector('dialog[open]'))
 await t.waitFor(async()=>assert.equal(await activityName(page),'Atividade de destino'))
})
test('NAME-02 AC-05 renomear pelo menu edita a atividade clicada inline',async t=>{
 const {page,original,other}=await twoNamingActivities(t)
 await openActivityMenu(page);await activityMenuAction(page,'Renomear atividade')
 await waitFor(page,()=>document.activeElement.matches('.nav-activity-row .session-rename input'))
 assert.equal(await page.eval(()=>document.activeElement.value),'Atividade de destino')
 await page.type('Destino renomeado');await page.key('Enter')
 await waitFor(page,()=>document.querySelector('.nav-activity-link[title^="Destino renomeado"]'))
 assert.equal(await activityName(page),original)
 assert.equal(await withStore(page,store=>store.sql.prepare('SELECT title FROM workspaces WHERE id=?').get(other.target.workspaceId).title),'Destino renomeado')
})
test('NAME-02 AC-06 gerenciamento abre página da atividade clicada',async t=>{
 const {page}=await twoNamingActivities(t)
 await openActivityMenu(page);await activityMenuAction(page,'Gerenciar atividade')
 await waitFor(page,()=>document.querySelector('[data-activity-manage][aria-current=page]'))
 assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.nav-activity[data-current] .nav-activity-title')].map(el=>el.textContent)),['Atividade de destino'])
 assert.ok(await page.eval(()=>!!document.querySelector('.activity-management')))
})
for(const [name,button,content] of [
 ['Gerenciar atividade','.nav-activity[data-current] [data-activity-manage]','.activity-management'],
 ['Nova atividade','[data-nav-add]','#activity-title'],
])test(name+' mantém o destaque e o título volta à atividade',async t=>{
 const page=await creationPage(t)
 const style=()=>page.eval(()=>{
   const link=document.querySelector('.nav-activity-link')
   const group=link.closest('.nav-activity')
   return {
     header:getComputedStyle(link.closest('.nav-activity-row')).backgroundColor,
     group:getComputedStyle(group).backgroundColor,
     link:getComputedStyle(link).backgroundColor,
     color:getComputedStyle(link).color,
     weight:getComputedStyle(link).fontWeight,
     tools:getComputedStyle(group.querySelector('[data-activity-manage]')).opacity,
   }
 })
 const before=await style()
 await clickCenter(page,button)
 await waitFor(page,(content,button)=>document.querySelector(content)&&document.querySelector(button+'[aria-current=page]'),content,button)
 assert.ok(await page.eval(()=>document.querySelector('.nav-activity[data-current] .nav-activity-link[aria-expanded=true]:not([aria-current])')!==null))
 assert.deepEqual(await style(),before)
 await clickCenter(page,'.nav-activity-link')
 await waitFor(page,()=>document.querySelector('.composer-field textarea')&&document.querySelector('.nav-activity-link[aria-current=page][aria-expanded=true]'))
 assert.deepEqual(await style(),before)
})
test('NAME-02 AC-07 ícones continuam oferecendo as ações correspondentes',async t=>{
 const {page,other}=await twoNamingActivities(t);await endOtherSession(page,other)
 await clickCenter(page,otherActivity+' [data-activity-resume]')
 await waitFor(page,()=>document.querySelector('dialog[open] .picker-items'))
 assert.ok(await page.eval(()=>document.querySelector('dialog[open]').textContent.includes('Atividade de destino')))
 await page.key('Escape');await waitFor(page,()=>!document.querySelector('dialog[open]'))
 await clickCenter(page,otherActivity+' [data-rename-item]');await waitFor(page,()=>document.activeElement.matches('.session-rename input'))
 assert.equal(await page.eval(()=>document.activeElement.value),'Atividade de destino')
 await page.key('Escape');await waitFor(page,selector=>document.querySelector(selector),otherActivityLink)
 await clickCenter(page,otherActivity+' [data-activity-manage]')
 await waitFor(page,selector=>document.querySelector(selector+' [data-activity-manage][aria-current=page]'),otherActivity)
})
test('NAME-MENU atalho contextual remapeado, removido e restauração respeitam o foco',async t=>{
 const {page}=await twoNamingActivities(t),keys=join(page.dir,'electron','keybindings.json')
 await writeFile(keys,JSON.stringify([{key:'',command:'-mirai.activity.menu'},{key:'F7',command:'mirai.activity.menu',when:'mirai.scope.activity'}]))
 await waitFor(page,()=>JSON.parse(localStorage.getItem('mirai.shortcuts.v1'))['activity.menu']==='F7')
 await page.eval(selector=>document.querySelector(selector).focus(),otherActivityLink);await page.chord('Shift+F10')
 assert.equal(await page.eval(()=>!!document.querySelector('.context-menu:popover-open')),false)
 await openActivityMenu(page,otherActivityLink,'F7');await page.key('Escape')
 await composerFocus(page);await page.chord('F7');assert.equal(await page.eval(()=>!!document.querySelector('.context-menu:popover-open')),false)
 await writeFile(keys,'[]');await waitFor(page,()=>!JSON.parse(localStorage.getItem('mirai.shortcuts.v1'))['activity.menu'])
 await openActivityMenu(page,otherActivityLink,'Shift+F10')
})

test('NAME-MENU estado arquivado e desconectado conserva disponibilidade dos ícones',async t=>{
 const {page,other}=await twoNamingActivities(t)
 const preview=await packCommand(page,'archive.preview',other.target)
 await packCommand(page,'workspace.archive',other.target,{days:15,token:preview.token})
 await page.eval(()=>document.querySelector('[aria-label="Arquivo"]').click())
 await waitFor(page,selector=>document.querySelector(selector),otherActivityLink)
 await openActivityMenu(page)
 assert.deepEqual((await activityMenuItems(page)).map(([,disabled])=>disabled),[true,true,true,false,false])
 await page.key('Escape');await waitFor(page,()=>!document.querySelector('.context-menu:popover-open'))
 await page.stopService()
 await waitFor(page,selector=>document.querySelector(selector+' [data-activity-manage]')?.disabled,otherActivity)
 await openActivityMenu(page)
 assert.deepEqual((await activityMenuItems(page)).map(([,disabled])=>disabled),[true,true,true,true,true])
})

const sessionLink='.nav-session[title="Sessão 1"]'
const terminalLink='[aria-label="Terminais abertos"] .nav-session'
const selectedTab='.workspace-tab [role=tab][aria-selected=true]'
async function focusedRename(page,selector,key='F2'){
 await waitFor(page,selector=>document.querySelector(selector),selector)
 await page.eval(selector=>document.querySelector(selector).focus(),selector)
 await page.chord(key)
 try{await waitFor(page,()=>document.activeElement.matches('.session-rename input'))}
 catch(cause){throw Error(`Renomeação não abriu com ${key} em ${selector}`,{cause})}
}
const editingSelection=page=>page.eval(()=>[document.activeElement.value,document.activeElement.selectionStart,document.activeElement.selectionEnd])
async function assertSelectedName(page,name){assert.deepEqual(await editingSelection(page),[name,0,name.length])}
async function sidebarTerminal(page){await newTab(page,'Novo terminal');await waitFor(page,selector=>document.querySelector(selector)&&document.querySelector('.xterm-helper-textarea'),terminalLink);return (await packCommand(page,'terminal.list',page.scope)).terminals[0]}

test('NAME-03 AC-01 F2 edita item focado na sidebar com seleção do nome atual e remapeamento',async t=>{
 const page=await creationPage(t),activity=await activityName(page)
 await focusedRename(page,'.nav-activity-link');await assertSelectedName(page,activity);await page.key('Escape')
 await waitFor(page,()=>document.activeElement.matches('.nav-activity-link'))
 await focusedRename(page,sessionLink);await assertSelectedName(page,'Sessão 1');await page.key('Escape')
 await waitFor(page,selector=>document.activeElement.matches(selector),sessionLink)
 const terminal=await sidebarTerminal(page)
 await focusedRename(page,terminalLink);await assertSelectedName(page,terminal.name);await page.key('Escape')
 await waitFor(page,selector=>document.activeElement.matches(selector),terminalLink)
 const keys=join(page.dir,'electron','keybindings.json')
 await writeFile(keys,JSON.stringify([{key:'',command:'-mirai.item.rename'},{key:'F8',command:'mirai.item.rename',when:'mirai.scope.namedItem'}]))
 await waitFor(page,()=>JSON.parse(localStorage.getItem('mirai.shortcuts.v1'))['item.rename']==='F8')
 await page.chord('F2');assert.equal(await page.eval(()=>!!document.querySelector('.session-rename')),false)
 await focusedRename(page,terminalLink,'F8');await assertSelectedName(page,terminal.name)
})
test('NAME-03 AC-02 F2 na aba de sessão e terminal abre o editor do próprio item',async t=>{
 const page=await creationPage(t)
 await focusedRename(page,selectedTab);await assertSelectedName(page,'Sessão 1')
 assert.equal(await page.eval(()=>document.activeElement.closest('.workspace-tab')!==null),true)
 await page.type('Sessão pela aba');await page.key('Enter');await waitPaneSelections(page,'Sessão pela aba')
 await waitFor(page,()=>document.querySelector('.nav-session[title="Sessão pela aba"]'))
 await waitFor(page,selector=>document.activeElement.matches(selector),selectedTab)
 const terminal=await sidebarTerminal(page)
 await focusedRename(page,selectedTab);await assertSelectedName(page,terminal.name)
 assert.equal(await page.eval(()=>document.activeElement.closest('.workspace-tab')!==null),true)
 await page.type('Shell pela aba');await page.key('Enter');await waitPaneSelections(page,'Terminal · Shell pela aba')
 await waitFor(page,selector=>document.querySelector(selector)?.textContent.includes('Shell pela aba'),terminalLink)
 await waitFor(page,selector=>document.activeElement.matches(selector),selectedTab)
 assert.equal((await packCommand(page,'terminal.list',page.scope)).terminals[0].name,'Shell pela aba')
})
test('NAME-03 AC-03 lápis dos três itens usa o mesmo editor inline',async t=>{
 const page=await creationPage(t),activity=await activityName(page)
 await editActivityName(page);await assertSelectedName(page,activity);await page.key('Escape')
 await clickCenter(page,'.session-row:has(.nav-session[title="Sessão 1"]) [data-rename-item]');await waitFor(page,()=>document.activeElement.matches('.session-rename input'))
 await assertSelectedName(page,'Sessão 1');await page.key('Escape')
 const terminal=await sidebarTerminal(page)
 await clickCenter(page,'[aria-label="Terminais abertos"] [data-rename-item]');await waitFor(page,()=>document.activeElement.matches('.session-rename input'))
 await assertSelectedName(page,terminal.name)
})
test('NAME-03 AC-04 nomes persistidos por Enter e Salvar atualizam representações e fecham oferta',async t=>{
 const {page,origin}=await namingPage(t)
 await focusedRename(page,'.nav-activity-link');await page.type('Atividade com nome manual');await page.key('Enter')
 await waitFor(page,()=>document.querySelector('.nav-activity-title')?.textContent==='Atividade com nome manual')
 await waitFor(page,()=>document.activeElement.matches('.nav-activity-link'))
 assert.ok(await page.eval(()=>document.activeElement.title.startsWith('Atividade com nome manual')))
 assert.equal(await withStore(page,store=>store.sql.prepare('SELECT title FROM workspaces WHERE id=?').get(page.scope.workspaceId).title),'Atividade com nome manual')
 await focusedRename(page,sessionLink);await page.type('Nome manual da sessão');await page.key('Enter')
 await waitPaneSelections(page,'Nome manual da sessão');await noNameCard(page)
 assert.deepEqual(await nameRow(page,origin),{title:'Nome manual da sessão',title_is_default:0,title_suggestion:''})
 await waitFor(page,()=>document.querySelector('.nav-session[title="Nome manual da sessão"]'))
 await waitFor(page,()=>document.activeElement.matches('.nav-session[title="Nome manual da sessão"]'))
 const terminal=await sidebarTerminal(page)
 await focusedRename(page,terminalLink);await page.type('Nome manual terminal')
 await clickCenter(page,'.session-row .session-rename button[type=submit]');await waitPaneSelections(page,'Terminal · Nome manual terminal')
 assert.equal((await packCommand(page,'terminal.list',page.scope)).terminals.find(item=>item.id===terminal.id).name,'Nome manual terminal')
 await waitFor(page,selector=>document.activeElement.matches(selector),terminalLink)
 await page.reload();await waitPaneSelections(page,'Terminal · Nome manual terminal')
 await waitFor(page,selector=>document.querySelector(selector)?.textContent.includes('Nome manual terminal'),terminalLink)
})
test('NAME-03 AC-05 Escape e Cancelar restauram os nomes e o controle iniciador',async t=>{
 const page=await creationPage(t),name=await activityName(page)
 await focusedRename(page,'.nav-activity-link');await page.type('Descartar atividade');await page.key('Escape')
 await waitFor(page,()=>document.activeElement.matches('.nav-activity-link'))
 assert.equal(await activityName(page),name)
 await focusedRename(page,'.nav-activity-link');await page.type('Descartar pelo botão')
 await clickCenter(page,'.nav-activity-row .session-rename button[type=button]')
 await waitFor(page,()=>document.activeElement.matches('.nav-activity-link'))
 assert.equal(await activityName(page),name)
 assert.equal(await withStore(page,store=>store.sql.prepare('SELECT title FROM workspaces WHERE id=?').get(page.scope.workspaceId).title),name)
 await focusedRename(page,sessionLink);await page.type('Descartar sessão');await page.key('Escape')
 await waitFor(page,selector=>document.activeElement.matches(selector),sessionLink)
 assert.deepEqual(await paneSelections(page),['Sessão 1'])
 await focusedRename(page,selectedTab);await page.type('Descartar aba')
 await clickCenter(page,'.workspace-tab .session-rename button[type=button]')
 await waitFor(page,selector=>document.activeElement.matches(selector),selectedTab)
 assert.deepEqual(await paneSelections(page),['Sessão 1'])
 const terminal=await sidebarTerminal(page)
 await focusedRename(page,terminalLink);await page.type('Descartar terminal');await page.key('Escape')
 await waitFor(page,selector=>document.activeElement.matches(selector),terminalLink)
 assert.equal((await packCommand(page,'terminal.list',page.scope)).terminals[0].name,terminal.name)
})
test('NAME-03 AC-06 F2 mantém contextos do composer, editor, terminal e árvore',async t=>{
 const page=await creationPage(t)
 await composerFocus(page);await page.chord('F2')
 assert.equal(await page.eval(()=>!!document.querySelector('.session-rename')),false)
 await newTab(page,'Novo arquivo');await waitFor(page,()=>document.querySelector('.monaco-editor [role=textbox]'))
 await page.eval(()=>document.querySelector('.monaco-editor [role=textbox]').focus());await page.chord('F2')
 assert.equal(await page.eval(()=>!!document.querySelector('.session-rename')),false)
 await sidebarTerminal(page);await waitFor(page,()=>document.querySelector('.xterm-helper-textarea'))
 await page.eval(()=>document.querySelector('.xterm-helper-textarea').focus());await page.chord('F2')
 assert.equal(await page.eval(()=>!!document.querySelector('.session-rename')),false)
 await page.eval(()=>document.querySelector('[data-explorer-toggle][aria-expanded=false]')?.click())
 await waitFor(page,()=>document.querySelector('[role=tab][title="Arquivos"]'))
 await page.eval(()=>document.querySelector('[role=tab][title="Arquivos"]').click())
 await waitFor(page,()=>document.querySelector('.tree-rows [role=treeitem]'))
 await page.eval(()=>{document.querySelector('.tree-rows [role=treeitem]').click();document.querySelector('.tree-rows').focus()})
 await page.chord('F2');await waitFor(page,()=>document.querySelector('.tree-field input'))
 assert.equal(await page.eval(()=>!!document.querySelector('.session-rename')),false)
})
test('NAME-EDGE-03 renomeação de aba mantém valor persistido e editor recuperável após falha',async t=>{
 const {page,origin}=await namingPage(t),before=await nameRow(page,origin)
 await withStore(page,store=>store.sql.exec(`CREATE TRIGGER fail_inline_name BEFORE UPDATE OF title ON chat_sessions BEGIN SELECT RAISE(ABORT,'Falha de renomeação'); END`))
 try{
  await focusedRename(page,selectedTab);await page.type('Título confirmado depois');await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.workspace-tabs [role=alert]')?.textContent.includes('Falha de renomeação'))
  assert.deepEqual(await nameRow(page,origin),before)
  assert.equal(await page.eval(()=>document.querySelector('.workspace-tab .session-rename input').value),'Título confirmado depois')
  assert.deepEqual(await offerNames(page),nameOptions)
 }finally{await withStore(page,store=>store.sql.exec('DROP TRIGGER fail_inline_name'))}
 await clickCenter(page,'.workspace-tab .session-rename button[type=submit]')
 await waitPaneSelections(page,'Título confirmado depois');await noNameCard(page)
})
test('NAME-EDGE-03 renomeação de terminal falha sem alterar shell e permite nova tentativa',async t=>{
 const page=await creationPage(t),terminal=await sidebarTerminal(page)
 const before=(await readTabs(page)).tabs.find(tab=>tab.kind==='terminal'&&tab.terminalId===terminal.id)
 await withStore(page,store=>store.sql.exec(`CREATE TRIGGER fail_terminal_name BEFORE INSERT ON events WHEN NEW.kind='terminal.renamed' BEGIN SELECT RAISE(ABORT,'Falha ao renomear terminal'); END`))
 try{
  await focusedRename(page,selectedTab);await page.type('Shell confirmado depois');await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.workspace-tabs [role=alert]')?.textContent.includes('Falha ao renomear terminal'))
  assert.equal((await packCommand(page,'terminal.list',page.scope)).terminals.find(item=>item.id===terminal.id).name,terminal.name)
  assert.deepEqual((await readTabs(page)).tabs.find(tab=>tab.kind==='terminal'&&tab.terminalId===terminal.id),before)
  assert.equal(await page.eval(selector=>document.querySelector(selector).textContent,terminalLink),'Terminal · '+terminal.name)
  assert.equal(await page.eval(()=>document.querySelector('.workspace-tab .session-rename input').value),'Shell confirmado depois')
 }finally{await withStore(page,store=>store.sql.exec('DROP TRIGGER fail_terminal_name'))}
 await clickCenter(page,'.workspace-tab .session-rename button[type=submit]')
 await waitPaneSelections(page,'Terminal · Shell confirmado depois')
 await waitFor(page,selector=>document.querySelector(selector)?.textContent==='Terminal · Shell confirmado depois',terminalLink)
 assert.equal((await packCommand(page,'terminal.list',page.scope)).terminals.find(item=>item.id===terminal.id).name,'Shell confirmado depois')
})
test('NAME-01 AC-11 Settings permite editar remover e restaurar novas ações de criação renomeação e menu',async t=>{
 const page=await creationPage(t);await openShortcutSettings(page)
 const mod=process.platform==='darwin'?'Cmd':'Ctrl'
 for(const [id,expected] of [['app.newSession',[mod+'+N 1']],['app.newTerminal',[mod+'+N 2']],['app.newFile',[mod+'+N 3']],['item.rename',['F2']],['activity.menu',['Shift+F10','ContextMenu']]]){
  const row=`[data-command="${id}"]`
  await page.eval(row=>{const group=document.querySelector(row)?.closest('details');if(group&&!group.open)group.querySelector('summary').click()},row)
  await waitFor(page,row=>document.querySelector(row+' .shortcut-chip'),row)
  const keys=()=>page.eval(row=>[...document.querySelectorAll(row+' [data-key-display]')].map(chip=>chip.dataset.keyDisplay),row)
  assert.deepEqual(await keys(),expected)
  await page.eval(row=>document.querySelector(row+' .shortcut-chip').click(),row)
  await waitFor(page,()=>document.activeElement.hasAttribute('data-key-capture'))
  await page.chord('F8');await page.eval(()=>document.querySelector('[data-apply-key]').click())
  await waitFor(page,row=>document.querySelector(row+' [data-key-display="F8"]'),row)
  await page.eval(row=>[...document.querySelectorAll(row+' [data-assignment-id]')].find(item=>item.querySelector('[data-key-display]').dataset.keyDisplay==='F8').querySelector('.shortcut-actions').click(),row)
  await page.eval(row=>document.querySelector(row+' [data-rule-action=remove]').click(),row)
  await waitFor(page,row=>!document.querySelector(row+' [data-key-display="F8"]'),row)
  await page.eval(row=>document.querySelector(row+' [data-restore-command]').click(),row)
  await waitFor(page,(row,expected)=>[...document.querySelectorAll(row+' [data-key-display]')].map(chip=>chip.dataset.keyDisplay).join('|')===expected.join('|'),row,expected)
 }
})


test('CTXMENT-UI jornada de menções na mesma atividade',async t=>{
  const page=await activityWithSessions(t,3)
  const {tabs}=await readTabs(page)
  const origin=tabs[0].target,peer=tabs[1].target,other=tabs[2].target
  await packCommand(page,'session.rename',peer,{title:'Revisão de código'})
  await packCommand(page,'session.rename',other,{title:'Revisao de codigo'})
  const terminal=await packCommand(page,'terminal.create',page.scope)
  await packCommand(page,'terminal.rename',page.scope,{id:terminal.id,name:'Terminal de análise'})
  const foreign=(await packCommand(page,'workspace.create',projectEnvironment(page),{title:'Fora',selection:[]})).target
  const foreignSession=(await packCommand(page,'session.create',foreign,{title:'Externa'})).target
  const foreignTerminal=await packCommand(page,'terminal.create',foreign)
  const path=await projectRepository(page,'Projeto revisão')
  await writeFile(join(path,'prova.txt'),'Projeto\n')
  git(path,'add','prova.txt')
  git(path,'commit','-qm','arquivo')
  git(path,'remote','add','origin',path)
  const project=await packCommand(page,'project.save',projectEnvironment(page),{path,reference:'main'})
  await packCommand(page,'workspace.addProjects',page.scope,{selection:[{projectId:project.id,reference:'main'}]})
  await t.waitFor(async()=>assert.equal((await packCommand(page,'workspace.projects',page.scope)).projects[0]?.state,'Pronta'),{timeout:10000})
  await clickCenter(page,'.nav-session[title="Sessão 1"]')
  await waitFor(page,()=>!!document.querySelector('.composer-field textarea'))
  const textarea='.composer-field textarea', options='.composer-menu [role=option]'
  await page.eval(sel=>document.querySelector(sel).focus(),textarea)
  await page.type('@')
  await t.test('CTXMENT-MEN-01',async()=>{
    await waitFor(page,()=>['Projetos','Arquivos','Terminais','Sessões'].every(name=>[...document.querySelectorAll('.mention-group legend')].some(el=>el.textContent===name)))
    const names=await page.eval(()=>[...document.querySelectorAll('.mention-group [role=option] strong')].map(el=>el.textContent))
    assert.ok(names.some(name=>name.includes('prova.txt')))
    assert.ok(names.some(name=>name.includes('Projeto revisão')))
    assert.ok(names.some(name=>name.includes('Terminal de análise')))
    assert.ok(!names.some(name=>name.includes('Externa')))
  })
  await page.type('REVISAO')
  await t.test('CTXMENT-MEN-02',async()=>{
    await waitFor(page,()=>[...document.querySelectorAll('.composer-menu [role=option] strong')].some(el=>el.textContent.includes('Revisão de código')))
  })
  await t.test('CTXMENT-MEN-03',async()=>{
    await waitFor(page,()=>[...document.querySelectorAll('.composer-menu [role=option] strong small')].length>=2)
    const labels=await page.eval(()=>[...document.querySelectorAll('.composer-menu [role=option] strong small')].map(el=>({text:el.textContent,title:el.title})))
    assert.deepEqual(labels,[{text:' · 1',title:''},{text:' · 2',title:''}])
  })
  await page.eval(sel=>[...document.querySelectorAll(sel)].find(el=>el.querySelector('strong')?.textContent==='Revisão de código · 1')?.click(),options)
  await t.test('CTXMENT-MEN-04',async()=>{
    await waitFor(page,()=>document.querySelector('.composer-marks mark[data-resource=session]')?.textContent.replaceAll('\u00a0',' ').replaceAll('\u2060','')==='@Revisão de código')
    assert.ok(!(await page.eval(sel=>document.querySelector(sel).value,textarea)).includes('"'))
  await packCommand(page,'session.rename',peer,{title:'Revisão atualizada'})
  await waitFor(page,()=>document.querySelector('.composer-marks mark[data-resource=session]')?.textContent.replaceAll('\u00a0',' ').replaceAll('\u2060','')==='@Revisão atualizada')
  await page.type('@terminal')
  await waitFor(page,()=>[...document.querySelectorAll('.composer-menu [role=option] strong')].some(el=>el.textContent==='Terminal de análise'))
  await page.key('Enter')
  await page.type('@projeto')
  await waitFor(page,()=>[...document.querySelectorAll('.composer-menu [role=option] strong')].some(el=>el.textContent==='Projeto revisão'))
  await page.key('Enter')
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.composer-marks mark[data-resource]')].map(el=>el.textContent.replaceAll('\u00a0',' ').replaceAll('\u2060',''))),['@Revisão atualizada','@Terminal de análise','@Projeto revisão'])
  })
  await t.test('CTXMENT-MEN-07 actual composer draft restore',async()=>{
    await clickCenter(page,'.nav-session[title="Revisao de codigo"]')
    await clickCenter(page,'.nav-session[title="Sessão 1"]')
    await waitFor(page,()=>document.querySelectorAll('.composer-marks mark[data-resource]').length===3)
    assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.composer-marks mark[data-resource]')].map(el=>el.dataset.resource)),['session','terminal','project'])
    await page.eval(sel=>{const el=document.querySelector(sel);el.focus();el.setSelectionRange(el.value.length,el.value.length)},textarea)
  })
  await t.test('CTXMENT-MEN-08 actual composer removal',async()=>{
    await page.type('@revisao')
    await waitFor(page,()=>[...document.querySelectorAll('.composer-menu [role=option] strong')].some(el=>el.textContent==='Revisao de codigo'))
    await page.eval(()=>[...document.querySelectorAll('.composer-menu [role=option]')].find(el=>el.querySelector('strong')?.textContent==='Revisao de codigo').click())
    await waitFor(page,()=>document.querySelectorAll('.composer-marks mark[data-resource]').length===4)
    await page.eval(sel=>{const el=document.querySelector(sel);el.focus();const start=el.value.lastIndexOf('@');el.setSelectionRange(start,el.value.length)},textarea)
    await page.chord('Backspace')
    await waitFor(page,()=>document.querySelectorAll('.composer-marks mark[data-resource]').length===3)
  })
  await page.key('Enter')
  await t.test('CTXMENT-MEN-05 actual persisted message',async()=>{
    await t.waitFor(async()=>withStore(page,store=>{
      const text=store.events(0).findLast(e=>e.kind==='chat.message'&&e.payload.role==='user')?.payload.text
      assert.ok(text?.includes('@session[id='+peer.sessionId+','))
      assert.ok(text?.includes('@terminal[id='+terminal.id+','))
      assert.ok(text?.includes('@project[id='+project.id+','))
      assert.ok(!text?.includes(other.sessionId))
    }))
  })
  await t.test('CTXMENT-MEN-09',async()=>{
    await waitFor(page,()=>document.querySelectorAll('.user-bubble .resource-mention').length===3)
    const values=await page.eval(()=>[...document.querySelectorAll('.user-bubble .resource-mention')].map(el=>el.textContent))
    assert.deepEqual(values,['@Revisão atualizada','@Terminal de análise','@Projeto revisão'])
  })
  await packCommand(page,'session.rename',peer,{title:'Revisão final'})
  await packCommand(page,'terminal.rename',page.scope,{id:terminal.id,name:'Análise final'})
  await withStore(page,store=>store.sql.prepare('UPDATE projects SET name=? WHERE id=?').run('Projeto final',project.id))
  await packCommand(page,'workspace.reorderProjects',page.scope,{projectIds:[project.id]})
  await t.test('CTXMENT-MEN-10',async()=>await waitFor(page,()=>document.querySelector('.resource-mention[data-resource=session]')?.textContent==='@Revisão final'&&document.querySelector('.resource-mention[data-resource=terminal]')?.textContent==='@Análise final'&&document.querySelector('.resource-mention[data-resource=project]')?.textContent==='@Projeto final'))
  await t.test('CTXMENT-MEN-12',async()=>{
    await clickCenter(page,'.resource-mention[data-resource=session]')
    await waitFor(page,()=>[...document.querySelectorAll('[role=tab][aria-selected=true]')].some(el=>el.textContent==='Revisão final'))
  })
  await clickCenter(page,'.nav-session[title="Sessão 1"]')
  await waitFor(page,()=>!!document.querySelector('.composer-field textarea'))
  await t.test('CTXMENT-MEN-13',async()=>{
    await waitFor(page,()=>!document.querySelector('.resource-mention[data-resource=terminal]')?.disabled&&!!document.querySelector('.resource-mention[data-resource=terminal]'))
    await clickCenter(page,'.resource-mention[data-resource=terminal]')
    await waitFor(page,()=>!!document.querySelector('.terminal-host'))
    await t.waitFor(async()=>{const state=await readTabs(page);assert.equal(state.selected,tabKey(state.tabs.find(tab=>tab.kind==='terminal'&&tab.terminalId===terminal.id)))})
  })
  await clickCenter(page,'.nav-session[title="Sessão 1"]')
  await waitFor(page,()=>!!document.querySelector('.composer-field textarea'))
  await t.test('CTXMENT-MEN-14',async()=>{
    await waitFor(page,()=>!!document.querySelector('.resource-mention[data-resource=project]:not(:disabled)'))
    await clickCenter(page,'.resource-mention[data-resource=project]')
    await waitFor(page,id=>{const root=document.querySelector('#workspace-explorer [data-root="'+id+'"]');return root?.getBoundingClientRect().height>0&&root.querySelector('.tree-head-toggle')===document.activeElement},project.id)
  })
  await packCommand(page,'terminal.close',page.scope,{id:terminal.id})
  const checkout=(await packCommand(page,'workspace.projects',page.scope)).projects[0]
  const removed=await packCommand(page,'worktree.remove',{...page.scope,projectId:project.id,worktreeId:checkout.worktreeId},{confirmed:true})
  assert.equal(removed.items[0].state,'done')
  await t.test('CTXMENT-MEN-11',async()=>await waitFor(page,()=>{const terminal=document.querySelector('.resource-mention[data-resource=terminal]'),project=document.querySelector('.resource-mention[data-resource=project]');return terminal?.disabled&&terminal.textContent==='@Terminal de análise'&&project?.disabled&&project.textContent==='@Projeto revisão'}))
  await t.test('CTXMENT-MEN-15 legacy and external chips',async()=>{
    const legacy='@session[id='+peer.sessionId+',label=Nome%20antigo] @terminal[id='+foreignTerminal.id+',label=Terminal%20externo] @session[id='+foreignSession.sessionId+',label=Sess%C3%A3o%20externa] @session[id=abc,label=%ZZ/foo]'
    await packCommand(page,'chat.send',origin,{text:legacy})
    await waitFor(page,()=>[...document.querySelectorAll('.user-bubble')].some(el=>el.textContent.includes('@session[id=abc,label=%ZZ/foo]')&&el.textContent.includes('@Revisão final')))
    const values=await page.eval(()=>[...document.querySelectorAll('.resource-mention')].filter(el=>el.textContent.includes('extern')).map(el=>[el.textContent,el.disabled]))
    assert.deepEqual(values,[['@Terminal externo',true],['@Sessão externa',true]])
  })
  await t.test('CTXMENT-MEN-18',async()=>{
    const failureFlag=join(page.dir,'mention-list-failure')
    await writeFile(failureFlag,'')
    await page.eval(sel=>document.querySelector(sel).focus(),textarea)
    await page.type('@zzzz-inexistente')
    await waitFor(page,()=>document.querySelector('.composer-menu-note')?.textContent==='Carregando…')
    await waitFor(page,()=>document.querySelector('.composer-menu-note')?.textContent==='Falha de menções no ensaio')
    await removeFile(failureFlag)
    await page.key('Escape')
    await page.selectAll()
    await page.chord('Backspace')
    await page.type('@zzzz-inexistente')
    await waitFor(page,()=>document.querySelector('.composer-menu-note')?.textContent==='Nenhum projeto, arquivo, terminal ou sessão correspondente'&&!document.querySelector('.composer-menu [role=option]'))
    await page.key('Escape')
    await page.selectAll()
    await page.chord('Backspace')
  })
  await packCommand(page,'terminal.close',foreign,{id:foreignTerminal.id})
  await t.test('CTXMENT-MEN-19',async()=>{
    for(const theme of themeIds.toReversed()){
      await page.eval(()=>document.querySelector('.rail-settings').click())
      await waitFor(page,()=>!!document.querySelector('[data-settings-page=appearance]'))
      await reviewTheme(page,theme)
      await page.eval(()=>document.querySelector('.activity-rail [aria-label="Atividades"]').click())
      await waitFor(page,()=>{
        const chip=document.querySelector('.resource-mention[data-resource=session]:not(:disabled)')
        if(!chip||!chip.getBoundingClientRect().width)return false
        const style=getComputedStyle(chip)
        return style.color!==style.backgroundColor
      })
    }
    await page.resize([700,480])
    await waitFor(page,()=>{
      if(innerWidth!==700)return false
      const chip=document.querySelector('.resource-mention[data-resource=session]:not(:disabled)')
      if(!chip)return false
      chip.focus()
      return document.activeElement===chip
    })
    await page.key('Enter')
    await waitFor(page,()=>[...document.querySelectorAll('[role=tab][aria-selected=true]')].some(el=>el.textContent==='Revisão final'))
  })
})

test('NATURAL-UI ferramentas de comunicação exibem nomes sem identificadores internos',async t=>{
  const {page,origin}=await packActivityPage(t)
  const id=crypto.randomUUID(),operationId=crypto.randomUUID()
  await withStore(page,store=>{
    const at=Date.now()
    const append=(kind,payload)=>store.append({target:origin,operationId:crypto.randomUUID()},kind,{...payload,at})
    append('chat.item',{kind:'tool',itemId:'natural-status',name:'mirai_mirai_session_status',input:{id},state:'completed',output:JSON.stringify({id,title:'Combos da Briar',lastAssistantMessage:'PrintName 5'})})
    append('chat.item',{kind:'tool',itemId:'natural-history',name:'mcp__mirai__mirai_session_history',input:{name:'combos da briar'},state:'completed',output:JSON.stringify({id,title:'Combos da Briar',messages:[{role:'assistant',text:'Combo Q W E'}]})})
    append('chat.item',{kind:'tool',itemId:'natural-send',name:'mirai_mirai_send_message',input:{name:'Combos da Briar',operationId,text:'Envie o resumo'},state:'completed',output:JSON.stringify({accepted:true,sessionId:id})})
    append('chat.item',{kind:'text',itemId:crypto.randomUUID(),provider:'opencode',text:'O trabalho anterior foi consultado.',streaming:false})
  })
  await waitFor(page,()=>!!document.querySelector('.work-group > .fold-toggle'))
  await page.eval(()=>document.querySelector('.work-group > .fold-toggle').click())
  await waitFor(page,()=>document.querySelectorAll('.work-group-rows .tool-toggle').length===3)
  const labels=await page.eval(()=>[...document.querySelectorAll('.work-group-rows .tool-toggle')].map(el=>el.textContent))
  assert.deepEqual(labels,['Consultar status da sessãoCombos da Briar','Consultar histórico da sessãocombos da briar','Enviar mensagem à sessãoCombos da Briar'])
  await page.eval(()=>{for(const el of document.querySelectorAll('.work-group-rows .tool-toggle'))el.click()})
  const expanded=await page.eval(()=>document.querySelector('.work-group-rows').textContent)
  assert.ok(expanded.includes('Combo Q W E')&&expanded.includes('Envie o resumo'))
  assert.ok(!expanded.includes(id)&&!expanded.includes(operationId))
})

test('UI-REVIEW tema mantém seleção ao cancelar com Escape e Tab fecha menu bloqueado',async t=>{
  const page=await desktop(t)
  await page.resize([1200,800])
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await themeClick(page,'.rail-settings')
  await waitFor(page,()=>document.querySelector('[data-settings-page=appearance]'))
  await themeClick(page,'[data-settings-page=appearance]')
  await waitFor(page,()=>document.querySelector('select[data-preference=theme]'))
  await clickCenter(page,'select[data-preference=theme]')
  await waitFor(page,()=>document.querySelector('select[data-preference=theme]:open'))
  await page.chord('End')
  await page.key('Escape')
  await waitFor(page,()=>document.activeElement.matches('select[data-preference=theme]:not(:open)'))
  assert.equal(await page.eval(()=>document.activeElement.value),'dark')
  await clickCenter(page,'.settings-page-menu button')
  await waitFor(page,()=>document.querySelector('.menu:popover-open button:disabled'))
  await page.chord('Tab')
  await waitFor(page,()=>!document.querySelector('.menu:popover-open'))
})

test('UI-REVIEW menu de atalhos mantém todas as opções na janela após abrir junto à borda',async t=>{
  const page=await desktop(t)
  await page.resize([700,480])
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await themeClick(page,'.rail-settings')
  await waitFor(page,()=>document.querySelector('[data-settings-page=shortcuts]'))
  await themeClick(page,'[data-settings-page=shortcuts]')
  await waitFor(page,()=>document.querySelector('.shortcut-actions'))
  const target=await page.eval(()=>{
    const buttons=[...document.querySelectorAll('button.shortcut-actions')]
    const r=buttons.map(b=>b.getBoundingClientRect()).filter(r=>r.top>0&&r.bottom<innerHeight-4).at(-1)
    return [Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)]
  })
  await page.clickAt(...target)
  await waitFor(page,()=>document.querySelector('.menu:popover-open'))
  await page.chord('End')
  const visible=()=>page.eval(()=>[...document.querySelectorAll('.menu:popover-open button')].every(b=>{
    const r=b.getBoundingClientRect()
    return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight
  }))
  assert.ok(await visible())
  await page.resize([790,498])
  assert.ok(await visible())
  await page.key('Escape')
})

test('UI-REVIEW Arquivo mostra sua seção e conserva o formulário de atividade',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await themeClick(page,'[data-nav-add]')
  await waitFor(page,()=>document.querySelector('#activity-title'))
  await page.eval(()=>document.querySelector('#activity-title').focus())
  await page.type('Rascunho preservado')
  await themeClick(page,'[aria-label="Arquivo"]')
  await waitFor(page,()=>document.querySelector('main')?.innerText.includes('Nada arquivado'))
  await themeClick(page,'button[aria-label^="Atividades"]')
  await waitFor(page,()=>document.querySelector('#activity-title')?.getClientRects().length)
  assert.equal(await page.eval(()=>document.querySelector('#activity-title').value),'Rascunho preservado')
})

test('UI-REVIEW branch padrão devolve foco após salvar',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  const path=await projectRepository(page,'Revisão',{branches:['review']})
  await packCommand(page,'project.save',projectEnvironment(page),{path,reference:'main'})
  await waitFor(page,()=>document.querySelector('button[aria-label="Projetos"]'))
  await themeClick(page,'button[aria-label="Projetos"]')
  await waitFor(page,()=>document.querySelector('.sidebar-panel .nav-entry'))
  await themeClick(page,'.sidebar-panel .nav-entry')
  const trigger='.project-detail .choice-trigger'
  await waitFor(page,()=>document.querySelector('.project-detail [role=option][value=review]'))
  await page.eval(s=>document.querySelector(s).focus(),trigger)
  await page.chord('ArrowDown')
  await waitFor(page,()=>document.activeElement.matches('.choice-popup input')&&document.querySelector('.choice-popup [data-active]')?.value==='main')
  await page.chord('End')
  await waitFor(page,()=>document.querySelector('.choice-popup [data-active]')?.value==='review')
  await page.key('Enter')
  await waitFor(page,s=>document.querySelector(s)?.value==='review'&&!document.querySelector(s).disabled,trigger)
  assert.ok(await page.eval(s=>document.activeElement===document.querySelector(s),trigger))
})

test('UI-REVIEW busca em conversa longa monta linhas só após consulta e preserva todos os resultados',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await withStore(page,store=>{
    const target=store.events(0).find(event=>event.kind==='session.opened').target
    for(let i=0;i<200;i++){
      store.append({target,operationId:crypto.randomUUID()},'chat.message',{role:'user',text:'Registro '+i,at:Date.now()})
      store.append({target,operationId:crypto.randomUUID()},'chat.item',{kind:'text',itemId:crypto.randomUUID(),provider:'claude',text:'Resposta '+i,streaming:false,at:Date.now()})
    }
  })
  await page.reload()
  await waitFor(page,()=>document.querySelector('.timeline-row'))
  await page.eval(()=>document.querySelector('.workspace-pane-content').focus())
  await page.chord('Mod+F')
  await waitFor(page,()=>document.activeElement.matches('.content-find input'))
  assert.ok(await page.eval(()=>document.querySelectorAll('.timeline-row').length<50))
  await page.type('Registro')
  await waitFor(page,()=>document.querySelector('.content-find [role=status]')?.textContent==='1/200')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.content-find [role=status]')?.textContent==='2/200')
  await page.key('Escape')
  await waitFor(page,()=>document.querySelectorAll('.timeline-row').length<50)
})
test('Mermaid na conversa preserva o SVG durante redimensionamento',async t=>{
  const {page,origin}=await packActivityPage(t)
  const text='\x60\x60\x60mermaid\ngraph LR; A[Entrada]-->B[Processamento]-->C[Resultado]-->D[Validação]-->E[Publicação]\n\x60\x60\x60'
  await withStore(page,store=>store.append({target:origin,operationId:crypto.randomUUID()},'chat.item',
    {kind:'text',itemId:crypto.randomUUID(),provider:'claude',text,streaming:false,at:Date.now()}))
  await page.reload()
  await waitFor(page,()=>document.querySelector('.chat-markdown .mermaid-diagram svg'))
  await page.eval(()=>{window.initialGraph=document.querySelector('.mermaid-diagram svg')})
  const widths=[]
  for(const width of [1440,1204,1203,900,899,700,560,500,540,850,1204,1440]){
    await resizeView(page,width,720)
    widths.push(await page.eval(()=>{
      const svg=document.querySelector('.mermaid-diagram svg')
      const rect=svg.getBoundingClientRect()
      const frame=svg.parentElement.getBoundingClientRect()
      return [svg===window.initialGraph,rect.width,svg.clientWidth,Math.abs(rect.height-frame.height)]
    }))
  }
  assert.ok(widths.every(([same,w])=>same&&w>0),JSON.stringify(widths))
  assert.ok(widths[0][1]>widths[7][1])
  assert.ok(widths.every(([, ,internal,error])=>internal===widths[0][2] && error<1),JSON.stringify(widths))
  await clickCenter(page,'.mermaid-block button')
  await waitFor(page,()=>document.querySelector('.mermaid-block pre'))
  await clickCenter(page,'.mermaid-block button')
  await waitFor(page,()=>document.querySelector('.mermaid-frame svg'))
})

test('Mermaid na conversa reaproveita desenhos distintos ao voltar à aba',async t=>{
  const {page,origin}=await packActivityPage(t)
  const diagram='\x60\x60\x60mermaid\ngraph LR; A-->B\n\x60\x60\x60'
  await withStore(page,store=>store.append({target:origin,operationId:crypto.randomUUID()},'chat.item',
    {kind:'text',itemId:crypto.randomUUID(),provider:'claude',text:diagram+'\n\n'+diagram,streaming:false,at:Date.now()}))
  await page.reload()
  const ids=async()=>{
    await waitFor(page,()=>document.querySelectorAll('.mermaid-diagram svg').length===2)
    return page.eval(()=>Array.from(document.querySelectorAll('.mermaid-diagram svg'),svg=>svg.id))
  }
  const before=await ids()
  assert.notEqual(before[0],before[1])
  await newTab(page,'Nova sessão')
  await waitPaneSelections(page,'Sessão 2')
  await page.eval(()=>{
    window.codeFlash=false
    window.graphObserver=new MutationObserver(()=>{
      if(document.querySelector('.mermaid-block pre'))window.codeFlash=true
    })
    window.graphObserver.observe(document.body,{childList:true,subtree:true})
  })
  await clickTabLabel(page,'Sessão 1')
  assert.deepEqual(await ids(),before)
  assert.equal(await page.eval(()=>{window.graphObserver.disconnect();return window.codeFlash}),false)
})
