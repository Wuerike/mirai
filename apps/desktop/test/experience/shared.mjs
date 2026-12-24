import { shortcuts as openShortcutSettings } from '../shortcuts.mjs'
import { selectTheme } from '../appearance.mjs'
import { git } from '../git-explorer.mjs'
import { tabKey } from '@mirai/contracts'
import assert from 'node:assert/strict'
import { mkdir, readFile, realpath, rename, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'
import { desktop, newTab, saveNewFile, waitFor } from '../harness.mjs'

async function message(page, text) {
  await page.eval(() => document.querySelector('.composer-field textarea').focus())
  await page.type(text)
  await page.key('Enter')
  await waitFor(page,text=>[...document.querySelectorAll('.user-bubble')].some(el=>el.textContent.includes(text)),text)
}

const suggestion = '[aria-label="Renomeie a sua sessão"]'
async function titlePage(t, prompt = 'Organizar notas da reunião', mode='scripted') {
  const page = await desktop(t,mode)
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
  await message(page, prompt)
  await waitFor(page, selector => document.querySelector(selector), suggestion)
  return page
}
async function decideTitle(page, action) {
  await page.eval((selector, action) => [...document.querySelectorAll(selector + ' button')].find(b => b.textContent === action).click(), suggestion, action)
}
async function verifyTitle(page, expected) {
  await waitFor(page, expected => document.querySelector('.workspace-tab[data-selected=true] [role=tab]')?.textContent === expected &&
    [...document.querySelectorAll('.session-row')].some(row => row.textContent.includes(expected)), expected)
}

const packCommand = (page, action, target, payload = {}) => page.eval((action,target,payload) => window.mirai.command({
  version: 1, operationId: crypto.randomUUID(), action, target, payload,
}), action, target, payload)

const agentDialog='dialog.agent-setup[open]'
const waitAgentText=(page,text)=>waitFor(page,(dialog,text)=>document.querySelector(dialog)?.textContent.includes(text),agentDialog,text)
const clickAgentControl=async(page,selector,label)=>{
  const position=await page.eval((selector,label)=>{
    const button=[...document.querySelectorAll(selector)].find(button=>!label||button.textContent===label)
    if(!button)return null
    button.scrollIntoView({block:'nearest'})
    const bounds=button.getBoundingClientRect()
    return [bounds.left+bounds.width/2,bounds.top+bounds.height/2]
  },selector,label)
  assert.ok(position,`Controle ausente: ${selector} ${label??''}`)
  const [x,y]=position
  await page.clickAt(x,y)
}
const clickAgentButton=async(page,label)=>{
  await waitFor(page,(dialog,label)=>document.querySelector(dialog)?.getAnimations().every(animation=>animation.playState==='finished')&&
    [...document.querySelectorAll(dialog+' button')].some(button=>button.textContent===label&&!button.disabled),agentDialog,label)
  await clickAgentControl(page,agentDialog+' button',label)
}
const agentAttempts=async page=>(await readFile(join(page.dir,'agent-installs.jsonl'),'utf8').catch(error=>{
  if(error.code==='ENOENT')return ''
  throw error
})).trim().split('\n').filter(Boolean).map(row=>JSON.parse(row))

async function continueWithoutAgent(page){
  await clickAgentButton(page,'Continuar sem agente')
  await waitFor(page,dialog=>!document.querySelector(dialog)&&document.querySelector('.composer-field textarea'),agentDialog)
}

async function projectRepository(page,name,{branches=[]}={}) {
  const path=join(page.dir,name)
  await mkdir(path,{recursive:true})
  git(path,'init','-q','-b','main')
  git(path,'commit','--allow-empty','-qm','base')
  for(const branch of branches)git(path,'branch',branch)
  return realpath(path)
}

const projectEnvironment=page=>({environmentId:page.scope.environmentId})

async function openActivityForm(page,title='Planejar a revisão') {
  const label=await page.eval(()=>document.documentElement.lang==='en' ? 'New activity' : 'Nova atividade')
  const button=`button[aria-label="${label}"]`
  await waitFor(page,selector=>document.querySelector(selector)?.matches(':enabled'),button)
  await clickAgentControl(page,button)
  await waitFor(page,()=>document.querySelector('.form input[required]'))
  await clickAgentControl(page,'.form input[required]')
  await page.type(title)
  await waitFor(page,()=>document.querySelector('.form .path-preview output'))
}

const settingsAgentList='.settings-detail .agent-selection-list'
const settingsAgentRow='.settings-detail [data-setting-key="mirai.sessions.defaultAgent"]'
const defaultAgent=settingsAgentList+' input:checked'
const detectAgents=settingsAgentRow+' [data-agent-detect-retry]'
async function openAgentSettings(page){
  await waitFor(page,()=>{
    const button=document.querySelector('.rail-settings')
    if(!button)return false
    const box=button.getBoundingClientRect()
    return button.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
  })
  await page.eval(()=>document.fonts.ready.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))))
  await clickAgentControl(page,'.rail-settings')
  await waitFor(page,()=>document.querySelector('.settings-detail h1')?.textContent==='Sessões')
}

async function rescanAgents(page){
  await waitFor(page,s=>document.querySelector(s)?.disabled===false,detectAgents)
  const generation=await page.eval(s=>document.querySelector(s).dataset.inventoryGeneration,settingsAgentList)
  await themeClick(page,detectAgents)
  await waitFor(page,(list,button,generation)=>document.querySelector(button)?.disabled===false&&document.querySelector(list)?.dataset.inventoryGeneration!==generation,settingsAgentList,detectAgents,generation)
}

