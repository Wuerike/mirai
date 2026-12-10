import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {command,type Event,type Target} from '@mirai/contracts'
import type {Page} from '@playwright/test'
import {git,project} from '../fixtures/lifecycle'
import {expect,test,type DesktopFixture} from './fixture'

test.use({secondEnvironment:true})
const env={environmentId:'test:other'}
const sourceName='Origem · Segundo ambiente'
const title='Derivada'

function storedSetup(desktop:DesktopFixture,workspaceId:string){
  const db=new DatabaseSync(join(desktop.dataDir,'other','mirai.sqlite'),{readOnly:true})
  try {
    const principal=db.prepare(`SELECT w.title,s.provider,s.accessMode FROM workspaces w
      JOIN chat_sessions s ON s.workspace=w.id AND s.role='principal' WHERE w.id=?`).get(workspaceId)
    const selection=db.prepare('SELECT project_id AS projectId,reference FROM inclusions WHERE workspace_id=? ORDER BY rowid').all(workspaceId)
    return {...principal,selection}
  }finally{db.close()}
}
async function origin(page:Page,desktop:DesktopFixture){
  const repos=[]
  for(const name of ['API','Site']){
    const entry=await project(desktop.dataDir,name,env.environmentId,desktop.request)
    const clone=join(desktop.dataDir,name)
    git(clone,'switch','-q','-c','base-da-origem')
    writeFileSync(join(clone,'base.txt'),'Origem de '+name)
    git(clone,'commit','-qam','Base escolhida para a origem')
    git(clone,'push','-q','origin','base-da-origem')
    repos.push({...entry,reference:'origin/base-da-origem'})
  }
  const clone=join(desktop.dataDir,'API')
  git(clone,'switch','-q','-c','hotfix')
  writeFileSync(join(clone,'base.txt'),'Revisão da API para a derivada')
  git(clone,'commit','-qam','Base alternativa');git(clone,'push','-q','origin','hotfix')
  const hotfixCommit=git(clone,'rev-parse','HEAD')
  const w=await desktop.request(command('workspace.create',env,{title:'Origem',selection:repos,provider:'codex',accessMode:'full-access'}))
  const target=w.target as Target
  const trees=async(destination:Target)=>(await desktop.request(command('workspace.projects',destination))).projects as {
    path:string;worktreeId:string;projectId:string;reference:string;commit:string;state:string
  }[]
  await expect.poll(async()=>(await trees(target)).filter(t=>t.state==='Pronta').length).toBe(2)
  await page.addInitScript(environmentId=>localStorage.setItem('mirai.sessionDefaults.v1',JSON.stringify({
    provider:'claude',accessMode:'read-only',environmentId,
  })),desktop.environmentId)
  await page.goto('/')
  return {w,target,trees,repos,hotfixCommit}
}
async function reuse(page:Page){
  await page.getByRole('button',{name:sourceName,exact:true}).click({button:'right'})
  await page.getByRole('menuitem',{name:'Nova atividade com estes repositórios…'}).click()
  await expect(page.getByRole('region',{name:'Nova atividade'})).toBeVisible()
}
async function editSetup(page:Page){
  const form=page.getByRole('region',{name:'Nova atividade'})
  await form.getByLabel('Título da atividade').fill(title)
  await form.getByRole('checkbox',{name:'Site',exact:true}).uncheck()
  await form.getByLabel('Referência de API').fill('origin/hotfix')
  await form.getByLabel('Provedor da principal').selectOption('claude')
  await form.getByLabel('Modo de acesso da principal').selectOption('workspace-write')
  await expect(form.getByLabel('Título da atividade')).toHaveValue(title)
  await expect(form.getByRole('checkbox',{name:'API',exact:true})).toBeChecked()
  await expect(form.getByRole('checkbox',{name:'Site',exact:true})).not.toBeChecked()
  await expect(form.getByLabel('Referência de API')).toHaveValue('origin/hotfix')
  await expect(form.getByLabel('Provedor da principal')).toHaveValue('claude')
  await expect(form.getByLabel('Modo de acesso da principal')).toHaveValue('workspace-write')
}
async function createdEvent(desktop:DesktopFixture,title:string){
  const result=await desktop.request(command('events.read',env,{after:0}))
  const event=(result.events as Event[]).find(e=>e.kind==='workspace.created' && e.payload.title===title)
  expect(event).toBeDefined()
  return event!
}
test('WT20 REUSE-01.01 menu de contexto preenche ambiente projetos e referências',async({page,desktop})=>{
  const {repos}=await origin(page,desktop)
  const {projects}=await desktop.request(command('catalog.list',env))
  expect(projects).toMatchObject(repos.map(r=>({id:r.projectId,reference:'origin/main'})))
  await reuse(page)
  await expect(page.getByRole('combobox',{name:'Ambiente',exact:true})).toHaveValue(env.environmentId)
  await expect(page.getByRole('navigation',{name:'Caminho de navegação'})).toContainText('Segundo ambiente')
  for(const name of ['API','Site']){
    await expect(page.getByRole('checkbox',{name,exact:true})).toBeChecked()
    await expect(page.getByLabel('Referência de '+name)).toHaveValue('origin/base-da-origem')
  }
})
test('WT20 REUSE-01.02 nova principal herda provedor e YOLO editáveis',async({page,desktop})=>{
  await origin(page,desktop);await reuse(page)
  const mode=page.getByLabel('Modo de acesso da principal'),provider=page.getByLabel('Provedor da principal')
  await expect(mode).toHaveValue('full-access');await expect(provider).toHaveValue('codex')
  await mode.selectOption('read-only');await provider.selectOption('claude')
  await expect(mode).toHaveValue('read-only');await expect(provider).toHaveValue('claude')
})
test('WT20 REUSE-01.03 edições ficam no rascunho até a confirmação',async({page,desktop})=>{
  const {target,repos}=await origin(page,desktop);await reuse(page)
  await editSetup(page)
  const original={title:'Origem',provider:'codex',accessMode:'full-access',selection:repos}
  expect(storedSetup(desktop,target.workspaceId!)).toEqual(original)
  expect((await desktop.request(command('workspace.list',env))).workspaces).toHaveLength(1)
  expect((await desktop.request(command('workspace.list',{environmentId:desktop.environmentId}))).workspaces).toEqual([])
  await page.getByRole('button',{name:'Cancelar',exact:true}).click()
  await expect(page.getByRole('region',{name:'Nova atividade'})).toHaveCount(0)
  expect((await desktop.request(command('workspace.list',env))).workspaces).toHaveLength(1)
  expect(storedSetup(desktop,target.workspaceId!)).toEqual(original)
})
test('WT20 REUSE-01.04 criação confirmada tem nova principal e worktrees próprias',async({page,desktop})=>{
  const {target,trees,repos,hotfixCommit}=await origin(page,desktop);await reuse(page)
  await editSetup(page)
  await page.getByRole('button',{name:'Criar atividade'}).click()
  await expect(page.getByRole('navigation',{name:'Caminho de navegação'})).toContainText(title)
  const created=await createdEvent(desktop,title)
  expect(created.target.sessionId).not.toBe(target.sessionId)
  expect(created.target.workspaceId).not.toBe(target.workspaceId)
  expect(created.target.environmentId).toBe(env.environmentId)
  const selection=[{projectId:repos[0].projectId,reference:'origin/hotfix'}]
  expect(storedSetup(desktop,created.target.workspaceId!)).toEqual({title,provider:'claude',accessMode:'workspace-write',selection})
  expect(storedSetup(desktop,target.workspaceId!)).toEqual({title:'Origem',provider:'codex',accessMode:'full-access',selection:repos})
  await expect.poll(async()=>(await trees(created.target)).filter(t=>t.state==='Pronta').length).toBe(1)
  const checkout=await trees(created.target)
  expect(checkout).toMatchObject([{...selection[0],commit:hotfixCommit}])
  const [newTree]=checkout
  expect((await trees(target)).map(t=>t.path)).not.toContain(newTree.path)
  expect(git(newTree.path,'rev-parse','HEAD')).toBe(hotfixCommit)
  expect(readFileSync(join(newTree.path,'base.txt'),'utf8')).toBe('Revisão da API para a derivada')
  expect((await desktop.request(command('workspace.list',env))).workspaces).toHaveLength(2)
  expect((await desktop.request(command('workspace.list',{environmentId:desktop.environmentId}))).workspaces).toEqual([])
})
test('WT20 REUSE-01.05 histórico contexto e arquivos locais permanecem na origem',async({page,desktop})=>{
  const {w,target,trees}=await origin(page,desktop)
  const [old]=await trees(target)
  writeFileSync(join(String(w.path),'privado.txt'),'segredo');writeFileSync(join(old.path,'nota-local'),'rascunho')
  await desktop.request(command('chat.send',target,{text:'Contexto exclusivo da origem'}))
  await reuse(page);await page.getByLabel('Título da atividade').fill('Outra')
  await page.getByRole('button',{name:'Criar atividade'}).click()
  await expect(page.getByRole('navigation',{name:'Caminho de navegação'})).toContainText('Outra')
  await expect(page.getByRole('log')).toContainText('Nenhuma mensagem')
  const created=await createdEvent(desktop,'Outra')
  expect(existsSync(join(String(created.payload.path),'privado.txt'))).toBe(false)
  await expect.poll(async()=>(await trees(created.target)).filter(t=>t.state==='Pronta').length).toBe(2)
  for(const t of await trees(created.target))expect(existsSync(join(t.path,'nota-local'))).toBe(false)
  await page.getByRole('button',{name:sourceName,exact:true}).click()
  await expect(page.getByRole('log')).toContainText('Contexto exclusivo da origem')
})
test('WT20 REUSE-01.06 criação direta não oferece Partir de atividade',async({page,desktop})=>{
  await origin(page,desktop);await page.getByRole('button',{name:'Nova atividade',exact:true}).click()
  await page.getByRole('combobox',{name:'Ambiente',exact:true}).selectOption(env.environmentId)
  await expect(page.getByLabel('Partir de atividade')).toHaveCount(0)
  await expect(page.getByRole('checkbox',{name:'API',exact:true})).not.toBeChecked()
  await expect(page.getByLabel('Modo de acesso da principal')).toHaveValue('read-only')
})
