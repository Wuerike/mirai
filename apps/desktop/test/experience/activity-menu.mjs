import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { waitFor } from '../harness.mjs'
import { activityMenuItems, activityName, clickCenter, composerFocus, creationPage, editActivityName, modelDefaultsOnDisk, openActivityMenu, otherActivity, otherActivityLink, packCommand, sessionCount, storedModelConfiguration, waitPaneSelections, withStore } from './shared.mjs'

test('NAME-ACTIVITY lápis edita e salva o nome da atividade na navegação',async t=>{
 const page=await creationPage(t),original=await activityName(page)
 await editActivityName(page)
 assert.deepEqual(await page.eval(()=>[document.activeElement.value,document.activeElement.selectionStart,document.activeElement.selectionEnd]),[original,0,original.length])
 assert.equal(await page.eval(()=>!!document.querySelector('dialog[open]')),false)
 await page.type('Atividade renomeada');await page.key('Enter')
 await waitFor(page,()=>document.querySelector('.nav-activity-title')?.textContent==='Atividade renomeada')
 assert.ok(await page.eval(()=>document.querySelector('.nav-activity-link[aria-current=page]').title.startsWith('Atividade renomeada')))
 assert.equal(await withStore(page,store=>store.sql.prepare('SELECT title FROM workspaces WHERE id=?').get(page.scope.workspaceId).title),'Atividade renomeada')
})
test('NAME-ACTIVITY cancelar e vazio mantêm título e restauram foco',async t=>{
 const page=await creationPage(t),original=await activityName(page)
 await editActivityName(page);await page.type('   ')
 assert.equal(await page.eval(()=>document.querySelector('.nav-activity-row .session-rename button[type=submit]').disabled),true)
 await page.key('Enter');assert.equal(await page.eval(()=>!!document.querySelector('.nav-activity-row .session-rename')),true)
 await page.key('Escape');await waitFor(page,()=>document.activeElement.matches('.nav-activity-row [data-rename-item]'))
 assert.equal(await activityName(page),original)
 await editActivityName(page);await page.type('Descartar')
 await clickCenter(page,'.nav-activity-row .session-rename button[type=button]')
 await waitFor(page,()=>document.activeElement.matches('.nav-activity-row [data-rename-item]'))
 assert.equal(await activityName(page),original)
})
test('NAME-ACTIVITY falha de persistência conserva título e permite repetir',async t=>{
 const page=await creationPage(t),original=await activityName(page)
 await withStore(page,store=>store.sql.exec(`CREATE TRIGGER fail_activity_name BEFORE INSERT ON events WHEN NEW.kind='workspace.renamed' BEGIN SELECT RAISE(ABORT,'Falha ao salvar atividade'); END`))
 try{
  await editActivityName(page);await page.type('Nova atividade');await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.nav-activity-row [role=alert]')?.textContent.includes('Falha ao salvar atividade'))
  assert.equal(await withStore(page,store=>store.sql.prepare('SELECT title FROM workspaces WHERE id=?').get(page.scope.workspaceId).title),original)
  assert.equal(await page.eval(()=>document.querySelector('.nav-activity-row .session-rename input').value),'Nova atividade')
 }finally{await withStore(page,store=>store.sql.exec('DROP TRIGGER fail_activity_name'))}
 await clickCenter(page,'.nav-activity-row .session-rename button[type=submit]')
 await waitFor(page,()=>document.querySelector('.nav-activity-title')?.textContent==='Nova atividade')
})

async function twoNamingActivities(t){
 const page=await creationPage(t)
 const original=await activityName(page)
 const other=await packCommand(page,'workspace.create',{environmentId:page.scope.environmentId},{title:'Atividade de destino',selection:[],accessMode:'full-access'})
 await waitFor(page,()=>document.querySelector('.nav-activity-link:is([title="Atividade de destino"],[title^="Atividade de destino (Alt+"])'))
 return {page,original,other}
}
async function activityMenuAction(page,label){
 const index=(await activityMenuItems(page)).findIndex(([name])=>name===label)
 assert.ok(index>=0,label)
 await clickCenter(page,`.context-menu:popover-open > button:nth-child(${index+1})`)
}
async function otherSession(page,other){return withStore(page,store=>store.events(0).find(e=>e.kind==='session.opened'&&e.target.workspaceId===other.target.workspaceId).target)}
async function endOtherSession(page,other){await packCommand(page,'session.end',await otherSession(page,other));await waitFor(page,selector=>document.querySelector(selector+' [data-activity-resume]'),otherActivity)}