async function waitComposerAgents(page,expected){
  await waitFor(page,()=>document.querySelector('.picker-trigger'))
  if(await page.eval(()=>!!document.querySelector('dialog.agent-setup[open]'))){
    assert.deepEqual(expected,[])
    return
  }
  await openRealPicker(page)
  await waitFor(page,expected=>JSON.stringify([...document.querySelectorAll('.picker-wide-agents [data-filter]')]
    .map(button=>button.dataset.filter))===JSON.stringify(expected),expected)
  if(expected.length){
    await page.eval(()=>document.querySelector('.picker-narrow-agents').click())
    await waitFor(page,expected=>JSON.stringify([...document.querySelectorAll('.narrow-agent-options:popover-open [data-filter]')]
      .map(button=>button.dataset.filter))===JSON.stringify(expected),expected)
    await page.key('Escape')
    await waitFor(page,()=>!document.querySelector('.narrow-agent-options:popover-open'))
  }else assert.equal(await page.eval(()=>document.querySelector('.picker-narrow-agents')),null)
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.model-catalog-menu:popover-open'))
}

const fixtureActivityButton='.nav-activity-link'
async function openFixtureActivity(page,title) {
  await waitFor(page,title=>[...document.querySelectorAll('.nav-activity-title')].some(el=>el.textContent===title),title)
  await page.eval(title=>{
    const button=[...document.querySelectorAll('.nav-activity-title')].find(el=>el.textContent===title).closest('button')
    if(!button.matches('[aria-current=page][aria-expanded=true]'))button.click()
  },title)
  await waitFor(page,title=>document.querySelector('.nav-activity-link[aria-current=page][aria-expanded=true] .nav-activity-title')?.textContent===title,title)
}

async function expectUsageAgents(page,providers){
  await waitFor(page,providers=>document.querySelector('.subscription-detail')&&
    JSON.stringify([...document.querySelectorAll('.subscription-detail section')].map(row=>row.dataset.provider??row.dataset.agentClient).sort())===JSON.stringify(providers),
  providers.slice().sort())
}

const usageClientState=(page,provider,label,status)=>page.eval((provider,label,status)=>{
  const footer=document.querySelector('.subscription-footer')
  const client=footer.querySelector('[data-agent-client="'+provider+'"]')
  return client?.querySelector('h3')?.textContent===label && client.querySelector('p')?.textContent===status &&
    !client.querySelector('dl, time') && !footer.querySelector('[data-provider="'+provider+'"]')
},provider,label,status)

async function showComposer(page){
  await clickAgentControl(page,'.activity-rail button[aria-label="Atividades"]')
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
}

async function packActivityPage(t, agents) {
  const page = await desktop(t,agents)
  await waitFor(page, () => document.querySelector('.composer-field textarea'))
  const { tabs } = await packCommand(page,'tabs.read',page.scope)
  const origin = tabs.find(tab => tab.kind === 'session').target
  return { page, origin }
}

async function packOpenSession(page, title) {
  await waitFor(page, title => [...document.querySelectorAll('.nav-session')].some(link => link.title === title),title)
  await page.eval(title => [...document.querySelectorAll('.nav-session')].find(link => link.title === title).click(),title)
  await waitFor(page, title => document.querySelector('.workspace-tab[data-selected=true] [role=tab]')?.textContent === title,title)
}

async function packSelectAccess(page, mode) {
  await page.eval(() => document.querySelector('.composer-mode .composer-chip').click())
  await waitFor(page, () => document.querySelector('.composer-mode [role=option]'))
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.composer-mode [role=option]')].map(option => [option.querySelector('strong').textContent,option.disabled])),
    [['Pedir aprovação',false],['Acesso total',false]])
  await page.eval(mode => [...document.querySelectorAll('.composer-mode [role=option]')].find(option => option.querySelector('strong').textContent === mode).click(),mode)
}

const packWaitAccess = (page, mode) => waitFor(page, mode => document.querySelector('.composer-mode .composer-chip')?.getAttribute('aria-label') === `Modo de acesso da sessão: ${mode}`,mode)

async function packCapture(page,name,size) {
  const directory = process.env.MIRAI_PACK_CAPTURES
  if (!directory) return
  await mkdir(directory,{recursive:true})
  const path = resolve(directory,`${name}.running.png`)
  await page.eval(() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
  await page.capture(path)
  const png = await readFile(path)
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],size)
}
let composerFixture
async function loadComposerFixture(page){
  composerFixture??=build({bundle:true,write:false,jsx:'automatic',format:'iife',globalName:'miraiComposerFixture',outdir:'dist/composer-fixture',
    define:{'process.env.NODE_ENV':'"production"'},entryPoints:['apps/desktop/test/composer-fixture.tsx']})
  const {outputFiles}=await composerFixture
  await page.evaluate(outputFiles.find(file=>file.path.endsWith('.js')).text)
  const css=outputFiles.find(file=>file.path.endsWith('.css'))
  if(css)await page.eval(styles=>{const node=document.createElement('style');node.textContent=styles;document.head.append(node)},css.text)
}

function readTabs(page){
  return packCommand(page,'tabs.read',page.scope)
}

