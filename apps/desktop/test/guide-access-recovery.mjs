import assert from 'node:assert/strict'
import {mkdir,unlink,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {readConfig} from '@mirai/contracts/jsonc'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const next='[data-guide-next]:enabled'
const step='[data-guide-step="2"]'
const group='.first-use-permissions'
const notice='.guide-access-failure'
const refused=notice+'[data-outcome=unchanged]'
const unknown=notice+'[data-outcome=unknown]'
const ask='ask-for-approval',full='full-access'
const radio=mode=>'input[name=first-use-access][value="'+mode+'"]'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Access preferences in the first-use guide · ${locale}`,async t=>{
  const app=await desktop(t,'picker',{locale,freshProfile:true,startHome:true,visible:true})
  const messages={}
  if(output)await mkdir(join(output,locale),{recursive:true})
  async function wait(predicate,...args){
    for(let i=0;i<150;i++){
      if(await app.eval(predicate,...args))return
      await delay(75)
    }
    assert.fail(predicate+' '+args.join(' ')+'\n'+await app.eval(()=>document.body.innerText.slice(-740)))
  }
  const visible=s=>wait(s=>!!document.querySelector(s),s)
  const gone=s=>wait(s=>!document.querySelector(s),s)
  async function activate(selector,key='Enter'){
    await visible(selector)
    await app.eval(s=>document.querySelector(s).focus(),selector)
    if(key==='Enter')await app.key(key)
    else await app.chord(key)
  }
  const choose=mode=>activate(radio(mode)+':enabled','Space')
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
    assert.doesNotMatch(result.text,/SECRET|private-folder|write failed/)
    messages[code]=result.text
    if(output){
      await app.capture(join(output,locale,code+'.png'))
      await writeFile(join(output,locale,'messages.json'),JSON.stringify(messages,null,2))
    }
    return result.text
  }
  async function confirmed(mode){
    await visible(radio(mode)+':checked')
    const text=await app.eval(async()=>(await window.mirai.openPreferences('{}','[]',false)).settings)
    assert.equal(readConfig(text)['mirai.sessions.accessMode'],mode)
  }
  await app.resize([1100,720])
  await activate(next)
  await visible(step)
  await choose(ask)
  await confirmed(ask)
  await snap('before',group)
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'normal',writes:0,reads:0}
    window.probeAccess=state
    window.mirai={...api,
      savePreferenceFile:async(...args)=>{
        state.writes++
        if(state.mode==='offline')throw Error('SECRET /private-folder/')
        const saved=await api.savePreferenceFile(...args)
        if(state.mode==='lost')throw Error('SECRET /private-folder/')
        return saved
      },
      openPreferences:async(...args)=>{
        state.reads++
        if(state.mode!=='normal')throw Error('SECRET /private-folder/')
        return api.openPreferences(...args)
      }}
  })
  const mode=value=>app.eval(value=>{window.probeAccess.mode=value},value)
  const writes=()=>app.eval(()=>window.probeAccess.writes)
  const marker=join(app.dir,'fail-preference-save')
  await writeFile(marker,'')
  await choose(full)
  await visible(refused)
  await wait(()=>document.activeElement?.closest('.guide-access-failure,.first-use-permissions')!==null)
  await snap('refused',refused)
  await confirmed(ask)
  await visible('[data-guide-next]:disabled')
  const details=notice+' button:nth-of-type(2)'
  const previous=await app.clipboardText()
  await activate(details)
  const preview=await snap('details','.tab-diagnostics')
  assert.equal(JSON.parse(preview).operation,'preferences:save')
  await app.key('Escape')
  await gone('.tab-diagnostics')
  assert.equal(await app.clipboardText(),previous)
  await activate(details)
  await activate('dialog:has(> .dialog-body > .tab-diagnostics) .primary')
  await visible('dialog:has(> .dialog-body > .tab-diagnostics) [role=status]')
  assert.equal(await app.clipboardText(),preview)
  await app.key('Escape')
  await gone('.tab-diagnostics')
  await app.resize([500,480])
  await snap('compact',refused)
  await app.resize([1100,720])
  await activate(refused+' button:nth-of-type(3)')
  await gone(notice)
  await confirmed(ask)
  assert.equal(await writes(),1)
  await snap('kept',group)

  // Both write and read failed. Verifying must never grant extra access.
  await mode('offline')
  await choose(full)
  await visible(unknown)
  const reads=await app.eval(()=>window.probeAccess.reads)
  await activate(unknown+' button')
  await wait(count=>window.probeAccess.reads>count,reads)
  await visible(unknown)
  assert.equal(await writes(),2)
  await mode('normal')
  await activate(unknown+' button')
  await visible(refused)
  await confirmed(ask)
  assert.equal(await writes(),2)
  await unlink(marker)
  await activate(refused+' button')
  await gone(notice)
  await confirmed(full)
  assert.equal(await writes(),3)
  await snap('recovered',group)

  // The profile was saved, but the renderer received neither reply nor verification.
  await mode('lost')
  await choose(ask)
  await snap('uncertain',unknown)
  assert.equal(await app.eval(()=>document.querySelector('.first-use-permissions input:checked')===null),true)
  await visible('[data-guide-next]:disabled')
  await mode('normal')
  await activate(unknown+' button')
  await gone(notice)
  await confirmed(ask)
  assert.equal(await writes(),4)
  await snap('verified',group)
  await app.restart()
  await app.resize([1100,720])
  await activate(next)
  await confirmed(ask)
  await snap('reopened',group)

  await writeFile(join(app.dir,'agent-status-claude'),'failed')
  await app.eval(request=>window.mirai.command(request),command('providers.detect',{environmentId:app.scope.environmentId}))
  await snap('agent','.guide-agent-unavailable')
  await visible('[data-guide-next]:disabled')
  await activate('.guide-agent-unavailable button')
  await visible('[data-guide-step="1"]')
  await activate('.picker-wide-agents [data-filter=codex]:enabled')
  await visible('[data-filter=codex][aria-pressed=true]')
  await activate(next)
  await confirmed(ask)
})
