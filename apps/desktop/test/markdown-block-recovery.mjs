import {reachable} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const area='[data-root=""] '
const menu='.md-slash[role=listbox]'
const selected=menu+' [role=option][aria-selected=true]'
const editor='.md-document'
const tab=name=>'[data-tab-key*="'+name+'"]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Markdown block recovery · ${locale}`,async t=>{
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
  const name='blocks.md',file=join(path,name)
  const title=pt?'Guia de entrega':'Delivery guide'
  const subtitle=pt?'Preparação':'Preparation'
  const note=pt?'Plano da equipe':'Team plan'
  const original='# '+title+'\n\n'+note+'\n'
  await writeFile(file,original,{flag:'wx'})
  await open(area,name)
  await visible(editor+' p')
  await app.eval(()=>{
    const p=document.querySelector('.md-document p')
    p.closest('.md-document').focus()
    getSelection().collapse(p.firstChild,p.textContent.length)
  })
  await delay(100)
  await app.key('Enter')
  await app.type('/')
  await visible(selected)
  await snap('menu',menu)
  const clean=async()=>{
    await gone('.md-editor [role=alert],.markdown-issue,.file-issue')
    await visible(editor+':focus')
  }
  await app.type('zzzz')
  await gone(menu)
  await clean()
  assert.equal(await snap('unmatched',editor+' > p:last-child'),'/zzzz')
  for(let i=0;i<4;i++)await app.chord('Backspace')
  await visible(selected)
  await clean()
  assert.equal(await snap('restored',menu),messages.menu)
  await app.key('Escape')
  await gone(menu)
  await clean()
  assert.equal(await app.eval(()=>document.querySelector('.md-document > p:last-child').textContent),'/')
  await app.chord('Backspace')
  await app.type('/h2')
  await visible(selected)
  await app.chord('Home')
  await gone(menu)
  await clean()
  assert.equal(await snap('moved',editor+' > p:last-child'),'/h2')
  await app.chord('End')
  await visible(selected)
  const stale='.markdown-issue[data-operation="markdown.block"][data-cause=treeItemChanged]'
  await app.eval(s=>{
    const tiptap=document.querySelector('.md-document').editor
    document.addEventListener('mousedown',()=>tiptap.commands.setTextSelection(1),{capture:true,once:true})
    document.querySelector(s).dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}))
  },selected)
  await visible(stale)
  await reachable(app,stale+' button:first-of-type')
  await snap('stale',stale)
  await gone(editor+' h2')
  assert.deepEqual(await app.eval(()=>Array.from(document.querySelectorAll('.md-document > *'),node=>node.textContent)),[title,note,'/h2'])
  await enter(stale+' button:first-of-type')
  await gone(stale)
  await app.eval(()=>document.querySelector('.md-document').editor.commands.focus('end'))
  await visible(editor+':focus')
  await delay(80)
  await app.chord('Backspace')
  await app.type('eading')
  await visible(selected)
  await app.resize([500,620])
  await delay(320)
  await app.chord('ArrowDown')
  await wait(s=>document.querySelector(s+' small')?.innerText==='##',selected)
  await app.chord('ArrowUp')
  await wait(s=>document.querySelector(s+' small')?.innerText==='#',selected)
  await app.chord('ArrowDown')
  await wait(s=>document.querySelector(s+' small')?.innerText==='##',selected)
  await wait(s=>{
    const doc=document.querySelector('.md-document')
    return doc.getAttribute('aria-activedescendant')===document.querySelector(s)?.id&&
      doc.getAttribute('aria-controls')===document.querySelector('.md-slash')?.id
  },selected)
  await snap('selected',menu)
  await app.chord('Tab')
  await gone(menu)
  await visible(editor+' h2')
  await clean()
  await app.type(subtitle)
  await app.resize([1100,720])
  await delay(320)
  assert.equal(await snap('inserted',editor+' h2'),subtitle)
  const failure='.markdown-issue[data-operation="markdown.block"]'
  const before=failure+'[data-cause=unknown]'
  const after=failure+'[data-cause=unconfirmed]'
  await app.key('Enter')
  await app.type('/h3')
  await wait(s=>document.querySelector(s+' small')?.innerText==='###',selected)
  await app.eval(()=>{
    const view=document.querySelector('.md-document').editor.view
    const dispatch=view.dispatch.bind(view)
    const probe={mode:'before',calls:0}
    window.blockProbe=probe
    view.dispatch=tr=>{
      if(!tr.docChanged||!tr.getMeta('miraiBlock'))return dispatch(tr)
      probe.calls++
      if(probe.mode==='before')throw Error('SECRET /private-folder/before')
      dispatch(tr)
      if(probe.mode==='after')throw Error('SECRET /private-folder/after')
    }
  })
  await app.key('Enter')
  await visible(before)
  await reachable(app,before+' button:first-of-type')
  await snap('refused',before)
  await gone(editor+' h3')
  await diagnostics(before,'markdown.block')
  assert.doesNotMatch(messages.details,/blocks\.md|\/h3|Preparation|Preparação/)
  await enter(before+' button:first-of-type')
  await gone(before)
  await wait(s=>document.querySelector(s+' small')?.innerText==='###',selected)
  assert.equal(await app.eval(()=>window.blockProbe.calls),1)
  await app.eval(()=>{window.blockProbe.mode='after'})
  await app.key('Enter')
  await visible(editor+' h3')
  await visible(after)
  await reachable(app,after+' button:first-of-type')
  await snap('unconfirmed',after)
  await app.eval(()=>{window.blockProbe.mode='ok'})
  await enter(after+' button:first-of-type')
  await clean()
  assert.equal(await app.eval(()=>window.blockProbe.calls),2)
  const heading=pt?'Revisão final':'Final review'
  await app.type(heading)
  await wait((s,v)=>document.querySelector(s+' h3')?.textContent===v,editor,heading)
  await visible(tab(name)+'[data-dirty=true]')
  assert.equal(await readFile(file,'utf8'),original)
  await app.chord('Mod+S')
  await gone(tab(name)+'[data-dirty=true]')
  const saved=await readFile(file,'utf8')
  assert.deepEqual(saved.split('\n').filter(Boolean),['# '+title,note,'## '+subtitle,'### '+heading])
  await app.restart()
  await app.resize([1100,720])
  await visible(editor+' h3')
  await gone(menu)
  await gone(failure)
  assert.equal(await snap('reopened',editor+' h3'),heading)
  assert.equal(await readFile(file,'utf8'),saved)
})
