import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { command } from '@mirai/contracts'
import { test, expect } from './fixture'

async function openGlobal(page:Page,number:number) {
  await page.getByRole('button',{name:'Nova global',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Global '+number,exact:true})).toBeVisible()
}
async function send(page:Page,text:string) {
  await page.getByLabel('Mensagem',{exact:true}).fill(text)
  await page.getByRole('button',{name:'Enviar',exact:true}).click()
}

test('GLOB-01 abre globais independentes na raiz do ambiente',async({page,desktop})=>{
  await page.goto('/');await openGlobal(page,1)
  await expect(page.locator('main .path')).toContainText(desktop.dataDir)
  await send(page,'nota da primeira')
  await openGlobal(page,2)
  await expect(page.getByRole('log')).toHaveText('Nenhuma mensagem nesta conversa.')
  await expect(page.locator('main .path')).toContainText(desktop.dataDir)
  const rows=desktop.store.events(0).filter(e=>e.payload.role==='global')
  expect(new Set(rows.map(e=>e.target.conversationId)).size).toBe(2)
  expect(rows.map(e=>e.payload.cwd)).toEqual([desktop.dataDir,desktop.dataDir])
})

test('GLOB-03 abre principal com tarefa contexto e bases',async({page,desktop})=>{
  const path=join(desktop.dataDir,'api');execFileSync('git',['init','-q',path])
  const {id}=await desktop.request(command('project.save',{environmentId:desktop.environmentId},{path,name:'API',reference:'origin/main'}))
  await page.goto('/');await openGlobal(page,1)
  await send(page,'criar atividade '+JSON.stringify({title:'Revisão',objective:'Examinar API',context:'pedido relevante',selection:[{projectId:id,reference:'origin/main'}]}))
  await expect(page.getByRole('heading',{name:'Principal',exact:true})).toBeVisible()
  await expect(page.getByRole('log')).toContainText('Examinar API\npedido relevante\nAPI · origin/main')
  await page.getByRole('button',{name:'Global 1',exact:true}).click()
  await expect(page.getByRole('log')).toContainText('criar atividade')
})

test('GLOB-04 abre principal sem iniciar tarefa implícita',async({page,desktop})=>{
  await page.goto('/');await openGlobal(page,1)
  await send(page,'criar atividade '+JSON.stringify({title:'Aguardar',selection:[]}))
  await expect(page.getByRole('heading',{name:'Aguardar',exact:true})).toBeVisible()
  await expect(page.locator('main .path')).toContainText(join(desktop.dataDir,'workspaces','aguardar'))
  await expect(page.getByRole('log')).toHaveText('Nenhuma mensagem nesta conversa.')
  expect(desktop.store.events(0).filter(e=>e.target.workspaceId && e.kind==='turn.started')).toEqual([])
})

test('GLOB-06 recupera identidades e históricos das globais',async({page,desktop})=>{
  await page.goto('/')
  for(const n of [1,2]){await openGlobal(page,n);await send(page,'histórico '+n);await expect(page.getByRole('log')).toContainText('Codex')}
  const ids=desktop.store.events(0).filter(e=>e.kind==='session.opened').map(e=>e.target)
  await page.reload()
  for(const n of [1,2]) {
    await page.getByRole('button',{name:'Global '+n,exact:true}).click()
    await expect(page.getByRole('log')).toContainText('histórico '+n)
    await expect(page.getByRole('log')).not.toContainText('histórico '+(3-n))
    await expect.poll(()=>desktop.store.events(0).findLast(e=>e.kind==='navigation.selected')?.target).toEqual(ids[n-1])
  }
})
