import {unobstructed} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {writeFile,mkdir,unlink,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {readConfig} from '@mirai/contracts/jsonc'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const scope='.session-models '
const modelKey='mirai.sessions.defaultModel.claude'
const effortKey='mirai.sessions.defaultEffort.claude'
const access='mirai.sessions.accessMode'
const tools='mirai.sessions.toolCalls'
const agent='mirai.sessions.defaultAgent'
const defaults={[agent]:'claude',[access]:'ask-for-approval',[tools]:'expanded',[modelKey]:'opus',[effortKey]:'high'}
const opus=scope+'[data-model=opus][data-selected=true]'
const level=id=>scope+'[data-effort='+id+']'
const detect=scope+'[data-agent-detect-retry]:enabled'
const detection=action=>'.recovery-list .agent-detection-issue[data-operation="providers.'+action+'"]'
const models='.recovery-list .guide-model-error'
const missing=scope+'[data-unavailable=model]'
const effort=scope+'[data-unavailable=effort]'
const issue=id=>'.session-issue[data-field="'+id+'"] .settings-issue[data-place=field]'
const reset='.settings-issue[data-place=reset]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Session defaults recovery · ${locale}`,async t=>{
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
      if(!el.closest('.recovery-list'))el.scrollIntoView({block:'center',behavior:'instant'})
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
  const path=join(app.dir,'electron','settings.json')
  const marker=join(app.dir,'fail-preference-save')
  const disk=async()=>readConfig(await readFile(path,'utf8'))
  async function section(name){
    const nav='[data-settings-page="'+name+'"]'
    await enter(nav)
    await visible(nav+'[aria-current=page]')
  }
  async function preserved(overrides={}){
    const saved=await disk()
    for(const [id,value] of Object.entries({...defaults,...overrides}))assert.equal(saved[id],value,id)
  }
  const retry=selector=>enter(selector+' button:enabled')
  const selected=async value=>{
    await visible(opus)
    await visible(level(value)+'[aria-checked=true][aria-disabled=false]')
  }
  const view=async()=>{
    await enter('.rail-settings')
    await section('sessions')
    await selected('high')
    await visible(scope+'[data-filter=claude][aria-pressed=true]')
    await wait(id=>document.getElementById(id)?.value==='ask-for-approval',access)
  }
  await visible('.rail-settings')
  await writeFile(path,JSON.stringify({...await disk(),...defaults}))
  await delay(400)
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'ok',writes:0}
    window.sessionProbe=state
    const fail=()=>{throw Object.assign(Error('SECRET /private-folder/'),{code:'serviceDisconnected'})}
    window.mirai={...api,
      savePreferenceFile:async(...args)=>{
        state.writes++
        const result=await api.savePreferenceFile(...args)
        if(state.mode==='lost')fail()
        return result
      },
      openPreferences:async(...args)=>{
        if(state.mode==='lost')fail()
        return api.openPreferences(...args)
      },
      command:async request=>{
        const {action,payload}=request
        const mode=state.mode
        if(action==='providers.detect'&&mode==='detect'||action==='providers.status'&&mode==='status')fail()
        if(action!=='providers.models'||payload.provider!=='claude'||payload.catalogPolicy==='snapshot')return api.command(request)
        if(mode==='models')fail()
        const result=await api.command(request)
        const now=Date.now()
        const models=result.models.filter(row=>mode!=='missing'||row.value!=='opus')
          .map(row=>mode==='effort'&&row.value==='opus'?{...row,efforts:['medium'],defaultEffort:'medium'}:row)
        return {...result,models,catalogConfirmedAt:now,effortConfirmedAt:{...result.effortConfirmedAt,opus:now}}
      }}
  })
  const mode=value=>app.eval(value=>{window.sessionProbe.mode=value},value)
  const writes=()=>app.eval(()=>window.sessionProbe.writes)
  await view()
  await snap('before',opus)
  await mode('status')
  await snap('status',detection('status'))
  await mode('ok')
  await gone(detection('status'))
  await mode('detect')
  await enter(detect)
  await snap('detect',detection('detect'))
  await mode('ok')
  await enter(detect)
  await gone(detection('detect'))
  await selected('high')
  await section('preferences')
  await mode('models')
  await section('sessions')
  await snap('models',models)
  await diagnostics(models,'providers.models')
  await visible(opus+' .picker-model-select[aria-disabled=true]')
  await mode('missing')
  await retry(models)
  await gone(models)
  await snap('missing',missing)
  await preserved()
  await mode('effort')
  await retry(missing)
  await snap('effort',effort)
  await preserved()
  await mode('ok')
  await retry(effort)
  await gone(effort)
  await selected('high')
  assert.equal(await writes(),0)

  await writeFile(marker,'')
  await enter(level('medium')+'[aria-disabled=false]')
  await snap('save',issue(effortKey)+'[data-outcome=unchanged]')
  await preserved()
  await unlink(marker)
  await retry(issue(effortKey))
  await visible(".page-header [data-save-state=saved]")
  await selected('medium')
  await preserved({[effortKey]:'medium'})
  await writeFile(marker,'')
  await enter('[data-restore="'+effortKey+'"]:enabled')
  await snap('reset',reset)
  await preserved({[effortKey]:'medium'})
  await unlink(marker)
  await retry(reset)
  await gone(reset)
  await selected('default')
  await preserved({[effortKey]:undefined})
  await enter(level('high'))
  await selected('high')
  await preserved()

  const count=await writes()
  await mode('lost')
  await app.eval(id=>{
    const select=document.getElementById(id)
    select.value='hidden'
    select.dispatchEvent(new Event('change',{bubbles:true}))
  },tools)
  await visible(issue(tools)+'[data-outcome=unknown]')
  await app.resize([500,620])
  await wait(()=>innerWidth===500&&innerHeight===620)
  await delay(320)
  await snap('unknown',issue(tools))
  assert.equal(await app.eval(s=>{
    const list=document.querySelector(s).closest('.recovery-list')
    return list.scrollTop===0&&list.scrollHeight<=list.clientHeight+1
  },issue(tools)),true,'Show the field name and both actions together')
  await mode('ok')
  await retry(issue(tools))
  await gone(issue(tools))
  await visible('.page-header [data-save-state=saved]')
  assert.equal(await writes(),count+1)
  await preserved({[tools]:'hidden'})
  await app.restart()
  await app.resize([1100,720])
  await delay(320)
  await view()
  await wait(id=>document.getElementById(id)?.value==='hidden',tools)
  await gone('.settings-issue,.agent-detection-issue,.guide-model-error,.session-models [data-unavailable]')
  await snap('reopened',level('high'))
  await preserved({[tools]:'hidden'})
})
