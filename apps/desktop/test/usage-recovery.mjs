import {command} from '@mirai/contracts'
import {bounds} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {mkdir,unlink,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const trigger='.subscription-footer > button[aria-haspopup=dialog]'
const panel='#subscription-usage'
const row=(id,status)=>panel+' section:is([data-provider='+id+'],[data-agent-client='+id+'])[data-status='+status+']'
const stale=row('claude','stale'),unavailable=row('claude','unavailable'),available=row('claude','available')
const zero=row('copilot','available'),login=row('codex','login')
const refresh=panel+' .dialog-actions > button'
const retry=' .usage-recovery button'
function controls(app){
  async function wait(predicate,...args){
    for(let i=0;i<160;i++){
      if(await app.eval(predicate,...args))return
      await delay(70)
    }
    assert.fail(predicate+' '+args.join(' ')+'\n'+await app.eval(()=>document.body.innerText.slice(-640)))
  }
  const visible=selector=>wait(s=>!!document.querySelector(s),selector)
  const gone=selector=>wait(s=>!document.querySelector(s),selector)
  const focused=selector=>wait(s=>document.activeElement.matches(s),selector)
  async function enter(selector){
    await visible(selector)
    await app.eval(s=>document.querySelector(s).focus(),selector)
    await app.key('Enter')
  }
  return {wait,visible,gone,focused,enter}
}

await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Subscription recovery · ${locale}`,async t=>{
  const app=await desktop(t,'usage-inventory',{locale,visible:true})
  const messages={}
  if(output)await mkdir(join(output,locale),{recursive:true})
  const {wait,visible,gone,focused,enter}=controls(app)
  async function snap(code,selector){
    await visible(selector)
    await app.eval(s=>document.querySelector(s).scrollIntoView({block:'center'}),selector)
    await delay(230)
    const result=await app.eval(s=>{
      const el=document.querySelector(s),container=el.closest('dialog')??el.closest('#subscription-usage')??el
      const box=container.getBoundingClientRect(),row=el.getBoundingClientRect()
      return {text:el.innerText,count:document.querySelectorAll(s).length,
        fits:box.left>=-1&&box.top>=-1&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1&&
          container.scrollWidth<=container.clientWidth+1&&row.top>=box.top-1&&row.bottom<=box.bottom+1}
    },selector)
    assert.equal(result.count,1,code)
    assert.ok(result.fits,code)
    assert.doesNotMatch(result.text,/SECRET|private-folder|Conexão de uso interrompida|fixture@example/)
    messages[code]=result.text
    if(output){
      await app.capture(join(output,locale,code+'.png'))
      await writeFile(join(output,locale,'messages.json'),JSON.stringify(messages,null,2))
    }
    return result.text
  }
  const path=key=>join(app.dir,key)
  for(const id of ['claude','copilot','opencode'])await writeFile(path('agent-present-'+id),'')
  await writeFile(path('agent-status-codex'),'login')
  await app.reload()
  await app.resize([1100,720])
  await enter(trigger)
  await visible(available)
  await visible(login)
  await visible(row('opencode','none'))
  assert.match(await snap('before',zero),/\b0\s/)
  await snap('login',login)
  await enter(login+' button')
  await visible('dialog.agent-setup [data-agent-provider=codex][data-agent-status=login]')
  await app.key('Escape')
  await gone('dialog.agent-setup')
  await focused(trigger)
  await enter(trigger)
  await visible(available)
  await app.eval(()=>{
    const api=window.mirai
    window.usageCalls=[]
    window.mirai={...api,command:async request=>{
      if(request.action==='usage.read'){
        window.usageCalls.push(request.payload.provider)
        if(window.holdUsage)await new Promise(resolve=>{window.releaseUsage=resolve})
      }
      return api.command(request)
    }}
  })
  const height=(await bounds(app,available)).height
  await writeFile(path('usage-state'),'failed')
  await enter(refresh)
  await visible(stale)
  assert.equal((await bounds(app,stale)).height,height)
  assert.match(await snap('stale',stale),/87%/)
  await visible(zero)
  await app.eval(()=>{window.usageCalls=[]})
  const failure=path('usage-error-claude')
  await writeFile(failure,'')
  await enter(stale+retry)
  await visible(unavailable)
  assert.doesNotMatch(await snap('unavailable',unavailable),/87%/)
  assert.equal((await bounds(app,unavailable)).height,height)
  assert.deepEqual(await app.eval(()=>window.usageCalls),['claude'])
  const previewButton=unavailable+retry+':nth-of-type(2)'
  const previous=await app.clipboardText()
  await enter(previewButton)
  const preview=await snap('details','.tab-diagnostics')
  assert.equal(JSON.parse(preview).operation,'usage.read')
  assert.doesNotMatch(preview,/fixture|@|87%|92%/)
  await app.key('Escape')
  await gone('.tab-diagnostics')
  assert.equal(await app.clipboardText(),previous)
  await enter(previewButton)
  await enter('dialog:modal .primary')
  await visible('dialog:modal [role=status]')
  assert.equal(await app.clipboardText(),preview)
  await app.key('Escape')
  await gone('.tab-diagnostics')
  if(!await app.eval(s=>!!document.querySelector(s),panel))await enter(trigger)
  await app.resize([500,480])
  await delay(320)
  if(!await app.eval(s=>!!document.querySelector(s),panel))await enter(trigger)
  await snap('compact',unavailable)
  await app.eval(()=>{window.holdUsage=true})
  await enter(unavailable+retry)
  await wait(()=>!!window.releaseUsage)
  await app.eval(s=>document.querySelector(s)?.click(),refresh)
  await delay(150)
  assert.deepEqual(await app.eval(()=>window.usageCalls),['claude','claude'])
  await app.eval(()=>{window.holdUsage=false;window.releaseUsage()})
  await visible(unavailable)
  await wait(()=>document.querySelector('.subscription-footer')?.getAttribute('aria-busy')==='false')
  await unlink(failure)
  await writeFile(path('usage-state'),'new')
  await app.resize([1100,720])
  await delay(320)
  if(!await app.eval(s=>!!document.querySelector(s),panel))await enter(trigger)
  await enter(unavailable+retry)
  await visible(available)
  assert.match(await snap('recovered',available),/92%/)
  assert.deepEqual(await app.eval(()=>window.usageCalls),['claude','claude','claude'])
  await visible(zero)
  await app.key('Escape')
  await focused(trigger)
  await app.restart()
  await app.resize([1100,720])
  await enter(trigger)
  assert.match(await snap('reopened',available),/92%/)
  await visible(zero)
  await gone(unavailable)
  const detector=path('agent-detection-failure')
  await writeFile(detector,'')
  await app.reload()
  await visible('dialog.agent-setup')
  await app.key('Escape')
  await gone('dialog.agent-setup')
  await enter(trigger)
  await snap('detection','.usage-detection')
  await unlink(detector)
  await enter('.usage-detection button')
  await gone('.usage-detection')
  await visible(available)
})

test('Automatic subscription reads follow the connected distribution, independently of the panel and activity folder',async t=>{
  const app=await desktop(t,'usage-inventory',{environmentUnavailable:true,visible:true})
  const {wait,visible,gone,focused,enter}=controls(app)
  await app.resize([1280,800])
  await visible('.startup-offline button:enabled')
  await unlink(join(app.dir,'environment-unavailable'))
  const state=value=>writeFile(join(app.dir,'usage-state'),value)
  await state('threshold-79')
  const create=async title=>(await app.eval(req=>window.mirai.command(req),command('workspace.create',
    {environmentId:'test'},{title,selection:[],accessMode:'full-access'}))).target.workspaceId
  const first=app.scope.workspaceId,second=await create('Reports'),other=await create('Debian')
  await app.eval(({second,other})=>{
    // Drive only the two footer intervals. IPC and request deadlines keep their real clocks.
    const timers=new Map(),schedule=window.setInterval,cancel=window.clearInterval
    let now=Date.parse('2031-03-01T11:50:45Z'),id=0
    Date.now=()=>now
    window.setInterval=(fn,ms,...args)=>{
      if(ms!==30000&&ms!==60000)return schedule(fn,ms,...args)
      timers.set(--id,{fn,ms,next:now+ms})
      return id
    }
    window.clearInterval=key=>{if(!timers.delete(key))cancel(key)}
    window.advance=seconds=>{
      const end=now+seconds*1000
      for(;;){
        const next=Math.min(...Array.from(timers.values(),timer=>timer.next))
        if(next>end)break
        now=next
        for(const timer of timers.values())if(timer.next===now){timer.next+=timer.ms;timer.fn()}
      }
      now=end
    }
    const api=window.mirai
    const distro=id=>id===other?'debian':'ubuntu'
    const path=id=>`\\\\wsl.localhost\\${distro(id)}\\${id}`
    window.reads=[]
    window.detections=[]
    // Only simulate Windows routing. The fixture service still validates account changes.
    window.mirai={...api,subscribe:(environmentId,after,receive)=>{
      window.disconnect=()=>receive({environmentId,events:[],connected:false})
      return api.subscribe(environmentId,after,update=>{
        for(const event of update.events)if(event.kind==='workspace.created')event.payload.path=path(event.target.workspaceId)
        receive(update)
      })
    },command:async request=>{
      const {action,target:{workspaceId},payload:{provider}}=request
      if(action==='workspace.checkFolder')return {path:path(workspaceId),status:workspaceId===second?'missing':'available'}
      if(action==='providers.detect'||action==='providers.status'){
        if(action==='providers.detect')window.detections.push(workspaceId)
        return {inventory:{environmentId:`test:wsl:${distro(workspaceId)}`,generation:1,status:'checked',
          clients:[{id:'claude',status:'ready'},{id:'copilot',status:'ready'},{id:'codex',status:'login'}]}}
      }
      if(action!=='usage.read')return api.command(request)
      window.reads.push([workspaceId,provider])
      const result=await api.command(request)
      if(window.hold&&provider==='claude'){
        window.hold=false
        await new Promise(resolve=>{window.release=resolve})
        delete window.release
      }
      return result
    }}
  },{second,other})
  const advance=seconds=>app.eval(s=>window.advance(s),seconds)
  const idle=()=>visible('.subscription-footer[aria-busy=false]')
  const expectReads=async(id,...providers)=>{
    assert.deepEqual(await app.eval(()=>window.reads.splice(0)),providers.map(provider=>[id,provider]))
  }
  const both=async id=>{await idle();await expectReads(id,'claude','copilot')}
  const choose=async title=>{
    await app.eval(title=>Array.from(document.querySelectorAll('.nav-activity-link')).find(el=>el.textContent===title).click(),title)
    await wait(title=>document.querySelector('.nav-activity-link[aria-current=page]')?.textContent===title,title)
  }
  const chip='.usage-chip[data-provider=claude]'
  const percent=value=>wait((s,v)=>document.querySelector(s)?.textContent===v,`${chip} strong`,`${value}%`)
  await enter('.startup-offline button:enabled')
  await percent(79)
  await both(first)
  await gone(panel)
  await gone(`${chip} .usage-warning`)
  await advance(45)
  await choose('Reports')
  await visible('.activity-folder-state')
  await percent(79)
  await state('threshold-81')
  await advance(14)
  await expectReads()
  await advance(1)
  await percent(81)
  await visible(`${chip} .usage-warning`)
  await both(second)
  await advance(60)
  await both(second)
  await gone(panel)
  assert.deepEqual(await app.eval(()=>window.detections),[first])

  await enter(trigger)
  const countdown=`${available} small time`
  const minutes=value=>wait((s,v)=>document.querySelector(s)?.textContent.endsWith(v),countdown,`${value}m`)
  await minutes(8)
  await advance(30)
  await minutes(7)
  await expectReads()
  await enter(`${panel} .segmented button:last-child`)
  const order=()=>app.eval(s=>Array.from(document.querySelectorAll(`${s} section`),el=>el.dataset.provider),panel)
  const before=await order()
  const button=`${available} .usage-reading button`
  await advance(29)
  await app.eval(()=>{window.hold=true})
  await enter(button)
  await wait(()=>!!window.release)
  await expectReads(second,'claude')
  await advance(1)
  await expectReads(second,'copilot')
  await focused(button)
  await percent(81)
  await app.eval(()=>window.release())
  await idle()
  const timestamp=()=>app.eval(s=>document.querySelector(`${s} [data-provider=claude] .usage-reading time`)?.dateTime,panel)
  const last=await timestamp()
  assert.ok(last)
  await state('failed')
  await advance(60)
  await visible(stale)
  await both(second)
  await focused(stale+retry)
  assert.equal(await timestamp(),last)
  await percent(81)
  await state('second-failed')
  await advance(60)
  await visible(unavailable)
  await both(second)
  assert.equal(await timestamp(),undefined)
  assert.doesNotMatch(await app.eval(s=>document.querySelector(s).textContent,unavailable),/81%|19%/)
  await state('new')
  await advance(60)
  await percent(92)
  await both(second)
  await focused(button)
  assert.ok(await timestamp()>last)
  assert.deepEqual(await order(),before)
  await visible(`${panel} .segmented button:last-child[aria-pressed=true]`)
  assert.match(await app.eval(s=>document.querySelector(s).textContent,`${available} dl > div:last-child dd`),/^8%/)
  await app.key('Escape')
  await focused(trigger)

  await app.eval(()=>{window.hold=true})
  await advance(60)
  await wait(()=>!!window.release)
  await expectReads(second,'claude','copilot')
  await state('threshold-79')
  await choose('Desktop test')
  await percent(92)
  await expectReads()
  await choose('Debian')
  await percent(79)
  await both(other)
  await app.eval(()=>window.release())
  await wait(()=>!window.release)
  await percent(79)
  assert.deepEqual(await app.eval(()=>window.detections),[first,other])
  await app.eval(()=>window.disconnect())
  await gone(trigger)
  await advance(120)
  await expectReads()
  await enter('.activity-folder-state button:enabled')
  await percent(79)
  await both(other)
  await advance(60)
  await both(other)
})
