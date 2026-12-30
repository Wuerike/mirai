import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const area='[data-root=""] '
const issue=op=>'.snippet-issue[data-operation="'+op+'"]'
const read=issue('composer.draft.read'),write=issue('composer.draft.write')
const session=issue('session.lifecycle'),clipboard=issue('clipboard.writeText')
const field='.composer-field textarea'
const menu='.context-menu:popover-open',picker=menu+':has(.composer-menu-note)'
const editor='.code-editor .view-line'
const tab=name=>'[data-tab-key*="'+name+'"]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Snippet recovery · ${locale}`,async t=>{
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
      return {text:(el.value??el.innerText).replace(/[\uE000-\uF8FF]\n?/gu,''),count:document.querySelectorAll(s).length,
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
  const name='route.ts',md='guide.md'
  const code='const total = 25'
  const heading=pt?'Verificar a entrega':'Check delivery'
  const draft=pt?'Revise este cálculo.':'Review this calculation.'
  const concurrent=draft+(pt?' Confira o total.':' Check the total.')
  await writeFile(join(path,name),code,{flag:'wx'})
  await writeFile(join(path,md),'# '+heading+'\n',{flag:'wx'})
  await visible(field+':enabled')
  await app.eval(s=>document.querySelector(s).focus(),field)
  await app.type(draft)
  await wait((s,v)=>document.querySelector(s).value===v,field,draft)
  await app.eval(value=>{
    const api=window.mirai,read=Storage.prototype.getItem,write=Storage.prototype.setItem
    const key=Object.keys(localStorage).find(k=>k.startsWith('mirai.draft.')&&localStorage.getItem(k)===value)
    if(!key)throw Error('Missing conversation draft')
    const state={mode:'normal',writes:[],sends:0}
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.snippetTest=state
    window.conversationValue=()=>read.call(localStorage,key)
    window.otherWindow=value=>write.call(localStorage,key,value)
    Storage.prototype.getItem=function(k){
      if(k===key&&['read','offline'].includes(state.mode))throw new DOMException('SECRET /private-folder/','SecurityError')
      return read.call(this,k)
    }
    Storage.prototype.setItem=function(k,text){
      if(k===key){
        state.writes.push(text)
        if(state.mode==='deny')throw new DOMException('SECRET /private-folder/','QuotaExceededError')
        if(state.mode==='lose'){
          write.call(this,k,text)
          state.mode='offline'
          fail('serviceDisconnected')
        }
      }
      return write.call(this,k,text)
    }
    const copy=navigator.clipboard.writeText.bind(navigator.clipboard)
    navigator.clipboard.writeText=async text=>{
      if(state.mode==='clipboard')fail('EACCES')
      return copy(text)
    }
    window.mirai={...api,command:async request=>{
      if(request.action==='chat.send'){
        state.sends++
        fail('EACCES')
      }
      if(request.action==='session.lifecycle'&&request.payload.snippet&&state.mode==='wait'){
        const result=await api.command(request)
        await new Promise(resolve=>{window.finishSnippet=resolve})
        return result
      }
      if(request.action==='session.lifecycle'&&request.payload.snippet&&state.mode==='ended')
        return {target:request.target,ended:true,archived:false}
      return api.command(request)
    }}
  },draft)
  const mode=value=>app.eval(value=>{window.snippetTest.mode=value},value)
  const snapshot=()=>app.eval(()=>({...window.snippetTest,value:window.conversationValue()}))
  const choose=()=>enter(picker+' button:enabled')
  async function selectCode(){
    await visible(editor)
    await focusEditor()
    await app.selectAll()
    await wait(n=>document.querySelector('.file-status')?.innerText.includes('('+n+' '),code.length)
    await app.chord('Mod+Shift+J')
    await visible(picker)
  }
  await open(area,name)
  await selectCode()
  await snap('picker',picker)
  await mode('wait')
  await choose()
  await snap('waiting','.snippet-issue.actions')
  await enter('.snippet-issue.actions button')
  await gone('.snippet-issue.actions')
  await app.eval(()=>window.finishSnippet())
  await delay(150)
  assert.equal((await snapshot()).value,draft)
  assert.deepEqual((await snapshot()).writes,[])
  await selectCode()
  await mode('ended')
  await choose()
  await snap('ended',session+'[data-outcome=changed]')
  await mode('read')
  await enter(session+' button')
  await choose()
  await snap('read',read)
  assert.equal((await snapshot()).value,draft)
  await mode('deny')
  await enter(read+' button')
  await snap('denied',write+'[data-outcome=unchanged]')
  await diagnostics(write,'composer.draft.write')
  for(const secret of [code,draft,name])assert.ok(!messages.details.includes(secret))
  await app.resize([500,480])
  await snap('compact',write)
  await app.resize([1100,720])
  assert.equal((await snapshot()).value,draft)
  await mode('lose')
  await enter(write+' button')
  await snap('unknown',write+'[data-outcome=unknown]')
  const before=await snapshot()
  assert.ok(before.value.startsWith(draft)&&before.value.includes(code))
  await app.eval(text=>window.otherWindow(text),concurrent)
  await mode('normal')
  await enter(write+' button')
  await snap('changed',write+'[data-outcome=changed]')
  assert.deepEqual((await snapshot()).writes,before.writes)
  assert.equal((await snapshot()).value,concurrent)
  await enter(write+' button:nth-of-type(3)')
  await gone(write)
  await selectCode()
  await mode('lose')
  await choose()
  await visible(write+'[data-outcome=unknown]')
  const retry=await snapshot()
  await mode('normal')
  await enter(write+' button')
  await wait((s,v)=>document.querySelector(s)?.value===v,field,retry.value)
  await snap('restored',field)
  assert.ok(retry.value.startsWith(concurrent)&&retry.value.includes(name+':1'))
  assert.equal(retry.value.split(code).length,2)
  assert.deepEqual((await snapshot()).writes,retry.writes)
  await open(area,md)
  async function selectMarkdown(){
    await visible('.md-document h1')
    await app.eval(()=>{
      const el=document.querySelector('.md-document h1')
      el.closest('.md-document').focus()
      const range=document.createRange()
      range.selectNodeContents(el)
      const selection=getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
    })
    await delay(180)
  }
  await selectMarkdown()
  await mode('clipboard')
  const old=await app.clipboardText()
  await app.chord('Shift+F10')
  await enter(menu+' button:nth-of-type(2)')
  await snap('clipboard',clipboard)
  assert.ok(await app.eval(()=>{
    const editor=document.querySelector('.md-document')
    const box=editor.getBoundingClientRect()
    const selected=getSelection().getRangeAt(0).getBoundingClientRect()
    const layer=document.querySelector('.recovery-list').getBoundingClientRect()
    return editor.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2))&&
      (selected.bottom<=layer.top||selected.top>=layer.bottom||selected.right<=layer.left||selected.left>=layer.right)
  }))
  assert.equal(await app.clipboardText(),old)
  await mode('normal')
  await enter(clipboard+' button')
  await gone(clipboard)
  assert.equal(await app.clipboardText(),heading)
  await selectMarkdown()
  await app.chord('Mod+Shift+J')
  await choose()
  await wait((s,v)=>document.querySelector(s)?.value.includes(v),field,heading)
  await snap('markdown',field)
  const final=await snapshot()
  assert.equal(final.sends,0)
  assert.ok(final.value.startsWith(retry.value)&&final.value.includes(md+':1'))
  assert.equal(final.value.split(heading).length,2)
  assert.equal(await readFile(join(path,name),'utf8'),code)
  await app.restart()
  await app.resize([1100,720])
  await wait((s,v)=>document.querySelector(s)?.value===v,field,final.value)
  await snap('reopened',field)
})
