import assert from 'node:assert/strict'
import { unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { before, test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { buildFixtures, desktop } from '../review/harness.mjs'

before(buildFixtures)

function controls(app){
  async function waitFor(selector){
    for(let i=0;i<100;i++){
      if(await app.eval(s=>!!document.querySelector(s),selector))return
      await delay(100)
    }
    assert.fail(selector)
  }
  async function click(selector){
    await waitFor(selector)
    await app.eval(s=>document.querySelector(s).click(),selector)
  }
  return {click,waitFor}
}

test('Uma falha tardia do Copilot preserva o catálogo do Codex no guia e nos ajustes',async t=>{
  const app=await desktop(t,'picker',{freshProfile:true,startHome:true})
  const {click,waitFor}=controls(app)
  await click('[data-filter=codex]:enabled')
  const selectedCodex='[data-filter=codex][aria-pressed=true]'
  await waitFor(`.session-picker:has(${selectedCodex}) .agent-version`)
  const hold=join(app.dir,'segurar-deteccao-copilot')
  const failure=join(app.dir,'agent-status-copilot')
  await writeFile(hold,'')
  await writeFile(failure,'failed')
  await click('[data-guide-detect]:enabled')
  await waitFor('[data-guide-detect]:disabled')
  await delay(650)
  await waitFor('.session-picker:has([data-filter=copilot][data-installed=true]:disabled) .agent-version')
  await unlink(hold)
  await waitFor('[data-guide-detect]:enabled')
  await waitFor('[data-guide-next]:enabled')
  await waitFor('.default-model-catalog [data-model=default]')
  await click('[data-guide-skip]')
  await waitFor('.home')
  await click('.rail-settings')
  await waitFor(`.session-models:has(${selectedCodex}) .default-model-catalog [data-model=default]`)
  await click('[data-filter=copilot]:enabled')
  await waitFor('[data-agent-status=failed]')
  assert.equal(await app.evaluate('!!document.querySelector("[data-agent-provider=copilot] button")'),false)
  await click('[data-filter=codex]:enabled')
  await waitFor('.default-model-catalog [data-model=default]')
  await click('[data-filter=copilot]:enabled')
  await writeFile(join(app.dir,'agent-status-opencode'),'failed')
  await unlink(failure)
  await click('[data-agent-detect-retry]:enabled')
  await waitFor('.session-picker:has([data-filter=copilot][aria-pressed=true]:enabled) .agent-version')
})

test('O seletor publica apenas a ordem final, mesmo com respostas em etapas',async t=>{
  const app=await desktop(t,'picker',{freshProfile:true,startHome:true,detectionPending:'claude'})
  const {click,waitFor}=controls(app)
  const hold=id=>join(app.dir,`segurar-deteccao-${id}`)
  const order=()=>app.eval(()=>Array.from(document.querySelectorAll('.picker-wide-agents button'),b=>b.dataset.filter))
  await waitFor('.session-picker[role=status]')
  assert.deepEqual(await order(),[])
  await writeFile(join(app.dir,'agent-status-claude'),'missing')
  await unlink(hold('claude'))
  await click('[data-filter=codex]:enabled')
  await waitFor('[data-filter=codex][aria-pressed=true]:enabled')
  await click('[data-guide-skip]')
  await waitFor('.home')
  await click('.rail-settings')
  await waitFor('.session-models .agent-version')
  const initial=['codex','copilot','antigravity','opencode','claude']
  assert.deepEqual(await order(),initial)
  await writeFile(hold('codex'),'')
  await writeFile(hold('opencode'),'')
  await writeFile(join(app.dir,'agent-status-copilot'),'missing')
  await app.eval(()=>{
    const list=document.querySelector('.picker-wide-agents')
    window.orderChanges=[]
    const observer=new MutationObserver(()=>window.orderChanges.push(Array.from(list.children,b=>b.dataset.filter)))
    observer.observe(list,{childList:true})
  })
  await click('[data-agent-detect-retry]:enabled')
  await waitFor('[data-agent-detect-retry]:disabled')
  assert.equal(await app.eval(()=>document.querySelector('[data-agent-detect-retry]').textContent),'Verificando…')
  for(const id of ['codex','opencode']){
    await delay(650)
    assert.deepEqual(await order(),initial)
    assert.equal(await app.eval(()=>!!document.querySelector('.session-picker .agent-version')),true)
    await unlink(hold(id))
  }
  await waitFor('[data-agent-detect-retry]:enabled')
  const final=['codex','antigravity','opencode','claude','copilot']
  assert.deepEqual(await order(),final)
  assert.deepEqual(await app.eval(()=>window.orderChanges),[final])
  await app.resize([320,800])
  await click('.picker-narrow-agents:enabled')
  await waitFor('[role=option][data-filter=codex]')
  assert.deepEqual(await app.eval(()=>Array.from(document.querySelectorAll('[role=option][data-filter]'),b=>b.dataset.filter)),final)
})

test('Sessões preserva a seleção ao fundo até o guia fechar e o catálogo sinaliza esperas longas',async t=>{
  const app=await desktop(t,'picker',{freshProfile:true,startHome:true,catalogPending:'codex'})
  const {click,waitFor}=controls(app)
  await waitFor('.first-use-guide [data-model=opus]')
  await click('[data-guide-skip]')
  await waitFor('.home')
  await click('.rail-settings')
  await waitFor('.session-models [data-model=opus]')
  await click('[data-open-first-use]')
  await waitFor('.first-use-guide [data-model=opus]')
  await app.eval(()=>{
    const picker=document.querySelector('.first-use-guide .session-picker')
    const background=document.querySelector('.session-models')
    window.pickerChanges=[]
    const height=picker.offsetHeight
    new ResizeObserver(()=>{
      if(picker.isConnected&&height!==picker.offsetHeight)window.pickerChanges.push('resize')
    }).observe(picker)
    new MutationObserver(()=>{
      if(!background.querySelector('[data-filter=claude][aria-pressed=true]:enabled'))window.pickerChanges.push('selection')
    }).observe(background,{attributes:true,subtree:true})
  })
  await click('.first-use-guide [data-filter=codex]:enabled')
  await waitFor('.first-use-guide .picker-model-list .loading-status')
  await writeFile(join(app.dir,'liberar-catalogo-codex'),'')
  await click('.first-use-guide [data-model=gpt] .picker-model-select[aria-disabled=false]')
  await waitFor('.first-use-guide [data-model=gpt][data-selected=true]')
  assert.deepEqual(await app.eval(()=>window.pickerChanges),[])
  await click('[data-guide-skip]')
  await waitFor('body:not(:has(.first-use-guide)) .session-models [data-model=gpt][data-selected=true]')
})

test('O esforço sinaliza uma consulta demorada e mantém a opção padrão',async t=>{
  const app=await desktop(t,'picker',{freshProfile:true,startHome:true})
  const {click,waitFor}=controls(app)
  await writeFile(join(app.dir,'segurar-effort-plain'),'')
  try{
    await click('.first-use-guide [data-filter=opencode]:enabled')
    await click('.first-use-guide [data-model=plain] .picker-model-select[aria-disabled=false]')
    await waitFor('.picker-effort:has([data-effort=default]) .loading-status')
  }finally{
    await writeFile(join(app.dir,'liberar-effort-plain'),'')
  }
  await waitFor('.picker-effort:not(:has(.loading-status))')
})

test('A consulta de esforço antes de trocar o modelo indica espera e descarta níveis incompatíveis',async t=>{
  const app=await desktop(t,'picker',{freshProfile:true,startHome:true})
  const {click,waitFor}=controls(app)
  const hold=join(app.dir,'segurar-effort-plain')
  await writeFile(hold,'')
  try{
    await click('[data-filter=opencode]:enabled')
    await click('[data-model=enhanced] .picker-model-select[aria-disabled=false]')
    await click('[data-effort=high][aria-disabled=false]')
    await waitFor('[data-effort=high][aria-checked=true][aria-disabled=false]')
    await click('[data-model=plain] .picker-model-select')
    await waitFor('.picker-effort .loading-status[role=status]')
    await waitFor('[data-model=enhanced][data-selected=true] button[aria-disabled=true]')
    assert.equal(await app.eval(()=>document.querySelector('[data-effort=high]').checkVisibility()),false)
  }finally{
    await unlink(hold)
  }
  await waitFor('[data-model=plain][data-selected=true]')
  await waitFor('.picker-effort:not(:has(.loading-status)) [data-effort=default][aria-checked=true][aria-disabled=false]')
})

test('Uma prévia de Sessões não substitui o modelo salvo no guia após detectar o agente',async t=>{
  const app=await desktop(t,'picker',{freshProfile:true,startHome:true,locale:'en'})
  const {click,waitFor}=controls(app)
  await waitFor('[data-model=opus]')
  await click('[data-guide-skip]')
  await waitFor('.home')
  await click('.rail-settings')
  await waitFor('.session-models [data-model=opus]')
  const missing=join(app.dir,'agent-status-codex')
  await writeFile(missing,'missing')
  await click('[data-agent-detect-retry]:enabled')
  await click('[data-filter=codex][data-missing]:enabled')
  await click('[data-open-first-use]')
  await waitFor('.first-use-guide [data-model=opus]')
  await unlink(missing)
  await click('[data-guide-detect]:enabled')
  await waitFor('.first-use-guide [data-filter=codex][data-installed=true]:enabled')
  await click('.first-use-guide [data-model=opus] .picker-model-select[aria-disabled=false]')
  await waitFor('.first-use-guide [data-model=opus][data-selected=true]')
  await waitFor('.session-models [data-filter=codex][data-missing][aria-pressed=true]')
  await click('[data-guide-skip]')
  await waitFor('body:not(:has(.first-use-guide)) .session-models [data-model=opus][data-selected=true]')
  await click('[data-open-first-use]')
  await waitFor('.first-use-guide [data-filter=claude][aria-pressed=true]:enabled')
  await waitFor('.first-use-guide [data-model=opus][data-selected=true]')
})
