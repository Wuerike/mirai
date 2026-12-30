import {reachable} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const field='.composer-field textarea'
const skills='dialog.agent-panel.agent-skills'
const search=skills+' .agent-filter input[type=search]'
const option=skills+' .agent-list [role=option]'
const selected=option+'[aria-selected=true]'
const refresh=skills+' footer button:first-child[aria-busy=false]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Skills panel recovery · ${locale}`,async t=>{
  const app=await desktop(t,'native-commands',{locale,visible:true})
  await app.resize([1100,720])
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
  const pt=locale==='pt-BR'
  const call=(action,payload={},target=app.scope)=>app.eval(request=>window.mirai.command(request),command(action,target,payload))
  await visible('.workspace-tab')
  await call('workspace.rename',{title:pt?'Portal de clientes':'Customer portal'})
  await visible(field+':enabled')
  const path=join(app.dir,'audit','SKILL.md')
  const audit={name:'audit',path,scope:'user',description:pt?'Revisar o projeto':'Review the project'}
  const file=join(app.dir,'codex-composer-skills')
  await writeFile(file,JSON.stringify([audit]))
  await writeFile(join(app.dir,'native-commands-claude'),JSON.stringify([
    {name:'review',description:pt?'Revisar alterações':'Review changes',argumentHint:''},
  ]))
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'native',native:[],skills:0,sends:0}
    window.skillsTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    const original=navigator.clipboard.writeText.bind(navigator.clipboard)
    navigator.clipboard.writeText=async text=>{
      if(state.mode==='copy')throw new DOMException('SECRET','NotAllowedError')
      await original(text)
    }
    window.mirai={...api,command:async request=>{
      const {action,payload}=request
      if(action==='chat.send'){state.sends++;fail('EACCES')}
      if(action==='chat.commands'&&payload.includeSkills){
        state.native.push(payload.provider)
        if(state.mode==='native')fail('agentNativeCommandUnavailable')
      }
      if(action==='chat.codexComposer'&&payload.action==='skills.list'){
        state.skills++
        if(state.mode==='codex')fail('codexComposerUnavailable')
        if(state.mode==='stale')fail('serviceDisconnected')
        const result=await api.command(request)
        if(state.mode==='partial')return {...result,errors:2}
        if(state.mode==='invalid')return {...result,skills:[{name:'SECRET',path:null}]}
        return result
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.skillsTest.mode=value},value)
  const state=()=>app.eval(()=>window.skillsTest)
  async function session(provider){
    const count=await app.eval(()=>document.querySelectorAll('.nav-session').length)
    const {target}=await call('session.create',{provider,accessMode:'ask-for-approval'})
    await wait(n=>document.querySelectorAll('.nav-session').length===n+1,count)
    await app.eval(()=>Array.from(document.querySelectorAll('.nav-session')).at(-1).click())
    await wait((s,id)=>document.querySelector(s)?.id.includes(id),field,target.sessionId)
  }
  async function open(){
    await app.eval(s=>document.querySelector(s).focus(),field)
    await app.type('/skills')
    await wait(s=>document.querySelector(s)?.value==='/skills',field)
    await app.key('Enter')
    await visible(skills)
  }
  async function close(){
    await app.key('Escape')
    await gone(skills)
    await wait(s=>document.activeElement===document.querySelector(s)&&document.activeElement.value==='',field)
  }
  async function select(){
    await visible(option)
    await app.eval(s=>document.querySelector(s).focus(),search)
    await app.chord('ArrowDown')
    await wait(s=>document.activeElement===document.querySelector(s),option)
    if(await app.eval(s=>!!document.querySelector(s),selected))return
    await app.key('Enter')
    await visible(selected)
  }
  const issue=action=>'.skills-issue[data-operation="'+action+'"]'
  const native=issue('chat.commands')
  const codex=issue('skills.list')
  const copy=issue('clipboard.writeText')
  const insert='[data-insert-skill]'
  const clipboard='[data-copy-skill]'
  const empty='.agent-list [data-empty-skills]'
  await open()
  await snap('native',native)
  await gone(empty)
  await diagnostics(native,'chat.commands')
  await app.resize([500,480])
  await snap('compact',native)
  await reachable(app,'.agent-panel footer button')
  await app.resize([1100,720])
  await mode('normal')
  await enter(native+' button:enabled')
  await gone(native)
  await visible(option)
  await app.eval(s=>document.querySelector(s).focus(),search)
  await app.type('zzz')
  await snap('filtered',empty)
  await gone(native)
  await gone(option)
  await close()
  await session('opencode')
  await open()
  await snap('restricted','[data-skills-restricted]')
  await gone(option)
  assert.ok(!(await state()).native.includes('opencode'))
  await close()
  await mode('codex')
  await session('codex')
  await open()
  await snap('codex',codex)
  await gone(empty)
  await app.eval(s=>document.querySelector(s).focus(),search)
  await app.type('aud')
  await mode('partial')
  await enter(codex+' button:enabled')
  await snap('partial',codex+'[data-partial=true]')
  await wait(s=>document.querySelector(s)?.value==='aud',search)
  await select()
  await visible(insert+':enabled')
  await mode('normal')
  await enter(codex+' button:enabled')
  await gone(codex)
  await visible(selected)
  await mode('stale')
  await enter(refresh)
  await snap('stale',codex+'[data-stale=true]')
  await visible('.agent-split[data-stale=true]')
  await visible(selected)
  await visible(insert+':disabled')
  await visible(clipboard+':disabled')
  await enter(selected)
  await visible(skills)
  await mode('invalid')
  await enter(codex+' button:enabled')
  await snap('invalid',codex+'[data-cause=invalidResponse]')
  await gone(empty)
  await mode('normal')
  await enter(codex+' button:enabled')
  await gone(codex)
  await wait(s=>document.querySelector(s)?.value==='aud',search)
  await select()
  const before=await app.clipboardText()
  await mode('copy')
  await enter(clipboard+':enabled')
  await snap('copy',copy)
  assert.equal(await app.clipboardText(),before)
  await mode('normal')
  await enter(copy+' button:enabled')
  await gone(copy)
  assert.equal(await app.clipboardText(),path)
  await snap('copied','.agent-detail .agent-actions')
  await writeFile(file,'[]')
  await enter(refresh)
  await gone(selected)
  await gone(insert)
  await gone(clipboard)
  await snap('removed',empty)
  await writeFile(file,JSON.stringify([audit]))
  await enter(refresh)
  await select()
  await enter(selected)
  await gone(skills)
  const inserted=()=>wait(s=>document.querySelector(s)?.value==='/audit ',field)
  await inserted()
  await wait(s=>document.activeElement===document.querySelector(s),field)
  await snap('inserted','.composer-field')
  assert.equal((await state()).sends,0)
  await app.restart()
  await app.resize([1100,720])
  await inserted()
  await snap('reopened','.composer-field')
  await gone('.user-bubble')
})
