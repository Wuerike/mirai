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
const family='terminal.integrated.fontFamily'
const input=id=>'[id="'+id+'"]'
const issue=place=>'.settings-issue[data-place="'+place+'"]'
const field=issue('field')
const reset=issue('reset')
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Editor and terminal settings recovery · ${locale}`,async t=>{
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
    assert.equal(JSON.parse(text).stage,'terminalFont')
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
  async function edit(name,value,submit=true){
    await app.eval(id=>{
      const el=document.getElementById(id)
      el.focus()
      el.select()
    },name)
    await app.type(String(value))
    if(submit)await app.key('Enter')
  }
  const expectValue=(name,value)=>wait((id,v)=>document.getElementById(id)?.value===v,name,String(value))
  const retry=selector=>enter(selector+' button:enabled')
  const row=name=>'[data-setting-key="'+name+'"]'
  const feedback=name=>'[data-setting-error="'+name+'"]'
  const invalid=(id,kind)=>feedback(id)+' .preference-invalid[data-kind='+kind+']'
  const focused=name=>wait(id=>document.activeElement===document.getElementById(id),name)
  async function revert(name,value){
    await enter(feedback(name)+' [data-revert-preference]')
    await gone(feedback(name)+' .preference-invalid')
    await expectValue(name,value)
    await focused(name)
  }
  async function validate(name,kind){
    await visible(invalid(name,kind))
    await visible(input(name)+'[aria-invalid=true]')
    assert.ok(await app.eval(id=>document.getElementById(id).ariaDescribedByElements
      .some(el=>el.matches('[role=alert]')&&!el.querySelector('button')),name))
  }
  await open()
  await app.eval(()=>{
    const api=window.mirai
    window.preferenceWrites=0
    window.mirai={...api,savePreferenceFile:(...args)=>{
      window.preferenceWrites++
      return api.savePreferenceFile(...args)
    }}
  })
  const writes=()=>app.eval(()=>window.preferenceWrites)
  await edit(editor,8)
  await visible('[data-restore="editor.fontSize"]')
  await edit(terminal,64)
  await visible('[data-restore="terminal.integrated.fontSize"]')
  assert.equal((await disk())[editor],8)
  assert.equal((await disk())[terminal],64)
  await snap('before',row(editor))
  const count=await writes()
  await edit(editor,7)
  await validate(editor,'size')
  await section('appearance')
  await section('preferences')
  await expectValue(editor,7)
  await validate(editor,'size')
  await snap('editor',invalid(editor,'size'))
  await revert(editor,8)
  await app.resize([500,620])
  await wait(()=>innerWidth===500&&innerHeight===620)
  await delay(320)
  await edit(terminal,65)
  await validate(terminal,'size')
  await snap('terminal',invalid(terminal,'size'))
  await app.eval(id=>document.getElementById(id).focus(),terminal)
  await app.key('Escape')
  await gone(invalid(terminal,'size'))
  await expectValue(terminal,64)
  await focused(terminal)
  await snap('restored',row(terminal))
  await app.resize([1100,720])
  await delay(320)
  await edit(family,'   ')
  await validate(family,'family')
  await snap('family',invalid(family,'family'))
  await revert(family,'monospace')
  assert.equal(await writes(),count)
  await edit(editor,23,false)
  await writeFile(path,JSON.stringify({...await disk(),[editor]:20}))
  await visible(invalid(editor,'changed'))
  await expectValue(editor,23)
  await focused(editor)
  await snap('changed',invalid(editor,'changed'))
  await revert(editor,20)
  assert.equal(await writes(),count)
  assert.equal((await disk())[editor],20)
  await writeFile(marker,'')
  await edit(terminal,16)
  await snap('save',feedback(terminal)+' '+field+'[data-outcome=unchanged]')
  await expectValue(terminal,16)
  await diagnostics(field,'preferences:save')
  assert.equal((await disk())[terminal],64)
  await unlink(marker)
  await retry(field)
  await visible('.page-header [data-save-state=saved]')
  await gone(field)
  assert.equal((await disk())[terminal],16)
  await writeFile(marker,'')
  await enter('[data-restore="terminal.integrated.fontSize"]')
  await snap('reset',reset)
  assert.equal((await disk())[terminal],16)
  await unlink(marker)
  await retry(reset)
  await gone(reset)
  await expectValue(terminal,13)
  assert.equal((await disk())[terminal],undefined)
  await app.restart()
  await app.resize([1100,720])
  await delay(320)
  await open()
  await expectValue(editor,20)
  await expectValue(terminal,13)
  await gone('.settings-issue,.preference-invalid')
  await snap('reopened',row(terminal))
})
