import {bounds} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const field='.composer-field textarea'
const issue=(op,cause)=>'.attachment-issue[data-operation="'+op+'"][data-cause="'+cause+'"]'
const add=cause=>issue('attachment.add',cause)
const thumbnail=cause=>issue('chat.attachment',cause)
const valid='.chat-composer .attachment img'
const remove='[data-attachment-remove]'
const submit='.composer-send:enabled'
const message='.message-send-issue[data-operation="chat.send"][data-outcome=unchanged]'
const sent='.user-message .attachments'
const gif='R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Attachment recovery · ${locale}`,async t=>{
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
    assert.doesNotMatch(await app.eval(()=>document.body.innerText),/SECRET|private-folder|Falha de detecção no ensaio/)
    messages[code]=result.text
    if(output){
      await app.capture(join(output,locale,code+'.png'))
      await writeFile(join(output,locale,'messages.json'),JSON.stringify(messages,null,2))
    }
    return result.text
  }
  async function diagnostics(selector,operation){
    const button=selector+' [data-attachment-details]'
    const before=await app.clipboardText()
    await enter(button)
    await visible('.tab-diagnostics')
    const text=await snap('details','.tab-diagnostics')
    assert.equal(JSON.parse(text).operation,operation)
    assert.doesNotMatch(text,/SECRET|private-folder|Falha de detecção no ensaio|mirai-desktop-test|portal-clientes|customer-portal/)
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
  await visible(field+':enabled')
  const draft=pt?'Conferir a imagem':'Review the image'
  const preserved=()=>wait((s,v)=>document.querySelector(s)?.value===v,field,draft)
  await app.eval(s=>document.querySelector(s).focus(),field)
  await app.type(draft)
  await preserved()
  await app.eval(gif=>{
    const api=window.mirai
    const state={mode:'denied',sends:[],reads:[]}
    window.attachmentTest=state
    // Report boundary sizes only for the named test files, without allocating 64 MiB per paste.
    const size=Object.getOwnPropertyDescriptor(Blob.prototype,'size').get
    const mb=1<<20
    const sizes={'large.gif':50*mb+1,'first.gif':50*mb,'second.gif':14*mb}
    Object.defineProperty(File.prototype,'size',{configurable:true,get(){return sizes[this.name]??size.call(this)}})
    const bytes=Uint8Array.from(atob(gif),c=>c.charCodeAt(0))
    window.addFixture=(names,drop)=>{
      const transfer=new DataTransfer()
      for(const name of names){
        const file=new File([name==='broken.gif'?bytes.slice(0,6):bytes],name,{type:name.endsWith('.txt')?'text/plain':'image/gif'})
        transfer.items.add(file)
      }
      const event=drop?new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}):
        new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true})
      document.querySelector('.composer-field textarea').dispatchEvent(event)
      return event.defaultPrevented
    }
    const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code})}
    window.mirai={...api,command:async request=>{
      const {action,payload}=request
      if(action==='chat.send'){
        state.sends.push(payload.images?.map(i=>i.name))
        if(state.mode==='denied')fail('agentAcpImagesUnavailable')
      }
      if(action==='chat.attachment'){
        state.reads.push(payload)
        if(state.mode==='missing')fail('imageNotFound')
        const real=await api.command(request)
        if(state.mode==='mismatched')return {...real,id:crypto.randomUUID()}
        if(state.mode==='corrupt')return {...real,data:'R0lGODlh'}
        return real
      }
      return api.command(request)
    }}
  },gif)
  const state=()=>app.eval(()=>window.attachmentTest)
  const mode=value=>app.eval(value=>{window.attachmentTest.mode=value},value)
  async function attach(names,drop=false){
    assert.ok(await app.eval((names,drop)=>window.addFixture(names,drop),names,drop))
  }
  async function count(n){
    await wait((s,n)=>document.querySelectorAll(s).length===n,remove,n)
    await preserved()
  }
  async function refusal(key,cause,n){
    const selector=add(cause)
    await snap(key,selector)
    await count(n)
    await enter(selector+' button:enabled')
    await gone(selector)
    await count(n)
  }
  await attach(['first.gif','notes.txt'])
  await refusal('format','unsupportedFormat',1)
  await attach(['large.gif'],true)
  await refusal('size','largerThanMb',1)
  await attach(['second.gif','overflow.gif'])
  await refusal('total','imagesExceedMb',2)
  await enter(remove)
  await count(1)
  await enter(remove)
  await count(0)
  await attach(Array.from({length:21},(_,i)=>'review-'+(i+1)+'.gif'),true)
  await refusal('count','upToImagesPerMessage',20)
  for(let n=19;n>=1;n--){
    await enter('.chat-composer .attachment:last-child '+remove)
    await count(n)
  }
  await visible(valid+'[alt="review-1.gif"]')
  await attach(['broken.gif'])
  const broken=issue('attachment.preview','invalidImages')
  await snap('invalid',broken)
  await gone(submit)
  await enter(broken+' button:enabled')
  await gone(broken)
  await count(1)
  await visible(valid+'[alt="review-1.gif"]')
  await enter(submit)
  await snap('send',message)
  await count(1)
  await enter(message+' [data-message-review]')
  await gone(message)
  await mode('missing')
  await enter(submit)
  const missing=thumbnail('imageNotFound')
  await snap('missing',missing)
  const height=(await bounds(app,'.user-message')).height
  await gone(remove)
  await diagnostics(missing,'chat.attachment')
  const first=await state()
  for(const secret of [first.reads[0].id,gif,draft,'review-1.gif'])assert.ok(!messages.details.includes(secret))
  await app.resize([500,480])
  await snap('compact',missing)
  await app.resize([1100,720])
  await mode('mismatched')
  await enter(missing+' button:enabled')
  const mismatch=thumbnail('invalidResponse')
  await snap('mismatched',mismatch)
  await mode('corrupt')
  await enter(mismatch+' button:enabled')
  const corrupt=thumbnail('invalidImages')
  await snap('corrupt',corrupt)
  await mode('normal')
  await enter(corrupt+' button:enabled')
  async function confirmed(key){
    await wait(s=>document.querySelector(s+' img')?.naturalWidth===1,sent)
    await gone('.attachment-issue')
    await snap(key,'.user-message')
    assert.equal(await app.eval(()=>document.querySelectorAll('.user-message').length),1)
  }
  await confirmed('recovered')
  assert.equal((await bounds(app,'.user-message')).height,height)
  const done=await state()
  assert.deepEqual(done.sends,[['review-1.gif'],['review-1.gif']])
  assert.ok(done.reads.length>=4)
  assert.ok(done.reads.every(r=>r.id===first.reads[0].id&&r.inspectAttachment===true))
  await app.restart()
  await app.resize([1100,720])
  await confirmed('reopened')
})
