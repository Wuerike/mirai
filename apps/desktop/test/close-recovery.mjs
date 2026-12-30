import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {mkdir,unlink,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {promisify} from 'node:util'
import {PROTOCOL_VERSION,tabKey} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const native=process.env.MIRAI_NATIVE_CLOSE==='1'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Closing a window · ${locale}`,async t=>{
  const app=await desktop(t,'scripted',{locale,visible:true})
  const messages={}
  const folder=join(output??app.dir,locale)
  await mkdir(folder,{recursive:true})
  const call=(action,payload={})=>app.eval(request=>window.mirai.command(request),
    {action,target:app.scope,payload,version:PROTOCOL_VERSION,operationId:crypto.randomUUID()})
  async function wait(predicate){
    for(let i=0;i<150;i++){
      if(await app.eval(predicate))return
      await delay(80)
    }
    assert.fail(predicate+'\n'+await app.eval(()=>document.body.innerText.slice(-500)))
  }
  async function probe(choices=[],code,index=0){
    const nativeIndex=code&&native?index:undefined
    const parent=nativeIndex!==undefined?await app.x11WindowId():null
    const size=await app.eval(()=>[innerWidth,innerHeight])
    const pending=app.closeProbe({choices,nativeIndex})
    if(parent){
      const args=['apps/desktop/review/close-dialog.py',String(parent),join(folder,code+'.png'),...size.map(String)]
      const [result,capture]=await Promise.allSettled([pending,promisify(execFile)('/usr/bin/python3',args,{timeout:11000})])
      if(capture.status==='rejected')throw capture.reason
      t.diagnostic(code+' '+capture.value.stdout.trim())
      if(result.status==='rejected')throw result.reason
    }
    const result=await pending
    assert.equal(result.allowed,!result.boxes.length)
    assert.doesNotMatch(JSON.stringify(result.boxes),/SECRET|private-folder|menu\.ts|navigation|customer portal/i)
    if(code){
      const box=result.boxes[index]
      assert.ok(box,code)
      assert.equal(result.responses[index],0)
      messages[code]=[box.title,box.message,box.detail,...box.buttons].filter(Boolean).join('\n')
      await writeFile(join(folder,'messages.json'),JSON.stringify(messages,null,2))
    }
    return result.boxes
  }
  async function editor(code){
    await delay(350)
    messages[code]=await app.eval(()=>document.querySelector('.view-lines').innerText)
    if(output)await app.capture(join(folder,code+'.png'))
    await writeFile(join(folder,'messages.json'),JSON.stringify(messages,null,2))
  }
  await app.resize([1100,720])
  await wait(()=>!!document.querySelector('.workspace-tab'))
  await call('workspace.rename',{title:locale==='pt-BR'?'Portal de clientes':'Customer portal'})
  const path='menu.ts',file={kind:'file',target:app.scope,path}
  const state=await call('tabs.read')
  const original='export const menu = []'
  const edited="export const navigation = ['home']"
  await call('files.create',{path,content:original})
  await call('tabs.save',{tabs:[...state.tabs,file],selected:tabKey(file),revision:state.revision})
  await app.reload()
  await wait(()=>document.querySelector('.view-lines')?.textContent.includes('menu'))
  await editor('before')
  assert.deepEqual(await probe(),[])
  const marker=join(app.dir,'draft-storage-full')
  await writeFile(marker,'')
  await app.eval(()=>{
    window.fault={mode:'refuse',writes:0,trace:[]}
    const api=window.mirai
    window.mirai={...api,command:async request=>{
      const fault=window.fault
      if(request.action==='draft.read'&&request.payload.verifyOperation){
        fault.trace.push('read')
        if(fault.mode==='offline')throw Object.assign(Error('SECRET /private-folder/'),{code:'serviceDisconnected'})
      }
      if(request.action==='draft.put'){
        fault.writes++
        fault.trace.push('write')
        if(fault.mode==='lose'){
          await api.command(request)
          fault.mode='offline'
          throw Error('SECRET /private-folder/')
        }
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.fault.mode=value},value)
  const point=await app.eval(()=>{
    const rect=document.querySelector('.view-line').getBoundingClientRect()
    return [rect.left+10,rect.top+8]
  })
  await app.clickAt(...point)
  await app.selectAll()
  await app.type(edited)
  await wait(()=>window.fault.writes===1)
  await wait(()=>!!document.querySelector('.file-error'))
  assert.doesNotMatch(await app.eval(()=>document.body.innerText),/ENOSPC|private-folder/)
  const [box]=await probe([],'draft')
  assert.equal(box.defaultId,0)
  assert.equal(box.cancelId,0)
  assert.equal(box.buttons.length,3)
  assert.equal((await call('draft.read',{path})).content,original)
  const before=await app.clipboardText()
  await probe([2,0,0],'details',1)
  assert.equal(await app.clipboardText(),before)
  const [,preview]=await probe([2,1,0])
  assert.equal(await app.clipboardText(),preview.detail)
  assert.equal(JSON.parse(preview.detail).operation,'draft.put')
  assert.equal(JSON.parse(preview.detail).cause,'ENOSPC')
  await app.resize([500,480])
  await delay(350)
  await probe([],'compact')
  await app.resize([1100,720])
  await delay(350)
  const writes=await app.eval(()=>window.fault.writes)
  await unlink(marker)
  await mode('lose')
  await probe([1,0],'uncertain',1)
  assert.equal(await app.eval(()=>window.fault.writes),writes+1)
  await mode('normal')
  assert.deepEqual(await probe(),[])
  assert.equal(await app.eval(()=>window.fault.writes),writes+1)
  assert.deepEqual(await app.eval(()=>window.fault.trace.slice(-4)),['read','write','read','read'])
  await app.restart()
  await app.resize([1100,720])
  await wait(()=>document.querySelector('.view-lines')?.textContent.includes('navigation'))
  const saved=await call('draft.read',{path})
  assert.equal(saved.content,edited)
  assert.equal(saved.saved,original)
  await editor('reopened')
  await app.eval(()=>{
    const api=window.mirai
    window.mirai={...api,command:async request=>{
      if(request.action==='tabs.save')throw Object.assign(Error('SECRET /private-folder/'),{code:'invalidTabSelection'})
      return api.command(request)
    }}
    window.restoreApi=()=>{window.mirai=api}
    document.querySelector('[role=tab][aria-selected=false]').click()
  })
  await wait(()=>!!document.querySelector('.tab-issues'))
  await probe([],'tabs')
  await app.eval(()=>{
    window.restoreApi()
    document.querySelector('.tab-issues [data-recovery-action="accept"]').focus()
  })
  await app.key('Enter')
  await wait(()=>!document.querySelector('.tab-issues'))
  assert.deepEqual(await probe(),[])
})
