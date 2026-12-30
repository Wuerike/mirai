import assert from 'node:assert/strict'
import {writeFile,mkdir,unlink,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {readConfig} from '@mirai/contracts/jsonc'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const key='mirai.sessions.archiveDays'
const input='[id="'+key+'"]'
const row='[data-setting-key="'+key+'"]'
const issue=kind=>'.archive-days-issue[data-kind='+kind+']'
const invalid=issue('invalid')
const changed=issue('changed')
const save=issue('save')+' .settings-issue[data-place=field]'
const reset='.settings-issue[data-place=reset]'
const repair=issue('repair')
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Archive period recovery · ${locale}`,async t=>{
  const app=await desktop(t,'picker',{locale,visible:true})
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
  const path=join(app.dir,'electron','settings.json')
  const marker=join(app.dir,'fail-preference-save')
  const disk=async()=>readConfig(await readFile(path,'utf8'))
  async function section(name){
    const nav='[data-settings-page="'+name+'"]'
    await enter(nav)
    await visible(nav+'[aria-current=page]')
  }
  const retry=s=>enter(s+' button:enabled')
  const value=v=>wait((id,v)=>document.getElementById(id)?.value===v,key,String(v))
  const focus=()=>wait(id=>document.activeElement===document.getElementById(id),key)
  async function open(){
    await enter('.rail-settings')
    await section('archive')
    await visible(input)
  }
  async function restart(){
    await app.restart()
    await app.resize([1100,720])
    await delay(320)
    await open()
  }
  async function edit(v){
    await app.eval(id=>{
      const el=document.getElementById(id)
      el.focus()
      el.select()
    },key)
    if(v==='')await app.chord('Backspace')
    else await app.type(String(v))
  }
  async function checkInvalid(){
    await visible(input+'[aria-invalid=true]')
    await visible(invalid)
    assert.ok(await app.eval(id=>document.getElementById(id).ariaDescribedByElements
      .some(el=>el.querySelector('[role=alert]')!==null),key))
    assert.equal((await disk())[key],21)
  }
  await open()
  await value(15)
  await app.eval(()=>{
    const api=window.mirai
    const state={lost:false,writes:0}
    window.daysProbe=state
    window.mirai={...api,savePreferenceFile:async(...args)=>{
      state.writes++
      const result=await api.savePreferenceFile(...args)
      if(state.lost)throw Error('SECRET /private-folder/')
      return result
    },openPreferences:async(...args)=>{
      if(state.lost)throw Error('SECRET /private-folder/')
      return api.openPreferences(...args)
    }}
  })
  const lost=v=>app.eval(v=>{window.daysProbe.lost=v},v)
  const writes=()=>app.eval(()=>window.daysProbe.writes)
  await edit(2)
  await app.type('1')
  await value(21)
  assert.equal(await writes(),0)
  await app.key('Enter')
  await visible('.page-header [data-save-state=saved]')
  assert.equal((await disk())[key],21)
  await snap('before',row)

  await edit(0)
  await checkInvalid()
  await section('appearance')
  await section('archive')
  await value(0)
  await checkInvalid()
  await snap('invalid',invalid)
  await retry(invalid)
  await focus()
  await value(21)
  for(const bad of [-1,1.5,'']){
    await edit(bad)
    await checkInvalid()
    await app.key('Escape')
    await value(21)
    await gone(invalid)
  }
  await app.resize([500,620])
  await wait(()=>innerWidth===500&&innerHeight===620)
  await delay(320)
  await edit(100000000)
  await checkInvalid()
  await snap('limit',invalid)
  await retry(invalid)
  await value(21)
  await app.resize([1100,720])
  await delay(320)
  assert.equal(await writes(),1)

  await edit(25)
  await writeFile(path,JSON.stringify({...await disk(),[key]:30}))
  await snap('changed',changed)
  await value(25)
  await focus()
  await retry(changed)
  await value(30)
  assert.equal(await writes(),1)
  await writeFile(marker,'')
  await edit(45)
  await app.chord('Tab')
  await snap('save',save+'[data-outcome=unchanged]')
  await value(45)
  await diagnostics(save,'preferences:save')
  assert.equal((await disk())[key],30)
  await unlink(marker)
  await retry(save)
  await visible('.page-header [data-save-state=saved]')
  await gone(save)
  assert.equal((await disk())[key],45)

  const count=await writes()
  await lost(true)
  await edit(60)
  await app.key('Enter')
  await snap('unknown',save+'[data-outcome=unknown]')
  assert.equal((await disk())[key],60)
  await lost(false)
  await retry(save)
  await gone(save)
  await visible('.page-header [data-save-state=saved]')
  await value(60)
  assert.equal(await writes(),count+1)
  await writeFile(marker,'')
  await enter('[data-restore="'+key+'"]:enabled')
  await snap('reset',reset)
  await value(60)
  assert.equal((await disk())[key],60)
  await unlink(marker)
  await retry(reset)
  await gone(reset)
  await value(15)
  assert.equal((await disk())[key],undefined)
  await restart()
  await value(15)
  await gone('.settings-issue,.archive-days-issue')
  await snap('reopened',row)
  await writeFile(path,JSON.stringify({...await disk(),[key]:100000000}))
  await restart()
  await value(15)
  await snap('repair',repair)
  assert.equal((await disk())[key],100000000)
  await enter(repair+' [data-repair-preference]')
  await gone(repair)
  assert.equal((await disk())[key],15)
  await restart()
  await value(15)
  await gone('.settings-issue,.archive-days-issue')
})
