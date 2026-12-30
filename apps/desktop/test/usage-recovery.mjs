import {bounds} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {mkdir,unlink,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const trigger='.subscription-footer > button[aria-haspopup=dialog]'
const panel='#subscription-usage'
const row=(id,status)=>panel+' section:is([data-provider='+id+'],[data-agent-client='+id+'])[data-status='+status+']'
const stale=row('claude','stale'),unavailable=row('claude','unavailable'),available=row('claude','available')
const zero=row('copilot','available'),login=row('codex','login')
const refresh=panel+' .dialog-actions > button'
const retry=' .usage-recovery button'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Subscription recovery · ${locale}`,async t=>{
  const app=await desktop(t,'usage-inventory',{locale,visible:true})
  const messages={}
  if(output)await mkdir(join(output,locale),{recursive:true})
  async function wait(predicate,...args){
    for(let i=0;i<160;i++){
      if(await app.eval(predicate,...args))return
      await delay(70)
    }
    assert.fail(predicate+' '+args.join(' ')+'\n'+await app.eval(()=>document.body.innerText.slice(-640)))
  }
  const visible=selector=>wait(s=>!!document.querySelector(s),selector)
  const gone=selector=>wait(s=>!document.querySelector(s),selector)
  const focused=selector=>wait(s=>document.activeElement.matches(s),selector)
  async function enter(selector){
    await visible(selector)
    await app.eval(s=>document.querySelector(s).focus(),selector)
    await app.key('Enter')
  }
  async function snap(code,selector){
    await visible(selector)
    await app.eval(s=>document.querySelector(s).scrollIntoView({block:'center'}),selector)
    await delay(230)
    const result=await app.eval(s=>{
      const el=document.querySelector(s),container=el.closest('dialog')??el.closest('#subscription-usage')??el
      const box=container.getBoundingClientRect(),row=el.getBoundingClientRect()
      return {text:el.innerText,count:document.querySelectorAll(s).length,
        fits:box.left>=-1&&box.top>=-1&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1&&
          container.scrollWidth<=container.clientWidth+1&&row.top>=box.top-1&&row.bottom<=box.bottom+1}
    },selector)
    assert.equal(result.count,1,code)
    assert.ok(result.fits,code)
    assert.doesNotMatch(result.text,/SECRET|private-folder|Conexão de uso interrompida|fixture@example/)
    messages[code]=result.text
    if(output){
      await app.capture(join(output,locale,code+'.png'))
      await writeFile(join(output,locale,'messages.json'),JSON.stringify(messages,null,2))
    }
    return result.text
  }
  const path=key=>join(app.dir,key)
  for(const id of ['claude','copilot','opencode'])await writeFile(path('agent-present-'+id),'')
  await writeFile(path('agent-status-codex'),'login')
  await app.reload()
  await app.resize([1100,720])
  await enter(trigger)
  await visible(available)
  await visible(login)
  await visible(row('opencode','none'))
  assert.match(await snap('before',zero),/\b0\s/)
  await snap('login',login)
  await enter(login+' button')
  await visible('dialog.agent-setup [data-agent-provider=codex][data-agent-status=login]')
  await app.key('Escape')
  await gone('dialog.agent-setup')
  await focused(trigger)
  await enter(trigger)
  await visible(available)
  await app.eval(()=>{
    const api=window.mirai
    window.usageCalls=[]
    window.mirai={...api,command:async request=>{
      if(request.action==='usage.read'){
        window.usageCalls.push(request.payload.provider)
        if(window.holdUsage)await new Promise(resolve=>{window.releaseUsage=resolve})
      }
      return api.command(request)
    }}
  })
  const height=(await bounds(app,available)).height
  await writeFile(path('usage-state'),'failed')
  await enter(refresh)
  await visible(stale)
  assert.equal((await bounds(app,stale)).height,height)
  assert.match(await snap('stale',stale),/87%/)
  await visible(zero)
  await app.eval(()=>{window.usageCalls=[]})
  const failure=path('usage-error-claude')
  await writeFile(failure,'')
  await enter(stale+retry)
  await visible(unavailable)
  assert.doesNotMatch(await snap('unavailable',unavailable),/87%/)
  assert.equal((await bounds(app,unavailable)).height,height)
  assert.deepEqual(await app.eval(()=>window.usageCalls),['claude'])
  const previewButton=unavailable+retry+':nth-of-type(2)'
  const previous=await app.clipboardText()
  await enter(previewButton)
  const preview=await snap('details','.tab-diagnostics')
  assert.equal(JSON.parse(preview).operation,'usage.read')
  assert.doesNotMatch(preview,/fixture|@|87%|92%/)
  await app.key('Escape')
  await gone('.tab-diagnostics')
  assert.equal(await app.clipboardText(),previous)
  await enter(previewButton)
  await enter('dialog:modal .primary')
  await visible('dialog:modal [role=status]')
  assert.equal(await app.clipboardText(),preview)
  await app.key('Escape')
  await gone('.tab-diagnostics')
  if(!await app.eval(s=>!!document.querySelector(s),panel))await enter(trigger)
  await app.resize([500,480])
  await delay(320)
  if(!await app.eval(s=>!!document.querySelector(s),panel))await enter(trigger)
  await snap('compact',unavailable)
  await app.eval(()=>{window.holdUsage=true})
  await enter(unavailable+retry)
  await wait(()=>!!window.releaseUsage)
  await app.eval(s=>document.querySelector(s)?.click(),refresh)
  await delay(150)
  assert.deepEqual(await app.eval(()=>window.usageCalls),['claude','claude'])
  await app.eval(()=>{window.holdUsage=false;window.releaseUsage()})
  await visible(unavailable)
  await wait(()=>document.querySelector('.subscription-footer')?.getAttribute('aria-busy')==='false')
  await unlink(failure)
  await writeFile(path('usage-state'),'new')
  await app.resize([1100,720])
  await delay(320)
  if(!await app.eval(s=>!!document.querySelector(s),panel))await enter(trigger)
  await enter(unavailable+retry)
  await visible(available)
  assert.match(await snap('recovered',available),/92%/)
  assert.deepEqual(await app.eval(()=>window.usageCalls),['claude','claude','claude'])
  await visible(zero)
  await app.key('Escape')
  await focused(trigger)
  await app.restart()
  await app.resize([1100,720])
  await enter(trigger)
  assert.match(await snap('reopened',available),/92%/)
  await visible(zero)
  await gone(unavailable)
  const detector=path('agent-detection-failure')
  await writeFile(detector,'')
  await app.reload()
  await visible('dialog.agent-setup')
  await app.key('Escape')
  await gone('dialog.agent-setup')
  await enter(trigger)
  await snap('detection','.usage-detection')
  await unlink(detector)
  await enter('.usage-detection button')
  await gone('.usage-detection')
  await visible(available)
})
