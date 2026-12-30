import assert from 'node:assert/strict'
import {writeFile,mkdir,readFile,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const output=process.env.MIRAI_TAB_CAPTURES
const area='[data-root=""] '
const issue='.query-issue'
const editor='.data-query .view-line'
const queryMode='.file-bar .segmented button:nth-of-type(2)'
const view=state=>'.data-view[data-state="'+state+'"]'
const tab=name=>'[data-tab-key*="'+name+'"]'
const panel='dialog:has(> .dialog-body > .tab-diagnostics)'
await buildFixtures()
for(const locale of ['pt-BR','en-US'])test(`Query recovery · ${locale}`,async t=>{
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
  async function diagnostics(selector,operation,key='details'){
    const button=selector+' button:nth-of-type(2)'
    const before=await app.clipboardText()
    await enter(button)
    await visible('.tab-diagnostics')
    const text=await snap(key,'.tab-diagnostics')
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
  async function focusEditor(){
    if(await app.eval(()=>document.querySelector('.shell[data-explorer-collapsed=true].with-explorer')!==null))
      await enter('[data-explorer-toggle]')
    for(let attempt=0;attempt<5;attempt++){
      const point=await app.eval(()=>{
        const r=document.querySelector('.data-query .view-line').getBoundingClientRect()
        return [r.left+10,r.top+8]
      })
      await app.clickAt(...point)
      await delay(100)
      if(await app.eval(()=>!!document.activeElement.closest('.data-query')))return
    }
    assert.fail('Editor did not receive focus')
  }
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
  const name='orders.csv',file=join(path,name)
  const csv='item,units\nAtlas,3\nOrion,2\nDelta,1\n'
  await writeFile(file,csv,{flag:'wx'})
  await writeFile(join(path,'report.parquet'),'SECRET /private-folder/',{flag:'wx'})
  await writeFile(join(path,'report.json'),'{"item": [',{flag:'wx'})
  await app.eval(()=>{
    const api=window.mirai
    const state={mode:'deny',queries:[]}
    window.queryTest=state
    window.mirai={...api,command:async request=>{
      if(request.action==='data.query'){
        state.queries.push(request.payload)
        if(state.mode==='deny')throw Object.assign(Error('SECRET /private-folder/'),{code:'EACCES'})
        if(state.mode==='malformed')return {columns:[{name:'SECRET',type:'VARCHAR'}],rows:[[]],more:false,elapsed:1}
        if(state.mode==='delay'){
          await new Promise(resolve=>{window.releaseQuery=resolve})
          return {schema:[{name:'item',type:'VARCHAR'}],columns:[{name:'late',type:'VARCHAR'}],rows:[['SECRET']],more:false,elapsed:1}
        }
      }
      return api.command(request)
    }}
  })
  const mode=value=>app.eval(value=>{window.queryTest.mode=value},value)
  const queries=()=>app.eval(()=>window.queryTest.queries)
  async function edit(sql){
    await visible(editor)
    await focusEditor()
    await app.selectAll()
    await app.type(sql)
    await wait(text=>Array.from(document.querySelectorAll('.data-query .view-line'),el=>el.textContent.replaceAll('\u00a0',' ')).join('\n')===text,sql)
  }
  async function submit(sql){
    const count=(await queries()).length
    await edit(sql)
    await app.chord('Mod+Enter')
    await wait(n=>window.queryTest.queries.length>n,count)
    assert.equal((await queries()).at(-1).sql,sql)
  }
  const ready=()=>wait(()=>document.querySelector('.data-view[data-state=ready] .data-table')?.innerText.includes('Atlas'))
  await open(area,name)
  await snap('denied',issue+'[data-stale=false]')
  await diagnostics(issue,'data.query')
  await app.resize([500,480])
  await snap('compact',issue)
  await app.resize([1100,720])
  await mode('normal')
  await enter(issue+' button:enabled')
  await ready()
  await gone(issue)
  assert.deepEqual((await queries()).map(q=>q.sql),Array(2).fill('SELECT * FROM data LIMIT 1000'))
  await snap('restored','.data-bar')
  const invalid='SELECT item,\nunknown_column FROM data'
  await submit(invalid)
  await snap('invalid',issue+'[data-stale=true]')
  await visible('.query-stale')
  await diagnostics(issue,'data.query','sql-details')
  assert.doesNotMatch(messages['sql-details'],/orders\.csv|unknown_column|SELECT|Atlas|units/i)
  await enter(issue+' button:enabled')
  await wait(()=>!!document.activeElement.closest('.data-query'))
  assert.equal((await queries()).length,3)
  await submit('-- SQL')
  await snap('blank',issue+'[data-cause=emptyQuery]')
  await submit('SELECT * FROM data WHERE units < 0')
  await visible(view('empty'))
  await gone(issue)
  await snap('empty','.data-bar')
  await submit('SELECT * FROM range(10001)')
  await visible(view('limited'))
  await snap('limit','.data-bar')
  await mode('malformed')
  await submit('SELECT * FROM data')
  await snap('malformed',issue+'[data-cause=invalidResponse]')
  await mode('normal')
  await enter(issue+' button:enabled')
  await ready()
  await mode('delay')
  await submit('SELECT units FROM data')
  await visible(view('running'))
  await app.chord('Mod+Enter')
  const revised='SELECT item FROM data WHERE units = 3'
  await edit(revised)
  await mode('normal')
  await app.eval(()=>{window.releaseQuery()})
  await visible(view('edited'))
  assert.doesNotMatch(await app.eval(()=>document.querySelector('.data-view').innerText),/SECRET/)
  await snap('edited','.query-stale')
  assert.equal((await queries()).filter(q=>q.sql==='SELECT units FROM data').length,1)
  await enter('.data-bar button.primary')
  await ready()
  assert.equal((await queries()).at(-1).sql,revised)
  await open(area,'report.parquet')
  await snap('parquet',issue+'[data-cause=queryParquetInvalid]')
  await open(area,'report.json')
  await enter(queryMode)
  await snap('json',issue+'[data-cause=queryDataInvalid]')
  await enter(tab(name)+' [role=tab]')
  await ready()
  assert.equal((await queries()).at(-1).sql,revised)
  await app.restart()
  await app.resize([1100,720])
  await visible(tab(name)+'[data-selected=true]')
  await ready()
  await snap('reopened','.data-bar')
  assert.equal(await readFile(file,'utf8'),csv)
})
