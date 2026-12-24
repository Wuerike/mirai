import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { desktop, waitFor } from '../harness.mjs'
import { chip, expectUsageAgents, message, meter, openUsage, row, usageClientState, usagePage, usageState, withStore } from './shared.mjs'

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
