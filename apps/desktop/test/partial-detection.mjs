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