async function tabPoint(page,title,position=.5){
  await waitFor(page,title=>[...document.querySelectorAll('.workspace-tab [role=tab]')].some(tab=>tab.textContent===title),title)
  const {x,y,visible}=await page.eval((title,position)=>{
    const tab=[...document.querySelectorAll('.workspace-tab [role=tab]')].find(tab=>tab.textContent===title)
    const bounds=tab.getBoundingClientRect()
    const x=bounds.left+bounds.width*position,y=bounds.top+bounds.height/2
    return {x,y,visible:tab.contains(document.elementFromPoint(x,y))}
  },title,position)
  assert.ok(visible,`Aba ${title} visível no ponto do gesto (${x}, ${y})`)
  return {x,y}
}

async function clickTabLabel(page,title){
  const {x,y}=await tabPoint(page,title)
  await page.clickAt(x,y)
}

async function activityWithSessions(t,count){
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  for(let number=2;number<=count;number++){
    await newTab(page,'Nova sessão')
    await waitFor(page,n=>[...document.querySelectorAll('.workspace-tab [aria-selected=true]')].some(tab=>tab.textContent==='Sessão '+n),number)
  }
  await t.waitFor(async()=>assert.equal((await readTabs(page)).tabs.length,count),{timeout:8000})
  return page
}

async function chooseFromTabMenu(page,label,strip='.workspace-tabs'){
  await clickCenter(page,strip+' button[aria-label="Nova aba"]')
  await waitFor(page,label=>[...document.querySelectorAll('.new-tab-menu:popover-open [role=menuitem]')]
    .some(item=>item.textContent===label),label)
  const point=await page.eval(label=>{
    const option=[...document.querySelectorAll('.new-tab-menu:popover-open [role=menuitem]')].find(item=>item.textContent===label)
    const bounds=option?.getBoundingClientRect()
    return bounds && [bounds.left+bounds.width/2,bounds.top+bounds.height/2]
  },label)
  assert.ok(point,'O menu oferece '+label)
  await page.clickAt(...point)
  if(label==='Novo arquivo'){
    await saveNewFile(page)
  }
}

async function splitByDrag(page,side='right',strip='.workspace-tabs'){
  await waitFor(page,selector=>document.querySelector(selector+' [role=tab][aria-selected=true]'),strip)
  const points=await page.eval((selector,side)=>{
    const tabs=document.querySelector(selector)
    const tab=tabs.querySelector('[role=tab][aria-selected=true]')
    const pane=document.querySelector('.workspace-pane-content[data-pane="'+tabs.dataset.pane+'"]')
    const source=tab.getBoundingClientRect(),target=pane.getBoundingClientRect()
    return [{x:source.left+source.width/2,y:source.top+source.height/2},
      {x:side==='right'?target.right-8:target.left+target.width/2,y:side==='bottom'?target.bottom-8:target.top+target.height/2}]
  },strip,side)
  await page.drag(...points)
}
const paneSelections=page=>page.eval(()=>[...document.querySelectorAll('.workspace-tabs [role=tab][aria-selected=true]')].map(tab=>tab.textContent))

async function waitPaneSelections(page,...titles){
  await waitFor(page,names=>[...document.querySelectorAll('.workspace-tabs [role=tab][aria-selected=true]')]
    .map(tab=>tab.textContent).join('|')===names.join('|'),titles)
}

async function resumePicker(page,title) {
  await resumeFromActivity(page,'Desktop test')
  await waitFor(page,title=>[...document.querySelectorAll('dialog .picker-items button')].some(button=>button.querySelector('span').textContent===title),title)
}

const paneWidths=page=>page.eval(()=>[...document.querySelectorAll('.workspace-pane-content')].map(pane=>pane.getBoundingClientRect().width))

async function dragDivider(page,position){
  await waitFor(page,()=>document.querySelector('.pane-divider:is(hr,[role=separator])[aria-orientation=vertical]'))
  const points=await page.eval(position=>{
    const divider=document.querySelector('.pane-divider').getBoundingClientRect()
    const area=document.querySelector('.workspace-panes').getBoundingClientRect()
    const y=divider.top+divider.height/2
    return [{x:divider.left+divider.width/2,y},{x:area.left+area.width*position,y}]
  },position)
  await page.drag(...points)
}

async function resizeHandle(page,selector,dx){
  const point=await page.eval(s=>{
    const rect=document.querySelector(s).getBoundingClientRect()
    return {x:rect.left+rect.width/2,y:rect.top+rect.height/2}
  },selector)
  if(dx===0)await page.clickAt(point.x,point.y,2)
  else await page.drag(point,{...point,x:point.x+dx})
}
async function checkColumns(page,expected){
  await waitFor(page,values=>{
    const widths=[document.querySelector('.sidebar')?.offsetWidth,
      ...Array.from(document.querySelectorAll('.conversation-body'),el=>el.offsetWidth),
      document.querySelector('.explorer')?.offsetWidth||0]
    return widths.join()===values.join()
  },expected)
}

const paneBody=(id)=>`.workspace-pane-content[data-pane="${id}"]`

const sessionTitle=number=>'Sessão '+number

