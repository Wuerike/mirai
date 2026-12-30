import assert from 'node:assert/strict'
import {writeFile,mkdir,unlink,readFile,access} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {readConfig} from '@mirai/contracts/jsonc'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const json=doc=>'[data-json='+doc+']:enabled'
const issue=action=>'.json-issue[data-operation="preferences:'+action+'"]'
const error=kind=>'.json-save-error[data-kind='+kind+']'
const editor='.settings-code .code-editor'
const save='[data-save-json]:enabled'
const reset='.settings-issue[data-place=reset]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Advanced JSONC recovery · ${locale}`,async t=>{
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
  const file=name=>join(app.dir,'electron',name)
  const keys=()=>readFile(file('keybindings.json'),'utf8')
  async function open(){
    await enter('.rail-settings')
    await section('advanced')
    await visible(json('settings'))
  }
  async function replace(text){
    const line=editor+' .view-line'
    await visible(line)
    await wait(async s=>{
      const el=document.querySelector(s)
      el.scrollIntoView({block:'center',behavior:'instant'})
      await new Promise(resolve=>setTimeout(resolve,160))
      return el.getBoundingClientRect().height>0
    },line)
    const point=await app.eval(s=>{
      const r=document.querySelector(s).getBoundingClientRect()
      return [r.left+8,r.top+8]
    },line)
    await app.clickAt(...point)
    await wait(s=>!!document.activeElement?.closest(s),editor)
    await app.selectAll()
    await app.eval(value=>navigator.clipboard.writeText(value),text)
    await app.chord('Ctrl+V')
    await delay(200)
  }
  const contains=text=>wait((s,t)=>document.querySelector(s+' .view-lines')?.textContent.includes(t),editor,text)
  await open()
  for(let i=0;i<100;i++){
    if(await access(file('default-settings.json')).then(()=>true,()=>false))break
    await delay(75)
  }
  await access(file('default-settings.json'))
  const defaultsMarker=join(app.dir,'fail-defaults')
  await writeFile(defaultsMarker,'')
  await enter('[data-defaults=settings]:enabled')
  await snap('defaults',issue('defaults'))
  await unlink(defaultsMarker)
  await retry(issue('defaults'))
  await visible(editor+' .view-line')
  await gone('[data-save-json]')
  await enter('[data-close-json]')
  await visible(json('settings'))
  const openMarker=join(app.dir,'fail-preference-open')
  await writeFile(openMarker,'')
  await enter(json('settings'))
  await snap('open',issue('open'))
  await gone(editor)
  await unlink(openMarker)
  await retry(issue('open'))
  await visible(editor+' .view-line')
  await enter('[data-close-json]')
  await visible(json('settings'))

  await app.eval(()=>{
    const api=window.mirai
    const state={lost:false,writes:0}
    window.jsonProbe=state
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
  const lost=v=>app.eval(v=>{window.jsonProbe.lost=v},v)
  const writes=()=>app.eval(()=>window.jsonProbe.writes)
  const invalid='{// JSONC\n  "editor.fontSize": @\n}'
  await writeFile(path,invalid)
  await delay(320)
  await enter(json('settings'))
  await contains('editor.fontSize')
  await snap('syntax',error('syntax'))
  await retry(error('syntax'))
  await wait(s=>!!document.activeElement?.closest(s),editor)
  await replace('{"editor.fontSize":0}')
  await enter(save)
  await snap('invalid',error('preference'))
  assert.equal(await readFile(path,'utf8'),invalid)
  assert.equal(await writes(),0)
  const fixed='{"editor.fontSize":18} // JSONC'
  await replace(fixed)
  await enter(save)
  await visible(json('settings'))
  assert.equal((await disk())['editor.fontSize'],18)
  await enter(json('settings'))
  const changed='{"editor.fontSize":19} // KeepNote'
  await replace(changed)
  await section('appearance')
  await section('advanced')
  await contains('KeepNote')
  await enter('[data-close-json]')
  await visible('[data-discard-json]')
  await app.key('Escape')
  await gone('[data-discard-json]')
  await contains('KeepNote')
  await writeFile(marker,'')
  await enter(save)
  await snap('save',issue('save')+'[data-outcome=unchanged]')
  await contains('KeepNote')
  assert.equal((await disk())['editor.fontSize'],18)
  await diagnostics(issue('save'),'preferences:save')
  assert.doesNotMatch(messages.details,/KeepNote|editor\.fontSize/)
  await unlink(marker)
  await retry(issue('save'))
  await visible(json('keys'))
  assert.equal((await disk())['editor.fontSize'],19)
  assert.match(await readFile(path,'utf8'),/KeepNote/)

  const previous=await keys()
  const count=await writes()
  await enter(json('keys'))
  await replace('{}')
  await enter(save)
  await snap('shape',error('shape'))
  await replace('[{"command":"mirai.app.resetLayout","key":42}]')
  await enter(save)
  await app.resize([500,620])
  await wait(()=>innerWidth===500&&innerHeight===620)
  await delay(320)
  await snap('binding',error('binding'))
  assert.equal(await keys(),previous)
  assert.equal(await writes(),count)
  await app.resize([1100,720])
  await delay(320)
  const rules=[{command:'mirai.app.resetLayout',key:'Ctrl+Alt+Shift+K'}]
  await replace(JSON.stringify(rules))
  await lost(true)
  await enter(save)
  await snap('unknown',issue('save')+'[data-outcome=unknown]')
  await visible('[data-close-json]:disabled')
  assert.deepEqual(readConfig(await keys(),true),rules)
  await lost(false)
  await retry(issue('save'))
  await visible(json('keys'))
  assert.equal(await writes(),count+1)

  await writeFile(marker,'')
  await enter('[data-reset-scope=global]:enabled')
  await enter('dialog:has([data-reset-count]) .primary')
  await gone('[data-reset-count]')
  await snap('reset',reset)
  await unlink(marker)
  await retry(reset)
  await visible('[data-reset-count]')
  await app.key('Escape')
  await gone('[data-reset-count]')
  assert.deepEqual(readConfig(await keys(),true),rules)
  assert.equal((await disk())['editor.fontSize'],19)
  await app.restart()
  await app.resize([1100,720])
  await delay(320)
  await open()
  await enter(json('settings'))
  await contains('KeepNote')
  await gone('.json-issue,.json-save-error,.settings-issue')
  await snap('reopened','.settings-file-heading')
  assert.deepEqual(readConfig(await keys(),true),rules)
})
