import {trackBranch} from '../fixtures/catalog'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { command, type Target } from '@mirai/contracts'
import { test, expect, type DesktopFixture } from './fixture'

function git(dir:string,...args:string[]) {
  return execFileSync('git',['-C',dir,'-c','user.name=Mirai','-c','user.email=mirai@example.test',...args],{encoding:'utf8'}).trim()
}
async function repo(desktop:DesktopFixture,name:string,mode:'online'|'offline'|'empty') {
  const path = join(desktop.dataDir,name), reference = 'origin/main'
  git(desktop.dataDir,'init','-q','-b','main',path)
  if (mode!=='empty') git(path,'commit','-q','--allow-empty','-m','base')
  if (mode==='online') {
    git(desktop.dataDir,'clone','-q','--bare',path,path+'.git')
    git(path,'remote','add','origin',path+'.git')
  }
  const dropTracking=trackBranch(path,reference)
  const {id} = await desktop.request(command('project.save',{environmentId:desktop.environmentId},{name,reference,path}))
  dropTracking()
  return {projectId:String(id),reference,path}
}
async function openActivity(page:Page,desktop:DesktopFixture,selection:unknown[]) {
  const created = await desktop.request(command('workspace.create',{environmentId:desktop.environmentId},{title:'Correção',selection}))
  await page.goto('/')
  await expect(page.getByRole('heading',{name:'Correção',exact:true})).toBeVisible()
  return {path:String(created.path),target:created.target as Target}
}
function row(page:Page,name:string) { return page.getByRole('list',{name:'Projetos da atividade'}).getByRole('listitem',{name,exact:true}) }

test('WS-08 acrescenta repo mantendo notas e conversas',async({page,desktop})=>{
  const old = await repo(desktop,'Antigo','online'), added = await repo(desktop,'Novo','online')
  const mainCommit = git(added.path,'rev-parse','main')
  git(added.path,'switch','-q','-c','outra')
  writeFileSync(join(added.path,'somente-outra.txt'),'base confirmada')
  git(added.path,'add','somente-outra.txt')
  git(added.path,'commit','-q','-m','conteúdo da outra referência')
  const selectedCommit = git(added.path,'rev-parse','HEAD')
  expect(selectedCommit).not.toBe(mainCommit)
  git(added.path,'push','-q','origin','outra')
  git(added.path,'switch','-q','main')
  const activity = await openActivity(page,desktop,[old])
  writeFileSync(join(activity.path,'notas.md'),'investigação')
  await page.getByLabel('Mensagem',{exact:true}).fill('mensagem anterior')
  await page.getByRole('button',{name:'Enviar',exact:true}).click()
  await expect(page.getByRole('log')).toContainText('mensagem anterior')
  await page.getByRole('button',{name:'Acrescentar projeto'}).click()
  await page.getByRole('checkbox',{name:'Novo',exact:true}).check()
  await page.getByLabel('Referência de Novo').fill('origin/outra')
  await page.getByRole('button',{name:'Confirmar inclusão'}).click()
  await expect(row(page,'Novo')).toContainText('Novo · origin/outra')
  await expect(row(page,'Novo')).toContainText('Pronta')
  const item = row(page,'Novo')
  await item.getByText('Detalhes do checkout').click()
  const checkout = await item.locator('dt', {hasText:'Caminho do checkout'}).locator('+ dd').innerText()
  expect(git(checkout,'rev-parse','HEAD')).toBe(selectedCommit)
  expect(readFileSync(join(checkout,'somente-outra.txt'),'utf8')).toBe('base confirmada')
  await expect(row(page,'Antigo')).toContainText('Pronta')
  await expect(page.getByRole('log')).toContainText('mensagem anterior')
  expect(readFileSync(join(activity.path,'notas.md'),'utf8')).toBe('investigação')
})

test('TREE-05 pede escolha explícita para usar commit local',async({page,desktop})=>{
  const p = await repo(desktop,'Local','offline'), commit = git(p.path,'rev-parse','HEAD')
  const head = await repo(desktop,'HEAD local','offline')
  git(head.path,'branch','-m','release')
  expect(git(head.path,'remote')).toBe('')
  expect(git(head.path,'branch','--show-current')).toBe('release')
  const headCommit = git(head.path,'rev-parse','HEAD')
  const activity = await openActivity(page,desktop,[p,{...head,reference:'HEAD'}])
  for (const [name,hash] of [['Local',commit],['HEAD local',headCommit]]) {
    const item = row(page,name)
    await expect(item).toContainText('Aguarda escolha')
    await expect(item).toContainText(hash)
    await expect(item.getByRole('button',{name:'Tentar novamente'})).toBeVisible()
  }
  expect(existsSync(join(activity.path,'worktrees'))).toBe(false)
  for (const [name,clone,shown] of [['Local',p.path,commit],['HEAD local',head.path,headCommit]]) {
    git(clone,'commit','-q','--allow-empty','-m','novo')
    const item = row(page,name)
    await item.getByRole('button',{name:'Usar commit local'}).click()
    await expect(item).toContainText('Pronta')
    await item.getByText('Detalhes do checkout').click()
    expect(git(await item.locator('dt', {hasText:'Caminho do checkout'}).locator('+ dd').innerText(),'rev-parse','HEAD')).toBe(shown)
  }
})

