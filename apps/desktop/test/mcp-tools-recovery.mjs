import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const field='.composer-field textarea'
const mcp='dialog.agent-panel.agent-mcp'
const option=mcp+' .agent-list [role=option]'
const tool='.agent-tool[data-tool-name=lookup]'
const writeTool='.agent-tool[data-tool-name=publish]'
const args=tool+' textarea'
const run=tool+' [data-read-tool]:enabled:not([aria-disabled=true])'
const invalid='.agent-panel .recovery-list .mcp-tool-invalid'
const issue='.agent-panel .recovery-list .mcp-tool-issue'
const result=tool+' [data-tool-result]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`MCP tool recovery · ${locale}`,async t=>{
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
  await writeFile(join(app.dir,'mcp-tools'),'')
  await session('codex')
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'denied',calls:[]}
    window.toolTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload}=request
      if(payload.action==='mcp.list'&&state.two){
        const response=await api.command(request)
        const [server]=response.servers??response.data.servers
        server.tools.push({...server.tools[0],name:'findReport'})
        return response
      }
      if(action==='chat.send')fail('EACCES')
      if(action==='chat.codexComposer'&&payload.action==='mcp.tool'){
        state.calls.push(payload)
        if(state.mode==='denied')fail('EACCES')
        const response=await api.command(request)
        if(state.mode==='failed')return {...response,isError:true,contents:[{text:'SECRET /private-folder/'}]}
        if(state.mode==='invalid')return {context:response.context,content:'SECRET'}
        if(state.mode==='lost')fail('serviceDisconnected')
        if(state.mode==='hold')await new Promise(resolve=>{window.releaseTool=resolve})
        return response
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.toolTest.mode=value},value)
  const calls=()=>app.eval(()=>window.toolTest.calls)
  const trace=async()=> (await readFile(join(app.dir,'agent-transport.jsonl'),'utf8')).trim().split('\n').map(line=>JSON.parse(line))
  const value=text=>wait((s,v)=>document.querySelector(s)?.value===v,args,text)
  const focused=()=>wait(s=>document.activeElement===document.querySelector(s),args)
  async function input(text){
    await app.eval(s=>{const node=document.querySelector(s);node.focus();node.select()},args)
    await app.type(text)
    await value(text)
  }
  async function reject(text,key){
    await input(text)
    await enter(run)
    await visible(invalid)
    await focused()
    await value(text)
    if(key)await snap(key,invalid)
    assert.equal((await calls()).length,0)
  }
  async function review(){
    const count=(await calls()).length
    await enter(issue+' button:enabled')
    await gone(issue)
    await focused()
    assert.equal((await calls()).length,count)
  }
  async function expand(){
    await visible(tool)
    if(!await app.eval(s=>document.querySelector(s).open,tool))await enter(tool+' summary')
    await visible(tool+'[open]')
  }
  await open()
  await expand()
  await reject('{"id":','syntax')
  await reject('[]','object')
  await reject('null')
  await reject('{}','required')
  await reject('{"id":"407"}','type')
  assert.ok(!(await trace()).some(row=>row.action==='mcp.tool'))
  const first='{"id":407}',second='{"id":408}',third='{"id":409}'
  await input(first)
  await gone(invalid)
  await enter(run)
  await snap('denied',issue+'[data-outcome=unchanged]')
  await diagnostics(issue,'mcp.tool')
  assert.doesNotMatch(messages.details,/407|fixture-reports|lookup|Milestone/)
  await app.resize([500,480])
  await snap('compact',issue)
  await app.resize([1100,720])
  await enter(`${tool} summary`)
  await gone(`${tool}[open]`)
  await review()
  await visible(`${tool}[open]`)
  await value(first)
  await enter('.agent-tabs button:nth-of-type(2)')
  await gone(tool)
  await enter('.agent-tabs button:first-of-type')
  await expand()
  await value(first)
  await enter(option+':nth-of-type(2)')
  await gone(tool)
  await enter(option+':first-of-type')
  await expand()
  await value(first)
  for(const [key,outcome] of [['failed','unchanged'],['invalid','unknown'],['lost','unknown']]){
    await mode(key)
    await enter(run)
    await snap(key,issue+'[data-outcome='+outcome+']')
    await gone(result)
    await review()
    await value(first)
  }
  await mode('normal')
  await enter(run)
  assert.match(await snap('read',result),/Milestone 407/)
  await input(second)
  await gone(result)
  await snap('edited',tool)
  await mode('hold')
  await enter(run)
  await wait(()=>typeof window.releaseTool==='function')
  await gone(run)
  await input(third)
  await app.eval(()=>window.releaseTool())
  await snap('stale','[data-tool-stale]')
  await gone(result)
  await value(third)
  await mode('normal')
  await enter(run)
  await gone('[data-tool-stale]')
  assert.match(await snap('recovered',result),/Milestone 409/)
  await enter(tool+' summary')
  await enter(writeTool+' summary')
  await snap('restricted',writeTool+'[open]')
  await gone(writeTool+' [data-read-tool]')
  await gone(writeTool+' textarea')
  const sent=await calls()
  assert.deepEqual(sent.map(call=>call.arguments.id),[407,407,407,407,407,408,409])
  for(const call of sent){
    assert.equal(call.tool,'lookup')
    assert.equal(call.name,'fixture-reports')
    assert.equal(call.expectedSchema.properties.id.type,'integer')
    assert.deepEqual(call.expectedSchema.required,['id'])
  }
  await close()
  await open()
  await expand()
  await value('{}')
  await gone(result)
  await snap('reopened',tool)
  await close()
  assert.equal((await trace()).filter(row=>row.action==='mcp.tool').length,6)

  await app.eval(()=>{window.toolTest.two=true})
  await mode('denied')
  await open()
  await expand()
  await input(first)
  await enter(run)
  await visible(`${issue} button:focus`)
  const other='.agent-tool[data-tool-name=findReport]'
  await enter(`${other} summary`)
  await app.eval(s=>{const field=document.querySelector(s);field.focus();field.select()},`${other} textarea`)
  await app.type(second)
  await enter(`${other} [data-read-tool]`)
  await visible(`${issue} [aria-label="findReport"] button:first-child:focus`)
  assert.deepEqual(await app.eval(s=>Array.from(document.querySelectorAll(`${s} .notice-title`),el=>el.textContent),issue),['lookup','findReport'])
  await snap('two',`${mcp} .recovery-list:has(.mcp-tool-issue)`)
  await app.key('Enter')
  await visible(`${other} textarea:focus`)
  await gone(`${issue} [aria-label="findReport"]`)
  await value(first)
  assert.equal(await app.eval(s=>document.querySelector(s).value,`${other} textarea`),second)
  await review()
  assert.deepEqual((await calls()).slice(sent.length).map(call=>call.tool),['lookup','findReport'])
  await close()
})
