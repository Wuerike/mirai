import assert from 'node:assert/strict'
import {writeFile,mkdir,unlink,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {readConfig} from '@mirai/contracts/jsonc'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const editor='editor.fontSize'
const terminal='terminal.integrated.fontSize'
const position='mirai.activities.openPosition'
const input=id=>'[id="'+id+'"]'
const issue=place=>'.settings-issue[data-place="'+place+'"]'
const field=issue('field')
const page=issue('page')
const reset=issue('reset')
const diagnostic=issue('diagnostic')
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Settings recovery · ${locale}`,async t=>{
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
    await app.eval(s=>document.querySelector(s).scrollIntoView({block:'nearest'}),selector)
    await delay(240)
    const result=await app.eval(s=>{
      const el=document.querySelector(s),box=el.getBoundingClientRect()
      return {text:el.innerText.replace(/[\uE000-\uF8FF]\n?/gu,''),count:document.querySelectorAll(s).length,
        fits:box.top>=-1&&box.left>=-1&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1}
    },selector)
    assert.equal(result.count,1,code)
    assert.ok(result.fits,code)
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
    assert.equal(JSON.parse(text).stage,'editorFont')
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
  async function open(){
    await enter('.rail-settings')
    await section('preferences')
    await visible(input(editor))
  }
  async function edit(name,value){
    await app.eval(id=>{
      const el=document.getElementById(id)
      el.focus()
      el.select()
    },name)
    await app.type(String(value))
    await app.key('Enter')
  }
  const expectValue=(name,value)=>wait((id,v)=>document.getElementById(id)?.value===v,name,String(value))
  const retry=selector=>enter(selector+' button:enabled')
  await open()
  await app.eval(()=>{
    const api=window.mirai
    const state={writes:0,lost:false}
    window.settingsProbe=state
    window.mirai={...api,
      savePreferenceFile:async(...args)=>{
        state.writes++
        const saved=await api.savePreferenceFile(...args)
        if(state.lost)throw Error('SECRET /private-folder/')
        return saved
      },
      openPreferences:async(...args)=>{
        if(state.lost)throw Error('SECRET /private-folder/')
        return api.openPreferences(...args)
      }}
  })
  const lost=enabled=>app.eval(value=>{window.settingsProbe.lost=value},enabled)
  const writes=()=>app.eval(()=>window.settingsProbe.writes)
  await edit(editor,0)
  await visible(input(editor)+'[aria-invalid=true]')
  await snap('invalid','[data-setting-error="editor.fontSize"] [role=alert]')
  assert.equal(await writes(),0)

  await writeFile(marker,'')
  await edit(editor,18)
  await snap('field',field+'[data-outcome=unchanged]')
  await expectValue(editor,18)
  await diagnostics(field,'preferences:save')
  assert.notEqual((await disk())[editor],18)
  await unlink(marker)
  await edit(terminal,17)
  await wait(async id=>JSON.stringify((await window.mirai.openPreferences('{}','[]',false)).settings).includes(id),terminal)
  assert.equal((await disk())[terminal],17)
  assert.notEqual((await disk())[editor],18)
  await visible(field)
  await section('appearance')
  await section('preferences')
  await expectValue(editor,18)
  await expectValue(terminal,17)
  await snap('pending',field)
  await retry(field)
  await visible(".page-header [data-save-state=saved]")
  await gone(field)
  assert.equal((await disk())[editor],18)
  assert.equal((await disk())[terminal],17)

  await section('appearance')
  await writeFile(marker,'')
  const chosen=await app.eval(()=>{
    const select=document.querySelector('[data-preference=activityPosition]')
    select.selectedIndex=1-select.selectedIndex
    const chosen=select.value
    select.dispatchEvent(new Event('change',{bubbles:true}))
    return chosen
  })
  await visible(page+'[data-outcome=unchanged]')
  await section('preferences')
  await section('appearance')
  await app.resize([500,620])
  await wait(()=>innerWidth===500&&innerHeight===620)
  await delay(320)
  await snap('page',page)
  await unlink(marker)
  await retry(page)
  await visible(".page-header [data-save-state=saved]")
  await gone(page)
  assert.equal((await disk())[position],chosen)
  await app.resize([1100,720])
  await delay(320)

  await section('preferences')
  await lost(true)
  const before=await writes()
  await edit(editor,19)
  await snap('unknown',field+'[data-outcome=unknown]')
  assert.equal((await disk())[editor],19)
  await lost(false)
  await retry(field)
  await visible(".page-header [data-save-state=saved]")
  await gone(field)
  await expectValue(editor,19)
  assert.equal(await writes(),before+1)
  await snap('saved','.page-header [data-save-state=saved]')

  await writeFile(marker,'')
  await enter('[data-restore="editor.fontSize"]')
  await snap('reset',reset)
  assert.equal((await disk())[editor],19)
  await unlink(marker)
  await retry(reset)
  await gone(reset)
  await expectValue(editor,13)
  assert.equal((await disk())[editor],undefined)
  assert.equal((await disk())[terminal],17)
  const valid=await readFile(path,'utf8')
  await writeFile(path,JSON.stringify({...readConfig(valid),[editor]:0}))
  await snap('diagnostic',diagnostic)
  await expectValue(editor,13)
  await writeFile(path,valid)
  await gone(diagnostic)
  await app.restart()
  await app.resize([1100,720])
  await delay(320)
  await open()
  await expectValue(editor,13)
  await expectValue(terminal,17)
  await gone('.settings-issue')
  assert.equal((await disk())[position],chosen)
})
