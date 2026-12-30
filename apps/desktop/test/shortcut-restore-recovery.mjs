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
const restore=row+' [data-restore-command]'
const confirm='[data-reassign-restore]'
const dialog='dialog:has([data-cancel-restore])'
const category='[data-shortcut-category=navigation]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Shortcut restore recovery · ${locale}`,async t=>{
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
  await visible(explorer(standard))
  await start(chip(original))
  await app.chord(standard)
  await visible('[data-apply-key]:disabled')
  await visible('[data-reassign]')
  await snap('inline','.recovery-list [data-key-error=conflict]')
  await app.key('Escape')
  await gone(editor)
  assert.deepEqual(await disk(),before)
  assert.equal(await writes(),0)
  await start(chip(original))
  await app.chord(replacement)
  await enter('[data-apply-key]:enabled')
  await gone(editor)
  await visible(chip(replacement))
  await start(other+' [data-add-shortcut]')
  await app.chord(original)
  await enter('[data-apply-key]:enabled')
  await gone(editor)
  let occupied=await disk()
  const checkOccupied=async()=>{
    await visible(chip(replacement))
    await gone(chip(original))
    await visible(explorer(original))
    await visible(explorer(standard))
    assert.deepEqual(await disk(),occupied)
  }
  await checkOccupied()
  assert.equal(await writes(),2)
  await snap('occupied',other)
  await enter(restore)
  await focused('[data-cancel-restore]')
  const summary=await snap('confirm',dialog)
  for(const commandRow of [row,other]){
    const label=await app.eval(s=>document.querySelector(s+' .shortcut-row-copy strong').innerText,commandRow)
    assert.ok(summary.includes(label),summary)
  }
  await app.resize([500,620])
  await wait(()=>innerWidth===500&&innerHeight===620)
  await delay(320)
  await snap('compact',dialog)
  await app.key('Escape')
  await gone(dialog)
  await focused(restore)
  await checkOccupied()
  assert.equal(await writes(),2)
  await app.resize([1100,720])
  await delay(320)
  const issue='dialog .restore-issue'
  const peer='Ctrl+Alt+Shift+P'
  const extra={key:peer,command:'workbench.action.toggleAuxiliaryBar'}
  await enter(restore)
  await visible(confirm)
  occupied=[...occupied,extra]
  await writeFile(path,JSON.stringify(occupied,null,2))
  const changed=issue+'[data-outcome=changed]'
  await snap('changed',changed)
  await gone(confirm+':enabled')
  await retry(changed)
  await gone(issue)
  await visible(explorer(peer))
  await checkOccupied()
  assert.equal(await writes(),2)
  await writeFile(marker,'')
  await enter(restore)
  await enter(confirm+':enabled')
  const refused=issue+'[data-outcome=unchanged]'
  await snap('refused',refused)
  await gone('.recovery-list .shortcut-issue[data-place=list]')
  await checkOccupied()
  assert.equal(await writes(),3)
  await diagnostics(refused,'preferences:pair')
  for(const key of [original,replacement,peer])assert.ok(!messages.details.includes(key))
  await unlink(marker)
  await mode('lost')
  await retry(refused)
  const unknown=issue+'[data-outcome=unknown]'
  await snap('unknown',unknown)
  await gone(confirm+':enabled')
  assert.equal(await writes(),4)
  const restored=[...before,extra]
  assert.deepEqual(await disk(),restored)
  await mode('ok')
  await retry(unknown)
  await gone(issue)
  await gone(dialog)
  const verify=async()=>{
    await visible(chip(original))
    await gone(chip(replacement))
    await gone(explorer(original))
    await visible(explorer(standard))
    await visible(explorer(peer))
    await gone('.shortcut-issue,.restore-issue,.settings-issue')
    assert.deepEqual(await disk(),restored)
  }
  await verify()
  assert.equal(await writes(),4)
  await snap('restored',row)
  await app.restart()
  await app.resize([1100,720])
  await delay(320)
  await open()
  await verify()
  await snap('reopened',other)
})
