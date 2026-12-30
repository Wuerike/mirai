import {unobstructed} from '../review/recovery.mjs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdir,unlink,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const trigger='.clone-form [data-folder-trigger]:enabled'
const submit='.clone-form button[type=submit]:enabled'
const picker='.guide-folders-issue[data-operation="mirai:pickFolders"]'
const branches='.guide-folder-issue[data-operation="project.branches"]'
const save='.guide-folder-issue[data-operation="project.save"]'
const refresh='.project-catalog-issue[data-stage=registered]'
const projects='.activity-rail button:nth-of-type(2):enabled'
const title='.project-detail h1'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Registering local folders · ${locale}`,async t=>{
  let app
  async function start(t,options={}){
    app=await desktop(t,'picker',{locale,startHome:true,visible:true,...options})
    await app.resize([1100,720])
  }
  function initialize(repo){
    execFileSync('git',['init','-q','-b','main',repo])
  }
  function commit(repo){
    execFileSync('git',['-C',repo,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
      '-c','commit.gpgSign=false','commit','-q','--allow-empty','-m','init'])
  }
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
    await unobstructed(app,code)
    if(output){
      await app.capture(join(output,locale,code+'.png'))
      await writeFile(join(output,locale,'messages.json'),JSON.stringify(messages,null,2))
    }
    return result.text
  }
  const list=()=>app.eval(async request=>(await window.mirai.command(request)).projects,
    command('catalog.list',{environmentId:app.scope.environmentId}))
  async function diagnostics(selector,operation,capture){
    const button=selector+' button:nth-of-type(2)'
    const before=await app.clipboardText()
    await enter(button)
    await visible('.tab-diagnostics')
    const text=capture?await snap('details','.tab-diagnostics'):await app.eval(()=>document.querySelector('.tab-diagnostics').textContent)
    assert.equal(JSON.parse(text).operation,operation)
    assert.doesNotMatch(text,/SECRET|private-folder|mirai-desktop-test|portal-clientes|customer-portal/)
    await app.key('Escape')
    await gone('.tab-diagnostics')
    assert.equal(await app.clipboardText(),before)
    if(capture){
      await enter(button)
      await enter(panel+' .primary')
      await visible(panel+' [role=status]')
      assert.equal(await app.clipboardText(),text)
      await app.key('Escape')
      await gone('.tab-diagnostics')
    }
    return JSON.parse(text)
  }
  const pt=locale==='pt-BR'
  await t.test('Recover one folder without losing another registration',async t=>{
    await start(t)
    const first=join(app.dir,pt?'portal-clientes':'customer-portal')
    const second=join(app.dir,pt?'relatorios':'reports')
    initialize(first)
    commit(first)
    await mkdir(second)
    await enter(projects)
    const marker=join(app.dir,'folder-picker-linux')
    await writeFile(marker,'')
    await enter(trigger)
    await snap('picker',picker)
    const preview=await diagnostics(picker,'mirai:pickFolders',false)
    assert.equal(preview.cause,'installZenityToSelectFolders')
    await unlink(marker)
    await app.folders([first,null])
    await enter(picker+' button:enabled')
    await snap('invalidFolders',picker)
    await gone('.clone-entry')
    await app.folders([])
    await enter(picker+' button:enabled')
    await gone(picker)
    await snap('cancelled',trigger)
    await gone('.clone-entry')
    await app.eval(()=>{
      const api=window.mirai
      const test={mode:'normal',writes:[],reads:0}
      window.folderTest=test
      window.mirai={...api,command:async request=>{
        if(request.action==='project.save'){
          test.writes.push(request.payload.path)
          const reply=await api.command(request)
          if(test.mode==='lose'){
            test.mode='offline'
            throw Object.assign(Error('SECRET /private-folder/'),{code:'serviceDisconnected'})
          }
          return reply
        }
        if(request.action==='catalog.list'){
          test.reads++
          if(test.mode==='offline')throw Object.assign(Error('SECRET /private-folder/'),{code:'EACCES'})
          if(test.mode==='verify')test.mode='offline'
        }
        return api.command(request)
      }}
    })
    const mode=value=>app.eval(value=>{window.folderTest.mode=value},value)
    const writes=()=>app.eval(()=>window.folderTest.writes)
    await app.folders([first,second,first])
    await enter(trigger)
    await snap('mixed',branches)
    await visible(submit)
    const rows=await app.eval(()=>Array.from(document.querySelectorAll('.clone-entry'),el=>({
      name:el.querySelector('strong').textContent,error:el.hasAttribute('data-invalid'),
    })))
    assert.deepEqual(rows,[{name:pt?'portal-clientes':'customer-portal',error:false},{name:pt?'relatorios':'reports',error:true}])
    await app.resize([500,480])
    await snap('compact',branches)
    await app.resize([1100,720])
    await diagnostics(branches,'project.branches',true)
    await enter(submit)
    await wait(()=>document.querySelectorAll('.clone-entry').length===1)
    await snap('partial',branches)
    assert.deepEqual(await writes(),[first])
    const [saved]=await list()
    assert.equal(saved.path,first)
    initialize(second)
    await enter(branches+' button:enabled')
    await snap('empty',branches)
    await gone(submit)
    commit(second)
    await enter(branches+' button:enabled')
    await gone(branches)
    await visible(submit)
    await snap('corrected','.clone-entry')
    await mode('lose')
    await enter(submit)
    const unknown=save+'[data-outcome=unknown]'
    await snap('uncertain',unknown)
    await visible('.clone-entry > button:disabled')
    await diagnostics(unknown,'project.save',false)
    const count=await app.eval(()=>window.folderTest.reads)
    await enter(unknown+' button:enabled')
    await wait(n=>window.folderTest.reads>n,count)
    await visible(unknown)
    assert.deepEqual(await writes(),[first,second])
    await mode('verify')
    await enter(unknown+' button:enabled')
    await snap('refresh',refresh)
    await mode('normal')
    await enter(refresh+' button:enabled')
    await gone(refresh)
    await snap('recovered',title)
    assert.deepEqual(await writes(),[first,second])
    const catalog=await list()
    assert.equal(catalog.length,2)
    assert.equal(catalog.find(row=>row.path===first).id,saved.id)
    assert.equal(catalog.find(row=>row.path===second).reference,'main')
    await app.restart()
    await app.resize([1100,720])
    await visible('.home')
    await enter(projects)
    await snap('reopened',title)
    assert.deepEqual((await list()).map(row=>row.id).sort(),catalog.map(row=>row.id).sort())
  })

  await t.test('Another registration of the same path keeps its own branch',async t=>{
    await start(t)
    const repo=join(app.dir,pt?'faturamento':'billing')
    initialize(repo)
    commit(repo)
    execFileSync('git',['-C',repo,'branch','release'])
    await enter(projects)
    await app.folders([repo])
    await enter(trigger)
    await visible(submit)
    const {id}=await app.otherConnection(command('project.save',{environmentId:app.scope.environmentId},{path:repo,reference:'release'}))
    await enter(submit)
    const conflict=save+'[data-outcome=changed]'
    await snap('changed',conflict)
    await enter(conflict+' button:enabled')
    await delay(250)
    await visible(conflict)
    const rows=await list()
    assert.equal(rows.length,1)
    assert.equal(rows[0].id,id)
    assert.equal(rows[0].reference,'release')
  })
})
