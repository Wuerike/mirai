import assert from 'node:assert/strict'
import { rm as removeFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { waitFor } from '../harness.mjs'
import { applyPicker, catalogActions, choosePickerFilter, closeModelCatalog, effortLevelsShown, message, openRealPicker, packCommand, pick, pickerConversation, pickerEffort, pickerFilter, pickerModel, pickerNames, pickerSelected, reviewButton, selectRealModel, selectedConversation, selectedEffort, transport, triggerText, waitCatalogActions, withStore } from './shared.mjs'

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
