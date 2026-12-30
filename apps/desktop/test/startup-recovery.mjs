import assert from 'node:assert/strict'
import {mkdir,readFile,unlink,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {PROTOCOL_VERSION} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

await buildFixtures()
const output=process.env.MIRAI_TAB_CAPTURES
for(const locale of ['pt-BR','en-US'])test(`Startup recovery · ${locale}`,async t=>{
  const messages={}
  if(output)await mkdir(join(output,locale),{recursive:true})
  async function start(t,freshProfile){
    const app=await desktop(t,'scripted',{locale,freshProfile,startHome:true,environmentUnavailable:true,visible:true})
    await app.resize([1100,720])
    async function wait(predicate,...args){
      for(let i=0;i<180;i++){
        if(await app.eval(predicate,...args))return
        await delay(75)
      }
      assert.fail(predicate+' '+args.join(' ')+'\n'+await app.eval(()=>document.body.innerText.slice(-600)))
    }
    const visible=selector=>wait(s=>!!document.querySelector(s),selector)
    const gone=selector=>wait(s=>!document.querySelector(s),selector)
    async function enter(selector){
      await visible(selector)
      await app.eval(s=>document.querySelector(s).focus(),selector)
      await app.key('Enter')
    }
    async function snap(code,selector){
      await visible(selector)
      await delay(300)
      const result=await app.eval(selector=>{
        const el=document.querySelector(selector),box=el.getBoundingClientRect()
        return {text:el.innerText,count:document.querySelectorAll(selector).length,
          fits:box.left>=0&&box.top>=0&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1}
      },selector)
      assert.equal(result.count,1,code)
      assert.ok(result.fits,code)
      assert.doesNotMatch(result.text,/SECRET|private-folder|defaults unavailable|Ambiente indisponível no ensaio/)
      messages[code]=result.text
      if(output){
        await app.capture(join(output,locale,code+'.png'))
        await writeFile(join(output,locale,'messages.json'),JSON.stringify(messages,null,2))
      }
    }
    const marker=name=>join(app.dir,name)
    async function reconnect(selector){
      await unlink(marker('environment-unavailable'))
      await enter(selector+' button:enabled')
      await gone(selector)
    }
    return {app,wait,visible,gone,enter,snap,marker,reconnect}
  }
  await t.test('Home, activity and startup preferences',async t=>{
    const {app,visible,gone,enter,snap,marker,reconnect}=await start(t,false)
    const offline='.startup-offline .empty-state'
    await snap('offline',offline)
    await enter(offline+' button:enabled')
    await app.resize([500,480])
    await snap('compact',offline)
    await app.resize([1100,720])
    await enter(offline+' button:nth-of-type(2)')
    await visible('.tab-diagnostics')
    const preview=await app.eval(()=>document.querySelector('.tab-diagnostics').textContent)
    assert.doesNotMatch(preview,/SECRET|private-folder|Ambiente indisponível no ensaio/)
    await enter('dialog .primary')
    await visible('dialog [role=status]')
    assert.equal(await app.clipboardText(),preview)
    await app.key('Escape')
    await gone('.tab-diagnostics')
    await reconnect(offline)
    await visible('.nav-activity-link')
    await app.eval(request=>window.mirai.command(request),{
      action:'workspace.rename',version:PROTOCOL_VERSION,target:app.scope,operationId:crypto.randomUUID(),
      payload:{title:locale==='pt-BR'?'Portal de clientes':'Customer portal'},
    })
    await snap('connected','.home')
    await enter('.nav-activity-link')
    await visible('.workspace-tab')
    await visible('.nav-activity[data-current=true]')
    await app.restart()
    await app.resize([1100,720])
    await visible('.workspace-tab')
    await snap('activity','.nav-activity[data-current=true] .nav-activity-title')
    const profile=join(app.dir,'electron')
    const read=name=>readFile(join(profile,name+'.json'),'utf8')
    const existing=await Promise.all(['first-use','settings','keybindings'].map(read))
    await writeFile(marker('fail-preference-open'),'')
    await app.reload()
    const opening='.window-issues [data-operation="preferences:open"]'
    await snap('profile',opening)
    await unlink(marker('fail-preference-open'))
    await enter(opening+' button:enabled')
    await gone(opening)
    await visible('.workspace-tab')
    assert.deepEqual(await Promise.all(['first-use','settings','keybindings'].map(read)),existing)
    await writeFile(marker('fail-first-use'),'')
    await writeFile(marker('fail-defaults'),'')
    await app.reload()
    const firstUse='.window-issues [data-operation="preferences:firstUse"]'
    const defaults='.window-issues [data-operation="preferences:defaults"]'
    await snap('firstUse',firstUse)
    await unlink(marker('fail-first-use'))
    await enter(firstUse+' button:enabled')
    await gone(firstUse)
    await snap('defaults',defaults)
    await unlink(marker('fail-defaults'))
    await enter(defaults+' button:enabled')
    await gone(defaults)
    assert.deepEqual(await Promise.all(['first-use','settings','keybindings'].map(read)),existing)
    assert.ok(Array.isArray(JSON.parse(await read('default-keybindings'))))
    assert.ok(JSON.parse(await read('default-settings'))['mirai.locale'])
    assert.ok(await app.eval(()=>!document.querySelector('.first-use-guide,.startup-offline')))
  })
  await t.test('First launch guide',async t=>{
    const {app,visible,gone,enter,snap,reconnect}=await start(t,true)
    const offline='.first-use-guide .startup-guide-offline'
    await snap('guideOffline',offline)
    await visible('[data-guide-next]:disabled')
    await reconnect(offline)
    await visible('[data-guide-next]:enabled')
    await snap('guideReady','.first-use-guide .first-use-heading')
    await enter('[data-guide-skip]')
    await gone('.first-use-guide')
    await visible('.home')
    await app.restart()
    await visible('.home')
    assert.equal(await app.eval(()=>window.mirai.firstUse().then(result=>result.status)),'skipped')
    assert.ok(await app.eval(()=>!document.querySelector('.first-use-guide')))
  })
})
