import assert from 'node:assert/strict'
import {writeFile,mkdir,unlink,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {readConfig} from '@mirai/contracts/jsonc'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const row='.shortcut-row[data-command="app.resetLayout"]'
const original='Ctrl+Alt+0'
const replacement='Ctrl+Alt+Shift+K'
const chip=key=>row+' .shortcut-chip:has([data-key-display="'+key+'"])'
const editor='.shortcut-inline'
const capture=editor+' [data-key-capture]'
const other='.shortcut-row[data-command="app.toggleExplorer"]'
const explorer=key=>other+' .shortcut-chip:has([data-key-display="'+key+'"])'
const standard='Ctrl+Alt+B'
const save='[data-pending-save]'
const dialog='dialog:has('+save+')'
const resume='[data-pending-continue]'
const discard='[data-pending-discard]'
const issue=outcome=>'.pending-shortcut-issue[data-outcome='+outcome+']'
const inline='.recovery-list .shortcut-issue[data-place=editor][data-outcome=unknown]'
const list='.recovery-list .shortcut-issue[data-place=list][data-outcome=unknown]'
const category='[data-shortcut-category=navigation]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Pending shortcut recovery · ${locale}`,async t=>{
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
    await delay(300)
    let result
    for(let attempt=0;attempt<12;attempt++){
      await app.eval(s=>document.querySelector(s).scrollIntoView({block:'center',behavior:'instant'}),selector)
      await delay(85)
      result=await app.eval(s=>{
      const el=document.querySelector(s),box=el.getBoundingClientRect()
      return {text:el.innerText.replace(/[\uE000-\uF8FF]\n?/gu,''),count:document.querySelectorAll(s).length,
        fits:box.top>=-1&&box.left>=-1&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1}
    },selector)
      if(result.fits)break
    }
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
  const path=join(app.dir,'electron','keybindings.json')
  const marker=join(app.dir,'fail-preference-save')
  const disk=async()=>readConfig(await readFile(path,'utf8'),true)
  async function section(name){
    const nav='[data-settings-page="'+name+'"]'
    await enter(nav)
    await visible(nav+'[aria-current=page]')
  }
  const retry=s=>enter(s+' button:enabled')
  async function open(){
    await enter('.rail-settings')
    await section('shortcuts')
    await visible(category+'[open]')
    await visible(row)
  }
  const focused=s=>wait(s=>document.activeElement===document.querySelector(s),s)
  async function start(button){
    await enter(button)
    await focused(capture)
  }
  await open()
  const before=await disk()
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'ok',writes:0}
    window.shortcutProbe=state
    window.mirai={...api,
      savePreferencePair:async(...args)=>{
        state.writes++
        if(state.mode==='hold'){
          state.strict=args[2]
          await new Promise(resolve=>{state.resume=resolve})
        }
        const saved=await api.savePreferencePair(...args)
        if(state.mode==='lost')throw Error('SECRET /private-folder/')
        return saved
      },
      openPreferences:async(...args)=>{
        if(state.mode==='lost')throw Error('SECRET /private-folder/')
        return api.openPreferences(...args)
      }}
  })
  const mode=value=>app.eval(value=>{window.shortcutProbe.mode=value},value)
  const writes=()=>app.eval(()=>window.shortcutProbe.writes)
  const origin=row+' '+capture
  const target=other+' '+capture
  async function field(selector,value){
    await wait((s,v)=>document.querySelector(s)?.value===v,selector,value)
    assert.equal(await app.eval(s=>document.querySelectorAll(s).length,capture),1)
  }
  async function choose(){
    await enter(explorer(standard))
    await focused(resume)
  }
  async function switched(){
    await gone(dialog)
    await focused(target)
    await field(target,standard)
    await gone(origin)
  }
  await start(chip(original))
  await app.chord('Backspace')
  await choose()
  await visible(save+':disabled')
  await snap('invalid','[data-pending-problem=invalid]')
  await app.key('Escape')
  await focused(origin)
  await field(origin,'')
  await app.chord(standard)
  await choose()
  await visible(save+':disabled')
  await snap('conflict','[data-pending-problem=conflict]')
  await enter(resume)
  await focused(origin)
  await field(origin,standard)
  await app.chord(replacement)
  await choose()
  await visible(save+':enabled')
  await snap('pending',dialog)
  await app.resize([500,620])
  await wait(()=>innerWidth===500&&innerHeight===620)
  await delay(320)
  await snap('compact',dialog)
  await enter(discard)
  await switched()
  await app.key('Escape')
  await gone(editor)
  assert.equal(await writes(),0)
  assert.deepEqual(await disk(),before)
  await app.resize([1100,720])
  await delay(320)
  await start(chip(original))
  await app.chord(replacement)
  await choose()
  await delay(240)
  const geometry=()=>app.eval(s=>[s+' h2',s+' .dialog-actions'].map(
    selector=>document.querySelector(selector).getBoundingClientRect().toJSON()),dialog)
  const originalLayout=await geometry()
  await writeFile(marker,'')
  await enter(save+':enabled')
  await snap('refused',issue('unchanged'))
  assert.deepEqual(await geometry(),originalLayout)
  await field(origin,replacement)
  await gone(target)
  await gone('.shortcut-issue')
  assert.deepEqual(await disk(),before)
  assert.equal(await writes(),1)
  await diagnostics(issue('unchanged'),'preferences:pair')
  for(const key of [replacement,original,standard])assert.ok(!messages.details.includes(key))
  await unlink(marker)
  await mode('lost')
  await retry(issue('unchanged'))
  await snap('unknown',issue('unknown'))
  await gone(save+':enabled')
  await gone(discard+':enabled')
  await field(origin,replacement)
  const edited=await disk()
  assert.equal(edited.filter(rule=>rule.command==='mirai.app.resetLayout'&&rule.key===replacement).length,1)
  assert.equal(await writes(),2)
  await mode('ok')
  await retry(issue('unknown'))
  await switched()
  await visible(chip(replacement))
  await snap('switched',other+' '+editor)
  assert.equal(await writes(),2)
  await app.key('Escape')
  await gone(editor)
  const updated='Ctrl+Alt+Shift+J'
  await start(chip(replacement))
  await app.chord(updated)
  await choose()
  await mode('lost')
  await enter(save+':enabled')
  await visible(issue('unknown'))
  await visible(issue('unknown')+' button:focus')
  await app.key('Escape')
  await visible(dialog+' .recovery-layer > [aria-expanded=false]:focus')
  await app.key('Escape')
  await gone(dialog)
  await snap('inline',inline)
  await field(origin,updated)
  await enter(category+' > summary')
  await gone(category+'[open]')
  await snap('list',list)
  await mode('ok')
  await retry(list)
  await gone(list)
  await gone(editor)
  await enter(category+' > summary')
  await visible(category+'[open]')
  await visible(chip(updated))
  await gone(target)
  assert.equal(await writes(),3)
  const confirmed=await disk()
  const peer='Ctrl+Alt+Shift+Y'
  const peerKeys=confirmed.map(rule=>rule.key===updated?{...rule,key:peer}:rule)
  assert.notDeepEqual(peerKeys,confirmed)
  await start(chip(updated))
  await app.chord(replacement)
  const footprint=()=>app.eval(s=>{
    const parent=document.querySelector(s)
    const box=parent.getBoundingClientRect()
    const apply=parent.querySelector('[data-apply-key]').getBoundingClientRect()
    return [box.width,box.height,apply.x-box.x,apply.y-box.y]
  },editor)
  assert.doesNotMatch(await app.eval(s=>document.querySelector(s).innerText,row),/mirai\.scope\.app/)
  const editorFootprint=await footprint()
  await choose()
  await mode('hold')
  await enter(save+':enabled')
  await wait(()=>!!window.shortcutProbe.resume)
  assert.equal(await app.eval(()=>window.shortcutProbe.strict),true)
  await writeFile(path,JSON.stringify(peerKeys,null,2))
  await app.eval(()=>{window.shortcutProbe.resume()})
  await mode('ok')
  await wait(()=>!document.querySelector('[data-pending-continue]').disabled)
  await snap('changed',issue('changed'))
  await gone(save+':enabled')
  await retry(issue('changed'))
  await gone(dialog)
  await field(origin,replacement)
  await visible('[data-apply-key]:disabled')
  await snap('stale','[data-stale-shortcut]')
  assert.deepEqual(await footprint(),editorFootprint)
  assert.equal(await writes(),4)
  assert.deepEqual(await disk(),peerKeys)
  await app.eval(s=>document.querySelector(s).focus(),origin)
  await app.key('Escape')
  await gone(editor)
  await visible(chip(peer))
  await start(chip(peer))
  await app.chord(replacement)
  await choose()
  await enter(save+':enabled')
  await switched()
  await visible(chip(replacement))
  assert.equal(await writes(),5)
  assert.deepEqual(await disk(),edited)
  await app.key('Escape')
  await gone(editor)
  await app.restart()
  await app.resize([1100,720])
  await delay(320)
  await open()
  await visible(explorer(standard))
  await visible(chip(replacement))
  await gone('.pending-shortcut-issue,.shortcut-issue,.settings-issue,.preference-conflicts')
  await snap('reopened',row)
  assert.deepEqual(await disk(),edited)
})
