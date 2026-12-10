import {trackBranch} from '../fixtures/catalog'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { command,type Target } from '@mirai/contracts'
import { test, expect } from './fixture'

async function openGlobal(page:Page,number:number) {
  await page.getByRole('button',{name:'Nova global',exact:true}).click()
  await page.getByRole('dialog',{name:'Nova global'}).getByRole('button',{name:'Abrir conversa'}).click()
  await expect(page.getByRole('heading',{name:'Global '+number,exact:true})).toBeVisible()
}
async function send(page:Page,text:string) {
  await page.getByLabel('Mensagem',{exact:true}).fill(text)
  await page.getByRole('button',{name:'Enviar',exact:true}).click()
}

test.describe('Global na distribuição',()=>{
  test.use({defaultWorkspaceRoot:true,wslDistribution:'Ubuntu'})

  test('GLOB-01 abre globais independentes na raiz do ambiente',async({page,desktop})=>{
    const environment={environmentId:desktop.environmentId}
    const expectedRoot=join(desktop.dataDir,'test-home','mirai')
    const clone=join(desktop.dataDir,'api')
    execFileSync('git',['init','-q',clone])
    trackBranch(clone,'origin/main')
    const {id:projectId}=await desktop.request(command('project.save',environment,{path:clone,name:'API do catálogo',reference:'origin/main'}))
    const selection=[{projectId,reference:'origin/revisao'}]
    const activity=await desktop.request(command('workspace.create',environment,{title:'Investigar API',selection}))
    const workspaceId=(activity.target as Target).workspaceId
    await page.goto('/');await openGlobal(page,1)
    await page.getByText('Local da sessão',{exact:true}).click()
    await expect(page.locator('main .path')).toContainText(expectedRoot)
    await send(page,'consultar catálogo de atividades')
    const answer=page.getByRole('log').locator('article').filter({has:page.getByText('Codex',{exact:true})}).last().locator('div')
    await expect(answer).toContainText('Investigar API')
    const catalog=JSON.parse(await answer.innerText())
    expect(catalog.workspaces).toEqual([{id:workspaceId,title:'Investigar API',path:activity.path,selection}])
    expect(catalog.projects).toMatchObject([{id:projectId,name:'api',path:clone}])
    await send(page,'nota da primeira')
    await openGlobal(page,2)
    await expect(page.getByRole('log')).toHaveText('Nenhuma mensagem nesta conversa.')
    await page.getByText('Local da sessão',{exact:true}).click()
    await expect(page.locator('main .path')).toContainText(expectedRoot)
    const rows=desktop.store.events(0).filter(e=>e.kind==='session.opened' && e.payload.role==='global')
    expect(new Set(rows.map(e=>e.target.conversationId)).size).toBe(2)
    expect(rows.map(e=>e.payload.cwd)).toEqual([expectedRoot,expectedRoot])
    await send(page,'identificar ambiente de execução')
    await expect(answer).toContainText('"cwd"')
    expect(JSON.parse(await answer.innerText()).cwd).toBe(expectedRoot)
  })
})

test('GLOB-03 abre principal com tarefa contexto e bases',async({page,desktop})=>{
  const path=join(desktop.dataDir,'api');execFileSync('git',['init','-q',path])
  trackBranch(path,'origin/main')
  const {id}=await desktop.request(command('project.save',{environmentId:desktop.environmentId},{path,name:'API',reference:'origin/main'}))
  await page.goto('/');await openGlobal(page,1)
  await send(page,'criar atividade '+JSON.stringify({title:'Revisão',objective:'Examinar API',context:'pedido relevante',selection:[{projectId:id,reference:'origin/main'}]}))
  await expect(page.getByRole('heading',{name:'Principal',exact:true})).toBeVisible()
  await expect(page.getByRole('log')).toContainText('Examinar API\npedido relevante\napi · origin/main')
  await page.getByRole('button',{name:'Global 1',exact:true}).click()
  await expect(page.getByRole('log')).toContainText('criar atividade')
})

test('GLOB-04 abre principal sem iniciar tarefa implícita',async({page,desktop})=>{
  await page.goto('/');await openGlobal(page,1)
  await send(page,'criar atividade '+JSON.stringify({title:'Aguardar',selection:[]}))
  await expect(page.getByRole('heading',{name:'Aguardar',exact:true})).toBeVisible()
  await page.getByText('Local da sessão',{exact:true}).click()
  await expect(page.locator('main .path')).toContainText(join(desktop.dataDir,'workspaces','aguardar'))
  await expect(page.getByRole('log')).toHaveText('Nenhuma mensagem nesta conversa.')
  expect(desktop.store.events(0).filter(e=>e.target.workspaceId && e.kind==='turn.started')).toEqual([])
})

test('GLOB-06 recupera identidades e históricos das globais',async({page,desktop})=>{
  await page.goto('/')
  for(const n of [1,2]){await openGlobal(page,n);await send(page,'histórico '+n);await expect(page.getByRole('log')).toContainText('Codex')}
  const ids=desktop.store.events(0).filter(e=>e.kind==='session.opened').map(e=>e.target)
  const threads=ids.map(target=>desktop.store.sql.prepare('SELECT cwd,thread_id FROM chat_sessions WHERE id=?').get(target.sessionId!)!)
  await desktop.restart()
  await page.reload()
  for(const n of [1,2]) {
    await page.getByRole('button',{name:'Global '+n,exact:true}).click()
    await expect(page.getByRole('log')).toContainText('histórico '+n)
    await expect(page.getByRole('log')).not.toContainText('histórico '+(3-n))
    const target=ids[n-1], thread=threads[n-1]
    await expect.poll(()=>desktop.store.events(0).findLast(e=>e.kind==='navigation.selected')?.target).toEqual(target)
    await send(page,'depois do reinício '+n)
    const responses=page.getByRole('log').locator('article').filter({has:page.getByText('Codex',{exact:true})})
    await expect(responses).toHaveCount(2)
    await expect(responses.last()).toContainText('depois do reinício '+n)
    const history=JSON.parse(readFileSync(join(String(thread.cwd),String(thread.thread_id)+'.json'),'utf8'))
    expect(history.turns.map((turn:{items:{content:{text:string}[]}[]})=>turn.items[0].content[0].text))
      .toEqual(['histórico '+n,'depois do reinício '+n])
    expect(desktop.store.sql.prepare('SELECT conversation,thread_id FROM chat_sessions WHERE id=?').get(target.sessionId!))
      .toEqual({conversation:target.conversationId,thread_id:thread.thread_id})
  }
})