async function keyboardPanes(t,left,right,{navigatorPlatform=process.platform==='darwin'?'Linux x86_64':undefined,title=sessionTitle}={}){
  const page=await desktop(t,'scripted',{navigatorPlatform})
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  const {tabs:[first],revision}=await readTabs(page)
  const sessions=[first]
  for(let number=2;number<=left.length+right.length;number++){
    const {target}=await packCommand(page,'session.create',page.scope)
    sessions.push({kind:'session',target})
  }
  for(const [index,tab] of sessions.entries()){
    const number=index+1
    if(title(number)!==sessionTitle(number))await packCommand(page,'session.rename',tab.target,{title:title(number)})
  }
  const groups=[left,right].map((numbers,index)=>{
    const keys=numbers.map(number=>tabKey(sessions[number-1]))
    return {id:index===0?'primary':'secondary',keys,selected:keys[0]}
  })
  const layout={groups,focus:'primary',ratio:.5}
  await packCommand(page,'tabs.save',page.scope,{tabs:sessions,revision,selected:groups[0].selected,layout})
  await page.reload()
  await waitPaneSelections(page,title(left[0]),title(right[0]))
  return {page,sessions}
}

const draftsTree='[role="tree"][aria-label="Rascunhos da atividade"]'
const showDrafts=async (page,tree=draftsTree)=>{
  if(await page.eval(()=>!!document.querySelector('[data-explorer-toggle][aria-expanded=false]')))await clickCenter(page,'[data-explorer-toggle]')
  await waitFor(page,selector=>document.querySelector(selector)?.getBoundingClientRect().width>0,tree)
}
async function clickDraftEntry(page,name,tree=draftsTree) {
  await waitFor(page,(selector,name)=>[...document.querySelectorAll(selector+' .tree-name')].some(node=>node.textContent===name),tree,name)
  const point=await page.eval((selector,name)=>{
    const row=[...document.querySelectorAll(selector+' .tree-name')].find(node=>node.textContent===name).closest('[role=treeitem]')
    const box=row.getBoundingClientRect()
    return [box.left+box.width/2,box.top+box.height/2]
  },tree,name)
  await page.clickAt(...point)
}
async function waitDraftEntries(page,present,absent=[]) {
  await waitFor(page,(selector,present,absent)=>{
    const names=[...document.querySelectorAll(selector+' .tree-name')].map(node=>node.textContent)
    return present.every(name=>names.includes(name)) && absent.every(name=>!names.includes(name))
  },draftsTree,present,absent)
}

async function replaceDraft(path,contents) {
  const temp=path+'.gravacao'
  await writeFile(temp,contents)
  await rename(temp,path)
  return performance.now()
}

async function draftTestPage(t,files) {
  const page=await activityWithSessions(t,1)
  await resizeView(page,1280,840)
  const {path:root}=await packCommand(page,'files.list',page.scope)
  await Promise.all(Object.entries(files).map(([path,text])=>writeFile(join(root,path),text)))
  await showDrafts(page)
  return {page,root}
}

const fileText='.file-view .view-lines'
async function waitFileText(page,text,where='') {
  await waitFor(page,(selector,text)=>document.querySelector(selector)?.textContent.replace(/\s/g,' ').includes(text),
    where ? where+' '+fileText : fileText,text)
}

async function handoffPage(t){
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await message(page,'AUTOR claude')
  await waitFor(page,()=>document.querySelector('.assistant-author'))
  return page
}
async function transport(page){
  return (await readFile(join(page.dir,'agent-transport.jsonl'),'utf8')).trim().split('\n').map(line=>JSON.parse(line))
}

