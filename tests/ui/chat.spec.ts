import { writeFileSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { command, type Target } from '@mirai/contracts'
import type { Page } from '@playwright/test'
import { expect, test } from './fixture'

async function open(page: Page, dir: string) {
  await page.goto('/')
  await page.getByLabel('Pasta do workspace').fill(dir)
  await page.getByRole('button', {name:'Abrir conversa principal'}).click()
  await expect(page.getByRole('navigation',{name:'Caminho de navegação'}).getByRole('heading', {name:'Principal'})).toBeVisible()
}
async function send(page: Page, text: string) {
  await page.getByLabel('Mensagem', {exact:true}).fill(text)
  await page.getByRole('button', {name:'Enviar',exact:true}).click()
}
async function delegate(page: Page, dir: string) {
  await open(page,dir)
  await send(page,'delegar')
  await page.getByRole('button',{name:'Pesquisa',exact:true}).click()
  await expect(page.getByRole('main')).toContainText('Qual o dado?')
}
test('CHAT-01 abre dois chats após a delegação', async ({ page,desktop }) => {
  await delegate(page,desktop.dataDir)
  await expect(page.getByRole('heading',{name:'Pesquisa',exact:true})).toBeVisible()
  await expect(page.getByRole('main')).toContainText('pergunta do contrato')
  await page.getByRole('button',{name:'Principal',exact:true}).click()
  await expect(page.getByRole('main')).toContainText('Delegação enviada')
  await expect(page.getByRole('main')).not.toContainText('pergunta do contrato')
})
test('CHAT-02 responde à adicional no próprio chat', async ({ page,desktop }) => {
  await delegate(page,desktop.dataDir)
  await page.getByLabel('Qual o dado?').fill('âmbar-873')
  await page.getByRole('button',{name:'Responder'}).click()
  await page.getByRole('button',{name:'Principal',exact:true}).click()
  await expect(page.getByRole('main')).toContainText('Recebi âmbar-873')
  await page.reload()
  await expect(page.getByRole('main')).toContainText('Recebi âmbar-873')
  const threads = readdirSync(desktop.dataDir).filter(f => f.endsWith('.json') && f !== 'endpoint.json')
    .map(f => JSON.parse(readFileSync(join(desktop.dataDir,f),'utf8')))
  const principal = threads.find(t => t.tools.some((tool: {name:string}) => tool.name === 'mirai_delegate'))
  expect(principal.turns).toHaveLength(2)
  expect(principal.turns[1].items[0].text).toMatch(/resultado .*\nâmbar-873$/)
  await page.getByRole('button',{name:'Pesquisa',exact:true}).click()
  await expect(page.getByRole('main')).toContainText('Concluí com âmbar-873')
})
test('CHAT-07 preserva o destino ao trocar de chat', async ({ page,desktop }) => {
  await delegate(page,desktop.dataDir)
  await page.getByRole('button',{name:'Principal',exact:true}).click()
  await send(page,'aguardar liberação')
  await page.getByRole('button',{name:'Pesquisa',exact:true}).click()
  writeFileSync(join(desktop.dataDir,'release-turn'),'')
  await expect.poll(() => desktop.store.events(0).filter(e => e.payload.text === 'Resposta tardia da principal').length).toBe(1)
  await expect(page.getByRole('main')).not.toContainText('Resposta tardia da principal')
  await page.getByRole('button',{name:'Principal',exact:true}).click()
  await expect(page.getByRole('main')).toContainText('Resposta tardia da principal')
})