test('NAME-02 AC-01 menu por clique direito, Shift+F10 e tecla Menu de contexto',async t=>{
 const {page,original}=await twoNamingActivities(t)
 const expected=[['Nova sessão',false],['Novo terminal',false],['Ver sessões encerradas',true],['Renomear atividade',false],['Gerenciar atividade',false]]
 for(const key of [undefined,'Shift+F10','ContextMenu']){
  await openActivityMenu(page,otherActivityLink,key)
  assert.deepEqual(await activityMenuItems(page),expected)
  assert.equal(await activityName(page),original)
  await page.key('Escape');await waitFor(page,()=>!document.querySelector('.context-menu:popover-open'))
 }
 // Reopen at the same anchor before the previous popover's asynchronous close notification.
 await openActivityMenu(page,otherActivityLink,'Shift+F10')
 const closed=await page.eval(selector=>{
  document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))
  const closed=!document.querySelector('.context-menu:popover-open')
  const link=document.querySelector(selector);link.focus()
  link.dispatchEvent(new KeyboardEvent('keydown',{key:'ContextMenu',bubbles:true,cancelable:true}))
  return closed
 },otherActivityLink)
 assert.equal(closed,true,'Escape closes the previous popover synchronously')
 await waitFor(page,()=>document.querySelector('.context-menu:popover-open'))
 assert.deepEqual(await activityMenuItems(page),expected)
 assert.equal(await activityName(page),original)
})
test('NAME-02 AC-02 sessão criada na atividade inativa com preferências e aba selecionada',async t=>{
 const {page,other}=await twoNamingActivities(t)
 await modelDefaultsOnDisk(page,{'mirai.sessions.defaultAgent':'codex','mirai.sessions.defaultModel.codex':'gpt','mirai.sessions.accessMode':'ask-for-approval'})
 const before=await sessionCount(page)
 await openActivityMenu(page);await activityMenuAction(page,'Nova sessão')
 await waitPaneSelections(page,'Sessão 2')
 assert.equal(await sessionCount(page),before+1)
 const tabs=(await packCommand(page,'tabs.read',other.target)).tabs
 const created=await withStore(page,store=>store.events(0).findLast(e=>e.kind==='session.opened').target)
 assert.equal(created.workspaceId,other.target.workspaceId)
 assert.ok(tabs.some(tab=>tab.kind==='session'&&tab.target.sessionId===created.sessionId))
 const config=await storedModelConfiguration(page,created)
 assert.deepEqual([config.provider,config.model,config.accessMode],['codex','gpt','ask-for-approval'])
 const folder=await withStore(page,store=>store.sql.prepare('SELECT cwd FROM chat_sessions WHERE id=?').get(created.sessionId).cwd)
 assert.equal(folder,other.path)
})
test('NAME-02 AC-03 terminal criado na raiz da atividade inativa e aba aberta',async t=>{
 const {page,other}=await twoNamingActivities(t)
 await openActivityMenu(page);await activityMenuAction(page,'Novo terminal')
 await waitFor(page,()=>document.querySelector('.xterm-helper-textarea'))
 const {terminals}=await packCommand(page,'terminal.list',other.target)
 assert.equal(terminals.length,1);assert.equal(terminals[0].path,other.path)
 assert.equal((await packCommand(page,'terminal.list',page.scope)).terminals.length,0)
 assert.equal((await packCommand(page,'tabs.read',other.target)).tabs.find(tab=>tab.kind==='terminal')?.terminalId,terminals[0].id)
})
test('NAME-02 AC-04 menu abre consulta de sessões encerradas da atividade clicada',async t=>{
 const {page,other}=await twoNamingActivities(t);await endOtherSession(page,other)
 await openActivityMenu(page);await activityMenuAction(page,'Ver sessões encerradas')
 await waitFor(page,()=>document.querySelector('dialog[open] [role=alert],dialog[open] .picker-items'))
 assert.ok(await page.eval(()=>document.querySelector('dialog[open]').textContent.includes('Atividade de destino')))
 await clickCenter(page,'dialog[open] .picker-items button');await waitFor(page,()=>!document.querySelector('dialog[open]'))
 await t.waitFor(async()=>assert.equal(await activityName(page),'Atividade de destino'))
})
test('NAME-02 AC-05 renomear pelo menu edita a atividade clicada inline',async t=>{
 const {page,original,other}=await twoNamingActivities(t)
 await openActivityMenu(page);await activityMenuAction(page,'Renomear atividade')
 await waitFor(page,()=>document.activeElement.matches('.nav-activity-row .session-rename input'))
 assert.equal(await page.eval(()=>document.activeElement.value),'Atividade de destino')
 await page.type('Destino renomeado');await page.key('Enter')
 await waitFor(page,()=>document.querySelector('.nav-activity-link[title^="Destino renomeado"]'))
 assert.equal(await activityName(page),original)
 assert.equal(await withStore(page,store=>store.sql.prepare('SELECT title FROM workspaces WHERE id=?').get(other.target.workspaceId).title),'Destino renomeado')
})
test('NAME-02 AC-06 gerenciamento abre página da atividade clicada',async t=>{
 const {page}=await twoNamingActivities(t)
 await openActivityMenu(page);await activityMenuAction(page,'Gerenciar atividade')
 await waitFor(page,()=>document.querySelector('[data-activity-manage][aria-current=page]'))
 assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.nav-activity[data-current] .nav-activity-title')].map(el=>el.textContent)),['Atividade de destino'])
 assert.ok(await page.eval(()=>!!document.querySelector('.activity-management')))
})
for(const [name,button,content] of [
 ['Gerenciar atividade','.nav-activity[data-current] [data-activity-manage]','.activity-management'],
 ['Nova atividade','[data-nav-add]','#activity-title'],
])test(name+' mantém o destaque e o título volta à atividade',async t=>{
 const page=await creationPage(t)
 const style=()=>page.eval(()=>{
   const link=document.querySelector('.nav-activity-link')
   const group=link.closest('.nav-activity')
   return {
     header:getComputedStyle(link.closest('.nav-activity-row')).backgroundColor,
     group:getComputedStyle(group).backgroundColor,
     link:getComputedStyle(link).backgroundColor,
     color:getComputedStyle(link).color,
     weight:getComputedStyle(link).fontWeight,
     tools:getComputedStyle(group.querySelector('[data-activity-manage]')).opacity,
   }
 })
 const before=await style()
 await clickCenter(page,button)
 await waitFor(page,(content,button)=>document.querySelector(content)&&document.querySelector(button+'[aria-current=page]'),content,button)
 assert.ok(await page.eval(()=>document.querySelector('.nav-activity[data-current] .nav-activity-link[aria-expanded=true]:not([aria-current])')!==null))
 assert.deepEqual(await style(),before)
 await clickCenter(page,'.nav-activity-link')
 await waitFor(page,()=>document.querySelector('.composer-field textarea')&&document.querySelector('.nav-activity-link[aria-current=page][aria-expanded=true]'))
 assert.deepEqual(await style(),before)
})
test('NAME-02 AC-07 ícones continuam oferecendo as ações correspondentes',async t=>{
 const {page,other}=await twoNamingActivities(t);await endOtherSession(page,other)
 await clickCenter(page,otherActivity+' [data-activity-resume]')
 await waitFor(page,()=>document.querySelector('dialog[open] .picker-items'))
 assert.ok(await page.eval(()=>document.querySelector('dialog[open]').textContent.includes('Atividade de destino')))
 await page.key('Escape');await waitFor(page,()=>!document.querySelector('dialog[open]'))
 await clickCenter(page,otherActivity+' [data-rename-item]');await waitFor(page,()=>document.activeElement.matches('.session-rename input'))
 assert.equal(await page.eval(()=>document.activeElement.value),'Atividade de destino')
 await page.key('Escape');await waitFor(page,selector=>document.querySelector(selector),otherActivityLink)
 await clickCenter(page,otherActivity+' [data-activity-manage]')
 await waitFor(page,selector=>document.querySelector(selector+' [data-activity-manage][aria-current=page]'),otherActivity)
})
test('NAME-MENU atalho contextual remapeado, removido e restauração respeitam o foco',async t=>{
 const {page}=await twoNamingActivities(t),keys=join(page.dir,'electron','keybindings.json')
 await writeFile(keys,JSON.stringify([{key:'',command:'-mirai.activity.menu'},{key:'F7',command:'mirai.activity.menu',when:'mirai.scope.activity'}]))
 await waitFor(page,()=>JSON.parse(localStorage.getItem('mirai.shortcuts.v1'))['activity.menu']==='F7')
 await page.eval(selector=>document.querySelector(selector).focus(),otherActivityLink);await page.chord('Shift+F10')
 assert.equal(await page.eval(()=>!!document.querySelector('.context-menu:popover-open')),false)
 await openActivityMenu(page,otherActivityLink,'F7');await page.key('Escape')
 await composerFocus(page);await page.chord('F7');assert.equal(await page.eval(()=>!!document.querySelector('.context-menu:popover-open')),false)
 await writeFile(keys,'[]');await waitFor(page,()=>!JSON.parse(localStorage.getItem('mirai.shortcuts.v1'))['activity.menu'])
 await openActivityMenu(page,otherActivityLink,'Shift+F10')
})

test('NAME-MENU estado arquivado e desconectado conserva disponibilidade dos ícones',async t=>{
 const {page,other}=await twoNamingActivities(t)
 const preview=await packCommand(page,'archive.preview',other.target)
 await packCommand(page,'workspace.archive',other.target,{days:15,token:preview.token})
 await page.eval(()=>document.querySelector('[aria-label="Arquivo"]').click())
 await waitFor(page,selector=>document.querySelector(selector),otherActivityLink)
 await openActivityMenu(page)
 assert.deepEqual((await activityMenuItems(page)).map(([,disabled])=>disabled),[true,true,true,false,false])
 await page.key('Escape');await waitFor(page,()=>!document.querySelector('.context-menu:popover-open'))
 await page.stopService()
 await waitFor(page,selector=>document.querySelector(selector+' [data-activity-manage]')?.disabled,otherActivity)
 await openActivityMenu(page)
 assert.deepEqual((await activityMenuItems(page)).map(([,disabled])=>disabled),[true,true,true,true,true])
})