async function captureReview(page,name,size=[1440,900]) {
  if(!process.env.MIRAI_REVIEW_CAPTURES)return
  await page.resize(size)
  await waitFor(page,([width,height])=>innerWidth===width && innerHeight===height,size)
  await page.eval(async()=>{
    await document.fonts.ready
    const dialog=document.querySelector('dialog')
    await Promise.all((dialog?.getAnimations()??[]).map(animation=>animation.finished))
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  })
  const path=join(process.env.MIRAI_REVIEW_CAPTURES,name)
  for(let attempt=1; ;attempt++){
    try {await page.capture(path);return}
    catch(error){
      if(attempt===3 || !String(error).includes('UnknownVizError'))throw error
      await page.eval(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    }
  }
}

async function withStore(page,visit) {
  const {Store}=await import('../../../service/src/storage/database.ts')
  const store=new Store(join(page.dir,'mirai.sqlite'),page.scope.environmentId)
  try {return await visit(store)} finally {store.close()}
}

const meter='footer > button[aria-haspopup=dialog]'
const row=id=>'dialog section[data-provider="'+id+'"]'
const chip=id=>'footer [data-provider="'+id+'"]'
async function usagePage(t,mode='usage'){
  const page=await desktop(t,mode)
  await waitFor(page,selector=>document.querySelector(selector),meter)
  return page
}
async function openUsage(page){
  await page.eval(s=>document.querySelector(s).focus(),meter)
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('dialog[open][aria-label="Uso das assinaturas"]'))
}
async function usageState(page,state){
  await waitFor(page,()=>document.querySelector('dialog button[aria-label="Atualizar assinaturas"][aria-disabled=false]'))
  await writeFile(join(page.dir,'usage-state'),state)
  await page.eval(()=>document.querySelector('dialog button[aria-label="Atualizar assinaturas"]').click())
  await waitFor(page,()=>document.querySelector('dialog button[aria-label="Atualizar assinaturas"][aria-disabled=false]'))
}
async function titleDecisions(page,check) {
  for(const [i,[action,status,title]] of [
    ['Organizar notas da reunião','Título aceito.','Organizar notas da reunião'],
    ['Salvar','Título salvo.','Título editado'],
    ['Dispensar','Sugestão dispensada.','Sessão 3'],
  ].entries()){
    if(i){
      await newTab(page,'Nova sessão')
      await verifyTitle(page,'Sessão '+(i+1))
      await message(page,'Sugestão seguinte')
      await waitFor(page,s=>document.querySelector(s),suggestion)
    }
    if(action==='Salvar'){
      await decideTitle(page,'Definir outro nome')
      await page.type(title)
    }
    await decideTitle(page,action)
    await waitFor(page,s=>!document.querySelector(s),suggestion)
    await check(status,title)
  }
}
async function resizeView(page,width,height){
  await page.resize([width,height])
  await waitFor(page,(w,h)=>innerWidth===w && innerHeight===h,width,height)
  await page.eval(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
}

async function shortcutPage(t){
  const page=await desktop(t)
  await openShortcutSettings(page)
  return page
}
async function searchShortcuts(page,text){
  await page.eval(()=>document.querySelector('[data-shortcut-search]').focus())
  await page.selectAll()
  await page.type(text)
}

async function openRecorder(page,id){
  await page.eval(id=>{
    const row=document.querySelector('[data-command="'+id+'"]')
    const group=row.closest('details')
    if(!group.open)group.querySelector('summary').click()
    const opener=row.querySelector('.shortcut-chip')??row.querySelector('[data-add-shortcut]')??row.querySelector('button')
    opener.focus();opener.click()
  },id)
  await waitFor(page,()=>document.activeElement.matches('[data-key-capture]'))
}
async function clickProjectAction(page,text){
  const selector='.activity-management button'
  await waitFor(page,(s,text)=>[...document.querySelectorAll(s)].some(b=>b.textContent===text&&!b.disabled),selector,text)
  await page.eval((s,text)=>[...document.querySelectorAll(s)].find(b=>b.textContent===text&&!b.disabled).click(),selector,text)
}

async function settingsScreen(page,id) {
  await page.eval(id=>document.querySelector('[data-settings-page="'+id+'"]').click(),id)
}
async function reviewTheme(page,theme) {
  await settingsScreen(page,'appearance')
  await selectTheme(page,theme)
}

async function clickCenter(page,selector){
  const [x,y]=await page.eval(s=>{
    const r=document.querySelector(s).getBoundingClientRect()
    return [r.left+r.width/2,r.top+r.height/2]
  },selector)
  await page.clickAt(x,y)
}

async function languageSettings(page){
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await page.eval(()=>document.querySelector('.rail-settings').click())
  await settingsScreen(page,'appearance')
  await waitFor(page,()=>document.querySelector('[data-preference=locale]'))
}
async function selectEnglish(page){
  await page.eval(()=>document.querySelector('[data-preference=locale]').focus())
  await page.chord('Home')
  await waitFor(page,()=>document.documentElement.lang==='en' && document.querySelector('[data-preference=locale]').value==='en')
}

const picker='.model-catalog-menu:popover-open'
const pickerTrigger='#composer-fixture .picker-trigger'
const pickerSearch=picker+' input[type=search]'
const pickerModels=picker+' .picker-model-row'
const pickerModel=(provider,model)=>pickerModels+`[data-provider="${provider}"][data-model="${model}"] .picker-model-select`
const pickerFilter=id=>picker+` [data-filter="${id}"]`
const pickerEffort=level=>picker+` [data-effort="${level}"]`
const pickerNames=page=>page.eval(selector=>[...document.querySelectorAll(selector)].map(row=>row.querySelector('strong').textContent),pickerModels)
const pickerSelected=page=>page.eval(selector=>{
  const row=document.querySelector(selector+'[data-selected=true]')
  return row?[row.dataset.provider,row.dataset.model]:null
},pickerModels)
const selectedEffort=page=>page.eval(selector=>document.querySelector(selector+' [role=radio][aria-checked=true]')?.dataset.effort,picker)
const pick=async(page,selector)=>{await clickCenter(page,selector)}
const pickerCapture=async(page,name,width=872)=>{
  if(process.env.MIRAI_PICKER_CAPTURES){
    await page.moveAt(width-4,5)
    await page.eval(async name=>{
      document.querySelector('.picker-search input')?.blur()
      const frame=document.querySelector('.picker-demo-frame[data-started]')
      if(frame)frame.scrollTop=/handoff-(resumo-enviado|erro-)/.test(name)?10:0
      if(name==='handoff-resumo-enviado'){
        const scroll=document.querySelector('.picker-demo .history-scroll')
        const receipt=document.querySelector('.picker-handoff-status[data-state=delivered]')
        if(scroll&&receipt)scroll.scrollTop=Math.max(0,receipt.getBoundingClientRect().bottom-scroll.getBoundingClientRect().bottom+4)
      }
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      const buttons=document.querySelectorAll('.model-catalog-menu .picker-footer button')
      await Promise.all([...buttons].flatMap(button=>button.getAnimations()).map(animation=>animation.finished.catch(()=>{})))
      await new Promise(resolve=>requestAnimationFrame(resolve))
    },name)
    await page.capture({path:resolve('.specs/features/picker-unificado/captures',name+'.running.png'),rect:{x:0,y:0,width,height:width===368?575:name==='selecao-aplicada'?170:590}})
  }
}

const pickerReview='.picker-review',reviewButton='.picker-catalog .picker-footer button'
const handoffButton=(page,label)=>page.eval(label=>{
  const button=[...document.querySelectorAll('.picker-handoff-status button')].find(button=>button.textContent===label)
  if(!button||button.disabled)throw Error('Ação de handoff indisponível '+label)
  button.click()
},label)
const pendingReviewMode=page=>page.eval(()=>document.querySelector('.picker-review input:checked')?.value)

const realPickerTrigger='.conversation-body .picker-trigger'
async function pickerConversation(t,options={}){
  const page=await desktop(t,'picker',options)
  await waitFor(page,()=>!!document.querySelector('.picker-trigger:not(:disabled)'))
  return page
}
async function openRealPicker(page){
  await waitFor(page,()=>document.querySelector('.picker-trigger:not(:disabled)'))
  await page.eval(()=>{if(!document.querySelector('.model-catalog-menu:popover-open'))document.querySelector('.picker-trigger').click()})
  await waitFor(page,selector=>document.querySelector(selector),pickerSearch)
}
async function choosePickerFilter(page,id){
  const panel='.model-catalog-menu:popover-open '
  const wide=await page.eval(s=>!!document.querySelector(s+'.picker-wide-agents').getClientRects().length,panel)
  if(!wide)await pick(page,panel+'.picker-narrow-agents')
  const selector=panel+(wide?'.picker-wide-agents':'.narrow-agent-options:popover-open')+' [data-filter="'+id+'"]'
  await waitFor(page,s=>document.querySelector(s),selector)
  await page.eval(s=>document.querySelector(s).click(),selector)
}
async function selectRealModel(page,provider,id){
  const selector=pickerModel(provider,id)
  try{await waitFor(page,selector=>document.querySelector(selector),selector)}
  catch(error){
    const catalog=await page.eval(()=>document.querySelector('.model-catalog-menu:popover-open')?.textContent)
    throw Error(`Modelo ${provider}/${id} ausente no catálogo: ${catalog}`,{cause:error})
  }
  await page.eval(selector=>{const button=document.querySelector(selector);button.scrollIntoView({block:'nearest'});button.click()},selector)
}
async function applyPicker(page){
  await waitFor(page,selector=>document.querySelector(selector)?.disabled===false,reviewButton)
  await pick(page,reviewButton)
}
async function openRealReview(page,provider='codex',model='gpt'){
  await openRealPicker(page)
  await selectRealModel(page,provider,model)
  await applyPicker(page)
  await waitFor(page,()=>document.querySelector('.picker-review'))
}
async function confirmRealReview(page,mode){
  if(mode)await pick(page,`.picker-review input[value=${mode}]`)
  await waitFor(page,()=>document.querySelector('.picker-review .primary')?.disabled===false)
  await pick(page,'.picker-review .primary')
}
const triggerText=page=>page.eval(selector=>document.querySelector(selector).getAttribute('aria-label'),realPickerTrigger)
const selectedConversation=page=>withStore(page,store=>store.events(0).findLast(event=>event.kind==='session.opened').target)

async function catalogActions(page,provider,action){
  try{
    const trace=await readFile(join(page.dir,'agent-transport.jsonl'),'utf8')
    return trace.trim().split('\n').map(line=>JSON.parse(line)).filter(row=>row.agent===provider&&row.action===action&&row.kind==='models')
  }catch(error){if(error.code==='ENOENT')return [];throw error}
}

async function waitCatalogActions(page,provider,action,count){
  for(let attempt=0;attempt<250;attempt++){
    if((await catalogActions(page,provider,action)).length>=count)return
    await new Promise(resolve=>setTimeout(resolve,25))
  }
  throw Error(`Catálogo ${provider} não alcançou ${action} ${count}`)
}
async function closeModelCatalog(page){
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.model-catalog-menu:popover-open, .picker-catalog'))
}

const effortLevelsShown=page=>page.eval(()=>[...document.querySelectorAll('.picker-effort-options [data-effort]')].map(option=>option.dataset.effort))

async function activeSessionFixture(t){
  const {page,origin}=await packActivityPage(t,'native-commands')
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  return {page,origin}
}

const visibleTranscript=(page,expected)=>waitFor(page,values=>{
  const rows=[...document.querySelectorAll('.timeline-row')]
  const text=rows.map(row=>(row.querySelector('.user-bubble')??row.querySelector('.md-block')??row).textContent.trim())
  const found=values.map(value=>text.indexOf(value))
  return found.every((position,i)=>position>=0&&(i===0||position>found[i-1])) && values.every(value=>text.filter(row=>row===value).length===1)
},expected)

const activityEntry=title=>`.nav-activity:has(.nav-activity-link:is([title="${title}"],[title^="${title} (Alt+"]))`

const activityResume=title=>activityEntry(title)+' [data-activity-resume]'
const activityResumeDialog='dialog[aria-label="Sessões encerradas"]'
async function resumeFromActivity(page,title){
  const button=activityResume(title)
  await waitFor(page,s=>document.querySelector(s+':enabled'),button)
  await clickCenter(page,button)
  await waitFor(page,s=>document.querySelector(s+'[open]'),activityResumeDialog)
}
const commandFixture=(page,provider,records)=>writeFile(join(page.dir,'native-commands-'+provider),JSON.stringify(records))
const commandItem=(name,description='',argumentHint='')=>({name,description,argumentHint})
async function settingsPage(t){
 const page=await desktop(t)
 await waitFor(page,()=>document.querySelector('.rail-settings'))
 await page.eval(()=>document.querySelector('.rail-settings').click())
 await page.eval(()=>document.querySelector('[data-settings-page=preferences]').click())
 await waitFor(page,()=>document.getElementById('editor.fontSize'))
 page.settings=join(page.dir,'electron','settings.json')
 return page
}
async function evidence(page,name){
 if(process.env.MIRAI_EVIDENCE){
  await mkdir(process.env.MIRAI_EVIDENCE,{recursive:true})
  await page.eval(async()=>{
    await document.fonts.ready
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  })
  await page.capture(join(process.env.MIRAI_EVIDENCE,name+'.png'))
 }
}
async function setControl(page,id,value){
 await page.eval((id,value)=>{
  const e=document.getElementById(id)
  e.focus()
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,value)
  e.dispatchEvent(new Event('input',{bubbles:true}))
 },id,value)
 await page.eval(id=>document.getElementById(id).dispatchEvent(new FocusEvent('focusout',{bubbles:true})),id)
}

