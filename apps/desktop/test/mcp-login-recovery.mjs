import assert from 'node:assert/strict'
import {writeFile,mkdir,unlink} from 'node:fs/promises'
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
const issue=action=>'.mcp-access-issue[data-operation="mcp.'+action+'"]'
const login=issue('login')
const resource=issue('resource')
const toggle=issue('toggle')
const start='[data-mcp-login]:enabled'
const link=detail+' a[href]'
const change='[data-mcp-toggle]:enabled'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`MCP access recovery · ${locale}`,async t=>{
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
    const {target}=await call('session.create',{provider,accessMode:'full-access'})
    await wait(n=>document.querySelectorAll('.nav-session').length===n+1,count)
    await app.eval(()=>Array.from(document.querySelectorAll('.nav-session')).at(-1).click())
    await wait((s,id)=>document.querySelector(s)?.id.includes(id),field,target.sessionId)
    return target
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
  await writeFile(join(app.dir,'mcp-access'),'')
  const result=join(app.dir,'mcp-login-result')
  const target=await session('codex')
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'login',calls:[],connections:[]}
    window.accessTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload}=request
      if(action==='chat.send')fail('EACCES')
      if(action!=='chat.codexComposer'||!payload.action.startsWith('mcp.'))return api.command(request)
      const op=payload.action.slice(4)
      state.calls.push(payload)
      if(op===state.mode)fail('EACCES')
      if(op==='list'&&state.mode==='lost')fail('serviceDisconnected')
      const response=await api.command(request)
      if(op==='list')state.connections.push(response.context.connectionId)
      if(op==='login'&&state.mode==='invalid')return {...response,url:'https://user:SECRET@example.invalid/login'}
      if(op==='toggle'&&state.mode==='lost')fail('serviceDisconnected')
      return response
    }}
  })
  const mode=value=>app.eval(value=>{window.accessTest.mode=value},value)
  const state=()=>app.eval(()=>window.accessTest)
  const calls=async op=>(await state()).calls.filter(item=>item.action==='mcp.'+op)
  const active=value=>visible(selected+' [data-state="'+value+'"]')
  async function selectLogin(){
    await enter(option+':nth-of-type(2)')
    await active('authenticationRequired')
    await visible(start)
  }
  async function review(selector){
    await enter(selector+' button:enabled')
    await gone(selector)
  }
  await open()
  await active('connected')
  await selectLogin()
  await enter(start)
  await snap('login',login+'[data-outcome=unchanged]')
  await diagnostics(login,'mcp.login')
  assert.doesNotMatch(messages.details,/https?:|example\.invalid|fixture-login/)
  await app.resize([500,480])
  await snap('compact',login)
  await app.resize([1100,720])
  await review(login)
  assert.equal((await calls('login')).length,1)
  await mode('invalid')
  await enter(start)
  await snap('invalid',login+'[data-outcome=unknown]')
  await gone(link)
  await mode('normal')
  await enter(login+' button:enabled')
  await visible(login+'[data-outcome=unchanged]')
  await review(login)
  assert.equal((await calls('login')).length,2)
  await writeFile(result,'failed')
  await enter(start)
  await visible(link)
  await snap('failed',login+'[data-outcome=unchanged]')
  await gone(link)
  await unlink(result)
  await review(login)
  await enter(start)
  await snap('link',link)
  assert.equal(await app.eval(s=>document.querySelector(s).hostname,link),'example.invalid')
  const old=(await state()).connections.length
  await call('chat.reconnect',{provider:'codex'},target)
  await wait(count=>window.accessTest.connections.length>count,old)
  await active('connected')
  await selectLogin()
  await gone(link)
  await snap('reconnect',detail)
  await writeFile(result,'complete')
  await enter(start)
  await visible(link)
  await snap('complete','[data-login-complete]')
  await gone(link)
  await enter(option+':first-of-type')
  await active('connected')
  await enter(detail+' .agent-tabs button:nth-of-type(2)')
  await enter(detail+' .agent-tool summary')
  await mode('resource')
  await enter('[data-read-resource]:enabled')
  await snap('resource',resource)
  await mode('normal')
  await review(resource)
  assert.match(await snap('read','[data-resource-result]'),/Milestone 407/)
  const reads=await calls('resource')
  assert.equal(reads.length,2)
  assert.equal(reads[0].uri,reads[1].uri)
  await enter(detail+' .agent-tabs button:nth-of-type(3)')
  await mode('toggle')
  await enter(change)
  await snap('toggle',toggle+'[data-outcome=unchanged]')
  await active('connected')
  await review(toggle)
  assert.equal((await calls('toggle')).length,1)
  await mode('lost')
  await enter(change)
  await snap('unknown',toggle+'[data-outcome=unknown]')
  await mode('normal')
  await review(toggle)
  await active('disabled')
  await snap('disabled',detail)
  const writes=await calls('toggle')
  assert.equal(writes.length,2)
  assert.ok(writes.every(p=>p.name==='fixture-notes'&&p.expectedEnabled===true&&p.enabled===false&&p.expectedVersion==='fixture-enabled'))
  assert.equal((await calls('login')).length,5)
  await close()
  await app.restart()
  await app.resize([1100,720])
  await wait((s,id)=>document.querySelector(s)?.id.includes(id),field,target.sessionId)
  await open()
  await active('disabled')
  await gone(link)
  await snap('reopened',detail)
  await close()
})
