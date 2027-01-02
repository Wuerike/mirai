import {checkActionHovers} from '../review/action-hover.mjs'
import {reachable} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {readConfig} from '@mirai/contracts/jsonc'
import {writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const current='.nav-activity[data-current=true]'
const field=current+' .nav-activity-row .session-rename input'
const issue='.recovery-list .activity-rename-issue'
const title=current+' .nav-activity-title'
const link=current+' .nav-activity-link'
const context='.recovery-list .tab-creation-error'
const order='.sidebar-order-issue[data-operation="sidebar.order.save"]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Sidebar recovery · ${locale}`,async t=>{
  const app=await desktop(t,'picker',{locale,visible:true})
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
      return {text:el.innerText,count:document.querySelectorAll(s).length,
        fits:box.top>=-1&&box.left>=-1&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1}
    },selector)
    assert.equal(result.count,1,code)
    assert.ok(result.fits,code)
    assert.doesNotMatch(await app.eval(()=>document.body.innerText),/SECRET|private-folder/)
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
    for(const name of [initial,draft,other])assert.ok(!text.includes(name))
    assert.doesNotMatch(text,/SECRET|private-folder|mirai-desktop-test|portal-clientes|customer-portal/)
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
  const initial=pt?'Portal de clientes':'Customer portal'
  const draft=pt?'Atualizar navegação':'Update navigation'
  const other=pt?'Revisão compartilhada':'Shared review'
  const call=(action,payload={},target=app.scope)=>app.eval(request=>window.mirai.command(request),command(action,target,payload))
  const name=async()=>(await call('workspace.name')).title
  async function menu(){
    await app.eval(s=>document.querySelector(s).focus(),link)
    await app.chord('Shift+F10')
    await visible('.context-menu:popover-open button:focus')
  }
  async function edit(){
    await menu()
    await app.key('End')
    await app.chord('ArrowUp')
    await app.key('Enter')
    await visible(field+':focus')
    await app.selectAll()
    await app.type(draft)
    await app.key('Enter')
  }
  const checkDraft=async()=>assert.equal(await app.eval(s=>document.querySelector(s).value,field),draft)
  const rows=()=>app.eval(()=>Array.from(document.querySelectorAll('.nav-activity-title'),el=>el.textContent))
  await visible(link)
  const settings=await app.eval(async()=>(await window.mirai.openPreferences('{}','[]',false)).settings)
  const next=JSON.stringify({...readConfig(settings),'mirai.activities.openPosition':'top'})
  await app.eval((base,next)=>window.mirai.savePreferenceFile('settings',base,next),settings,next)
  await call('workspace.rename',{previousTitle:await name(),title:initial})
  for(const text of pt?['Pagamentos','Relatórios']:['Payments','Reports']){
    await call('workspace.create',{title:text,selection:[],accessMode:'full-access'},{environmentId:app.scope.environmentId})
  }
  await visible('.nav-other-activities')
  await wait(()=>document.querySelectorAll('.nav-activity-title').length===3)
  await wait((s,text)=>document.querySelector(s)?.textContent===text,title,initial)
  await t.test('Atividades · hover e cores forçadas distinguem gerenciar e renomear',()=>{
    const inactive='.nav-activity:not([data-current]) .nav-activity-row'
    const active=current+' .nav-activity-row'
    return checkActionHovers(app,wait,[
      [inactive,inactive+' [data-activity-manage]'],
      [inactive,inactive+' [data-rename-item]'],
      [active,active+' [data-activity-manage]'],
    ])
  })
  await snap('before',title)
  await app.eval(other=>{
    const api=window.mirai
    const test={mode:'deny',writes:[],checks:0,creates:[],blockOrder:true}
    window.sidebarTest=test
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code,args:['SECRET']})}
    const save=Storage.prototype.setItem
    Storage.prototype.setItem=function(key,value){
      if(test.blockOrder&&key==='mirai.activityOrder.v1')fail('EACCES')
      return save.call(this,key,value)
    }
    window.mirai={...api,command:async request=>{
      if(request.action==='workspace.rename'){
        test.writes.push(request.payload)
        if(test.mode==='deny')fail('invalidTitle')
        if(test.mode==='race')await api.command({...request,operationId:crypto.randomUUID(),payload:{...request.payload,title:other}})
        const reply=await api.command(request)
        if(test.mode==='lose'){
          test.mode='offline'
          fail('serviceDisconnected')
        }
        return reply
      }
      if(request.action==='workspace.name'){
        test.checks++
        if(test.mode==='offline')fail('serviceDisconnected')
      }
      if(request.action==='session.create'||request.action==='terminal.create'){
        test.creates.push(request.action)
        fail(request.action==='session.create'?'invalidAgent':'activityFolderUnavailable')
      }
      return api.command(request)
    }}
  },other)
  const mode=value=>app.eval(value=>{window.sidebarTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.sidebarTest)
  await edit()
  await snap('refused',issue+'[data-outcome=unchanged]')
  await enter('.activity-rail button:nth-of-type(2):enabled')
  await gone(field)
  await enter('.activity-rail button:first-child')
  await visible(issue)
  await gone(field+':focus')
  await checkDraft()
  assert.equal(await name(),initial)
  await diagnostics(issue,'workspace.rename')
  await app.resize([500,480])
  await delay(200)
  if(await app.eval(()=>document.querySelector('#navigation-panel').hidden))await enter('button[aria-controls=workspace-navigation]')
  await visible(issue)
  await reachable(app,issue+' button:enabled')
  await snap('compact',issue)
  await app.resize([1100,720])
  await delay(200)
  await app.eval(s=>document.querySelector(s).focus(),field)
  await app.key('Escape')
  await visible(link+':focus')
  assert.equal(await name(),initial)
  await mode('race')
  await edit()
  await snap('changed',issue+'[data-outcome=changed]')
  await checkDraft()
  assert.equal(await name(),other)
  await enter(issue+' button:enabled')
  await visible(field+':focus')
  await checkDraft()
  assert.equal((await snapshot()).writes.length,2)
  await mode('lose')
  await app.key('Enter')
  const pending=issue+'[data-outcome=unknown]'
  await snap('uncertain',pending)
  await checkDraft()
  const {writes,checks}=await snapshot()
  assert.equal(writes.length,3)
  assert.equal(writes.at(-1).previousTitle,other)
  await enter(pending+' button:enabled')
  await wait(n=>window.sidebarTest.checks>n,checks)
  await visible(pending)
  await mode('normal')
  await enter(pending+' button:enabled')
  await wait((s,text)=>document.querySelector(s)?.textContent===text,title,draft)
  await snap('recovered',title)
  assert.equal(await name(),draft)
  assert.equal((await snapshot()).writes.length,3)
  const tabs=(await call('tabs.read')).tabs
  for(const key of ['session','terminal']){
    await menu()
    if(key==='terminal')await app.chord('ArrowDown')
    await app.key('Enter')
    await snap(key,context)
    await gone('.context-menu:popover-open')
    await enter(context+' button:first-child')
    await gone(context)
  }
  assert.deepEqual((await snapshot()).creates,['session.create','terminal.create'])
  assert.deepEqual((await call('tabs.read')).tabs,tabs)
  const [fixed,a,b]=await rows()
  assert.equal(fixed,draft)
  await app.eval(()=>document.querySelector('.nav-activity-link[draggable=true]').focus())
  await app.chord('Alt+ArrowDown')
  await snap('order',order)
  assert.deepEqual(await rows(),[fixed,b,a])
  await app.eval(()=>{window.sidebarTest.blockOrder=false})
  await enter(order+' button:enabled')
  await gone(order)
  await snap('ordered','.nav-other-activities')
  assert.deepEqual(await rows(),[fixed,b,a])
  await app.restart()
  await app.resize([1100,720])
  await wait(()=>document.querySelectorAll('.nav-activity-title').length===3)
  await visible('.nav-other-activities')
  await snap('reopened',title)
  assert.deepEqual(await rows(),[fixed,b,a])
  assert.equal(await name(),draft)
  await gone(order)
  await gone(issue)
})