const themeClick=async(page,selector)=>assert.ok(await page.eval(s=>{const element=document.querySelector(s);if(!element)return false;element.click();return true},selector),selector)

const modelSettingsFile=page=>join(page.dir,'electron','settings.json')
async function modelDefaultsOnDisk(page,patch){
 const file=modelSettingsFile(page),current=JSON.parse(await readFile(file,'utf8'))
 await writeFile(file,JSON.stringify({...current,...patch},null,2))
 const provider=patch['mirai.sessions.defaultAgent']??current['mirai.sessions.defaultAgent']??'claude'
 const model=patch[`mirai.sessions.defaultModel.${provider}`]??current[`mirai.sessions.defaultModel.${provider}`]
 const effort=patch[`mirai.sessions.defaultEffort.${provider}`]??current[`mirai.sessions.defaultEffort.${provider}`]
 await waitFor(page,(provider,model,effort)=>{
  const value=JSON.parse(localStorage.getItem('mirai.sessionDefaults.v1')??'{}')
  return value.provider===provider&&(value.model??'default')===(model??'default')&&(value.effort??'default')===(effort??'default')
 },provider,model??'default',effort??'default')
}
const storedModelConfiguration=(page,target)=>withStore(page,store=>({...store.sql.prepare('SELECT provider,model,effort,accessMode FROM chat_sessions WHERE id=?').get(target.sessionId)}))

