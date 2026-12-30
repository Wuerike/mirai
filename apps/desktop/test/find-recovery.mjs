import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const area='[data-root=""] '
const bar='.content-find',input=bar+' input'
const state=value=>bar+'[data-state="'+value+'"]'
const find='.content-find-issue[data-operation="content.find"]'
const highlight='.content-find-issue[data-operation="content.highlight"]'
const field='.composer-field textarea'
const tab=name=>'[data-tab-key*="'+name+'"]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Content find recovery · ${locale}`,async t=>{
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
  const name='guide.md',file=join(path,name)
  const title=pt?'Guia de entrega':'Delivery guide'
  const token='Atlas'
  const original='# '+title+'\n\nAtlas [v2]\n\n**At**las [v2]\n'
  const draft=pt?'Revisar alterações':'Review changes'
  await writeFile(file,original,{flag:'wx'})
  await app.eval(()=>{
    const walk=document.createTreeWalker.bind(document)
    const set=CSS.highlights.set.bind(CSS.highlights)
    window.findFault='normal'
    document.createTreeWalker=(root,what,...args)=>{
      if(window.findFault==='walk'&&what===NodeFilter.SHOW_TEXT&&root.matches?.('.md-scroll,.history-scroll'))
        throw Error('SECRET /private-folder/')
      return walk(root,what,...args)
    }
    CSS.highlights.set=(key,value)=>{
      if(window.findFault==='highlight'&&key.startsWith('mirai-find-'))throw Error('SECRET /private-folder/')
      return set(key,value)
    }
  })
  const mode=value=>app.eval(value=>{window.findFault=value},value)
  const noHighlights=()=>wait(()=>!Array.from(CSS.highlights.keys()).some(k=>k.startsWith('mirai-find-')))
  const count=(n,total=2)=>wait((n,total)=>document.querySelector('.content-find [role=status]')?.textContent.includes(n+'/'+total),n,total)
  async function search(text){
    await visible(input+':focus')
    await app.selectAll()
    await app.type(text)
    await wait((s,v)=>document.querySelector(s)?.value===v,input,text)
  }
  await visible(field+':enabled')
  await app.eval(s=>document.querySelector(s).focus(),field)
  await app.type(draft)
  await app.chord('Mod+F')
  await mode('walk')
  await search('xyz-9999')
  await visible(state('failed'))
  await snap('chat',find)
  await mode('normal')
  await enter(find+' button')
  await visible(state('empty'))
  await visible(input+':focus')
  await app.key('Escape')
  await gone(bar)
  await visible(field+':focus')
  assert.equal(await app.eval(s=>document.querySelector(s).value,field),draft)
  await open(area,name)
  await visible('.md-document h1')
  await app.eval(()=>{
    const heading=document.querySelector('.md-document h1')
    heading.closest('.md-document').focus()
    const range=document.createRange()
    range.selectNodeContents(heading)
    range.collapse(false)
    const selection=getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
  })
  const edited=title+' v2'
  await app.type(' v2')
  await visible(tab(name)+'[data-dirty=true]')
  const read=()=>call('draft.read',{path:name})
  for(let i=0;i<100&&!(await read()).content.includes(edited);i++)await delay(75)
  assert.ok((await read()).content.includes(edited))
  await app.chord('Mod+F')
  await search('xyz-9999')
  await snap('empty',state('empty'))
  await gone('.content-find-issue')
  await mode('walk')
  await search(token)
  await visible(state('failed'))
  await snap('failed',find)
  await noHighlights()
  await diagnostics(find,'content.find')
  for(const secret of [name,edited,token])assert.ok(!messages.details.includes(secret))
  await app.resize([500,480])
  await snap('compact',find)
  await app.resize([1100,720])
  await mode('normal')
  await enter(find+' button')
  await visible(input+':focus')
  await count(1)
  await snap('restored',state('ready'))
  await app.key('Enter')
  await count(2)
  await snap('next',bar)
  await app.chord('Shift+Enter')
  await count(1)
  await mode('highlight')
  await search('[v2]')
  await visible(state('partial'))
  await count(1)
  await snap('highlight',highlight)
  await app.key('Enter')
  await count(2)
  await mode('normal')
  await enter(highlight+' button')
  await visible(state('ready'))
  await visible(input+':focus')
  await wait(()=>Array.from(CSS.highlights).some(([key,group])=>key.startsWith('mirai-find-')&&group.size===2))
  await app.key('Escape')
  await gone(bar)
  await noHighlights()
  await visible('.md-document:focus')
  assert.equal(await readFile(file,'utf8'),original)
  assert.ok((await read()).content.includes(edited))
  await app.restart()
  await app.resize([1100,720])
  await visible(tab(name)+'[data-selected=true][data-dirty=true]')
  await visible('.md-document h1')
  await gone(bar)
  await app.eval(()=>document.querySelector('.md-document').focus())
  await app.chord('Mod+F')
  await search(token)
  await count(1)
  await snap('reopened',state('ready'))
  assert.equal(await app.eval(()=>document.querySelector('.md-document h1').textContent),edited)
  assert.equal(await readFile(file,'utf8'),original)
})
