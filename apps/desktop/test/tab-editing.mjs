import assert from 'node:assert/strict'
import {mkdir,writeFile,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {PROTOCOL_VERSION,untitledDraftPath,tabKey} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const causes=['activityArchived','activityFolderUnavailable','checkoutUnavailableInThisActivity','invalidContent',
  'invalidDraft','invalidFile','invalidPath','invalidWrite','noDraftToSave','pathOutsideTheSelectedArea',
  'theDraftRevisionChanged','theEditHasNotBeenSavedToThe','theFileChangedOnDiskYourDraftWas','EACCES','ENOSPC']
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Tab names and unsaved files · ${locale}`,async t=>{
  const app=await desktop(t,'scripted',{locale,visible:true})
  const messages={}
  const pt=locale==='pt-BR'
  if(output)await mkdir(join(output,locale),{recursive:true})
  async function wait(fn){
    for(let i=0;i<100;i++){
      if(await app.eval(fn))return
      await delay(70)
    }
    assert.fail(`${fn} ${await app.eval(()=>document.body.innerText.slice(-600))}`)
  }
  async function snap(code,selector){
    await delay(220)
    const message=await app.eval(selector=>{
      const el=document.querySelector(selector)
      const {x,y,right,bottom}=el.getBoundingClientRect()
      return {text:el.innerText,fits:x>=0&&y>=0&&right<=innerWidth&&bottom<=innerHeight&&el.scrollWidth<=el.clientWidth+1}
    },selector)
    assert.ok(message.fits,code)
    assert.doesNotMatch(message.text,/SECRET|private-folder/)
    messages[code]=message.text
    if(output)await app.capture(join(output,locale,code+'.png'))
  }
  const call=(action,payload={},target=app.scope)=>app.eval(request=>window.mirai.command(request),
    {action,target,payload,version:PROTOCOL_VERSION,operationId:crypto.randomUUID()})
  const fail=(action,code,read)=>app.eval((action,code,read)=>{window.fault={action,code,read,writes:0}},action,code,read)
  const clear=()=>app.eval(()=>{window.fault=undefined})
  const click=selector=>app.eval(selector=>document.querySelector(selector).click(),selector)
  await app.resize([1100,720])
  await wait(()=>!!document.querySelector('.workspace-tab'))
  await call('workspace.rename',{title:pt?'Portal de clientes':'Customer portal'})
  const term=await call('terminal.create')
  const state=await call('tabs.read')
  const path='menu.ts',target=app.scope
  await call('files.create',{path,content:'export const links = []'})
  const {revision,base}=await call('draft.read',{path})
  await call('draft.put',{path,content:"export const links = ['/help']",revision,base})
  const terminal={kind:'terminal',name:term.name,terminalId:term.id,path:term.path,target:term.target}
  await call('tabs.save',{tabs:[...state.tabs,terminal,{kind:'file',path,target}],selected:state.selected,revision:state.revision})
  const marker=join(app.dir,'tab-read-failure')
  await writeFile(marker,'')
  await app.reload()
  await wait(()=>!!document.querySelector('.tab-load-error button'))
  await snap('initialRead','.tab-load-error')
  await unlink(marker)
  await click('.tab-load-error button')
  await wait(()=>document.querySelectorAll('.workspace-tab').length===3 && !!document.querySelector('[data-dirty=true]'))
  const intercept=()=>app.eval(()=>{
    const api=window.mirai
    window.mirai={...api,command:async request=>{
      const fault=window.fault
      if(fault && request.action===fault.action){
        fault.writes++
        if(fault.code==='loseReply')await api.command(request)
        throw Object.assign(Error('SECRET /private-folder/'),{code:fault.code})
      }
      if(fault?.writes && request.action===fault.read)throw Error('SECRET')
      if(request.action==='files.list' && !request.payload.recursive){
        const listing=await api.command(request)
        return {...listing,path:'Portal'}
      }
      return api.command(request)
    }}
  })
  await intercept()
  async function start(kind){
    await app.eval(kind=>Array.from(document.querySelectorAll('.workspace-tab'))
      .find(el=>JSON.parse(el.dataset.tabKey)[0]===kind).querySelector('[role=tab]').focus(),kind)
    await app.key('F2')
    await wait(()=>!!document.querySelector('.workspace-tabs input:focus'))
    await app.type(pt?'Ajuda':'Help')
  }
  async function rename(kind,code,read){
    await start(kind)
    if(code==='invalidName'||code==='invalidTerminalName'){
      await app.chord('Mod+A')
      await app.chord('Backspace')
    }
    await fail(kind+'.rename',code,read)
    await app.key('Enter')
    await wait(()=>!!document.querySelector('.tab-rename-error'))
    assert.ok(await app.eval(()=>{
      const input=document.querySelector('.session-rename input')
      return (input.value || input.getAttribute('aria-invalid')==='true') && document.getElementById(input.getAttribute('aria-describedby'))?.role==='alert'
    }))
    await snap(read?'nameUnknown':code==='activityArchived'?'renameArchived':code,'.tab-rename-error')
    await clear()
    if(read){
      await click('.tab-rename-error button')
      await wait(()=>!document.querySelector('.session-rename'))
    }else{
      await app.key('Escape')
      await wait(()=>!!document.querySelector('.workspace-tab [role=tab]:focus'))
    }
  }
  await rename('session','invalidName')
  await rename('session','sessionUnavailable')
  await rename('session','activityArchived')
  await rename('terminal','invalidTerminalName')
  await rename('terminal','terminalUnavailableForThisTarget')
  await rename('session','loseReply','session.name')
  assert.equal((await call('session.name',{},state.tabs[0].target)).title,pt?'Ajuda':'Help')
  await start('terminal')
  await fail('terminal.rename','loseReply')
  await app.key('Enter')
  await wait(()=>!document.querySelector('.session-rename'))
  assert.equal(await app.eval(()=>window.fault.writes),1)
  await clear()
  const close=()=>click('[data-tab-key*="menu.ts"] .tab-close')
  async function cancel(){
    await app.key('Escape')
    await wait(()=>!document.querySelector('dialog'))
    await clear()
  }
  async function attempt(action,code,read){
    await close()
    await wait(()=>!!document.querySelector('dialog .primary:enabled'))
    await fail(action,code,read)
    await click(action==='draft.put'?'dialog .danger':'dialog .primary')
    await wait(()=>!!document.querySelector('dialog [role=alert]'))
  }
  for(const code of causes){
    if(code==='theFileChangedOnDiskYourDraftWas'){
      await call('files.save',{path,content:'export const links = [1]'})
      await close()
      await wait(()=>!!document.querySelector('dialog .draft-recovery'))
      await snap(code,'dialog')
      await click('.draft-recovery button:nth-child(2)')
      await wait(()=>!!document.querySelector('.draft-comparison'))
      await app.key('Escape')
      await wait(()=>!document.querySelector('.draft-comparison'))
      await fail('files.create','EACCES')
      await click('.draft-recovery button')
      await wait(()=>!!document.querySelector('dialog .recovery-list .draft-copy-issue [role=alert]'))
      await snap('copyFailed','dialog')
      await clear()
      await click('.draft-recovery button')
      await wait(()=>!!document.querySelector('.draft-recovery [role=status]'))
      await cancel()
      await call('files.save',{path,content:'export const links = []'})
      continue
    }
    await attempt('draft.save',code)
    await snap(code,'dialog')
    if(code==='EACCES'){
      await click('dialog .notice button')
      await wait(()=>!!document.querySelector('.tab-diagnostics'))
      assert.doesNotMatch(await app.eval(()=>document.querySelector('.tab-diagnostics').textContent),/SECRET|private-folder|menu.ts|links/)
      await app.key('Escape')
      await wait(()=>!document.querySelector('.tab-diagnostics'))
    }
    await cancel()
  }
  await attempt('draft.put','EACCES')
  await snap('discard','dialog')
  await cancel()
  assert.equal((await call('draft.read',{path})).content,"export const links = ['/help']")
  await fail('draft.read','EACCES')
  await close()
  await wait(()=>!!document.querySelector('dialog [role=alert]'))
  await snap('read','dialog')
  await clear()
  await click('dialog .primary')
  await wait(()=>!!document.querySelector('dialog .danger:enabled'))
  await cancel()
  await app.resize([500,480])
  await attempt('draft.save','loseReply','draft.read')
  await snap('saveUnknown','dialog')
  assert.equal(await app.eval(()=>window.fault.writes),1)
  await clear()
  await click('dialog .primary')
  await wait(()=>!document.querySelector('dialog') && document.querySelectorAll('.workspace-tab').length===2)
  assert.equal((await call('draft.read',{path})).saved,"export const links = ['/help']")
  await app.resize([1100,720])
  const blank={kind:'untitled',target,id:crypto.randomUUID(),number:1}
  const current=await call('tabs.read')
  await call('tabs.save',{tabs:[...current.tabs,blank],selected:current.selected,revision:current.revision})
  const buffer={path:untitledDraftPath(blank.id)}
  const empty=await call('draft.read',buffer)
  await call('draft.put',{...buffer,content:'notes.txt',revision:empty.revision,base:empty.base})
  await app.reload()
  await wait(()=>!!document.querySelector('[data-tab-key*="untitled"][data-dirty=true]'))
  await intercept()
  await click('[data-tab-key*="untitled"] .tab-close')
  await wait(()=>!!document.querySelector('dialog .primary:enabled'))
  await fail('files.list','EACCES')
  await click('dialog .primary')
  await wait(()=>!!document.querySelector('dialog .recovery-list .save-as-issue [role=alert]'))
  await snap('listFailed','dialog')
  await clear()
  await click('dialog .recovery-list .save-as-issue button')
  await wait(()=>!!document.querySelector('.new-file-form .primary:enabled'))
  await fail('draft.saveUntitled','loseReply','tabs.read')
  await click('.new-file-form .primary')
  await wait(()=>!!document.querySelector('dialog .recovery-list .save-as-issue [role=alert]'))
  await snap('saveAsUnknown','dialog')
  assert.equal(await app.eval(()=>window.fault.writes),1)
  await app.eval(()=>{window.fault.read=null})
  await click('dialog .recovery-list .save-as-issue .primary')
  await wait(()=>!document.querySelector('dialog'))
  assert.equal(await app.eval(()=>window.fault.writes),1)
  await clear()
  assert.ok(!(await call('tabs.read')).tabs.some(tab=>tabKey(tab)===tabKey(blank)))
  assert.equal((await call('files.read',{path:'notes.txt'})).content,'notes.txt')
  if(output)await writeFile(join(output,locale,'messages.json'),JSON.stringify(messages,null,2))
})
