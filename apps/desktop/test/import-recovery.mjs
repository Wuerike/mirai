import assert from 'node:assert/strict'
import {writeFile,mkdir,unlink,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {readConfig} from '@mirai/contracts/jsonc'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const font='editor.fontSize'
const terminal='terminal.integrated.fontSize'
const issue=kind=>'.recovery-list .import-issue[data-kind='+kind+']'
const field='[data-import-file]'
const items='[data-import-item]'
const apply='[data-apply-import]'
const undo='[data-undo-import]'
const preview='.preference-transfer .import-list'
const conflict='.preference-conflicts[data-scope=advanced]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Preference import recovery · ${locale}`,async t=>{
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
  const keys=async()=>readConfig(await readFile(join(app.dir,'electron','keybindings.json'),'utf8'),true)
  async function open(){
    await enter('.rail-settings')
    await section('advanced')
    await visible(field)
    if(!await app.eval(()=>document.querySelector('.preference-transfer').open))await enter('.preference-transfer > summary')
  }
  async function load(source,name='settings.json'){
    await visible(field+':enabled')
    await app.eval((s,text,name)=>{
      const transfer=new DataTransfer()
      transfer.items.add(new File([text],name,{type:'application/json'}))
      const input=document.querySelector(s)
      input.files=transfer.files
      input.dispatchEvent(new Event('change',{bubbles:true}))
    },field,source,name)
    await delay(250)
  }
  const selected=async expected=>{
    await visible(items)
    assert.deepEqual(await app.eval(s=>Array.from(document.querySelectorAll(s),el=>el.checked),items),expected)
  }
  await visible('.rail-settings')
  const original={...await disk(),[font]:16,[terminal]:17}
  await writeFile(path,JSON.stringify(original))
  await delay(320)
  await open()
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'read',writes:0}
    window.importTest=state
    const text=File.prototype.text
    File.prototype.text=async function(){
      if(state.mode==='read')throw new DOMException('SECRET /private-folder/','NotReadableError')
      return text.call(this)
    }
    window.mirai={...api,
      savePreferenceFile:async(...args)=>{
        state.writes++
        const result=await api.savePreferenceFile(...args)
        if(state.mode==='lost')throw Error('SECRET /private-folder/')
        return result
      },
      openPreferences:async(...args)=>{
        if(state.mode==='lost')throw Error('SECRET /private-folder/')
        return api.openPreferences(...args)
      }}
  })
  const mode=v=>app.eval(v=>{window.importTest.mode=v},v)
  const writes=()=>app.eval(()=>window.importTest.writes)
  await load('{"editor.fontSize":0}')
  await snap('read',issue('read'))
  await mode('ok')
  await retry(issue('read'))
  await snap('unsupported','.import-empty')
  await gone(apply+':enabled')
  await load('{\n "editor.fontSize": @SECRET\n}')
  await app.resize([500,620])
  await wait(()=>innerWidth===500&&innerHeight===620)
  await delay(320)
  await snap('syntax',issue('syntax'))
  await gone(apply+':enabled')
  await retry(issue('syntax'))
  await wait(s=>document.activeElement===document.querySelector(s),field)
  await app.resize([1100,720])
  await delay(320)
  await load('[]')
  await snap('shape',issue('shape'))
  assert.deepEqual(await disk(),original)
  assert.equal(await writes(),0)
  const incoming='// JSONC\n{"editor.fontSize":19,"editor.wordWrap":"off","other.preference":false}'
  await load(incoming,'settings.jsonc')
  await visible('.import-ignored')
  await selected([false,true])
  await snap('conflict',preview)
  await enter('[data-replace-all]')
  await selected([true,true])
  await enter('[data-keep-all]')
  await selected([false,true])
  await enter('[data-replace-all]')
  await section('appearance')
  await section('advanced')
  await selected([true,true])
  assert.equal(await writes(),0)
  await writeFile(marker,'')
  await enter(apply+':enabled')
  await snap('save',issue('apply')+'[data-outcome=unchanged]')
  await selected([true,true])
  await diagnostics(issue('apply'),'preferences:save')
  assert.doesNotMatch(messages.details,/editor\.fontSize|other\.preference/)
  assert.deepEqual(await disk(),original)
  await unlink(marker)
  await retry(issue('apply'))
  await visible(undo+':enabled')
  assert.deepEqual(await disk(),{...original,[font]:19,'editor.wordWrap':'off'})
  const count=await writes()
  await mode('lost')
  await enter(undo)
  await snap('unknown',issue('undo')+'[data-outcome=unknown]')
  assert.deepEqual(await disk(),original)
  await mode('ok')
  await retry(issue('undo'))
  await gone(issue('undo'))
  await gone(undo)
  assert.equal(await writes(),count+1)

  const key='Ctrl+Alt+Shift+K'
  const rules=[{command:'mirai.app.resetLayout',key},{command:'workbench.action.toggleSidebarVisibility',key},
    {command:'mirai.app.resetLayout',key:''}]
  const previousKeys=await keys()
  await load(JSON.stringify(rules),'keybindings.json')
  await visible('.import-ignored')
  await selected([true,false])
  await snap('keys',preview)
  await enter(apply+':enabled')
  await visible(undo+':enabled')
  assert.deepEqual(await keys(),[...previousKeys,rules[0]])
  assert.deepEqual(await disk(),original)
  await app.restart()
  await app.resize([1100,720])
  await delay(320)
  await open()
  await section('shortcuts')
  await snap('reopened','.shortcut-row[data-command="app.resetLayout"] .shortcut-chip:has([data-key-display="'+key+'"])')
  await section('advanced')
  await enter('.preference-transfer > summary')
  await load('{"editor.fontSize":20}')
  await enter('[data-replace-all]')
  await selected([true])
  await writeFile(path,JSON.stringify({...original,[font]:22}))
  await delay(320)
  await enter(apply+':enabled')
  await snap('changed',conflict)
  assert.equal((await disk())[font],22)
  const radio=conflict+' input[data-choose=disk]'
  await app.eval(s=>document.querySelector(s).focus(),radio)
  await app.key(' ')
  await visible(radio+':checked')
  await enter(conflict+' [data-apply-conflict]:enabled')
  await gone(conflict)
  assert.deepEqual(await disk(),{...original,[font]:22})
  assert.deepEqual(await keys(),[...previousKeys,rules[0]])
})
