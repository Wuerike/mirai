import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command,untitledDraftPath} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const area='[data-root=""] '
const issue=op=>'.file-issue[data-operation="'+op+'"]'
const read=issue('draft.read')+'[data-untitled=true]'
const put=issue('draft.put')+'[data-untitled=true]'
const save=issue('draft.save')
const load=issue('editor.load')
const editor='.code-editor .view-line'
const tab=name=>'[data-tab-key*="'+name+'"]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Code editor recovery · ${locale}`,async t=>{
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
      return {text:el.innerText.replace(/[\uE000-\uF8FF]\n?/gu,''),count:document.querySelectorAll(s).length,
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
  const call=(action,payload={},target=app.scope)=>app.eval(request=>window.mirai.command(request),command(action,target,payload))
  await visible('.workspace-tab')
  await call('workspace.rename',{title:pt?'Portal de clientes':'Customer portal'})
  async function showPanel(){
    await visible('#workspace-explorer')
    if(await app.eval(()=>document.querySelector('#workspace-explorer').hidden))await enter('[data-explorer-toggle]')
    await visible('#workspace-explorer:not([hidden]) .right-sidebar')
  }
  const {path}=await call('workspace.verifyAccess')
  assert.ok((await realpath(path)).startsWith(join(await realpath(app.dir),'activities')+'/'))
  async function focusEditor(){
    if(await app.eval(()=>document.querySelector('.shell[data-explorer-collapsed=true].with-explorer')!==null))
      await enter('[data-explorer-toggle]')
    for(let attempt=0;attempt<5;attempt++){
      const point=await app.eval(()=>{
        const r=document.querySelector('.code-editor .view-line').getBoundingClientRect()
        return [r.left+10,r.top+8]
      })
      await app.clickAt(...point)
      await delay(100)
      if(await app.eval(()=>!!document.activeElement.closest('.code-editor')))return
    }
    assert.fail('Editor did not receive focus')
  }
  async function open(root,name){
    await showPanel()
    const selector=root+' .tree-row .tree-name'
    await wait((s,n)=>Array.from(document.querySelectorAll(s)).some(el=>el.textContent===n),selector,name)
    await app.eval((s,n)=>Array.from(document.querySelectorAll(s)).find(el=>el.textContent===n).click(),selector,name)
    await visible(tab(name)+'[data-selected=true]')
    await delay(200)
    if(await app.eval(()=>!!document.querySelector('.shell[data-explorer-collapsed=true].with-explorer')))
      await enter('[data-explorer-toggle]')
  }
  const original='const total = 10'
  const edited='const total = 25'
  const first=pt?'rascunho':'draft'
  const final=pt?'rascunho revisado':'revised draft'
  const name='total.ts'
  const file=join(path,name)
  await writeFile(file,original,{flag:'wx'})
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'read',puts:[],saves:[],checks:[]}
    window.codeTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload,operationId}=request
      if(action==='draft.read'){
        if(state.mode==='read')fail('EACCES')
        if(payload.verifyOperation){
          state.checks.push(payload.verifyOperation)
          if(state.mode==='offline')fail('serviceDisconnected')
        }
      }
      if(action==='draft.put'){
        state.puts.push(operationId)
        if(state.mode==='deny')fail('ENOSPC')
        const result=await api.command(request)
        if(state.mode==='lose'){
          state.mode='offline'
          fail('serviceDisconnected')
        }
        return result
      }
      if(action==='draft.save'){
        state.saves.push(operationId)
        if(state.mode==='save')fail('draftStorageDenied')
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.codeTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.codeTest)
  const status=()=>app.eval(()=>document.querySelector('.file-status').innerText)
  async function selection(text){
    await app.selectAll()
    await wait(n=>document.querySelector('.file-status')?.innerText.includes('('+n+' '),text.length)
    return status()
  }
  async function expectText(text){
    await wait((s,text)=>document.querySelector(s)?.textContent.replaceAll('\u00a0',' ')===text,editor,text)
  }
  await visible('.new-tab-menu')
  await app.eval(()=>document.querySelector('.new-tab-menu').previousElementSibling.focus())
  await app.key('Enter')
  await enter('.new-tab-menu:popover-open > button:nth-of-type(3)')
  await snap('read',read)
  await gone(editor)
  await mode('normal')
  await enter(read+' button:enabled')
  await visible(editor)
  const blank=(await call('tabs.read')).tabs.find(t=>t.kind==='untitled')
  const buffer={path:untitledDraftPath(blank.id)}
  const blankDraft=()=>call('draft.read',buffer)
  await focusEditor()
  await mode('deny')
  await app.type(first)
  await visible(put)
  const marked=await selection(first)
  await snap('put',put)
  await visible(tab('untitled')+'[data-dirty=true]')
  await expectText(first)
  assert.equal((await blankDraft()).content,'')
  await diagnostics(put,'draft.put')
  assert.ok(!messages.details.includes(blank.id))
  await app.resize([500,480])
  await snap('compact',put)
  await app.resize([1100,720])
  await mode('normal')
  await enter(put+' button:enabled')
  await gone(put)
  await expectText(first)
  assert.equal((await blankDraft()).content,first)
  assert.equal(await status(),marked)
  await focusEditor()
  await app.selectAll()
  await mode('lose')
  await app.type(final)
  await snap('uncertain',put)
  const prior=await snapshot()
  await enter(put+' button:enabled')
  await wait(n=>window.codeTest.checks.length>n,prior.checks.length)
  await snap('retry',put)
  assert.equal((await snapshot()).checks.at(-1),prior.puts.at(-1))
  await mode('normal')
  await enter(put+' button:enabled')
  await gone(put)
  await expectText(final)
  assert.equal((await blankDraft()).content,final)
  assert.deepEqual((await snapshot()).puts,prior.puts)
  // Reject only Monaco's first attachment to the code editor, never the surrounding renderer.
  await app.eval(()=>{
    const append=Node.prototype.appendChild
    Node.prototype.appendChild=function(child){
      if(this.classList?.contains('code-editor')){
        Node.prototype.appendChild=append
        throw Error('SECRET /private-folder/')
      }
      return append.call(this,child)
    }
  })
  await open(area,name)
  await snap('fallback',load)
  await visible('.editor-fallback textarea:read-only')
  assert.ok(await app.eval(()=>{
    const fallback=document.querySelector('.editor-fallback')
    const text=fallback.querySelector('textarea').getBoundingClientRect()
    const issue=fallback.querySelector('.file-issue').getBoundingClientRect()
    return text.bottom<=issue.top&&text.height>0&&issue.bottom<=innerHeight
  }))
  assert.equal(await app.eval(()=>document.querySelector('.editor-fallback textarea').value),original)
  await enter(load+' button:enabled')
  await gone(load)
  await expectText(original)
  await focusEditor()
  await app.selectAll()
  await app.type(edited)
  await visible(tab(name)+'[data-dirty=true]')
  const draft=()=>call('draft.read',{path:name})
  for(let i=0;i<100&&(await draft()).content!==edited;i++)await delay(75)
  assert.equal((await draft()).content,edited)
  await expectText(edited)
  const selected=await selection(edited)
  await mode('save')
  await app.chord('Mod+S')
  await snap('save',save)
  assert.equal(await status(),selected)
  await expectText(edited)
  await visible(tab(name)+'[data-dirty=true]')
  assert.equal(await readFile(file,'utf8'),original)
  await mode('normal')
  await enter(save+' button:enabled')
  await gone(save)
  assert.equal((await snapshot()).saves.length,1)
  assert.equal(await readFile(file,'utf8'),original)
  assert.equal(await status(),selected)
  await focusEditor()
  await app.chord('Mod+S')
  await gone(tab(name)+'[data-dirty=true]')
  await snap('saved','.file-status')
  assert.equal(await readFile(file,'utf8'),edited)
  assert.equal((await snapshot()).saves.length,2)
  await app.restart()
  await app.resize([1100,720])
  await visible(tab(name)+'[data-selected=true]')
  await expectText(edited)
  await visible(tab('untitled')+'[data-dirty=true]')
  await enter(tab('untitled')+' [role=tab]')
  await expectText(final)
  await snap('reopened','.file-status')
  await gone('.file-issue')
  assert.equal((await blankDraft()).content,final)
  assert.equal(await readFile(file,'utf8'),edited)
})
