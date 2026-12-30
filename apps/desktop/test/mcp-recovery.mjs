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
const mcp='dialog.agent-panel.agent-mcp'
const option=mcp+' .agent-list [role=option]'
const selected=option+'[aria-selected=true]'
const detail=mcp+' .agent-detail'
const refresh=mcp+' footer button[aria-busy=false]'
const issue=action=>mcp+' .recovery-list .mcp-issue[data-operation="'+action+'"]'
const native=issue('chat.agentMcp')
const codex=issue('mcp.list')+':not([data-cause^=mcpServer])'
const server=issue('mcp.list')+'[data-cause=mcpServerFailed]'
const reload=issue('mcp.reload')
const empty='[data-empty-mcp]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`MCP server recovery · ${locale}`,async t=>{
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
  async function session(provider){
    const count=await app.eval(()=>document.querySelectorAll('.nav-session').length)
    const {target}=await call('session.create',{provider,accessMode:'ask-for-approval'})
    await wait(n=>document.querySelectorAll('.nav-session').length===n+1,count)
    await app.eval(()=>Array.from(document.querySelectorAll('.nav-session')).at(-1).click())
    await wait((s,id)=>document.querySelector(s)?.id.includes(id),field,target.sessionId)
  }
  async function open(){
    await app.eval(s=>document.querySelector(s).focus(),field)
    await app.type('/mcp')
    await wait(s=>document.querySelector(s)?.value==='/mcp',field)
    await app.key('Enter')
    await visible(mcp)
  }
  async function close(){
    await app.key('Escape')
    await gone(mcp)
    await wait(s=>document.activeElement===document.querySelector(s)&&document.activeElement.value==='',field)
  }
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'native',reads:0,reloads:[],unexpected:[]}
    window.mcpTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload}=request
      if(action==='chat.send'||action==='chat.codexComposer'&&payload.action.startsWith('mcp.')&&
        !['mcp.list','mcp.reload'].includes(payload.action)){
        state.unexpected.push(payload.action??action)
        fail('EACCES')
      }
      if(action==='chat.agentMcp'){
        if(state.mode==='native')fail('agentMcpReadFailed')
        const result=await api.command(request)
        return payload.provider==='opencode'?{...result,profileOnly:true}:result
      }
      if(action==='chat.codexComposer'&&payload.action==='mcp.reload'){
        state.reloads.push(payload.connectionId)
        const result=await api.command(request)
        if(state.mode==='lost')fail('serviceDisconnected')
        return result
      }
      if(action==='chat.codexComposer'&&payload.action==='mcp.list'){
        state.reads++
        if(state.mode==='codex')fail('codexComposerUnavailable')
        if(state.mode==='offline')fail('serviceDisconnected')
        const result=await api.command(request)
        const server=result.servers[0]
        const healthy={...server,state:'connected'}
        if(state.mode==='partial')return {...result,servers:[healthy],partial:true}
        if(state.mode==='invalid')return {...result,servers:[{name:'SECRET',tools:null}]}
        if(state.mode==='empty')return {...result,servers:[]}
        if(state.mode==='normal')return {...result,servers:[healthy]}
        return {...result,servers:[
          {...server,error:'SECRET /private-folder/'},
          {...server,name:'fixture-archive',state:'disabled'},
          result.servers[2],
          result.servers[1],
        ]}
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.mcpTest.mode=value},value)
  const state=()=>app.eval(()=>window.mcpTest)
  const active=value=>visible(selected+' [data-state="'+value+'"]')
  async function next(value){
    await app.eval(s=>document.querySelector(s).focus(),selected)
    await app.chord('ArrowDown')
    await app.key('Enter')
    await active(value)
  }
  await open()
  await visible(native)
  await reachable(app,native+' button:enabled')
  await snap('native',native)
  await gone(empty)
  await diagnostics(native,'chat.agentMcp')
  await app.resize([500,480])
  await visible(native)
  await reachable(app,native+' button:enabled')
  await snap('compact',native)
  await app.resize([1100,720])
  await mode('normal')
  await enter(native+' button:enabled')
  await gone(native)
  await active('connected')
  await close()
  await session('opencode')
  await open()
  await active('configured')
  await snap('profile',detail)
  await close()
  await mode('codex')
  await session('codex')
  await open()
  await snap('codex',codex)
  await gone(empty)
  await mode('partial')
  await enter(codex+' button:enabled')
  await snap('partial',codex+'[data-partial=true]')
  await active('connected')
  await mode('servers')
  await enter(codex+' button:enabled')
  await gone(codex)
  await active('failed')
  await snap('failed',server)
  await next('disabled')
  await gone(server)
  await snap('disabled',detail)
  await next('notStarted')
  await snap('stopped',detail)
  await next('authenticationRequired')
  await visible(detail+' .agent-actions button:enabled')
  await mode('lost')
  await enter(refresh)
  await snap('reload',reload)
  const lost=await state()
  assert.equal(lost.reloads.length,1)
  assert.ok(lost.reloads[0])
  await mode('offline')
  await enter(reload+' button:enabled')
  await snap('stale',codex+'[data-stale=true]')
  await visible('.agent-split[data-stale=true]')
  await active('authenticationRequired')
  await gone(detail+' .agent-actions button:enabled')
  await mode('invalid')
  await enter(codex+' button:enabled')
  await snap('invalid',codex)
  await gone(empty)
  await mode('normal')
  await enter(codex+' button:enabled')
  await gone(codex)
  await gone(reload)
  await active('connected')
  await snap('recovered',detail)
  const checked=await state()
  assert.equal(checked.reads,lost.reads+3)
  assert.deepEqual(checked.reloads,lost.reloads)
  assert.deepEqual(checked.unexpected,[])
  await mode('empty')
  await enter(refresh)
  await snap('empty',empty)
  await gone(option)
  await gone('.mcp-issue')
  assert.equal((await state()).reloads.length,2)
  await close()
  await mode('normal')
  await open()
  await active('connected')
  await snap('reopened',detail)
  await close()
  assert.equal((await state()).reloads.length,2)
  assert.deepEqual((await state()).unexpected,[])
})