test('TREE-06 oferece nova tentativa sem referência local',async({page,desktop})=>{
  const p = await repo(desktop,'Sem base','empty')
  await openActivity(page,desktop,[p])
  const item = row(page,'Sem base')
  await expect(item).toContainText('Falhou')
  await expect(item.getByRole('button',{name:'Usar commit local'})).toHaveCount(0)
  const remote = await repo(desktop,'Remoto','online')
  git(p.path,'remote','add','origin',remote.path+'.git')
  await item.getByRole('button',{name:'Tentar novamente'}).click()
  await expect(item).toContainText('Pronta')
  await item.getByText('Detalhes do checkout').click()
  await expect(item).toContainText(git(remote.path,'rev-parse','HEAD'))
})

test('TREE-12 mantém pronto utilizável ao lado da falha',async({page,desktop})=>{
  const ready = await repo(desktop,'Disponível','online'), failed = await repo(desktop,'Falha','empty')
  const waiting = await repo(desktop,'Em espera','offline')
  const preparing = await repo(desktop,'Em preparo','online')
  const hook = join(preparing.path,'.git','hooks','post-checkout')
  writeFileSync(hook,['#!/bin/sh','i=0','while [ ! -f "$0.release" ] && [ "$i" -lt 300 ]; do',
    'sleep 0.1','i=$((i+1))','done'].join('\n'),{mode:0o700})
  await openActivity(page,desktop,[ready,failed,waiting,preparing])
  await expect(row(page,'Em preparo')).toContainText('Preparando')
  await expect(row(page,'Falha')).toContainText('Falhou')
  await expect(row(page,'Em espera')).toContainText('Aguarda escolha')
  const item = row(page,'Disponível')
  await item.getByText('Detalhes do checkout').click()
  const path = await item.locator('dt', {hasText:'Caminho do checkout'}).locator('+ dd').innerText()
  await item.getByRole('button',{name:'Arquivos de Disponível'}).click()
  const files = page.getByRole('region',{name:'Arquivos de Disponível'})
  await files.getByRole('button',{name:'Novo arquivo'}).click()
  await files.getByRole('textbox',{name:'Nome do arquivo'}).fill('correcao')
  await files.getByRole('button',{name:'Criar',exact:true}).click()
  await page.getByText('Local do arquivo',{exact:true}).click()
  await expect(page.getByRole('main').getByText(join(path,'correcao'),{exact:true})).toBeVisible()
  await page.getByLabel('Conteúdo do arquivo').fill('trabalho independente')
  await page.getByRole('button',{name:'Salvar arquivo'}).click()
  await expect.poll(()=>readFileSync(join(path,'correcao'),'utf8')).toBe('trabalho independente')
  await expect(row(page,'Falha')).toContainText('Falhou')
  await expect(row(page,'Em espera')).toContainText('Aguarda escolha')
  expect(git(path,'status','--short')).toContain('?? correcao')
  expect(existsSync(join(ready.path,'correcao'))).toBe(false)
  await expect(row(page,'Em preparo')).toContainText('Preparando')
  writeFileSync(hook+'.release','liberar')
  await expect(row(page,'Em preparo')).toContainText('Pronta')
  await expect(row(page,'Falha').getByRole('button',{name:'Tentar novamente'})).toBeEnabled()
})

test('TREE-13 exibe referência e commit fixado',async({page,desktop})=>{
  const p = await repo(desktop,'Inspecionar','online'), base = git(p.path,'rev-parse','HEAD')
  await openActivity(page,desktop,[p])
  const item = row(page,'Inspecionar')
  await expect(item).toContainText('Pronta')
  git(p.path,'commit','-q','--allow-empty','-m','avanço');git(p.path,'push','-q','origin','main')
  await page.reload()
  await item.getByText('Detalhes do checkout').click()
  await expect(item).toContainText('origin/main')
  await expect(item.locator('dt', {hasText:'Commit fixado'}).locator('+ dd')).toHaveText(base)
})

test('WS-09 abre o arquivo escolhido com caminho visível', async ({page,desktop}) => {
  const app = await repo(desktop, 'Aplicação', 'online')
  const activity = await openActivity(page,desktop,[app])
  const project = row(page,'Aplicação')
  await expect(project).toContainText('Pronta')
  await project.getByText('Detalhes do checkout').click()
  const checkout = await project.locator('dt', {hasText:'Caminho do checkout'}).locator('+ dd').innerText()
  for (const [location, path, content] of [
    ['Arquivos da atividade', activity.path, 'resultado'],
    ['Arquivos de Aplicação', checkout, 'código'],
  ]) {
    await page.getByRole('button', {name:location, exact:true}).click()
    const tree = page.getByRole('region', {name:location, exact:true})
    await tree.getByRole('button', {name:'Novo arquivo'}).click()
    await tree.getByRole('textbox', {name:'Nome do arquivo'}).fill('notas.md')
    await tree.getByRole('button', {name:'Criar',exact:true}).click()
    await page.getByText('Local do arquivo',{exact:true}).click()
    await expect(page.getByRole('main').getByText(join(path,'notas.md'), {exact:true})).toBeVisible()
    await page.getByLabel('Conteúdo do arquivo').fill(content)
    await page.getByRole('button', {name:'Salvar arquivo'}).click()
    await expect.poll(() => readFileSync(join(path,'notas.md'), 'utf8')).toBe(content)
  }
  for (const [location,path,content] of [
    ['Arquivos da atividade', activity.path, 'resultado'],
    ['Arquivos de Aplicação', checkout, 'código'],
  ]) {
    await page.getByRole('region', {name:location, exact:true}).getByRole('button',{name:'notas.md',exact:true}).click()
    await expect(page.getByLabel('Conteúdo do arquivo')).toHaveValue(content)
    await page.getByText('Local do arquivo',{exact:true}).click()
    await expect(page.getByRole('main').getByText(join(path,'notas.md'), {exact:true})).toBeVisible()
  }
})
