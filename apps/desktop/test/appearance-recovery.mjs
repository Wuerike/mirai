import assert from 'node:assert/strict'
import {writeFile,mkdir,unlink,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {readConfig} from '@mirai/contracts/jsonc'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const language='mirai.locale'
const theme='workbench.colorTheme'
const accent='mirai.colors.accent'
const position='mirai.activities.openPosition'
const setting=id=>'.appearance-issue[data-field="'+id+'"] .settings-issue[data-operation="preferences:save"]'
const native=id=>'.window-issues [data-operation="mirai:'+id+'"]'
const reset='.settings-issue[data-place=reset]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Appearance and language recovery · ${locale}`,async t=>{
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
  const current=locale==='pt-BR'?'pt-BR':'en'
  const alternate=current==='en'?'pt-BR':'en'
  const savedLanguage=async()=>JSON.parse(await readFile(join(app.dir,'electron','language.json'),'utf8'))
  const retry=s=>enter(s+' button:enabled')
  const value=(id,v)=>wait((id,v)=>document.getElementById(id)?.value===v,id,v)
  const applied=v=>wait(v=>document.documentElement.lang===v&&document.getElementById('mirai.locale')?.value===v,v)
  async function open(){
    await enter('.rail-settings')
    await section('appearance')
    await applied(current)
  }
  async function change(id,v){
    await app.eval((id,v)=>{
      const el=document.getElementById(id)
      el.focus()
      const prototype=el instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(prototype,'value').set.call(el,v)
      el.dispatchEvent(new Event('change',{bubbles:true}))
    },id,v)
  }
  const chooseLanguage=async v=>{
    await app.eval(id=>document.getElementById(id).focus(),language)
    await app.chord(v==='en'?'Home':'End')
  }
  await open()
  await app.eval(()=>{
    const api=window.mirai
    const state={lost:false,writes:0}
    window.appearanceTest=state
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
  const lost=v=>app.eval(v=>{window.appearanceTest.lost=v},v)
  const writes=()=>app.eval(()=>window.appearanceTest.writes)
  const nativeFailure=async(name,key,marker)=>{
    const selector=native(name)
    await snap(key,selector)
    const count=await writes()
    await unlink(marker)
    await retry(selector)
    await gone(selector)
    assert.equal(await writes(),count)
  }

  await writeFile(marker,'')
  await chooseLanguage(alternate)
  await snap('locale',setting(language)+'[data-outcome=unchanged]')
  await applied(current)
  assert.notEqual((await disk())[language],alternate)
  await diagnostics(setting(language),'preferences:save')
  await unlink(marker)
  await retry(setting(language))
  await applied(alternate)
  assert.equal((await disk())[language],alternate)
  await delay(250)
  assert.equal(await savedLanguage(),alternate)

  const menuMarker=join(app.dir,'fail-native-locale')
  await writeFile(menuMarker,'')
  await chooseLanguage(current)
  await applied(current)
  await visible(native('setLocale'))
  assert.equal((await disk())[language],current)
  assert.equal(await savedLanguage(),alternate)
  await nativeFailure('setLocale','language',menuMarker)
  assert.equal(await savedLanguage(),current)

  await writeFile(marker,'')
  await change(theme,'light')
  await snap('theme',setting(theme)+'[data-outcome=unchanged]')
  await value(theme,'dark')
  assert.equal(await app.eval(()=>document.documentElement.dataset.theme),'dark')
  await unlink(marker)
  const colorMarker=join(app.dir,'fail-title-colors')
  await writeFile(colorMarker,'')
  await retry(setting(theme))
  await value(theme,'light')
  await wait(()=>document.documentElement.dataset.theme==='light')
  assert.equal((await disk())[theme],'light')
  await nativeFailure('titleBarColors','title',colorMarker)

  const chosen='#3463bf'
  await writeFile(marker,'')
  await change(accent,chosen)
  await snap('color',setting(accent)+'[data-outcome=unchanged]')
  assert.notEqual((await disk())['mirai.colors']?.accent,chosen)
  await unlink(marker)
  await retry(setting(accent))
  await gone(setting(accent))
  await wait(v=>document.documentElement.style.getPropertyValue('--accent')===v,chosen)
  await value(accent,chosen)
  assert.equal((await disk())['mirai.colors'].accent,chosen)
  await writeFile(marker,'')
  await enter('[data-restore="mirai.colors.accent"]:enabled')
  await snap('reset',reset)
  assert.equal(await app.eval(()=>document.querySelector('.page-header .save-status')?.dataset.saveState),'failed')
  await value(accent,chosen)
  await unlink(marker)
  await retry(reset)
  await gone(reset)
  await wait(()=>!document.documentElement.style.getPropertyValue('--accent'))
  assert.equal((await disk())['mirai.colors']?.accent,undefined)

  const before=await writes()
  await lost(true)
  await change(position,'top')
  await visible(setting(position)+'[data-outcome=unknown]')
  await app.resize([500,620])
  await wait(()=>innerWidth===500&&innerHeight===620)
  await delay(320)
  await snap('position',setting(position))
  await lost(false)
  await retry(setting(position))
  await gone(setting(position))
  await visible('.page-header [data-save-state=saved]')
  await value(position,'top')
  assert.equal(await writes(),before+1)
  assert.equal((await disk())[position],'top')

  await app.restart()
  await app.resize([1100,720])
  await delay(320)
  await open()
  await value(position,'top')
  await value(theme,'light')
  assert.equal(await savedLanguage(),current)
  await gone('.window-issues,.settings-issue')
  await snap('reopened','[data-settings-group=theme]')
  await section('preferences')
  const previous=await disk()
  await app.eval(()=>{
    const proto=HTMLCanvasElement.prototype
    const get=proto.getContext
    window.restoreCanvas=()=>{proto.getContext=get}
    proto.getContext=function(type,options){
      if(type==='2d'&&options?.willReadFrequently)return null
      return get.call(this,type,options)
    }
  })
  await section('appearance')
  await snap('canvas','[data-appearance-color-read]')
  await app.eval(()=>window.restoreCanvas())
  await retry('[data-appearance-color-read]')
  await gone('[data-appearance-color-read]')
  await visible('[data-color=accent]:enabled')
  assert.deepEqual(await disk(),previous)
  await writeFile(path,JSON.stringify({...previous,[theme]:'retired-theme','mirai.colors':{accent:chosen}}))
  await snap('unavailable','[data-theme-unavailable]')
  await value(theme,'dark')
  assert.equal((await disk())[theme],'retired-theme')
  await retry('[data-theme-unavailable]')
  await gone('[data-theme-unavailable]')
  await value(accent,chosen)
  assert.equal((await disk())[theme],'dark')
  assert.equal((await disk())['mirai.colors'].accent,chosen)
})
