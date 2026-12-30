import {bounds,reachable} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const area='[data-root=""] '
const issue=op=>'.file-issue[data-operation="'+op+'"]'
const read=issue('draft.read'),save=issue('draft.save')
const load='.markdown-issue[data-operation="markdown.load"]'
const image='.markdown-issue[data-operation="files.readBinary"]'
const diagram='.md-code-block .markdown-issue'
const editor='.code-editor .view-line'
const tab=name=>'[data-tab-key*="'+name+'"]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Markdown recovery · ${locale}`,async t=>{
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
  const name='guide.md',file=join(path,name),route=join(path,'route.svg')
  const title=pt?'Guia de entrega':'Delivery guide'
  const original='# '+title+'\n\n'+(pt?'Etapas da entrega':'Delivery stages')+'\n\n![Links](route.svg)\n'
  const fence=String.fromCharCode(96).repeat(3)
  await writeFile(file,original,{flag:'wx'})
  await writeFile(join(path,'diagram.md'),'# '+title+'\n\n'+fence+'mermaid\nflowchart LR\nA --> [\n'+fence+'\n',{flag:'wx'})
  await writeFile(join(path,'data.md'),Buffer.from([0,1,255]),{flag:'wx'})
  const instrument=mode=>app.eval(mode=>{
    const api=window.mirai
    const state={mode,images:0,puts:0,saves:0}
    window.markdownTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action}=request
      if(action==='draft.read'&&state.mode==='read')fail('EACCES')
      if(action==='files.readBinary')state.images++
      if(action==='draft.put')state.puts++
      if(action==='draft.save'){
        state.saves++
        if(state.mode==='save')fail('draftStorageDenied')
      }
      return api.command(request)
    }}
  },mode)
  const mode=value=>app.eval(value=>{window.markdownTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.markdownTest)
  const loaded=()=>wait(()=>document.querySelector('.md-document img[src^="blob:"]')?.naturalWidth>0)
  await app.blockMarkdownEditor(true)
  await app.reload()
  await visible('.workspace-tab')
  await instrument('read')
  await open(area,name)
  await snap('read',read)
  await mode('normal')
  await enter(read+' button:enabled')
  await visible(load)
  if(await app.eval(()=>!!document.querySelector('.window-issues')))await enter('.window-recovery > button')
  await snap('load',load)
  await diagnostics(load,'markdown.load')
  await app.resize([500,480])
  await snap('compact',load)
  await app.resize([1100,720])
  await enter(load+' button:nth-of-type(3)')
  await visible(editor)
  await gone(load)
  await wait(()=>!!document.activeElement?.closest('.code-editor'))
  await snap('source','.file-bar')
  assert.equal(await readFile(file,'utf8'),original)
  await app.blockMarkdownEditor(false)
  await app.reload()
  await visible(tab(name)+'[data-selected=true]')
  await snap('missing',image)
  const imageHeight=(await bounds(app,'.md-image')).height
  await instrument('normal')
  await writeFile(route,'broken',{flag:'wx'})
  await enter(image+' button:enabled')
  await wait(()=>window.markdownTest.images>0)
  await wait((s,old)=>document.querySelector(s)?.innerText&&document.querySelector(s).innerText!==old,image,messages.missing)
  await snap('broken',image)
  assert.equal((await bounds(app,'.md-image')).height,imageHeight)
  await writeFile(route,'<svg xmlns="http://www.w3.org/2000/svg" width="240" height="54"><rect width="240" height="54" rx="9" fill="#eef4fd"/><path d="M30 27H210" stroke="#3670af" stroke-width="3"/><g fill="#3670af"><circle cx="30" cy="27" r="9"/><circle cx="120" cy="27" r="9"/><circle cx="210" cy="27" r="9"/></g></svg>')
  await enter(image+' button:enabled')
  await loaded()
  await gone(image)
  await wait(()=>document.activeElement?.matches('.md-image img'))
  await snap('restored','.md-document h1')
  assert.equal((await bounds(app,'.md-image')).height,imageHeight)
  assert.equal((await snapshot()).puts,0)
  assert.equal(await readFile(file,'utf8'),original)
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
  const suffix=' v2'
  await app.type(suffix)
  await visible(tab(name)+'[data-dirty=true]')
  const draft=()=>call('draft.read',{path:name})
  for(let i=0;i<100&&!(await draft()).content.includes(suffix);i++)await delay(75)
  assert.ok((await draft()).content.includes(title+suffix))
  await mode('save')
  await app.chord('Mod+S')
  await visible(save)
  await reachable(app,save+' button:first-of-type')
  await snap('save',save)
  assert.equal(await readFile(file,'utf8'),original)
  await mode('normal')
  await enter(save+' button:enabled')
  await gone(save)
  assert.equal((await snapshot()).saves,1)
  assert.equal(await readFile(file,'utf8'),original)
  await app.eval(()=>document.querySelector('.md-document').focus())
  await app.chord('Mod+S')
  await gone(tab(name)+'[data-dirty=true]')
  await snap('saved','.md-document h1')
  const saved=await readFile(file,'utf8')
  assert.ok(saved.includes(title+suffix)&&saved.includes('route.svg'))
  assert.equal((await snapshot()).saves,2)
  await open(area,'diagram.md')
  await snap('diagram',diagram)
  await open(area,'data.md')
  await snap('binary','.file-no-preview')
  await enter(tab(name)+' [role=tab]')
  await loaded()
  await app.restart()
  await app.resize([1100,720])
  await visible(tab(name)+'[data-selected=true]')
  await loaded()
  await gone('.markdown-issue')
  assert.equal(await snap('reopened','.md-document h1'),title+suffix)
  assert.equal(await readFile(file,'utf8'),saved)
})
