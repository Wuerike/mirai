import {existsSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {command,type Target} from '@mirai/contracts'
import type {Page} from '@playwright/test'
import {project} from '../fixtures/lifecycle'
import {expect,test,type DesktopFixture} from './fixture'

async function origin(page:Page,desktop:DesktopFixture){
  const env={environmentId:desktop.environmentId}
  const repos=[]
  for(const name of ['API','Site'])repos.push(await project(desktop.dataDir,name,env.environmentId,desktop.request))
  const w=await desktop.request(command('workspace.create',env,{title:'Origem',selection:repos,provider:'codex',accessMode:'full-access'}))
  const target=w.target as Target
  const trees=async(destination:Target)=>(await desktop.request(command('workspace.projects',destination))).projects as {path:string;worktreeId:string;state:string}[]
  await expect.poll(async()=>(await trees(target)).filter(t=>t.state==='Pronta').length).toBe(2)
  await page.addInitScript(()=>localStorage.setItem('mirai.sessionDefaults.v1',JSON.stringify({provider:'claude',accessMode:'read-only'})))
  await page.goto('/')
  return {w,target,trees,env,repos}
}
async function reuse(page:Page){
  await page.getByRole('button',{name:'Origem',exact:true}).click({button:'right'})
  await page.getByRole('menuitem',{name:'Nova atividade com estes repositórios…'}).click()
  await expect(page.getByRole('region',{name:'Nova atividade'})).toBeVisible()
}
test('WT20 REUSE-01.01 menu de contexto preenche ambiente projetos e referências',async({page,desktop})=>{
  await origin(page,desktop);await reuse(page)
  await expect(page.getByRole('navigation',{name:'Caminho de navegação'})).toContainText('Ambiente de teste')
  for(const name of ['API','Site']){
    await expect(page.getByRole('checkbox',{name,exact:true})).toBeChecked()
    await expect(page.getByLabel('Referência de '+name)).toHaveValue('origin/main')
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
  const {env,target,repos}=await origin(page,desktop);await reuse(page)
  await page.getByLabel('Título da atividade').fill('Outra')
  await page.getByLabel('Referência de API').fill('outra')
  await page.getByRole('checkbox',{name:'Site',exact:true}).uncheck()
  expect((await desktop.request(command('workspace.list',env))).workspaces).toHaveLength(1)
  expect((await desktop.request(command('workspace.selection',target))).selection).toEqual(repos)
  await page.getByRole('button',{name:'Cancelar',exact:true}).click()
  await expect(page.getByRole('region',{name:'Nova atividade'})).toHaveCount(0)
  expect((await desktop.request(command('workspace.list',env))).workspaces).toHaveLength(1)
})
test('WT20 REUSE-01.04 criação confirmada tem nova principal e worktrees próprias',async({page,desktop})=>{
  const {env,target,trees}=await origin(page,desktop);await reuse(page)
  await page.getByLabel('Título da atividade').fill('Derivada');await page.getByRole('checkbox',{name:'Site',exact:true}).uncheck()
  await page.getByLabel('Modo de acesso da principal').selectOption('workspace-write')
  await page.getByRole('button',{name:'Criar atividade'}).click()
  await expect(page.getByRole('navigation',{name:'Caminho de navegação'})).toContainText('Derivada')
  const created=desktop.store.events(0).find(e=>e.kind==='workspace.created' && e.payload.title==='Derivada')!
  expect(created.target.sessionId).not.toBe(target.sessionId)
  const session=desktop.store.sql.prepare('SELECT provider,accessMode FROM chat_sessions WHERE id=?').get(created.target.sessionId!)
  expect(session).toMatchObject({provider:'codex',accessMode:'workspace-write'})
  await expect.poll(async()=>(await trees(created.target)).filter(t=>t.state==='Pronta').length).toBe(1)
  const [newTree]=await trees(created.target)
  expect((await trees(target)).map(t=>t.path)).not.toContain(newTree.path)
  expect(existsSync(join(newTree.path,'base.txt'))).toBe(true)
  expect((await desktop.request(command('workspace.list',env))).workspaces).toHaveLength(2)
})
test('WT20 REUSE-01.05 histórico contexto e arquivos locais permanecem na origem',async({page,desktop})=>{
  const {w,target,trees}=await origin(page,desktop)
  const [old]=await trees(target)
  writeFileSync(join(String(w.path),'privado.txt'),'segredo');writeFileSync(join(old.path,'nota-local'),'rascunho')
  desktop.store.append(command('chat.send',target),'chat.message',{role:'user',text:'Contexto exclusivo da origem'})
  await reuse(page);await page.getByLabel('Título da atividade').fill('Outra')
  await page.getByRole('button',{name:'Criar atividade'}).click()
  await expect(page.getByRole('navigation',{name:'Caminho de navegação'})).toContainText('Outra')
  await expect(page.getByRole('log')).toContainText('Nenhuma mensagem')
  const created=desktop.store.events(0).find(e=>e.kind==='workspace.created' && e.payload.title==='Outra')!
  expect(existsSync(join(String(created.payload.path),'privado.txt'))).toBe(false)
  await expect.poll(async()=>(await trees(created.target)).filter(t=>t.state==='Pronta').length).toBe(2)
  for(const t of await trees(created.target))expect(existsSync(join(t.path,'nota-local'))).toBe(false)
  await page.getByRole('button',{name:'Origem',exact:true}).click()
  await expect(page.getByRole('log')).toContainText('Contexto exclusivo da origem')
})
test('WT20 REUSE-01.06 criação direta não oferece Partir de atividade',async({page,desktop})=>{
  await origin(page,desktop);await page.getByRole('button',{name:'Nova atividade',exact:true}).click()
  await expect(page.getByLabel('Partir de atividade')).toHaveCount(0)
  await expect(page.getByRole('checkbox',{name:'API',exact:true})).not.toBeChecked()
  await expect(page.getByLabel('Modo de acesso da principal')).toHaveValue('read-only')
})
