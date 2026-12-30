import assert from 'node:assert/strict'
import {mkdir,unlink,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const guide='.first-use-guide'
const detect='[data-guide-detect]:enabled'
const detection='.guide-detection[data-operation="providers.detect"]'
const finish='.window-issues [data-operation="preferences:finishFirstUse"]'
const next='[data-guide-next]:enabled'
const filter=id=>'.picker-wide-agents [data-filter='+id+']:enabled'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Initial agent and language · ${locale}`,async t=>{
  const messages={}
  if(output)await mkdir(join(output,locale),{recursive:true})
  async function start(t,environmentUnavailable=false){
    const app=await desktop(t,'picker',{locale,freshProfile:true,startHome:true,visible:true,environmentUnavailable})
    await app.resize([1100,720])
    async function wait(predicate,...args){
      for(let i=0;i<180;i++){
        if(await app.eval(predicate,...args))return
        await delay(70)
      }
      assert.fail(predicate+' '+args.join(' ')+'\n'+await app.eval(()=>document.body.innerText.slice(-780)))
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
      await app.eval(s=>document.querySelector(s).scrollIntoView({block:'nearest'}),selector)
      await delay(240)
      const result=await app.eval(s=>{
        const el=document.querySelector(s),box=el.getBoundingClientRect()
        return {text:el.innerText,count:document.querySelectorAll(s).length,
          fits:box.top>=-1&&box.left>=-1&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1}
      },selector)
      assert.equal(result.count,1,code)
      assert.ok(result.fits,code)
      assert.doesNotMatch(result.text,/SECRET|private-folder|Falha de detecção no ensaio|write failed/)
      messages[code]=result.text
      if(output){
        await app.capture(join(output,locale,code+'.png'))
        await writeFile(join(output,locale,'messages.json'),JSON.stringify(messages,null,2))
      }
      return result.text
    }
    const path=key=>join(app.dir,key)
    async function leave(completed){
      // Simulate both refusal and loss of the acknowledgement after a successful write.
      await app.eval(completed=>{
        const api=window.mirai
        window.guideFault={writes:0,blocked:true}
        window.mirai={...api,
          firstUse:async(...args)=>{
            if(completed&&window.guideFault.blocked)throw Error('SECRET /private-folder/')
            return api.firstUse(...args)
          },
          finishFirstUse:async status=>{
            window.guideFault.writes++
            if(completed||!window.guideFault.blocked)await api.finishFirstUse(status)
            if(window.guideFault.blocked)throw Error('SECRET /private-folder/')
          }}
      },completed)
      await enter(completed?next:'[data-guide-skip]:enabled')
      await gone(guide)
      await snap(completed?'finish':'skip',finish)
      assert.equal(await app.eval(()=>window.guideFault.writes),1)
      await app.eval(()=>{window.guideFault.blocked=false})
      await enter(finish+' button:enabled')
      await gone(finish)
      assert.equal(await app.eval(()=>window.guideFault.writes),completed?1:2)
      const expected=completed?'completed':'skipped'
      const saved=()=>app.eval(async()=>(await window.mirai.firstUse()).status)
      assert.equal(await saved(),expected)
      await app.restart()
      await app.resize([1100,720])
      await visible('.home')
      await gone(guide)
      assert.equal(await saved(),expected)
      if(completed)await snap('reopened','.home')
    }
    return {app,path,wait,visible,gone,enter,snap,leave}
  }

  await t.test('Discovery, detection, model list and restarting after skip',async t=>{
    const {app,path,wait,visible,gone,enter,snap,leave}=await start(t,true)
    const offline='.startup-guide-offline'
    await snap('offline',offline)
    await writeFile(path('agent-detection-failure'),'')
    await unlink(path('environment-unavailable'))
    await enter(offline+' button')
    await snap('detection',detection)
    await enter(detection+' button')
    const preview=await snap('details','.tab-diagnostics')
    assert.equal(JSON.parse(preview).operation,'providers.detect')
    const previous=await app.clipboardText()
    await app.key('Escape')
    await gone('.tab-diagnostics')
    assert.equal(await app.clipboardText(),previous)
    await enter(detection+' button')
    await enter('dialog:has(> .dialog-body > .tab-diagnostics) .primary')
    await visible('dialog:has(> .dialog-body > .tab-diagnostics) [role=status]')
    assert.equal(await app.clipboardText(),preview)
    await app.key('Escape')
    await gone('.tab-diagnostics')
    await app.resize([500,480])
    await snap('compact',detection)
    await app.resize([1100,720])
    await app.eval(()=>{
      const api=window.mirai
      window.failure='models'
      window.mirai={...api,command:async request=>{
        if(window.failure==='models'&&request.action==='providers.models'&&request.payload.catalogPolicy!=='snapshot')
          throw Object.assign(Error('SECRET /private-folder/'),{code:'connectionClosed'})
        return api.command(request)
      }}
    })
    await unlink(path('agent-detection-failure'))
    await enter(detect)
    const models='.recovery-list .guide-model-error'
    await snap('models',models)
    await app.eval(()=>{window.failure=null})
    await enter(models+' button')
    await gone(models)
    await visible(next)
    await snap('models-ok','[data-model=opus]')
    await writeFile(path('agent-detection-failure'),'')
    const status='.guide-detection[data-operation="providers.status"]'
    await snap('status',status)
    await unlink(path('agent-detection-failure'))
    await enter(detect)
    await gone(status)
    await visible(next)
    for(const [id,state] of [['copilot','failed'],['opencode','missing'],['antigravity','incompatible'],['claude','login']])
      await writeFile(path('agent-status-'+id),state)
    await enter(detect)
    await visible('.guide-detection[data-partial=true]')
    for(const [id,state] of [['copilot','failed'],['opencode','missing'],['antigravity','incompatible'],['claude','login']]){
      await enter(filter(id))
      const selected='[data-agent-provider='+id+'][data-agent-status='+state+']'
      await snap(state==='failed'?'partial':state,selected)
      await visible('[data-guide-next]:disabled')
    }
    await enter(filter('codex'))
    await visible(next)
    await snap('ready','[data-model=gpt]')
    assert.ok(await app.eval(()=>!!document.querySelector('[data-filter=codex][aria-pressed=true]')))
    await leave(false)
    await wait(()=>!document.querySelector('.first-use-guide'))
  })

  await t.test('Saving the language and checking a lost completion reply',async t=>{
    const {app,path,wait,visible,gone,enter,snap,leave}=await start(t)
    await visible(next)
    const current=locale==='pt-BR'?'pt-BR':'en'
    const other=current==='en'?'pt-BR':'en'
    async function language(value){
      await visible('[data-guide-language]:enabled')
      await app.eval(value=>{
        const el=document.querySelector('[data-guide-language]')
        el.value=value
        el.dispatchEvent(new Event('change',{bubbles:true}))
      },value)
    }
    const marker=path('fail-preference-save')
    await writeFile(marker,'')
    await language(other)
    await snap('language','.guide-save-failure')
    await visible('[data-guide-next]:disabled')
    await unlink(marker)
    await enter('.guide-save-failure button')
    await wait(value=>document.documentElement.lang===value,other)
    await gone('.guide-save-failure')
    await language(current)
    await wait(value=>document.documentElement.lang===value,current)
    await enter(next)
    await visible('[data-guide-step="2"]')
    await enter(next)
    await visible('[data-guide-step="3"]')
    await leave(true)
    assert.equal(await app.eval(()=>document.documentElement.lang),current)
  })
})
