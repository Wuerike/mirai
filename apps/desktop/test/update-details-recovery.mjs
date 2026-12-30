import {bounds} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const action=name=>'[data-update-action='+name+']'
const issue=cause=>'.update-action-issue[data-cause="'+cause+'"]'
const notes='.update-action-issue[data-operation="mirai:updates:notes"][data-outcome=unknown]'
const details='.update-settings .update-details'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Update details recovery · ${locale}`,async t=>{
  const app=await desktop(t,'picker',{locale,visible:true,updates:true})
  await app.resize([1100,720])
  await delay(320)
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
    await wait(async s=>{
      const el=document.querySelector(s)
      el.scrollIntoView({block:'center',behavior:'instant'})
      await new Promise(resolve=>setTimeout(resolve,320))
      const box=el.getBoundingClientRect()
      return box.top>=-1&&box.bottom<=innerHeight+1&&box.left>=-1&&box.right<=innerWidth+1&&el.scrollWidth<=el.clientWidth+1
    },selector)
    await delay(60)
    const result=await app.eval(s=>{
      const el=document.querySelector(s),box=el.getBoundingClientRect()
      return {text:el.innerText.replace(/[\uE000-\uF8FF]\n?/gu,''),count:document.querySelectorAll(s).length,
        fits:box.top>=-1&&box.left>=-1&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1}
    },selector)
    assert.equal(result.count,1,code)
    assert.ok(result.fits,code+' '+JSON.stringify(await app.eval(s=>document.querySelector(s).getBoundingClientRect().toJSON(),selector)))
    assert.doesNotMatch(await app.eval(()=>document.body.innerText),/SECRET|private-folder|Falha de detecção no ensaio/)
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
  const settings=async()=>{
    await enter('.rail-settings')
    await enter('[data-settings-page=updates]')
    await visible(details)
  }
  const run=name=>enter(action(name)+':enabled')
  await visible('.rail-settings')
  await app.eval(()=>{
    const api=window.mirai,updates=api.updates
    const probe={lost:true,lookups:[],requests:[]}
    window.actionProbe=probe
    window.mirai={...api,updates:{...updates,
      act:async(...args)=>{
        probe.requests.push(args)
        const result=await updates.act(...args)
        if(args[0]==='notes'&&probe.lost)throw Error('SECRET /private-folder/notes')
        return result
      },
      status:async id=>{
        probe.lookups.push(id)
        if(probe.lost)throw Error('SECRET /private-folder/id')
        return updates.status(id)
      }}}
  })
  await app.updates({offer:true})
  await enter('.update-notice')
  await snap('offer','#update-panel .update-details')
  const offerBounds=await bounds(app,'#update-panel')
  await run('notes')
  await snap('notes',notes)
  assert.deepEqual(await bounds(app,'#update-panel'),offerBounds)
  await app.eval(()=>{window.actionProbe.lost=false})
  await enter(notes+' button:first-of-type:enabled')
  await gone(notes)
  const {requests,lookups}=await app.eval(()=>window.actionProbe)
  const entries=requests.filter(([name])=>name==='notes')
  assert.equal(entries.length,1)
  assert.ok(entries[0][2])
  assert.deepEqual(lookups,[entries[0][2],entries[0][2]])
  assert.equal((await app.updates()).notes.length,1)
  await app.updates({response:'offline'})
  await run('download')
  await snap('network',issue('network'))
  await enter('[data-panel-focus]')
  await gone('#update-panel')
  await settings()
  await app.updates({response:'space'})
  await run('retry')
  await snap('space',issue('space'))
  assert.equal((await app.updates()).downloads,1)
  await diagnostics(issue('space'),'mirai:updates:download')
  const downloading='.update-details progress[value="1000000"]'
  await app.updates({response:'normal'})
  await run('retry')
  await visible(downloading)
  await app.updates({finish:true,corrupt:true})
  await visible(issue('integrity'))
  await app.resize([500,620])
  await wait(()=>innerWidth===500&&innerHeight===620)
  await delay(320)
  await snap('integrity',issue('integrity'))
  await gone(action('install')+':enabled')
  await app.resize([1100,720])
  await delay(320)
  await app.updates({work:{turns:1,terminals:2,otherClient:true}})
  await run('retry')
  await visible(downloading)
  await app.updates({finish:true})
  await visible(details+' .attention-text')
  await visible(action('install')+':disabled')
  await snap('blocked',details)
  await app.updates({work:{turns:0,terminals:0,otherClient:false}})
  await visible(action('install')+':enabled')
  await gone(details+' .attention-text')
  await snap('ready',details)
  for(const cause of ['save','service','helper']){
    await app.updates({prepareError:cause})
    await run('install')
    await snap(cause,issue(cause))
    assert.deepEqual((await app.updates()).installs,[])
  }
  await app.updates({prepareError:null,attempt:{installed:'0.2.0',service:'matching',result:'denied'}})
  await run('install')
  for(let i=0;i<100&&!(await app.updates()).installs.length;i++)await delay(50)
  assert.deepEqual((await app.updates()).installs,['0.3.0'])
  await app.restart()
  await app.resize([1100,720])
  await delay(320)
  await settings()
  await snap('denied',issue('denied'))
  await run('retry')
  await visible(action('install')+':enabled')
  await gone(issue('denied'))
  assert.deepEqual((await app.updates()).installs,['0.3.0'])
})