const settingsModel='select[aria-label="Modelo padrão"]',settingsEffort='select[aria-label="Raciocínio padrão"]'
const optionValues=(page,selector)=>page.eval(s=>[...document.querySelector(s).options].filter(option=>!option.disabled).map(option=>option.value),selector)
async function selectDefaultControl(page,selector,value){
 await waitFor(page,(s,v)=>!!document.querySelector(s)&&!document.querySelector(s).disabled&&[...document.querySelector(s).options].some(option=>option.value===v&&!option.disabled),selector,value)
 await page.eval((s,v)=>{const element=document.querySelector(s);element.value=v;element.dispatchEvent(new Event('change',{bubbles:true}))},selector,value)
 await waitFor(page,(s,v)=>document.querySelector(s)?.value===v&&!document.querySelector('.settings-detail [data-save-state="saving"]'),selector,value)
}
async function selectDefaultAgent(page,provider){
 const selector=settingsAgentList+` input[value="${provider}"]`
 await waitFor(page,s=>document.querySelector(s)?.disabled===false,selector)
 await themeClick(page,selector)
 await waitFor(page,s=>document.querySelector(s)?.checked&&!document.querySelector(s).disabled,selector)
}
const selectDefaultModel=(page,model)=>selectDefaultControl(page,settingsModel,model)
const selectDefaultEffort=(page,effort)=>selectDefaultControl(page,settingsEffort,effort)
const defaultValue=(page,selector)=>page.eval(s=>document.querySelector(s).value,selector)
const waitDefaultOptions=(page,selector,values)=>waitFor(page,(s,values)=>JSON.stringify([...document.querySelector(s)?.options??[]].filter(o=>!o.disabled).map(o=>o.value))===JSON.stringify(values),selector,values)

const rescanModelAgents=rescanAgents

const nameOptions=['Busca nos chats','Correção da autenticação OAuth','Nomeação de sessões']
const offerNames=page=>page.eval(()=>[...document.querySelectorAll('.title-suggestion .request-option')].map(button=>button.textContent))
const nameCard=page=>waitFor(page,()=>document.querySelector('.title-suggestion'))
const noNameCard=page=>waitFor(page,()=>!document.querySelector('.title-suggestion'))
async function namingPage(t,prompt='NAME three'){
  const {page,origin}=await packActivityPage(t,'naming')
  await message(page,prompt)
  await nameCard(page)
  return {page,origin}
}
function nameRow(page,target){
  return withStore(page,store=>({...store.sql.prepare('SELECT title,title_is_default,title_suggestion FROM chat_sessions WHERE id=?').get(target.sessionId)}))
}

async function creationMenu(page,prefix='Mod+N'){
 await page.chord(prefix)
 await waitFor(page,()=>document.querySelector('.new-tab-menu:popover-open [role=menuitem]'))
}
const composerFocus=page=>page.eval(()=>document.querySelector('.composer-field textarea').focus())
const sessionCount=page=>withStore(page,store=>store.events(0).filter(event=>event.kind==='session.opened').length)
async function creationPage(t){return activityWithSessions(t,1)}
async function createWithKey(page,key){await creationMenu(page);await page.key(key)}

