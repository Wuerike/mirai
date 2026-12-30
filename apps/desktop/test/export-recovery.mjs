import assert from 'node:assert/strict'
import {writeFile,mkdir,unlink,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {readConfig} from '@mirai/contracts/jsonc'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const preview=doc=>'.export-actions [data-export-preview='+doc+']'
const issue=kind=>'.export-issue[data-kind='+kind+']'
const field=preview('settings')
const save='[data-export-save]'
const omitted='[data-omitted]'
const result=state=>'[data-export-result='+state+']'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Preference export recovery · ${locale}`,async t=>{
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
  const marker=name=>join(app.dir,name+'-export')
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
  const keyPath=join(app.dir,'electron','keybindings.json')
  const exported=doc=>join(app.dir,'exports',doc==='keys'?'keybindings.json':'settings.json')
  const contents=async doc=>JSON.parse(await readFile(exported(doc),'utf8'))
  const absent=doc=>assert.rejects(readFile(exported(doc)),{code:'ENOENT'})
  const minimum={'mirai.sessions.archiveDays':24}
  const initial={...minimum,'editor.fontSize':17,'external.setting':'SECRET /private-folder/confirmation'}
  const updated={...initial,'editor.fontSize':19}
  const kept={command:'workbench.action.toggleSidebarVisibility',key:'Ctrl+Alt+Shift+Y'}
  const shortcuts=[kept,{command:'mirai.app.resetLayout',key:'Ctrl+Alt+Shift+K'}]
  await visible('.rail-settings')
  await writeFile(path,JSON.stringify(minimum))
  await writeFile(keyPath,JSON.stringify(shortcuts))
  await delay(320)
  await open()
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'ok',writes:[],checks:[]}
    window.exportProbe=state
    window.mirai={...api,
      openPreferences:async(...args)=>{
        if(state.mode==='read')throw Object.assign(Error('SECRET /private-folder/'),{code:'EACCES'})
        const files=await api.openPreferences(...args)
        if(state.mode==='invalid')return {...files,settings:'{SECRET'}
        return files
      },
      exportPreferences:async(doc,text,id)=>{
        state.writes.push({doc,id})
        const result=await api.exportPreferences(doc,text,id)
        if(state.mode==='lost')throw Error('SECRET /private-folder/output')
        return result
      },
      exportStatus:async id=>{
        state.checks.push(id)
        return api.exportStatus(id)
      }}
  })
  const mode=value=>app.eval(value=>{window.exportProbe.mode=value},value)
  const probe=()=>app.eval(()=>window.exportProbe)
  await enter(field)
  await snap('empty','[data-export-empty]')
  await gone(save+':enabled')
  await writeFile(path,JSON.stringify(initial))
  await delay(320)
  await mode('read')
  await enter(field)
  await snap('read',issue('read'))
  await mode('invalid')
  await retry(issue('read'))
  await snap('invalid',issue('preview'))
  await mode('ok')
  await retry(issue('preview'))
  await visible(save+':enabled')
  await snap('omitted',omitted)
  await gone('.export-issue')
  await writeFile(path,JSON.stringify(updated))
  await delay(320)
  if(!await app.eval(s=>!!document.querySelector(s),issue('read')))await enter(save+':enabled')
  await snap('changed',issue('read')+'[data-outcome=changed]')
  assert.equal((await probe()).writes.length,0)
  await absent('settings')
  await retry(issue('read'))
  await gone('.export-issue')
  await writeFile(marker('cancel'),'')
  await enter(save+':enabled')
  await snap('cancel',result('cancelled'))
  await gone('.export-issue')
  await absent('settings')
  await unlink(marker('cancel'))
  await writeFile(marker('fail'),'')
  await enter(save+':enabled')
  await visible(issue('save')+'[data-outcome=unchanged]')
  await app.resize([500,620])
  await wait(()=>innerWidth===500&&innerHeight===620)
  await delay(320)
  await snap('save',issue('save'))
  await absent('settings')
  await app.resize([1100,720])
  await delay(320)
  await diagnostics(issue('save'),'preferences:export')
  assert.doesNotMatch(messages.details,/external\.setting|editor\.fontSize/)
  await unlink(marker('fail'))
  await retry(issue('save'))
  await snap('saved',result('saved'))
  await gone('.export-issue')
  assert.deepEqual(await contents('settings'),{'editor.fontSize':19})
  assert.deepEqual(await disk(),updated)

  await enter(preview('keys'))
  await gone(result('saved'))
  await visible(save+':enabled')
  await snap('keys',omitted)
  await absent('keys')
  await mode('lost')
  const unavailable=join(app.dir,'fail-export-status')
  await writeFile(unavailable,'')
  const count=(await probe()).writes.length
  await enter(save+':enabled')
  await snap('unknown',issue('save')+'[data-outcome=unknown]')
  await gone(save+':enabled')
  assert.deepEqual(await contents('keys'),[kept])
  const pending=await probe()
  assert.equal(pending.writes.length,count+1)
  const last=pending.writes.at(-1)
  assert.equal(last.doc,'keys')
  assert.ok(last.id)
  assert.equal(pending.checks.at(-1),last.id)
  await mode('ok')
  await unlink(unavailable)
  await retry(issue('save'))
  await snap('verified',result('saved'))
  await gone('.export-issue')
  const done=await probe()
  assert.deepEqual(done.writes,pending.writes)
  assert.deepEqual(done.checks,[...pending.checks,last.id])
  await app.restart()
  await app.resize([1100,720])
  await delay(320)
  await open()
  await gone('.export-issue,[data-export-result]')
  assert.deepEqual(await contents('settings'),{'editor.fontSize':19})
  assert.deepEqual(await contents('keys'),[kept])
  assert.deepEqual(await disk(),updated)
  assert.deepEqual(await keys(),shortcuts)
})
