import assert from 'node:assert/strict'
import {writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const check='[data-update-check]'
const state=value=>'.update-settings[data-state="'+value+'"]'
const issue=kind=>'.update-check-issue[data-kind='+kind+']'
const failure=cause=>issue('check')+'[data-cause="'+cause+'"]'
const trigger=selector=>selector+' button:first-of-type'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Update check recovery · ${locale}`,async t=>{
  const app=await desktop(t,'picker',{locale,visible:true,updates:true})
  await app.resize([1100,720])
  await delay(320)
  const messages={}
  if(output)await mkdir(join(output,locale),{recursive:true})
  async function wait(predicate,...args){
    for(let i=0;i<150;i++){
      if(await app.eval(predicate,...args))return
      await delay(75)
    }
    assert.fail(predicate+' '+args.join(' ')+'\n'+await app.eval(()=>document.body.innerText.slice(-850)))
  }
  const visible=s=>wait(s=>!!document.querySelector(s),s)
  const gone=s=>wait(s=>!document.querySelector(s),s)
  async function enter(selector){
    await visible(selector)
    await app.eval(s=>document.querySelector(s).focus(),selector)
    await app.key('Enter')
  }
  async function snap(code,selector){
    await visible(selector)
    await wait(async s=>{
      const el=document.querySelector(s)
      el.scrollIntoView({block:'center',behavior:'instant'})
      await new Promise(resolve=>setTimeout(resolve,320))
      const box=el.getBoundingClientRect()
      return box.top>=-1&&box.bottom<=innerHeight+1&&box.left>=-1&&box.right<=innerWidth+1&&el.scrollWidth<=el.clientWidth+1
    },selector)
    await delay(60)
    const result=await app.eval(s=>{
      const el=document.querySelector(s),box=el.getBoundingClientRect()
      return {text:el.innerText.replace(/[\uE000-\uF8FF]\n?/gu,''),count:document.querySelectorAll(s).length,
        fits:box.top>=-1&&box.left>=-1&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1}
    },selector)
    assert.equal(result.count,1,code)
    assert.ok(result.fits,code+' '+JSON.stringify(await app.eval(s=>document.querySelector(s).getBoundingClientRect().toJSON(),selector)))
    assert.doesNotMatch(await app.eval(()=>document.body.innerText),/SECRET|private-folder|Falha de detecção no ensaio/)
    messages[code]=result.text
    if(output){
      await app.capture(join(output,locale,code+'.png'))
      await writeFile(join(output,locale,'messages.json'),JSON.stringify(messages,null,2))
    }
    return result.text
  }
  async function diagnostics(selector,operation){
    const button=selector+' button:nth-of-type(2)'
    const before=await app.clipboardText()
    await enter(button)
    await visible('.tab-diagnostics')
    const text=await snap('details','.tab-diagnostics')
    assert.equal(JSON.parse(text).operation,operation)
    assert.doesNotMatch(text,/SECRET|private-folder|Falha de detecção no ensaio|mirai-desktop-test|portal-clientes|customer-portal/)
    await app.key('Escape')
    await gone('.tab-diagnostics')
    assert.equal(await app.clipboardText(),before)
    await enter(button)
    await enter(panel+' .primary')
    await visible(panel+' [role=status]')
    assert.equal(await app.clipboardText(),text)
    await app.key('Escape')
    await gone('.tab-diagnostics')
  }
  const open=async()=>{
    await enter('.rail-settings')
    await enter('[data-settings-page=updates]')
  }
  const retry=s=>enter(trigger(s)+':enabled')
  const checks=async()=>(await app.updates()).checks
  await visible('.rail-settings')
  await app.eval(()=>{
    const api=window.mirai,updates=api.updates
    const probe={mode:'snapshot',actions:[]}
    window.checkProbe=probe
    const fail=()=>{throw Error('SECRET /private-folder/release')}
    window.mirai={...api,updates:{...updates,
      snapshot:async()=>{
        if(probe.mode==='snapshot')fail()
        return updates.snapshot()
      },
      subscribe:(...args)=>{
        if(probe.mode==='subscribe')fail()
        return updates.subscribe(...args)
      },
      act:async(...args)=>{
        probe.actions.push(args[0])
        if(probe.mode==='reject')fail()
        const result=await updates.act(...args)
        if(probe.mode==='lost')fail()
        return result
      }}}
  })
  const mode=v=>app.eval(v=>{window.checkProbe.mode=v},v)
  await open()
  await snap('snapshot',issue('snapshot'))
  await mode('subscribe')
  await retry(issue('snapshot'))
  await snap('subscribe',issue('subscribe'))
  await mode('ok')
  await retry(issue('subscribe'))
  await gone('.update-check-issue')
  await snap('current',state('current'))
  const before=await checks()
  await mode('reject')
  await enter(check+':enabled')
  await snap('ipc',issue('check'))
  assert.equal(await checks(),before)
  await mode('ok')
  await app.updates({version:'0.3.0',response:'missing'})
  await retry(issue('check'))
  await snap('missing',state('unavailable'))
  assert.equal(await checks(),before+1)
  await gone('.update-notice')
  await app.updates({response:'error'})
  await enter(check+':enabled')
  await visible(failure('network'))
  await app.resize([500,620])
  await wait(()=>innerWidth===500&&innerHeight===620)
  await delay(320)
  await snap('network',failure('network'))
  await app.resize([1100,720])
  await delay(320)
  await diagnostics(failure('network'),'mirai:updates:check')
  await app.updates({response:'check-certificate'})
  await retry(failure('network'))
  await snap('certificate',failure('certificate'))
  await app.updates({response:'check-invalid'})
  await retry(failure('certificate'))
  await snap('invalid',failure('response'))
  await app.updates({response:'check-limited'})
  await retry(failure('response'))
  const limited=failure('rate-limit')
  await visible(limited)
  await visible(check+':disabled')
  await visible(trigger(limited)+':disabled')
  await snap('limited',limited)
  const paused=await checks()
  await app.eval(s=>document.querySelector(s).click(),check)
  assert.equal(await checks(),paused)
  await app.updates({response:'hold',version:'0.2.0',advance:4500})
  await visible(check+':enabled')
  await mode('lost')
  await retry(limited)
  await snap('checking',state('checking'))
  await visible(check+':disabled')
  assert.equal(await checks(),paused+1)
  await app.updates({response:'release'})
  await visible(state('current'))
  await gone('.update-check-issue')
  await snap('recovered',state('current'))
  assert.equal(await checks(),paused+1)
  assert.ok(await app.eval(()=>window.checkProbe.actions.every(action=>action==='check')))
  const metrics=await app.updates()
  assert.equal(metrics.downloads,0)
  assert.deepEqual(metrics.installs,[])
  assert.deepEqual(metrics.notes,[])
  await app.restart()
  await app.resize([1100,720])
  await delay(320)
  await open()
  await visible(state('current'))
  await visible(check+':enabled')
  await gone('.update-check-issue')
})
