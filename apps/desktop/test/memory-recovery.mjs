import assert from 'node:assert/strict'
import {writeFile,mkdir,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const issue=operation=>'.memory-issue[data-operation="memory.'+operation+'"]'
const generate='.activity-memory [data-generate]:enabled'
const approve='.activity-memory [data-approve]:enabled'
const dismiss='.activity-memory [data-dismiss]:enabled'
const editor='.activity-memory textarea'
const approved='.activity-memory [data-approved]'
const dismissed='.activity-memory [data-dismissed]'
const readError=issue('read')
const failed=issue('generate')+'[data-outcome=unavailable]'
const approval=issue('approve')
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Activity memory · ${locale}`,async t=>{
  let app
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
      return {text:el.innerText,count:document.querySelectorAll(s).length,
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
    assert.ok(!text.includes(prompt)&&!text.includes(review))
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
  async function manage(){
    await visible('.nav-activity-link')
    await app.eval(()=>document.querySelector('.nav-activity-link').focus())
    await app.chord('Shift+F10')
    await visible('.context-menu:popover-open button:focus')
    await app.key('End')
    await app.key('Enter')
    await visible('.activity-management')
  }
  const prompt=pt?'AUTOR resumo dos pedidos':'AUTOR order overview'
  const review=pt?'Conferir os pedidos de maio.':'Review the May orders.'
  const mode=value=>app.eval(value=>{window.memoryTest.mode=value},value)
  const snapshot=()=>app.eval(()=>window.memoryTest)
  const state=()=>call('memory.read')
  const local=()=>app.eval(s=>document.querySelector(s)?.value,editor)
  async function expand(){
    await visible('.archive-settings')
    if(await app.eval(()=>!document.querySelector('.archive-settings').open))await enter('.archive-settings > summary')
    await visible('.archive-settings[open]')
  }
  async function start(t,initial){
    app=await desktop(t,'scripted',{locale,visible:true})
    await app.resize([1100,720])
    await visible('.workspace-tab')
    await call('workspace.rename',{title:pt?'Portal de clientes':'Customer portal'})
    const session=(await call('tabs.read')).tabs[0].target
    await call('chat.send',{text:prompt,displayLocale:locale},session)
    await wait(text=>document.body.innerText.includes(text),prompt)
    await gone('.composer-stop')
    await app.eval(initial=>{
      const api=window.mirai
      const test={mode:initial,writes:[],generated:[],reads:0}
      window.memoryTest=test
      const fail=code=>{throw Object.assign(Error('SECRET /private-folder/'),{code,args:['SECRET']})}
      window.mirai={...api,command:async request=>{
        const {action,payload}=request
        if(action==='memory.read'){
          test.reads++
          if(test.mode==='read'||test.mode==='offline')fail('serviceDisconnected')
        }
        if(action==='memory.generate'){
          test.writes.push(action)
          const result=await api.command(request)
          test.generated.push(result.state)
          return result
        }
        if(action==='memory.approve'||action==='memory.dismiss'){
          test.writes.push(action)
          if(test.mode==='deny')fail('EACCES')
          if(test.mode==='race'){
            const {generation,expectedState,expectedMemoryId}=payload
            await api.command({...request,action:'memory.dismiss',operationId:crypto.randomUUID(),
              payload:{generation,expectedState,expectedMemoryId}})
          }
          const result=await api.command(request)
          if(test.mode==='lose'){
            test.mode='offline'
            fail('serviceDisconnected')
          }
          return result
        }
        return api.command(request)
      }}
    },initial)
    await manage()
    await expand()
  }
  async function edit(){
    await visible(approve)
    const original=await state()
    assert.equal(original.state,'review')
    assert.ok(original.draft.includes(prompt))
    assert.equal(await local(),original.draft)
    await app.eval(s=>document.querySelector(s).focus(),editor)
    await app.selectAll()
    await app.type(review)
    assert.equal(await local(),review)
    return original
  }
  await t.test('Recover a failed generation and confirm only the reviewed text',async t=>{
    await start(t,'read')
    await snap('read',readError)
    await mode('normal')
    await enter(readError+' button:enabled')
    await snap('before',generate)
    const marker=file=>join(app.dir,file)
    await writeFile(marker('interrupt-memory'),'')
    await writeFile(marker('segurar-resumo'),'')
    try{
      await enter(generate)
      await snap('generating','.activity-memory[data-state=generating]')
    }finally{await writeFile(marker('liberar-resumo'),'')}
    await wait(()=>window.memoryTest.generated.length===1)
    await snap('interrupted',failed)
    assert.equal((await state()).issue.code,'memoryInterrupted')
    const generation=(await call('archive.state')).generation
    assert.ok(generation)
    await unlink(marker('interrupt-memory'))
    await writeFile(marker('sem-resumo'),'')
    await enter(generate)
    await wait(()=>window.memoryTest.generated.length===2)
    await snap('failure',failed)
    assert.equal((await state()).loginRequired,true)
    await diagnostics(failed,'memory.generate')
    await app.resize([500,480])
    await snap('compact',failed)
    await app.resize([1100,720])
    await unlink(marker('sem-resumo'))
    await enter(failed+' button:enabled')
    await visible(generate)
    assert.deepEqual((await snapshot()).generated,['failed','failed'])
    await enter(generate)
    const original=await edit()
    await snap('review',editor)
    await mode('deny')
    await enter(approve)
    await snap('refused',approval+'[data-outcome=unchanged]')
    assert.equal(await local(),review)
    assert.equal((await state()).draft,original.draft)
    await enter(approval+' button:enabled')
    await gone(approval)
    await mode('lose')
    await enter(approve)
    const uncertain=approval+'[data-outcome=unknown]'
    await snap('uncertain',uncertain)
    assert.equal(await local(),review)
    const prior=await snapshot()
    await enter(uncertain+' button:enabled')
    await wait(n=>window.memoryTest.reads>n,prior.reads)
    await mode('normal')
    await enter(uncertain+' button:enabled')
    await gone(approval)
    assert.equal(await snap('approved',approved),review)
    assert.deepEqual((await snapshot()).writes,['memory.generate','memory.generate','memory.generate','memory.approve','memory.approve'])
    assert.equal((await state()).approved,review)
    assert.equal((await call('archive.state')).generation,generation)
    await app.restart()
    await app.resize([1100,720])
    await enter('.activity-rail button:nth-of-type(3):enabled')
    await manage()
    await expand()
    assert.equal(await snap('reopened',approved),review)
    assert.equal((await state()).approved,review)
  })
  await t.test('A concurrent dismissal cannot be overwritten by a stale review',async t=>{
    await start(t,'normal')
    await enter(generate)
    const original=await edit()
    await mode('deny')
    await enter(dismiss)
    await snap('dismiss',issue('dismiss')+'[data-outcome=unchanged]')
    assert.equal(await local(),review)
    assert.equal((await state()).memoryId,original.memoryId)
    await enter(issue('dismiss')+' button:enabled')
    await gone(issue('dismiss'))
    await visible(editor+':focus')
    await mode('race')
    await enter(approve)
    await snap('changed',approval+'[data-outcome=changed]')
    assert.equal(await local(),review)
    const current=await state()
    assert.equal(current.state,'dismissed')
    assert.equal(current.approved,null)
    await enter(approval+' button:enabled')
    await gone(approval)
    await snap('dismissed',dismissed)
    assert.deepEqual((await snapshot()).writes,['memory.generate','memory.dismiss','memory.approve'])
    assert.equal((await state()).memoryId,current.memoryId)
  })
})
