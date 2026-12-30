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
const archive='mirai.sessions.archiveDays'
const theme='workbench.colorTheme'
const editor='.settings-code .code-editor'
const conflict=scope=>'.preference-conflicts[data-scope='+scope+']'
const issue=outcome=>'.recovery-list .conflict-issue[data-outcome='+outcome+']'
const apply='[data-apply-conflict]'
const row='.shortcut-row[data-command="app.resetLayout"]'
const rule=key=>({command:'mirai.app.resetLayout',key})
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Concurrent preferences recovery · ${locale}`,async t=>{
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
  const keys=async()=>readConfig(await readFile(join(app.dir,'electron','keybindings.json'),'utf8'),true)
  const value=(id,v)=>wait((id,v)=>document.getElementById(id)?.value===v,id,String(v))
  const retry=selector=>enter(selector+' button:enabled')
  async function choose(side,index=0){
    const radio='.preference-conflicts [data-conflict-index="'+index+'"] input[data-choose='+side+']'
    await visible(radio)
    await app.eval(s=>document.querySelector(s).focus(),radio)
    await app.key(' ')
    await visible(radio+':checked')
  }
  async function resolve(scope,side){
    const count=await app.eval(s=>document.querySelectorAll(s+" [data-conflict-index]").length,conflict(scope))
    assert.ok(count>0)
    for(let index=0;index<count;index++)await choose(side,index)
    await enter(apply+':enabled')
    await gone(conflict(scope))
  }
  async function edit(id,v){
    await app.eval(id=>{
      const el=document.getElementById(id)
      el.focus()
      el.select()
    },id)
    await app.type(String(v))
    await app.key('Enter')
  }
  const peer=async selector=>{
    for(let i=0;i<100;i++){
      if(await app.secondEval(s=>!!document.querySelector(s),selector))return
      await delay(100)
    }
    assert.fail('Second window '+selector)
  }
  async function otherField(id,v){
    await peer('[id="'+id+'"]')
    await app.secondEval((id,v)=>{
      const el=document.getElementById(id)
      el.focus()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,v)
      el.dispatchEvent(new Event('input',{bubbles:true}))
    },id,String(v))
    await app.secondEval(id=>document.getElementById(id).dispatchEvent(new FocusEvent('focusout',{bubbles:true})),id)
    for(let i=0;i<100;i++){
      if((await disk())[id]===v)return
      await delay(75)
    }
    assert.fail('Second window did not save '+id)
  }
  async function otherWrite(doc,next){
    const result=await app.secondEval(async(doc,next)=>{
      const files=await window.mirai.openPreferences('{}','[]',false)
      return window.mirai.savePreferenceFile(doc,files[doc],next)
    },doc,JSON.stringify(next))
    assert.deepEqual(result.conflicts,[])
  }
  await enter('.rail-settings')
  await section('preferences')
  await app.secondWindow()
  await peer('.rail-settings')
  await app.secondEval(()=>document.querySelector('.rail-settings').click())
  await peer('[data-settings-page=preferences]')
  await app.secondEval(()=>document.querySelector('[data-settings-page=preferences]').click())
  await app.eval(()=>{
    const api=window.mirai
    const state={hold:false,lose:false,offline:false,writes:0}
    window.race=state
    const write=fn=>async(...args)=>{
      if(state.hold){
        state.hold=false
        await new Promise(resolve=>{state.release=resolve})
      }
      state.writes++
      const result=await fn(...args)
      if(state.lose){
        state.offline=true
        throw Error('SECRET /private-folder/')
      }
      return result
    }
    window.mirai={...api,savePreferenceFile:write(api.savePreferenceFile),savePreferencePair:write(api.savePreferencePair),
      openPreferences:async(...args)=>{
        if(state.offline)throw Error('SECRET /private-folder/')
        return api.openPreferences(...args)
      }}
  })
  const hold=()=>app.eval(()=>{window.race.hold=true})
  const waiting=()=>wait(()=>!!window.race.release)
  const writes=()=>app.eval(()=>window.race.writes)
  async function release(scope){
    await app.eval(()=>{window.race.release();delete window.race.release})
    await visible(conflict(scope)+' '+apply+':disabled')
  }

  await hold()
  await edit(font,18)
  await waiting()
  await otherField(font,22)
  await otherField(terminal,17)
  await release('preferences')
  await snap('editor',conflict('preferences'))
  await enter('[data-discard-conflict]')
  await snap('discard','dialog:has(.dialog-actions .danger)')
  await app.key('Escape')
  await gone('dialog:has(.dialog-actions .danger)')
  await choose('local')
  await writeFile(marker,'')
  await enter(apply+':enabled')
  await snap('save',issue('unchanged'))
  await diagnostics(issue('unchanged'),'preferences:save')
  assert.equal((await disk())[font],22)
  await unlink(marker)
  await retry(issue('unchanged'))
  await gone(conflict('preferences'))
  await value(font,18)
  await value(terminal,17)
  assert.equal((await disk())[terminal],17)

  await section('archive')
  await hold()
  await edit(archive,30)
  await waiting()
  await otherWrite('settings',{...await disk(),[archive]:45})
  await release('archive')
  await app.resize([500,620])
  await wait(()=>innerWidth===500&&innerHeight===620)
  await delay(320)
  await snap('archive',conflict('archive'))
  await resolve('archive','disk')
  await value(archive,45)
  assert.equal((await disk())[archive],45)
  await app.resize([1100,720])
  await delay(320)

  await section('appearance')
  await hold()
  await app.eval(id=>{
    const select=document.getElementById(id)
    select.value='light'
    select.dispatchEvent(new Event('change',{bubbles:true}))
  },theme)
  await waiting()
  await otherWrite('settings',{...await disk(),[theme]:'sumire-dark'})
  await release('appearance')
  await snap('appearance',conflict('appearance'))
  await resolve('appearance','local')
  await value(theme,'light')
  assert.equal((await disk())[theme],'light')

  const initial='Ctrl+Alt+Shift+J',replacement='Ctrl+Alt+Shift+K',different='Ctrl+Alt+Shift+Y'
  await otherWrite('keys',[rule(initial)])
  await section('shortcuts')
  const chip=key=>row+' .shortcut-chip:has([data-key-display="'+key+'"])'
  await enter(chip(initial))
  await wait(()=>document.activeElement.matches('[data-key-capture]'))
  await app.chord(replacement)
  await hold()
  await enter('[data-apply-key]:enabled')
  await waiting()
  await otherWrite('keys',[rule(different)])
  await release('shortcuts')
  await snap('shortcuts',conflict('shortcuts'))
  await resolve('shortcuts','local')
  await visible(chip(replacement))
  assert.deepEqual(await keys(),[rule(replacement)])

  await section('advanced')
  await enter('[data-json=settings]:enabled')
  await replace(JSON.stringify({...await disk(),[font]:19}))
  await otherWrite('settings',{...await disk(),[font]:23,[terminal]:16})
  await enter('[data-save-json]:enabled')
  await visible(conflict('advanced')+' '+apply+':disabled')
  await snap('advanced',conflict('advanced'))
  await choose('local')
  const count=await writes()
  await app.eval(()=>{window.race.lose=true})
  await enter(apply+':enabled')
  await snap('unknown',issue('unknown'))
  assert.equal((await disk())[font],19)
  await app.eval(()=>{window.race.lose=false;window.race.offline=false})
  await retry(issue('unknown'))
  await gone(conflict('advanced'))
  assert.equal(await writes(),count+1)
  await app.restart()
  await app.resize([1100,720])
  await delay(320)
  await enter('.rail-settings')
  await section('preferences')
  await value(font,19)
  await value(terminal,16)
  await gone('.preference-conflicts,.settings-issue')
  await snap('reopened','[data-setting-key="editor.fontSize"]')
  const result=await disk()
  assert.equal(result[theme],'light')
  assert.equal(result[archive],45)
  assert.deepEqual(await keys(),[rule(replacement)])
})
