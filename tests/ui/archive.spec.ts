import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {command,type Target} from '@mirai/contracts'
import type {Page} from '@playwright/test'
import {project,git} from '../fixtures/lifecycle'
import {test,expect,type DesktopFixture} from './fixture'
const label='Excluir após (dias)', preference='Prazo padrão de exclusão (dias)'
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true})
async function make(desktop:DesktopFixture,title='Teste',environmentId=desktop.environmentId){
  return (await desktop.request(command('workspace.create',{environmentId},{title,selection:[]}))).target as Target
}
async function panel(page:Page){
  await button(page,'Encerramento e limpeza').click()
  return page.getByRole('dialog',{name:'Encerramento e limpeza'})
}
async function defaults(page:Page,days:string){
  await button(page,'Configurações').click()
  await page.getByLabel(preference).fill(days)
  await button(page,'Salvar padrões').click()
}
async function archive(page:Page,desktop:DesktopFixture){
  const target=await make(desktop);await page.goto('/');await panel(page)
  await button(page,'Arquivar sem memória').click()
  await expect(button(page,'Desarquivar')).toBeVisible()
  return target
}
test('WT26 ARCH-01.03 arquivada oferece Excluir agora',async({page,desktop})=>{
  const t=await archive(page,desktop)
  await button(page,'Excluir agora').click()
  await expect(button(page,'Excluir agora')).toHaveCount(0)
  expect(desktop.store.sql.prepare('SELECT id FROM workspaces WHERE id=?').get(t.workspaceId!)).toBeUndefined()
})
test('WT26 ARCH-01.05 primeiro arquivamento sugere 15 dias',async({page,desktop})=>{
  await make(desktop);await page.goto('/');await panel(page);await expect(page.getByLabel(label)).toHaveValue('15')
})
test.describe('Preferências do perfil',()=>{
  test.use({secondEnvironment:true})
  test('WT26 ARCH-01.06 prazo global preenche o formulário em dois ambientes',async({page,desktop})=>{
    await make(desktop,'Primeira');await make(desktop,'Segunda','test:other')
    await page.goto('/');await defaults(page,'22');await page.reload()
    for(const title of ['Primeira','Segunda']){
      await page.getByRole('button',{name:new RegExp('^'+title+' ·')}).click()
      await panel(page);await expect(page.getByLabel(label)).toHaveValue('22');await button(page,'Fechar').click()
    }
  })
})
test('WT26 ARCH-01.08 editar prazo da atividade conserva preferência global',async({page,desktop})=>{
  const t=await make(desktop);await page.goto('/');await defaults(page,'19');await panel(page)
  await page.getByLabel(label).fill('4');await button(page,'Arquivar sem memória').click()
  await expect(button(page,'Desarquivar')).toBeVisible();await button(page,'Fechar').click()
  const row=desktop.store.sql.prepare('SELECT * FROM archived_workspaces WHERE workspace_id=?').get(t.workspaceId!)!
  expect(Number(row.expires_at)-Number(row.archived_at)).toBe(4*86400000)
  await button(page,'Configurações').click();await expect(page.getByLabel(preference)).toHaveValue('19')
})
test('WT26 ARCH-01.09 alterar padrão preserva vencimento anterior',async({page,desktop})=>{
  const t=await archive(page,desktop),read=()=>desktop.store.sql.prepare('SELECT expires_at FROM archived_workspaces WHERE workspace_id=?').get(t.workspaceId!)!.expires_at
  const fixed=read();await button(page,'Fechar').click();await defaults(page,'32');expect(read()).toBe(fixed)
})
async function withFile(page:Page,desktop:DesktopFixture){
  const t=await make(desktop),root=desktop.store.sql.prepare('SELECT path FROM workspaces WHERE id=?').get(t.workspaceId!)!.path as string
  writeFileSync(join(root,'pendente.txt'),'arquivo');await page.goto('/')
  await button(page,'Arquivos da atividade').click();await button(page,'pendente.txt').click()
  await expect(page.getByLabel('Conteúdo do arquivo')).toHaveValue('arquivo')
  await panel(page);await button(page,'Arquivar sem memória').click()
  return t
}
test('WT26 ARCH-01.15 pendências identificadas exigem confirmação',async({page,desktop})=>{
  const repo=await project(desktop.dataDir,'Git local',desktop.environmentId,desktop.request)
  const {target}=await desktop.request(command('workspace.create',{environmentId:desktop.environmentId},{title:'Arquivar',selection:[repo]}))
  const t=target as Target
  const tree=async()=>((await desktop.request(command('workspace.projects',t))).projects as {state:string;path:string}[])[0]
  await expect.poll(async()=>(await tree()).state).toBe('Pronta')
  const cwd=(await tree()).path
  git(cwd,'update-index','--assume-unchanged','base.txt');writeFileSync(join(cwd,'base.txt'),'edição local')
  git(cwd,'update-index','--skip-worktree','.gitignore');writeFileSync(join(cwd,'.gitignore'),'outro\n')
  expect(git(cwd,'status','--porcelain')).toBe('')
  await page.goto('/');await panel(page);await button(page,'Arquivar sem memória').click()
  await expect(page.getByRole('dialog')).toContainText('Arquivo fora da verificação do Git · base.txt')
  await expect(page.getByRole('dialog')).toContainText('Arquivo fora da verificação do Git · .gitignore')
  await button(page,'Cancelar arquivamento').click();await button(page,'Fechar').click()
  const root=desktop.store.sql.prepare('SELECT path FROM workspaces WHERE id=?').get(t.workspaceId!)!.path as string
  writeFileSync(join(root,'pendente.txt'),'arquivo aberto')
  await button(page,'Arquivos da atividade').click();await button(page,'pendente.txt').click()
  await expect(page.getByLabel('Conteúdo do arquivo')).toHaveValue('arquivo aberto')
  await panel(page);await button(page,'Arquivar sem memória').click()
  await expect(page.getByRole('dialog')).toContainText('Arquivo aberto · pendente.txt')
  expect(desktop.store.sql.prepare('SELECT * FROM archived_workspaces').all()).toEqual([])
  await button(page,'Confirmar arquivamento').click();await expect(button(page,'Desarquivar')).toBeVisible()
  expect(desktop.store.sql.prepare('SELECT workspace_id FROM archived_workspaces').get()?.workspace_id).toBe(t.workspaceId)
})
test('WT26 ARCH-01.16 cancelamento mantém atividade ativa sem prazo',async({page,desktop})=>{
  await withFile(page,desktop);await button(page,'Cancelar arquivamento').click()
  await button(page,'Fechar').click();await expect(page.getByRole('region',{name:'Atividades',exact:true}).getByRole('button',{name:'Teste'})).toBeVisible()
  expect(desktop.store.sql.prepare('SELECT * FROM archived_workspaces').all()).toEqual([])
})
async function withTerminals(page:Page,desktop:DesktopFixture){
  const t=await make(desktop);await page.goto('/')
  for(const close of [true,false]){
    await button(page,'Nova aba').click()
    const picker=page.getByRole('dialog',{name:'Nova aba'})
    await picker.getByRole('button',{name:'Terminal',exact:true}).click()
    await picker.getByRole('button',{name:'Atividade',exact:true}).click()
    await expect(page.getByLabel('Entrada do terminal')).toBeFocused()
    if(close)await page.getByRole('button',{name:/^Fechar aba Terminal/}).click()
  }
  const list=async()=>(await desktop.request(command('terminal.list',t))).terminals as {pid:number}[]
  const handles=await list();expect(handles).toHaveLength(2)
  await panel(page);await button(page,'Arquivar sem memória').click()
  return {handles,list}
}
test('WT26 ARCH-01.18 aviso lista terminal visível e em segundo plano',async({page,desktop})=>{
  const {handles}=await withTerminals(page,desktop)
  for(const t of handles)await expect(page.getByRole('dialog')).toContainText('Terminal · '+t.pid)
})
test('WT26 ARCH-01.20 cancelar preserva o mesmo processo de terminal',async({page,desktop})=>{
  const {handles,list}=await withTerminals(page,desktop);await button(page,'Cancelar arquivamento').click()
  expect(await list()).toEqual(handles)
  for(const t of handles)process.kill(t.pid,0)
})
test('WT26 ARCH-01.21 arquivamento move item para Arquivadas',async({page,desktop})=>{
  await archive(page,desktop);await button(page,'Fechar').click()
  await expect(page.getByRole('region',{name:'Atividades',exact:true}).getByRole('button',{name:'Teste'})).toHaveCount(0)
  await button(page,'Arquivadas').click();await expect(page.getByRole('region',{name:'Atividades arquivadas'}).getByRole('button',{name:'Teste',exact:true})).toBeVisible()
})
test('WT26 ARCH-01.22 restaurar devolve atividade à navegação ativa',async({page,desktop})=>{
  await archive(page,desktop);await button(page,'Desarquivar').click();await button(page,'Fechar').click()
  await expect(page.getByRole('region',{name:'Atividades',exact:true}).getByRole('button',{name:'Teste'})).toBeVisible()
})
test('WT26 ARCH-01.23 Arquivadas mostra o vencimento individual',async({page,desktop})=>{
  await archive(page,desktop);await button(page,'Fechar').click();await button(page,'Arquivadas').click()
  const iso=new Date(Number(desktop.store.sql.prepare('SELECT expires_at FROM archived_workspaces').get()!.expires_at)).toISOString()
  await expect(page.getByRole('region',{name:'Atividades arquivadas'}).locator('time')).toHaveAttribute('datetime',iso)
})
