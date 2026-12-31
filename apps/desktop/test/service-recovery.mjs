import {keyboardRecovery,coveredControls,focusedRecovery,recoveryContrast,unobstructed} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {mkdir,unlink,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {PROTOCOL_VERSION} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

await buildFixtures()
const output=process.env.MIRAI_TAB_CAPTURES
const causes=['connectionClosed','databaseBelongsToAnotherEnvironment','environmentUnavailable','unknownOperation',
  'incompatibleDatabaseVersion','incompatibleServiceVersion','invalidEvent','invalidEventPage',
  'invalidEventSequenceOrEnvironment','invalidServiceProcess','reopenMiraiToRestartTheServiceAndApply',
  'serviceDisconnected','serviceExitedDuringStartup','serviceIdentificationUnavailable','targetBelongsToAnotherEnvironment',
  'theServiceChangedSinceConfirmationReopenMiraiAnd','theServiceHasNotAppliedTheUpdateYet',
  'theServiceRespondedForADifferentEnvironment','thisServiceVersionRequiresANewerMirai','timedOutLocatingTheService']
const notice='.recovery-list .service-recovery'
const current='.activity-folder-state'
const field='.composer-field textarea'
for(const locale of ['pt-BR','en-US'])test(`Service recovery · ${locale}`,async t=>{
  const messages={}
  if(output)await mkdir(join(output,locale),{recursive:true})
  const pt=locale==='pt-BR'
  const title=pt?'Portal de clientes':'Customer portal'
  const other=pt?'Relatórios':'Reports'
  const draft=pt?'Revisar a navegação':'Review navigation'
  async function start(t,options){
    const app=await desktop(t,'scripted',{locale,visible:true,...options})
    await app.resize([1100,720])
    async function wait(predicate,...args){
      for(let i=0;i<200;i++){
        if(await app.eval(predicate,...args))return
        await delay(75)
      }
      assert.fail(predicate+' '+args.join(' ')+'\n'+await app.eval(()=>document.body.innerText.slice(-600)))
    }
    const visible=selector=>wait(s=>!!document.querySelector(s),selector)
    const gone=selector=>wait(s=>!document.querySelector(s),selector)
    async function enter(selector){
      await visible(selector)
      await app.eval(s=>document.querySelector(s).focus(),selector)
      await app.key('Enter')
    }
    async function snap(code,selector=notice){
      await visible(selector)
      await delay(210)
      const result=await app.eval(selector=>{
        const el=document.querySelector(selector),box=el.getBoundingClientRect()
        return {text:el.innerText,count:document.querySelectorAll(selector).length,
          fits:box.left>=0&&box.top>=0&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1}
      },selector)
      assert.equal(result.count,1,code)
      assert.ok(result.fits,code)
      assert.doesNotMatch(result.text,/SECRET|private-folder|Ambiente indisponível no ensaio/)
      messages[code]=result.text
      await unobstructed(app,code)
      if(output){
        await app.capture(join(output,locale,code+'.png'))
        await writeFile(join(output,locale,'messages.json'),JSON.stringify(messages,null,2))
      }
    }
    const call=(action,payload={},target=app.scope)=>app.eval(request=>window.mirai.command(request),
      {action,target,payload,version:PROTOCOL_VERSION,operationId:crypto.randomUUID()})
    return {app,call,wait,visible,gone,enter,snap}
  }

  await t.test('Subscription failures and local verification',async t=>{
    const {app,call,wait,visible,gone,enter,snap}=await start(t,{environmentUnavailable:true,secondaryAgents:'scripted'})
    await snap('home','.startup-offline .empty-state')
    await unlink(join(app.dir,'environment-unavailable'))
    await call('workspace.rename',{title})
    // Inject only disconnected stream frames. Real events and recovery still use the fixture service.
    await app.eval(()=>{
      const api=window.mirai
      window.cursors=[]
      window.disconnect={}
      window.mirai={...api,subscribe:(environmentId,after,receive)=>{
        window.cursors.push(after)
        let interrupted=false
        window.disconnect[environmentId]=code=>{
          interrupted=true
          receive({environmentId,events:[],connected:false,
            error:'SECRET /private-folder/',issue:{code,args:['SECRET /private-folder/']}})
        }
        return api.subscribe(environmentId,after,update=>{if(!interrupted)receive(update)})
      }}
    })
    await enter('.startup-offline button:enabled')
    await visible(field)
    // A failure in the other environment keeps this workspace mounted.
    const fail=code=>app.eval(code=>window.disconnect.secondary(code),code)
    const disconnect=code=>app.eval(code=>window.disconnect.test(code),code)
    const geometry=()=>app.eval(()=>['.workspace-tabs','.workspace-pane-content','.composer-field'].map(
      selector=>document.querySelector(selector).getBoundingClientRect().toJSON()))
    await app.eval(async()=>{await document.fonts.ready})
    const before=await geometry()
    for(const code of causes){
      await fail(code)
      await visible(notice+'[data-current=false]')
      await snap(code)
      assert.deepEqual(await geometry(),before,code)
      await visible(field)
      if(code==='invalidEventPage'){
        await enter(notice+' button:nth-of-type(2)')
        await visible('.tab-diagnostics')
        const preview=await app.eval(()=>document.querySelector('.tab-diagnostics').textContent)
        assert.equal(JSON.parse(preview).operation,'desktop.subscribe')
        assert.equal(JSON.parse(preview).cause,code)
        assert.doesNotMatch(preview,/SECRET|private-folder|Portal de clientes|Customer portal/)
        await enter('dialog .primary')
        await visible('dialog [role=status]')
        assert.equal(await app.clipboardText(),preview)
        await app.key('Escape')
        await gone('.tab-diagnostics')
      }
    }
    await app.resize([500,480])
    await fail('serviceDisconnected')
    await snap('compact')
    await recoveryContrast(app)
    const toggle='.shell > .recovery-layer > button'
    assert.equal(await app.eval(s=>{
      const button=document.querySelector(s)
      return !!button.ariaLabel&&!button.title
    },toggle),true)
    const compact=await geometry()
    await app.eval(s=>document.querySelector(s).focus(),field)
    await app.key('Escape')
    await keyboardRecovery(app,notice)
    await app.chord('Tab')
    await app.eval(()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',
      {key:'Escape',bubbles:true,isComposing:true,cancelable:true})))
    await visible(toggle+'[aria-expanded=true]')
    for(const width of [620,590,560,530,500]){
      await app.resize([width,480])
      await focusedRecovery(app)
      await unobstructed(app,'resize '+width)
    }
    for(const zoom of [1.25,1.5,2]){
      await app.eval(z=>{document.documentElement.style.zoom=String(z)},zoom)
      await app.resize([600,490])
      await focusedRecovery(app)
      await app.resize([500,480])
      await focusedRecovery(app)
    }
    await app.eval(()=>{document.documentElement.style.removeProperty('zoom')})
    await focusedRecovery(app)
    assert.deepEqual(await geometry(),compact)
    // Negative control confined to this fixture. Only the edge is covered.
    await app.eval(()=>{
      const layer=document.querySelector('.shell > .recovery-layer')
      const rect=layer.getBoundingClientRect()
      const button=document.createElement('button')
      button.id='overlap-probe'
      button.textContent='probe'
      Object.assign(button.style,{position:'fixed',left:rect.left-50+'px',top:rect.top+24+'px',width:'60px',height:'24px',zIndex:'1'})
      document.body.append(button)
    })
    try{
      assert.ok((await app.eval(coveredControls)).some(([name])=>name==='probe'))
    }finally{await app.eval(()=>document.getElementById('overlap-probe').remove())}

    await app.key('Escape')
    await visible(toggle+'[aria-expanded=false]')
    await fail('incompatibleServiceVersion')
    await visible(toggle+'[aria-expanded=false][data-updated]')
    await visible(toggle+':focus')
    assert.deepEqual(await geometry(),compact)
    await app.key('Enter')
    await visible(toggle+'[aria-expanded=true]')
    assert.deepEqual(await geometry(),compact)
    await enter(notice+' button:enabled')
    await gone(notice)
    await wait(()=>window.cursors.length>1&&window.cursors.at(-1)>0)
    await app.resize([1100,720])
    await app.eval(s=>{
      const original=Storage.prototype.setItem
      window.restoreDraft=()=>{Storage.prototype.setItem=original}
      Storage.prototype.setItem=function(key,value){
        if(key.startsWith('mirai.draft.'))throw new DOMException('Quota','QuotaExceededError')
        return original.call(this,key,value)
      }
      document.querySelector(s).focus()
    },field)
    await app.type(draft)
    await visible('.composer-issue')
    await fail('serviceDisconnected')
    await visible(notice)
    await app.key('Escape')
    await keyboardRecovery(app,'.composer-issue')
    await app.chord('Tab')
    await app.chord('Tab')
    await visible(notice+' button:first-of-type:focus')
    await app.key('Enter')
    await gone(notice)
    await visible('.composer-issue button:focus')
    await focusedRecovery(app)
    await app.eval(()=>window.restoreDraft())
    await app.key('Enter')
    await gone('.composer-issue')
    await wait(()=>document.querySelector('.nav-activity-link')?.getBoundingClientRect().width>0)
    await app.eval(()=>document.querySelector('.nav-activity-link').focus())
    await app.chord('Shift+F10')
    await visible('.context-menu:popover-open button:focus')
    await app.key('End')
    await app.key('Enter')
    await visible('.activity-management #manage-projects')
    await disconnect('environmentUnavailable')
    await gone('.activity-management #manage-projects')
    await snap('management',current)
    await gone(notice)
    await enter(current+' button:enabled')
    await gone(current)
    await visible('.activity-management #manage-projects')
  })

  await t.test('Stopping one service keeps the other usable and preserves unsent text',async t=>{
    const {app,call,wait,visible,gone,enter,snap}=await start(t,{secondaryAgents:'scripted'})
    await visible(field)
    await call('workspace.rename',{title})
    await call('workspace.rename',{title:other},app.secondary.scope)
    const links='.nav-activity-link'
    await wait((selector,titles)=>titles.every(title=>Array.from(document.querySelectorAll(selector))
      .some(el=>el.textContent.includes(title))),links,[title,other])
    async function choose(name){
      await app.eval((selector,title)=>Array.from(document.querySelectorAll(selector))
        .find(el=>el.textContent.includes(title)).focus(),links,name)
      await app.key('Enter')
      await wait(title=>document.querySelector('.nav-activity[data-current=true] .nav-activity-title')?.textContent===title,name)
      await visible(field)
      await delay(300)
    }
    await app.eval(selector=>document.querySelector(selector).focus(),field)
    await app.type(draft)
    await wait((selector,text)=>document.querySelector(selector)?.value===text,field,draft)
    await app.stopService()
    await visible(current)
    await snap('stopped',current)
    await gone(notice)
    await gone('.composer-send,#workspace-explorer,.workspace-tabs')
    await enter(current+' button:enabled')
    await delay(550)
    await visible(current)
    await choose(other)
    await gone(current)
    await visible('.new-tab-menu')
    assert.equal(await app.eval(selector=>document.querySelector(selector).value,field),'')
    assert.ok((await call('tabs.read',{},app.secondary.scope)).tabs.length>0)
    await snap('other',notice+'[data-current=false]')
    await app.resumeService()
    await gone(notice)
    await choose(title)
    await wait((selector,text)=>document.querySelector(selector)?.value===text,field,draft)
    await snap('resumed','.nav-activity[data-current=true] .nav-activity-title')
    assert.equal((await call('tabs.read')).tabs.length,1)
  })
})
