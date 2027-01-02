import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const area='[data-root=""] '
const issue=op=>'dialog .close-draft-issue[data-operation="'+op+'"]'
const read=issue('draft.read'),save=issue('draft.save'),discard=issue('draft.put')
const primary='dialog .dialog-actions button.primary:enabled'
const danger='dialog .dialog-actions button.danger:enabled'
const recovery='dialog .draft-recovery'
const editor='.code-editor .view-line'
const tab=name=>'[data-tab-key*="'+name+'"]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Unsaved changes recovery · ${locale}`,async t=>{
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
    const state={mode:'normal',saves:[],discards:[],checks:[],copies:[]}
    window.unsavedTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload,operationId}=request
      if(action==='draft.read'){
        if(payload.verifyOperation)state.checks.push(payload.verifyOperation)
        if(state.mode==='read')fail('EACCES')
      }
      if(action==='files.create'){
        state.copies.push(payload.path)
        if(state.mode==='copy')fail('EACCES')
      }
      if(action==='draft.save'||action==='draft.put'&&payload.discard){
        const save=action==='draft.save'
        if(save)state.saves.push(operationId)
        else state.discards.push(operationId)
        if(state.mode==='deny')fail('EACCES')
        if(state.mode==='lose'){
          await api.command(request)
          state.mode='read'
          fail('serviceDisconnected')
        }
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.unsavedTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.unsavedTest)
  const draft=path=>call('draft.read',{path})
  const close=path=>enter(tab(path)+' .tab-close')
  const cancel=async()=>{
    if(await app.eval(()=>!!document.activeElement?.closest('.recovery-layer'))){
      await app.key('Escape')
      await visible('dialog .recovery-layer > [aria-expanded=false]:focus')
    }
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
  await edit(name)
  await mode('read')
  await close(name)
  await visible(read)
  await snap('read','dialog')
  await gone(danger)
  await mode('normal')
  await enter(primary)
  await visible(danger)
  await gone(read)
  await snap('ready','dialog')
  await mode('deny')
  await enter(primary)
  await visible(save)
  await snap('denied','dialog')
  await diagnostics(save,'draft.save')
  assert.ok(!messages.details.includes(edited)&&!messages.details.includes(name))
  await app.resize([500,480])
  await snap('compact','dialog')
  await app.resize([1100,720])
  await cancel()
  await mode('normal')
  await visible(tab(name)+'[data-dirty=true]')
  await expectText(edited)
  await snap('cancelled','.file-status')
  assert.equal((await draft(name)).content,edited)
  assert.equal(await readFile(file,'utf8'),original)
  await close(name)
  await visible(danger)
  await mode('deny')
  await enter(danger)
  await visible(discard)
  await snap('discard','dialog')
  await cancel()
  await mode('normal')
  assert.equal((await draft(name)).content,edited)
  await writeFile(file,remote)
  await close(name)
  await visible(recovery)
  await gone(primary)
  await snap('conflict','dialog')
  await enter(recovery+' button:nth-child(2)')
  await wait((disk,local)=>{
    const lines=Array.from(document.querySelectorAll('.draft-comparison .view-lines'),node=>node.textContent.replaceAll('\u00a0',' '))
    return lines.includes(disk)&&lines.includes(local)
  },remote,edited)
  await snap('compare','.draft-comparison')
  await app.key('Escape')
  await gone('.draft-comparison')
  await mode('copy')
  await enter(recovery+' button')
  await visible('dialog .recovery-list .draft-copy-issue [role=alert]')
  await snap('copy-denied','dialog')
  await mode('normal')
  await enter(recovery+' button')
  await visible(recovery+' [role=status]')
  await snap('copied','dialog')
  const copied=join(path,(await snapshot()).copies.at(-1))
  assert.equal(await readFile(copied,'utf8'),edited)
  assert.equal(await readFile(file,'utf8'),remote)
  await cancel()
  await writeFile(file,original)
  await close(name)
  await visible(primary)
  await mode('lose')
  await enter(primary)
  await visible(save+'[data-outcome=unknown]')
  await snap('unknown','dialog')
  await gone(danger)
  await mode('normal')
  await enter(primary)
  await gone(tab(name))
  assert.equal((await snapshot()).saves.length,2)
  assert.equal(await readFile(file,'utf8'),edited)
  await edit(other)
  await close(other)
  await visible(danger)
  const {base,revision}=await draft(other)
  await call('draft.put',{path:other,base,revision,content:edited})
  await enter(primary)
  await visible('dialog .close-draft-issue[data-outcome=changed]')
  await snap('changed','dialog')
  await gone(danger)
  await cancel()
  assert.equal((await draft(other)).content,edited)
  assert.equal(await readFile(second,'utf8'),original)
  await close(other)
  await visible(danger)
  await mode('lose')
  await enter(danger)
  await visible(discard+'[data-outcome=unknown]')
  await snap('discard-unknown','dialog')
  await gone(danger)
  await cancel()
  await close(other)
  await visible(discard+'[data-outcome=unknown]')
  await mode('normal')
  await enter(primary)
  await gone(tab(other))
  const evidence=await snapshot()
  assert.equal(evidence.discards.length,2)
  for(const id of [evidence.saves.at(-1),evidence.discards.at(-1)]){
    assert.ok(id)
    assert.equal(evidence.checks.filter(value=>value===id).length,2)
  }
  assert.equal((await draft(other)).dirty,false)
  assert.equal(await readFile(second,'utf8'),original)
  await app.restart()
  await app.resize([1100,720])
  await visible('.workspace-tab')
  await gone(tab(name))
  await gone(tab(other))
  await open(area,name)
  await expectText(edited)
  await snap('reopened','.file-status')
  assert.equal(await readFile(copied,'utf8'),edited)
  assert.equal((await draft(name)).dirty,false)
})