const activityPencil='.nav-activity-row [data-rename-item]'
async function editActivityName(page){
 await clickCenter(page,activityPencil)
 await waitFor(page,()=>document.activeElement.matches('.nav-activity-row .session-rename input'))
}
async function activityName(page){return page.eval(()=>document.querySelector('.nav-activity[data-current] .nav-activity-title')?.firstChild.textContent)}
const otherActivity='.nav-activity:has(.nav-activity-link:is([title="Atividade de destino"],[title^="Atividade de destino (Alt+"]))'
const otherActivityLink=otherActivity+' .nav-activity-link'
async function openActivityMenu(page,selector=otherActivityLink,key){
 if(key){await page.eval(selector=>document.querySelector(selector).focus(),selector);await page.chord(key)}
 else{
  const [x,y]=await page.eval(selector=>{const r=document.querySelector(selector).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]},selector)
  await page.clickAt(x,y,1,'right')
 }
 try{await waitFor(page,()=>document.querySelector('.context-menu:popover-open'))}
 catch(cause){throw Error(`Menu de atividade não abriu com ${key??'clique direito'}`,{cause})}
}
const activityMenuItems=page=>page.eval(()=>[...document.querySelectorAll('.context-menu:popover-open [role=menuitem]')].map(button=>[button.textContent,button.disabled]))

const sessionLink='.nav-session[title="Sessão 1"]'
const terminalLink='[aria-label="Terminais abertos"] .nav-session'
const selectedTab='.workspace-tab [role=tab][aria-selected=true]'
async function focusedRename(page,selector,key='F2'){
 await waitFor(page,selector=>document.querySelector(selector),selector)
 await page.eval(selector=>document.querySelector(selector).focus(),selector)
 await page.chord(key)
 try{await waitFor(page,()=>document.activeElement.matches('.session-rename input'))}
 catch(cause){throw Error(`Renomeação não abriu com ${key} em ${selector}`,{cause})}
}
const editingSelection=page=>page.eval(()=>[document.activeElement.value,document.activeElement.selectionStart,document.activeElement.selectionEnd])
async function assertSelectedName(page,name){assert.deepEqual(await editingSelection(page),[name,0,name.length])}
async function sidebarTerminal(page){await newTab(page,'Novo terminal');await waitFor(page,selector=>document.querySelector(selector)&&document.querySelector('.xterm-helper-textarea'),terminalLink);return (await packCommand(page,'terminal.list',page.scope)).terminals[0]}

export {
  activeSessionFixture,
  activityEntry,
  activityMenuItems,
  activityName,
  activityResume,
  activityResumeDialog,
  activityWithSessions,
  agentAttempts,
  agentDialog,
  applyPicker,
  assertSelectedName,
  captureReview,
  catalogActions,
  checkColumns,
  chip,
  chooseFromTabMenu,
  choosePickerFilter,
  clickAgentButton,
  clickAgentControl,
  clickCenter,
  clickDraftEntry,
  clickProjectAction,
  clickTabLabel,
  closeModelCatalog,
  commandFixture,
  commandItem,
  composerFocus,
  confirmRealReview,
  continueWithoutAgent,
  createWithKey,
  creationMenu,
  creationPage,
  decideTitle,
  defaultAgent,
  defaultValue,
  detectAgents,
  draftTestPage,
  draftsTree,
  dragDivider,
  editActivityName,
  effortLevelsShown,
  evidence,
  expectUsageAgents,
  fileText,
  fixtureActivityButton,
  focusedRename,
  handoffButton,
  handoffPage,
  keyboardPanes,
  languageSettings,
  loadComposerFixture,
  message,
  meter,
  modelDefaultsOnDisk,
  modelSettingsFile,
  nameCard,
  nameOptions,
  nameRow,
  namingPage,
  noNameCard,
  offerNames,
  openActivityForm,
  openActivityMenu,
  openAgentSettings,
  openFixtureActivity,
  openRealPicker,
  openRealReview,
  openRecorder,
  openUsage,
  optionValues,
  otherActivity,
  otherActivityLink,
  packActivityPage,
  packCapture,
  packCommand,
  packOpenSession,
  packSelectAccess,
  packWaitAccess,
  paneBody,
  paneSelections,
  paneWidths,
  pendingReviewMode,
  pick,
  picker,
  pickerCapture,
  pickerConversation,
  pickerEffort,
  pickerFilter,
  pickerModel,
  pickerNames,
  pickerReview,
  pickerSearch,
  pickerSelected,
  pickerTrigger,
  projectEnvironment,
  projectRepository,
  readTabs,
  realPickerTrigger,
  replaceDraft,
  rescanAgents,
  rescanModelAgents,
  resizeHandle,
  resizeView,
  resumeFromActivity,
  resumePicker,
  reviewButton,
  reviewTheme,
  row,
  searchShortcuts,
  selectDefaultAgent,
  selectDefaultControl,
  selectDefaultEffort,
  selectDefaultModel,
  selectEnglish,
  selectRealModel,
  selectedConversation,
  selectedEffort,
  selectedTab,
  sessionCount,
  sessionLink,
  sessionTitle,
  setControl,
  settingsAgentList,
  settingsAgentRow,
  settingsEffort,
  settingsModel,
  settingsPage,
  settingsScreen,
  shortcutPage,
  showComposer,
  showDrafts,
  sidebarTerminal,
  splitByDrag,
  storedModelConfiguration,
  suggestion,
  tabPoint,
  terminalLink,
  themeClick,
  titleDecisions,
  titlePage,
  transport,
  triggerText,
  usageClientState,
  usagePage,
  usageState,
  verifyTitle,
  visibleTranscript,
  waitAgentText,
  waitCatalogActions,
  waitComposerAgents,
  waitDefaultOptions,
  waitDraftEntries,
  waitFileText,
  waitPaneSelections,
  withStore,
}
