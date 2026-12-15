import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { build } from 'esbuild'
import { nodeBuildOptions } from '../../../scripts/build-node.mjs'
import { writeFile, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { desktop, waitFor } from './harness.mjs'

import { catalogs, supportedLocales } from '../../../packages/contracts/src/i18n/index.ts'

test('catálogos de interface, erros e menus mantêm as chaves e parâmetros em todos os idiomas',()=>{
  const slots = value => [...value.matchAll(/\{(\d+)\}/g)].map(match => match[1]).sort()
  for (const language of supportedLocales) {
    for (const group of ['ui', 'errors', 'menu']) {
      const reference = catalogs.en[group]
      const messages = catalogs[language][group]
      assert.deepEqual(Object.keys(messages).sort(), Object.keys(reference).sort())
      for (const [key, text] of Object.entries(messages)) {
        assert.match(key, /^[a-z][a-zA-Z0-9]*$/)
        assert.ok(text.trim(), key)
        assert.deepEqual(slots(text), slots(reference[key]), key)
      }
    }
  }
})

test('alterar apenas o rótulo diffLines preserva o hash do serviço', async () => {
  const source = await readFile(new URL('../../../packages/contracts/src/i18n/en.ts', import.meta.url), 'utf8')
  const edited = source.replace(/(\bdiffLines:\s*["'])/, '$1Updated ')
  assert.notEqual(edited, source)
  const editLabel = {
    name: 'edit-ui-label',
    setup(builder) {
      builder.onLoad({filter: /[/\\]i18n[/\\]en\.ts$/}, args => ({contents: edited, resolveDir: dirname(args.path), loader: 'ts'}))
    },
  }
  async function serviceHash(plugins) {
    const result = await build({
      ...nodeBuildOptions,
      entryPoints: {'service/main': nodeBuildOptions.entryPoints['service/main']},
      write: false,
      plugins,
    })
    const program = result.outputFiles.find(file => file.path.endsWith('.cjs'))
    assert.ok(program)
    return createHash('sha256').update(program.contents).digest('hex')
  }
  assert.equal(await serviceHash([editLabel]), await serviceHash([]))
})

async function settings(page) {
  await waitFor(page, () => document.querySelector('.rail-settings'))
  await page.eval(() => document.querySelector('.rail-settings').click())
}

async function appearance(page) {
  await page.eval(()=>document.querySelector('[data-settings-page="appearance"]').click())
  await waitFor(page,()=>document.querySelector('[data-preference=locale]'))
}
async function changeLanguage(page, value) {
  await appearance(page)
  await page.eval(value => {
    const select = document.querySelector('[data-preference=locale]')
    select.value = value
    select.dispatchEvent(new Event('change', { bubbles:true }))
  }, value)
  await waitFor(page, value => document.documentElement.lang === value, value)
}

async function sendWithInvalidTitle(page, expected) {
  await page.sends({invalidTitle:true})
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  await page.type('Locale check')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.user-message [role=alert]'))
  assert.equal(await page.eval(()=>document.querySelector('.user-message [role=alert]').textContent),expected)
}

test('LOCALE-01 interface menus mensagens e nomes acessíveis iniciam em inglês', async t => {
  const page = await desktop(t, 'scripted', { locale:null })
  await sendWithInvalidTitle(page,'Could not send: Invalid title')
  await settings(page)
  assert.equal(await page.eval(() => document.documentElement.lang), 'en')
  const menu=await page.menu()
  assert.deepEqual(menu.map(item=>item.label),['File','Edit','View','Window'])
  assert.ok(menu[1].items.includes('Select All'))
  assert.equal(await page.eval(()=>document.querySelector('.settings-detail h1').textContent),'Sessions')
  assert.equal(await page.eval(() => document.querySelector('.rail-settings').getAttribute('aria-label')), 'Settings')
  await appearance(page)
  assert.equal(await page.eval(() => document.querySelector('[data-preference=locale]').labels[0].firstChild.textContent), 'Language')
})

test('LOCALE-02 seleção de pt-BR traduz a interface e persiste na reabertura', async t => {
  const page = await desktop(t, 'scripted', { locale:null })
  await settings(page)
  await changeLanguage(page, 'pt-BR')
  assert.equal(await page.eval(() => document.querySelector('.rail-settings').getAttribute('aria-label')), 'Configurações')
  assert.ok((await page.menu())[1].items.includes('Selecionar tudo'))
  await page.restart()
  assert.ok((await page.menu())[1].items.includes('Selecionar tudo'))
  await sendWithInvalidTitle(page,'Falha ao enviar: Título inválido')
  await settings(page)
  assert.equal(await page.eval(()=>document.querySelector('.settings-detail h1').textContent),'Sessões')
  assert.equal(await page.eval(()=>document.querySelector('.rail-settings').getAttribute('aria-label')),'Configurações')
  await appearance(page)
  assert.equal(await page.eval(()=>document.querySelector('[data-preference=locale]').labels[0].firstChild.textContent),'Idioma')
  assert.equal(await page.eval(() => document.querySelector('[data-preference=locale]').value), 'pt-BR')
})

test('LOCALE-03 mudança de idioma preserva nomes arquivos e conteúdo de terceiros', async t => {
  const page = await desktop(t, 'scripted', { locale:null })
  const errors = () => page.eval(async scope => {
    const run = async title => {
      try { await window.mirai.command({version:1,operationId:crypto.randomUUID(),action:title ? 'workspace.rename' : 'workspace.preview',target:scope,payload:title ? {title} : {}}) }
      catch (error) { return error.message }
    }
    return [await run(''), await run('Atividade arquivada') ?? null]
  }, page.scope)
  const detail = await page.eval(async scope => {
    try { await window.mirai.command({version:1,operationId:crypto.randomUUID(),action:'arquivo.revisao',target:scope,payload:{}}) }
    catch (error) { return error.message }
  }, page.scope)
  assert.equal(detail, 'Unknown command: arquivo.revisao')
  const file=join(page.dir,'activities','desktop-test','Atividade arquivada')
  await writeFile(file,'Atividade arquivada')
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  assert.equal(await page.eval(()=>document.querySelector('.chat-start h2').textContent),'Start the conversation')
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  await page.type('AUTOR literal')
  await page.key('Enter')
  await waitFor(page,()=>[...document.querySelectorAll('.md-block p')].some(el=>el.textContent==='Atividade arquivada'))
  await settings(page)
  const before = await errors()
  assert.equal(before[0], 'Invalid title')
  assert.equal(before[1], null)
  await changeLanguage(page, 'pt-BR')
  assert.equal((await errors())[0], 'Título inválido')
  await page.reload()
  await waitFor(page, () => [...document.querySelectorAll('.nav-activity-title,.nav-entry-name,.breadcrumbs span,.nav-entry')].some(el => el.textContent==='Atividade arquivada'))
  await waitFor(page,()=>[...document.querySelectorAll('.md-block p')].some(el=>el.textContent==='Atividade arquivada'))
  await page.eval(()=>document.querySelector('[aria-label="Mostrar explorador"]')?.click())
  await waitFor(page,()=>document.querySelector('.tree-head-toggle'))
  await page.eval(()=>{const root=document.querySelector('.tree-head-toggle');if(root.getAttribute('aria-expanded')==='false')root.click()})
  await waitFor(page,()=>[...document.querySelectorAll('.tree-name')].some(el=>el.textContent==='Atividade arquivada'))
  assert.equal(await readFile(file,'utf8'),'Atividade arquivada')
})

test('erros de envio já exibidos acompanham o idioma preservando falhas de terceiros',async t=>{
  const page=await desktop(t)
  async function fail(options,body){
    await page.sends(options)
    await page.eval(()=>{const field=document.querySelector('.composer-field textarea');field.select()})
    await page.type(body)
    await page.key('Enter')
    await waitFor(page,body=>[...document.querySelectorAll('.user-message')].some(row=>row.querySelector('.user-bubble')?.textContent===body && row.querySelector('[role=alert]')),body)
  }
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await fail({invalidTitle:true},'primeira')
  await fail({externalError:'Título inválido'},'segunda')
  await settings(page)
  await changeLanguage(page,'en')
  await page.eval(()=>document.querySelector('[aria-label="Activities"]').click())
  await waitFor(page,()=>document.querySelectorAll('.user-message [role=alert]').length===2)
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.user-message [role=alert]')].map(el=>el.textContent)),
    ['Could not send: Invalid title','Could not send: Título inválido'])
})

test('alerta do serviço usa o idioma atual ao adiar reinício',async t=>{
  const page=await desktop(t,'scripted',{locale:null})
  await writeFile(join(page.dir,'restart-declined'),'')
  await page.restart()
  await waitFor(page,()=>[...document.querySelectorAll('.main-notice')].some(e=>e.textContent.includes('Reopen Mirai')))
  await settings(page)
  await changeLanguage(page,'pt-BR')
  await waitFor(page,()=>[...document.querySelectorAll('.main-notice')].some(e=>e.textContent.includes('Reabra o Mirai')))
})

test('sessão ativa, ramificações homônimas e imagens na fila nos dois idiomas',async t=>{
  const page=await desktop(t,'scripted',{locale:null})
  const {Store}=await import('../../service/src/storage/database.ts')
  const store=new Store(join(page.dir,'mirai.sqlite'),page.scope.environmentId)
  try {
    const parent=store.events(0).find(e=>e.kind==='session.opened').target
    const append=(kind,payload,target=parent)=>store.append({target,operationId:crypto.randomUUID()},kind,payload)
    const fork=()=>append('session.opened',{role:'branch',title:'Sessão 1 · ramificação',titleSource:{kind:'branch',base:'Sessão 1',sessionId:parent.sessionId}},
      {...parent,sessionId:crypto.randomUUID(),conversationId:crypto.randomUUID()})
    fork()
    append('session.renamed',{title:'Sessão 1'})
    fork()
    append('queue.updated',{items:[1,2].map(n=>({id:String(n),text:'imagens',attachments:Array(n).fill({})})),paused:false})
    append('turn.started',{at:Date.now()},{...parent,turnId:crypto.randomUUID()})
  } finally {
    store.close()
  }
  await waitFor(page,()=>document.querySelectorAll('.queue-images').length===2)
  const counts=()=>page.eval(()=>[...document.querySelectorAll('.queue-images')].map(el=>[el.title,el.querySelector('.sr-only').textContent]))
  assert.deepEqual(await counts(),[['1 image','1 image'],['2 images','2 images']])
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.nav-session-title')].map(el=>el.textContent)),['Sessão 1','Session 1 · branch','Sessão 1 · branch'])
  await page.eval(()=>document.querySelector('.end-session').click())
  await waitFor(page,()=>document.querySelector('.session-end-issue'))
  assert.match(await page.eval(()=>document.querySelector('.session-end-issue p').textContent),/Cannot end: turn in progress\./)
  await settings(page)
  await changeLanguage(page,'pt-BR')
  await page.eval(()=>document.querySelector('[aria-label="Atividades"]').click())
  await waitFor(page,()=>document.querySelectorAll('.queue-images').length===2)
  assert.deepEqual(await counts(),[['1 imagem','1 imagem'],['2 imagens','2 imagens']])
})

test('botões de formatação Markdown mantêm seus estilos em inglês',async t=>{
  const page=await desktop(t,'scripted',{locale:null})
  await writeFile(join(page.dir,'activities','desktop-test','notes.md'),'# Title')
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await page.eval(()=>document.querySelector('[aria-label="Show explorer"]')?.click())
  await waitFor(page,()=>document.querySelector('.tree-head-toggle'))
  await page.eval(()=>{const root=document.querySelector('.tree-head-toggle');if(root.getAttribute('aria-expanded')==='false')root.click()})
  await waitFor(page,()=>[...document.querySelectorAll('.tree-name')].some(e=>e.textContent==='notes.md'))
  await page.eval(()=>[...document.querySelectorAll('.tree-name')].find(e=>e.textContent==='notes.md').closest('[role=treeitem]').click())
  await waitFor(page,()=>document.querySelector('.md-tool[aria-label=Italic]'))
  const style=await page.eval(()=>{
    const style=label=>getComputedStyle(document.querySelector('.md-tool[aria-label='+label+']'))
    return [style('Italic').fontStyle,style('Strikethrough').textDecorationLine,style('Code').fontFamily]
  })
  assert.equal(style[0],'italic')
  assert.equal(style[1],'line-through')
  assert.match(style[2],/mono/i)
})
