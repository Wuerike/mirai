import {reachable,unobstructed} from '../review/recovery.mjs'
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
const invalid=kind=>'.recovery-list [data-key-error='+kind+']'
const save='.recovery-list .shortcut-issue[data-place=editor][data-operation="preferences:pair"]'
const list='.recovery-list .shortcut-issue[data-place=list]'
const groups='.shortcut-groups-issue'
const category='[data-shortcut-category=navigation]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Shortcut recovery · ${locale}`,async t=>{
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
    await unobstructed(app,code)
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
  async function reject(kind){
    await visible('[data-apply-key]:disabled')
    await snap(kind,invalid(kind))
    await app.key('Escape')
    await gone(editor)
    await visible(chip(original))
  }
  await open()
  const before=await disk()
  await snap('before',chip(original))
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'quota',writes:0}
    window.shortcutProbe=state
    const write=Storage.prototype.setItem
    Storage.prototype.setItem=function(key,value){
      if(key==='mirai.shortcutGroups'&&state.mode==='quota')throw new DOMException('SECRET','QuotaExceededError')
      return write.call(this,key,value)
    }
    window.mirai={...api,
      savePreferencePair:async(...args)=>{
        state.writes++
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
  await enter('.shortcut-search + .settings-actions button:nth-of-type(2)')
  await gone(category+'[open]')
  await snap('groups',groups)
  await mode('ok')
  await retry(groups)
  await gone(groups)
  assert.deepEqual(await app.eval(()=>JSON.parse(localStorage.getItem('mirai.shortcutGroups'))),[])
  await enter(category+' > summary')
  await visible(category+'[open]')

  await start(chip(original))
  await app.chord('Backspace')
  await reject('empty')
  await start(row+' [data-add-shortcut]')
  await app.chord(original)
  await reject('duplicate')
  await start(chip(original))
  await app.chord('Ctrl+Alt+B')
  await visible('[data-reassign]')
  await reject('conflict')

  await app.resize([500,620])
  await wait(()=>innerWidth===500&&innerHeight===620)
  await delay(320)
  await start(chip(original))
  await app.chord(replacement)
  await enter('[data-advanced-when][aria-pressed=false]')
  await visible('[data-when-expression]')
  await app.eval(()=>{
    const when=document.querySelector('[data-when-expression]')
    when.focus()
    when.select()
  })
  await app.type('editorTextFocus &&')
  await reject('condition')
  assert.deepEqual(await disk(),before)
  assert.equal(await writes(),0)
  await app.resize([1100,720])
  await delay(320)

  await writeFile(marker,'')
  await start(chip(original))
  await app.chord(replacement)
  await enter('[data-apply-key]:enabled')
  await snap('save',save+'[data-outcome=unchanged]')
  await gone(list)
  await visible(chip(original))
  assert.equal(await app.eval(s=>document.querySelector(s).value,capture),replacement)
  assert.deepEqual(await disk(),before)
  await diagnostics(save,'preferences:pair')
  assert.ok(!messages.details.includes(replacement))
  await unlink(marker)
  await retry(save)
  await gone(editor)
  await visible(chip(replacement))
  const edited=await disk()
  assert.equal(edited.filter(rule=>rule.command==='mirai.app.resetLayout'&&rule.key===replacement).length,1)

  await writeFile(marker,'')
  await enter(row+' [data-restore-command]')
  await snap('reset',list+'[data-outcome=unchanged]')
  await reachable(app,'.shell > .recovery-layer > button')
  await visible(chip(replacement))
  assert.deepEqual(await disk(),edited)
  await unlink(marker)
  await retry(list)
  await gone(list)
  await visible(chip(original))
  assert.deepEqual(await disk(),before)
  const count=await writes()
  await mode('lost')
  await enter('[data-undo-shortcut]')
  await snap('unknown',list+'[data-outcome=unknown]')
  assert.deepEqual(await disk(),edited)
  await mode('ok')
  await retry(list)
  await gone(list)
  await visible(chip(replacement))
  assert.equal(await writes(),count+1)
  await app.restart()
  await app.resize([1100,720])
  await delay(320)
  await open()
  await snap('reopened',chip(replacement))
  assert.deepEqual(await disk(),edited)
  await gone('.shortcut-issue,.settings-issue,.shortcut-groups-issue')
})
