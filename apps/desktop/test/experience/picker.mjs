import assert from 'node:assert/strict'
import test from 'node:test'
import { desktop, waitFor } from '../harness.mjs'
import { applyPicker, clickCenter, effortLevelsShown, handoffButton, loadComposerFixture, openRealPicker, pendingReviewMode, pick, picker, pickerCapture, pickerConversation, pickerEffort, pickerFilter, pickerModel, pickerNames, pickerReview, pickerSearch, pickerSelected, pickerTrigger, reviewButton, selectRealModel, selectedEffort, triggerText } from './shared.mjs'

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
