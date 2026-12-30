import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile,realpath,rename} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const area='[data-root=""] '
const issue=op=>'.image-issue[data-operation="'+op+'"]'
const read=issue('files.readBinary'),decode=issue('image.decode'),reveal=issue('files.reveal')
const tab=name=>'[data-tab-key*="'+name+'"]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Image recovery · ${locale}`,async t=>{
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
  const name='route.svg',file=join(path,name)
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="920" height="540" viewBox="0 0 920 540">'+
    '<rect width="920" height="540" fill="#e1edfa"/><circle cx="667" cy="175" r="91" fill="#ffbb74"/>'+
    '<path fill="#4672a0" d="M0 355L208 124L377 250L551 109L920 422V540H0Z"/>'+
    '<path fill="#204869" d="M0 303L314 454L720 257L920 364V540H0Z"/>'+
    '<path fill="none" stroke="#f0faf7" stroke-width="8" stroke-linecap="round" stroke-dasharray="3 19" d="M140 422Q280 530 464 423T797 392"/>'+
    '<g fill="#ffbd80"><circle cx="140" cy="422" r="18"/><circle cx="797" cy="392" r="18"/></g></svg>'
  await writeFile(file,'<svg corrupt',{flag:'wx'})
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'EACCES',reads:[],reveals:[]}
    window.imageTest=state
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload}=request
      if(action==='files.readBinary'){
        state.reads.push(payload.path)
        if(state.mode==='invalid')return {size:4,base64:'!!!!===='}
        if(state.mode!=='normal')fail(state.mode)
      }
      if(action==='files.reveal'||action==='files.revealPath'){
        state.reveals.push(payload.path)
        if(state.mode!=='normal')fail(state.mode)
        return {}
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.imageTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.imageTest)
  const loaded=()=>wait(()=>document.querySelector('.image-frame img')?.naturalWidth===920&&
    document.querySelector('.file-status')?.innerText.includes('920 × 540'))
  await open(area,name)
  await snap('denied',read)
  await diagnostics(read,'files.readBinary')
  assert.ok(!messages.details.includes(name))
  await app.resize([500,480])
  await snap('compact',read)
  await app.resize([1100,720])
  const showFolder=read+' button:nth-of-type(3)'
  await mode('fileManagerUnavailableGio')
  await enter(showFolder)
  await snap('reveal',reveal+'[data-state=failed]')
  await mode('normal')
  await enter(reveal+' button:enabled')
  await gone(reveal)
  assert.deepEqual((await snapshot()).reveals,[name,name])
  await mode('serviceDisconnected')
  await enter(showFolder)
  await snap('unknown',reveal+'[data-state=unknown]')
  await enter(reveal+' button:enabled')
  await gone(reveal)
  assert.deepEqual((await snapshot()).reveals,[name,name,name])
  for(const [key,cause] of [['large','fileTooLargeToPreviewMb'],['outside','linkOutsideTheFileTree'],
    ['unavailable','checkoutUnavailableInThisActivity'],['invalid','invalid'],['broken','normal']]){
    await mode(cause)
    const previous=(await snapshot()).reads.length
    await enter(read+' button:enabled')
    await wait(n=>window.imageTest.reads.length>n,previous)
    await snap(key,key==='broken'?decode:read)
    assert.equal((await snapshot()).reads.length,previous+1)
  }
  assert.equal(await readFile(file,'utf8'),'<svg corrupt')
  await writeFile(file,svg)

  await loaded()
  await gone('.image-issue')
  await snap('restored','.file-status')
  await enter('.image-frame')
  await visible('.image-view[data-actual=true]')
  await snap('actual','.file-status')
  const hidden=join(path,'route-away.svg')
  await rename(file,hidden)
  await snap('missing',read)
  assert.equal(await app.eval(()=>document.querySelector('.file-status').innerText.trim()),'')
  await gone('.image-frame')
  await rename(hidden,file)
  await loaded()
  await visible('.image-view[data-actual=true]')
  await snap('watched','.file-status')
  await gone('.image-issue')
  await enter('.image-frame')
  await gone('.image-view[data-actual=true]')
  await app.restart()
  await app.resize([1100,720])
  await visible(tab(name)+'[data-selected=true]')
  await loaded()
  await gone('.image-issue')
  await snap('reopened','.file-status')
  assert.equal(await readFile(file,'utf8'),svg)
})
