import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, writeFile } from 'node:fs/promises'
import { command } from '../../../packages/contracts/src/protocol.ts'
import { join } from 'node:path'
import { before, test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { buildFixtures, desktop } from '../review/harness.mjs'

before(buildFixtures)

async function waitFor(app,selector){
  for(let i=0;i<100;i++){
    if(await app.eval(s=>!!document.querySelector(s),selector))return
    await delay(100)
  }
  assert.fail(selector)
}

for (const [locale,finish,saved] of [
  ['pt-BR','Concluir sem projeto','Preferências salvas'],
  ['en','Finish without a project','Preferences saved'],
]) test(`Configuração sem projeto em ${locale}`,async t=>{
  const app=await desktop(t,'scripted',{freshProfile:true,startHome:true,locale:locale==='en'?'pt-BR':'en'})
  const next=()=>app.evaluate('document.querySelector("[data-guide-next]").click()')
  await waitFor(app,'[data-guide-language]:enabled')
  await app.eval(value=>{
    const select=document.querySelector('[data-guide-language]')
    select.value=value
    select.dispatchEvent(new Event('change',{bubbles:true}))
  },locale)
  const size=()=>app.eval(()=>{
    const dialog=document.querySelector('.first-use-guide')
    return [dialog.offsetWidth,dialog.offsetHeight]
  })
  const initial=await size()
  for(let step=1;step<=3;step++){
    await waitFor(app,`dialog:has([data-guide-step="${step}"]) [data-guide-next]:enabled`)
    assert.deepEqual(await size(),initial)
    await next()
  }
  await waitFor(app,'[data-guide-step="4"] [data-folder-trigger]')
  assert.deepEqual(await size(),initial)
  await waitFor(app,'[data-guide-next]:enabled')
  assert.equal(await app.evaluate('document.querySelector("[data-guide-next]").innerText'),finish)
  assert.equal(await app.evaluate('document.querySelector(".first-use-footer [role=status]").innerText.trim()'),saved)
  await app.folders([join(app.dir,'missing-project')])
  await app.evaluate('document.querySelector("[data-folder-trigger]").click()')
  await waitFor(app,'.clone-entry [role=alert]')
  await waitFor(app,'[data-guide-next]:disabled')
  await app.evaluate('document.querySelector(".clone-entry button").click()')
  await waitFor(app,'[data-guide-next]:enabled')
  await next()
  await waitFor(app,'body:not(:has(.first-use-guide)) .home')
  assert.equal(await app.evaluate('window.mirai.firstUse().then(state=>state.status)'),'completed')
  await app.restart()
  await waitFor(app,'body:not(:has(.first-use-guide)) .home')
  assert.equal(await app.evaluate('document.documentElement.lang'),locale)
  assert.equal(await app.evaluate('!!document.querySelector(".first-use-guide")'),false)
})

test('A lista de projetos rola sem deslocar o guia ou as ações',async t=>{
  const app=await desktop(t,'scripted',{freshProfile:true,startHome:true})
  await waitFor(app,'[data-guide-next]:enabled')
  const repo=join(app.dir,'repo')
  execFileSync('git',['init','-b','main',repo])
  execFileSync('git',['-C',repo,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','--allow-empty','-m','init'])
  for(let i=0;i<18;i++){
    const path=join(app.dir,`project-${i}`)
    await cp(repo,path,{recursive:true})
    await app.eval(request=>window.mirai.command(request),command('project.save',{environmentId:'test'},{path,reference:'main'}))
  }
  for(let step=1;step<=3;step++){
    await waitFor(app,`dialog:has([data-guide-step="${step}"]) [data-guide-next]:enabled`)
    await app.evaluate('document.querySelector("[data-guide-next]").click()')
  }
  await waitFor(app,'.first-use-projects li:nth-child(18)')
  await app.evaluate('document.querySelector(".first-use-steps li:nth-child(3) button").click()')
  await waitFor(app,'[data-guide-step="3"]')
  await app.evaluate(`document.querySelector('[name="first-use-access"][value="ask-for-approval"]').click()`)
  await waitFor(app,'[data-guide-next]:enabled')
  await app.evaluate('document.querySelector("[data-guide-next]").click()')
  await waitFor(app,'.first-use-projects li:nth-child(18)')
  assert.equal(await app.evaluate('document.querySelector(".first-use-steps li:nth-child(3) small").textContent'),'Pedir aprovação')
  const result=await app.eval(()=>{
    const list=document.querySelector('.first-use-project-scroll')
    const dialog=document.querySelector('.first-use-guide')
    const footer=document.querySelector('.first-use-footer')
    const before=footer.getBoundingClientRect().top
    list.scrollTop=list.scrollHeight
    return {
      sidebar:document.querySelector('.first-use-sidebar').getBoundingClientRect().right<=list.getBoundingClientRect().left,
      scrolled:list.scrollTop>0,
      fixed:before===footer.getBoundingClientRect().top && dialog.scrollHeight===dialog.clientHeight,
      visible:footer.getBoundingClientRect().bottom<=dialog.getBoundingClientRect().bottom,
    }
  })
  assert.deepEqual(result,{sidebar:true,scrolled:true,fixed:true,visible:true})
})

test('O guia e os ajustes compartilham o catálogo de modelo e esforço sem favoritos',async t=>{
  const app=await desktop(t,'picker',{freshProfile:true,startHome:true})
  async function click(selector){
    await waitFor(app,selector)
    await app.eval(s=>document.querySelector(s).click(),selector)
  }
  await click('[data-guide-next]:enabled')
  await waitFor(app,'.default-model-catalog [data-model="opus"]')
  assert.equal(await app.evaluate('!!document.querySelector(".default-model-catalog [data-provider=codex]")'),false)
  await app.evaluate('document.querySelector(".default-model-search input").focus()')
  await app.type('opus')
  await waitFor(app,'.picker-model-list:not(:has(.picker-model-row ~ .picker-model-row)) [data-model=opus]')
  await app.chord('ArrowDown')
  assert.equal(await app.evaluate('document.activeElement.closest("[data-model]")?.dataset.model'),'opus')
  await app.evaluate('document.querySelector(".default-model-search input").select()')
  await app.chord('Backspace')
  await waitFor(app,'[data-model=sonnet]')
  assert.equal(await app.evaluate('document.querySelector(".default-model-search button, .default-model-catalog [data-picker-star]")'),null)
  await click('[data-model=opus] .picker-model-select')
  await click('[data-effort=max]:not([aria-disabled=true])')
  await waitFor(app,'[data-effort=max][aria-checked=true]')
  await click('[data-guide-next]:enabled')
  await waitFor(app,'[data-guide-step="3"]')
  assert.equal(await app.evaluate('document.querySelector(".first-use-steps li:nth-child(2) small").textContent'),'Opus 4.6')
  await click('[data-guide-skip]')
  await waitFor(app,'body:not(:has(.first-use-guide)) .home')
  await click('.rail-settings')
  await waitFor(app,'.session-models [data-model=opus][data-selected=true]')
  assert.equal(await app.evaluate('document.querySelector(".default-model-search button, .default-model-catalog [data-picker-star]")'),null)
  await waitFor(app,'[data-effort=max][aria-checked=true]')
  await click('[data-model=sonnet] .picker-model-select')
  await waitFor(app,'[data-model=sonnet][data-selected=true]')
  await waitFor(app,'[data-effort=default][aria-checked=true]')
  await click('[data-restore="mirai.sessions.defaultModel.claude"]:enabled')
  await waitFor(app,'[data-model=default][data-selected=true]')
})

test('A versão e as ações compactas mantêm a altura das linhas de agentes',async t=>{
  const app=await desktop(t,'picker',{freshProfile:true,startHome:true})
  await waitFor(app,'.agent-version')
  await writeFile(join(app.dir,'agent-status-antigravity'),'missing')
  await writeFile(join(app.dir,'agent-status-copilot'),'login')
  await app.evaluate('document.querySelector("[data-guide-detect]").click()')
  await waitFor(app,'[data-install-agent=antigravity]:enabled')
  await waitFor(app,'[data-agent-status=login] button:enabled')
  await waitFor(app,'.agent-version')
  const rows=await app.eval(()=>Array.from(document.querySelectorAll('.agent-selection-list li'),row=>({
    height:row.getBoundingClientRect().height,action:row.querySelector('.agent-setup-actions').innerText.trim(),
  })))
  assert.equal(new Set(rows.map(row=>row.height)).size,1)
  assert.ok(rows.some(row=>row.action==='1.0.0'))
  assert.ok(rows.some(row=>row.action==='Instalar'))
  assert.ok(rows.some(row=>row.action==='Entrar'))
  await app.evaluate('document.querySelector("[data-install-agent=antigravity]").click()')
  await waitFor(app,'dialog.agent-setup[open]')
  assert.match(await app.evaluate('document.querySelector("dialog.agent-setup h2").innerText'),/Google Antigravity/)
})
