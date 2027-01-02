import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile,realpath,rename,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const area='[data-root=""] '
const recovery='.draft-recovery'
const copy=recovery+' > button:nth-child(1):enabled'
const compare=recovery+' > button:nth-child(2):enabled'
const issue='.draft-copy-issue[data-operation="files.create"]'
const conflict='.file-issue[data-state=conflict]'
const missing='.file-issue[data-state=missing]'
const editor='.code-editor .view-line'
const tab=name=>'[data-tab-key*="'+name+'"]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Draft recovery · ${locale}`,async t=>{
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
    const button=selector+' button'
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
  const name='summary.txt',other='review.txt'
  const file=join(path,name),second=join(path,other)
  const original=pt?'Entrega inicial':'Initial delivery'
  const edited=pt?'Entrega revisada':'Reviewed delivery'
  const remote=pt?'Entrega atualizada':'Updated delivery'
  await writeFile(file,original,{flag:'wx'})
  await writeFile(second,original,{flag:'wx'})
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'normal',calls:[],checks:[]}
    window.copyTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload,operationId}=request
      if(action==='files.read'&&payload.compareDraft&&state.mode==='compare')fail('EACCES')
      if(action==='files.nameStatus')state.checks.push(payload.operationId)
      if(state.mode==='offline'&&(action==='files.nameStatus'||action==='files.read'))fail('serviceDisconnected')
      if(action==='files.create'){
        state.calls.push({operationId,path:payload.path,copy:payload.draftCopy,tree:payload.treeName})
        if(state.mode==='deny')fail('EACCES')
        const result=await api.command(request)
        if(state.mode==='lose'){
          state.mode='offline'
          fail('serviceDisconnected')
        }
        return result
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.copyTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.copyTest)
  const draft=path=>call('draft.read',{path})
  const close=path=>enter(tab(path)+' .tab-close')
  const cancel=async()=>{
    await app.key('Escape')
    await gone('dialog')
  }
  const expectText=text=>wait((s,v)=>document.querySelector(s)?.textContent.replaceAll('\u00a0',' ')===v,editor,text)
  async function edit(path){
    await open(area,path)
    await expectText(original)
    await focusEditor()
    await app.selectAll()
    await app.type(edited)
    await visible(tab(path)+'[data-dirty=true]')
    await expectText(edited)
    for(let i=0;i<100&&(await draft(path)).content!==edited;i++)await delay(75)
    assert.equal((await draft(path)).content,edited)
  }
  async function requestSave(){
    await focusEditor()
    await app.chord('Mod+S')
    await visible(conflict)
  }
  await edit(name)
  await writeFile(file,remote)
  await requestSave()
  await snap('conflict',conflict)
  await mode('compare')
  await enter(compare)
  await snap('compare-denied','.draft-copy-issue[data-operation="files.read"]')
  await mode('normal')
  await enter(compare)
  await wait((disk,local)=>{
    const lines=Array.from(document.querySelectorAll('.draft-comparison .view-lines'),node=>node.textContent.replaceAll('\u00a0',' '))
    return lines.includes(disk)&&lines.includes(local)
  },remote,edited)
  await snap('compare','.draft-comparison')
  await app.key('Escape')
  await gone('.draft-comparison')
  await mode('deny')
  await enter(copy)
  await snap('denied',issue+'[data-outcome=unchanged]')
  await diagnostics(issue,'files.create')
  assert.ok(!messages.details.includes(name)&&!messages.details.includes(edited)&&!messages.details.includes(remote))
  await app.resize([500,480])
  await snap('compact',issue)
  await app.resize([1100,720])
  await mode('lose')
  await enter(copy)
  await snap('unknown',issue+'[data-outcome=unknown]')
  const before=await snapshot()
  assert.equal(before.calls.length,2)
  const attempted=before.calls.at(-1)
  assert.ok(attempted.copy&&attempted.tree&&attempted.operationId)
  const saved=join(path,attempted.path)
  assert.equal(await readFile(saved,'utf8'),edited)
  await close(name)
  await visible('dialog '+issue+'[data-outcome=unknown]')
  await mode('normal')
  await enter('dialog '+copy)
  await visible('dialog '+recovery+' [role=status]')
  await snap('verified','dialog '+recovery)
  await cancel()
  const after=await snapshot()
  assert.deepEqual(after.calls,before.calls)
  assert.equal(after.checks.filter(id=>id===attempted.operationId).length,2)
  assert.equal((await readdir(path)).filter(n=>n.startsWith('summary-')).length,1)
  assert.equal(await readFile(file,'utf8'),remote)
  assert.equal((await draft(name)).content,edited)
  const suffix=pt?'copia':'copy'
  const taken=join(path,'review-'+suffix+'-1.txt')
  await writeFile(taken,original,{flag:'wx'})
  await edit(other)
  const moved=join(app.dir,'held-for-recovery.txt')
  await rename(second,moved)
  try{
    await snap('missing',missing)
    await gone(compare)
    await enter(copy)
    await visible(recovery+' [role=status]')
    await snap('copied',recovery)
    assert.equal(await readFile(taken,'utf8'),original)
    assert.equal(await readFile(join(path,'review-'+suffix+'-2.txt'),'utf8'),edited)
    assert.equal(await readFile(moved,'utf8'),original)
    assert.equal((await draft(other)).content,edited)
  }finally{
    await rename(moved,second)
  }
  await gone(missing)
  const third='plan.txt',plan=join(path,third)
  await writeFile(plan,original,{flag:'wx'})
  await edit(third)
  await writeFile(plan,remote)
  await requestSave()
  await visible(conflict)
  await mode('lose')
  await enter(copy)
  await visible(issue+'[data-outcome=unknown]')
  const created=(await snapshot()).calls.at(-1)
  const changed=join(path,created.path)
  assert.equal(await readFile(changed,'utf8'),edited)
  await writeFile(changed,original)
  await mode('normal')
  await enter(copy)
  await snap('changed',issue+'[data-outcome=changed]')
  assert.equal((await snapshot()).calls.at(-1).operationId,created.operationId)
  await enter(copy)
  await visible(recovery+' [role=status]')
  const alternate=join(path,(await snapshot()).calls.at(-1).path)
  assert.notEqual(alternate,changed)
  assert.equal(await readFile(alternate,'utf8'),edited)
  assert.equal(await readFile(changed,'utf8'),original)
  assert.equal(await readFile(plan,'utf8'),remote)
  assert.equal((await draft(third)).content,edited)
  const fourth='notes.txt',notes=join(path,fourth)
  await writeFile(notes,original,{flag:'wx'})
  await edit(fourth)
  await writeFile(notes,remote)
  await requestSave()
  await visible(conflict)
  await mode('lose')
  await enter(copy)
  await visible(issue+'[data-outcome=unknown]')
  const last=(await snapshot()).calls.at(-1)
  await writeFile(notes,original)
  await gone(conflict)
  await mode('normal')
  await enter(copy)
  await visible(recovery+' [role=status]')
  const summary=await snap('summary',recovery)
  assert.ok(summary.includes(last.path))
  assert.equal((await snapshot()).calls.at(-1).operationId,last.operationId)
  assert.equal(await readFile(join(path,last.path),'utf8'),edited)
  await enter(tab(name)+' [role=tab]')
  await visible(conflict)
  await app.restart()
  await app.resize([1100,720])
  await visible(tab(name)+'[data-selected=true]')
  await expectText(edited)
  await gone(conflict)
  await requestSave()
  await snap('reopened',conflict)
  assert.equal(await readFile(file,'utf8'),remote)
  assert.equal(await readFile(saved,'utf8'),edited)
  assert.equal(await readFile(second,'utf8'),original)
  assert.equal((await draft(other)).content,edited)
  assert.equal((await draft(name)).content,edited)
})
