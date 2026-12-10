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
  expect(principal.turns[1].items[0].content[0].text).toMatch(/resultado .*\nâmbar-873$/)
  await page.getByRole('button',{name:'Pesquisa',exact:true}).click()
  await expect(page.getByRole('main')).toContainText('Concluí com âmbar-873')
})
test('CHAT-06 abre a conversa da entrega incerta', async ({ page,desktop }) => {
  await delegate(page,desktop.dataDir)
  writeFileSync(join(desktop.dataDir,'lose-confirmation'),'')
  await page.getByLabel('Qual o dado?').fill('dado incerto')
  await page.getByRole('button',{name:'Responder'}).click()
  await page.getByRole('button',{name:'Conferir na principal'}).click()
  await expect(page.getByRole('navigation',{name:'Caminho de navegação'}).getByRole('heading',{name:'Principal'})).toBeVisible()
  await expect(page.getByRole('main')).toContainText('Entrega incerta')
  await expect(page.getByRole('main')).not.toContainText('Recebi dado incerto')
  await page.getByRole('button',{name:'Autorizar reenvio'}).click()
  await expect(page.getByRole('main')).toContainText('Recebi dado incerto')
  await expect(page.getByRole('button',{name:'Autorizar reenvio'})).toHaveCount(0)
  for (const decision of ['received','resend']) {
    const marker = 'Antes do reset ' + decision
    await send(page,marker)
    await expect(page.getByRole('log')).toContainText(marker)
    const count = await page.getByRole('button',{name:'Pesquisa',exact:true}).count()
    await send(page,'delegar')
    const additional = page.getByRole('button',{name:'Pesquisa',exact:true})
    await expect(additional).toHaveCount(count+1)
    await additional.last().click()
    writeFileSync(join(desktop.dataDir,'lose-confirmation'),'')
    const token = 'incerto-' + decision
    await page.getByLabel('Qual o dado?').fill(token)
    await page.getByRole('button',{name:'Responder'}).click()
    const inspect = page.getByRole('button',{name:'Conferir na principal'})
    await expect(inspect).toBeVisible()
    const uncertain = desktop.store.events(0).findLast(e=>e.kind==='delivery.uncertain')!
    const id = uncertain.payload.delegationId
    const attempts = () => desktop.store.events(0).filter(e=>e.kind==='delivery.sending' && e.payload.delegationId===id)
    await page.getByRole('button',{name:'Principal',exact:true}).click()
    await send(page,'/new')
    await expect(page.getByRole('log')).not.toContainText(marker)
    await send(page,'Nova conversa ' + decision)
    await expect(page.getByRole('log')).toContainText('Nova conversa ' + decision)
    await additional.last().click()
    await inspect.click()
    const history = page.getByRole('log',{name:'Histórico do destino original'})
    await expect(history).toContainText(marker)
    await expect(history).not.toContainText('Nova conversa ' + decision)
    await expect(page.getByRole('region',{name:'Conferência da entrega'})).toContainText(uncertain.target.conversationId!)
    expect(attempts().map(e=>e.target)).toEqual([uncertain.target])
    if (decision==='resend') {
      const prior = desktop.store.events(0).findLast(e=>e.kind==='session.reset')!.target
      const {target} = await desktop.request(command('chat.send',prior,{text:'/new'}))
      await expect(page.getByRole('button',{name:'Reenviar à principal atual'})).toHaveCount(0)
      await expect(desktop.request(command('delivery.decide',uncertain.target,{delegationId:id,decision,destination:prior}))).rejects.toThrow(/mudou/)
      await page.getByRole('button',{name:'Conferir novo destino'}).click()
      expect(attempts()).toHaveLength(1)
      await page.getByRole('button',{name:'Reenviar à principal atual'}).click()
      await expect(page.getByRole('main')).toContainText('Recebi ' + token)
      expect(attempts().map(e=>e.target)).toEqual([uncertain.target,target as Target])
    } else {
      await page.getByRole('button',{name:'Já recebi o resultado'}).click()
      await expect(inspect).toHaveCount(0)
      expect(attempts()).toHaveLength(1)
      expect(desktop.store.events(0).filter(e=>e.kind==='delivery.delivered' && e.payload.delegationId===id))
        .toMatchObject([{target:uncertain.target,payload:{evidence:'human'}}])
    }
    await expect(inspect).toHaveCount(0)
  }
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
