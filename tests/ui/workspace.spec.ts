import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect,test } from './fixture'
import { register } from './catalog-helpers'

async function draft(page: Page,title:string) {
  await page.getByRole('button',{name:'Nova atividade'}).click()
  await page.getByLabel('Título da atividade').fill(title)
}
async function create(page:Page,title:string) {
  await page.getByRole('button',{name:'Criar atividade'}).click()
  await expect(page.getByRole('navigation',{name:'Caminho de navegação'}).getByRole('heading',{name:title,exact:true})).toBeVisible()
}
test('WS-01 mostra o caminho antes de confirmar', async ({page,desktop})=>{
  await page.goto('/')
  await draft(page,' Plano de Ação ')
  await expect(page.getByLabel('Caminho de criação')).toHaveText(join(desktop.dataDir,'workspaces','plano-de-acao'))
  expect(existsSync(join(desktop.dataDir,'workspaces','plano-de-acao'))).toBe(false)
})
test('WS-04 abre principal na raiz sem repos', async ({page,desktop})=>{
  await page.goto('/');await draft(page,'Investigação');await create(page,'Investigação')
  await expect(page.getByRole('navigation',{name:'Caminho de navegação'}).getByRole('heading',{name:'Principal',exact:true})).toBeVisible()
  await page.getByLabel('Mensagem',{exact:true}).fill('Local de trabalho')
  await page.getByRole('button',{name:'Enviar',exact:true}).click()
  await expect(page.getByRole('log').getByText('Local de trabalho',{exact:true})).toHaveCount(2)
  const cwd = join(desktop.dataDir,'workspaces','investigacao')
  const thread = readdirSync(cwd).find(file=>file.endsWith('.json'))!
  expect(JSON.parse(readFileSync(join(cwd,thread),'utf8')).cwd).toBe(cwd)
  expect(existsSync(join(cwd,'worktrees'))).toBe(false)
})
test('WS-05 renomeia sem mudar a pasta', async ({page,desktop})=>{
  await page.goto('/');await draft(page,'Um');await create(page,'Um')
  await page.getByRole('button',{name:'Renomear atividade'}).click()
  const name = 'Plano  ÁGIL'
  await page.getByLabel('Novo título').fill(name)
  await page.getByRole('button',{name:'Salvar título'}).click()
  await expect(page.getByRole('navigation',{name:'Caminho de navegação'}).locator('h2').first()).toHaveJSProperty('textContent',name)
  await page.reload()
  await expect(page.getByRole('navigation',{name:'Caminho de navegação'}).locator('h2').first()).toHaveJSProperty('textContent',name)
  expect(readdirSync(join(desktop.dataDir,'workspaces'))).toEqual(['um'])
  await page.getByText('Local da sessão',{exact:true}).click()
  await expect(page.getByRole('main')).toContainText(join(desktop.dataDir,'workspaces','um'))
})
test('WS-06 usa só a seleção e as referências confirmadas', async ({page,desktop})=>{
  await page.goto('/')
  for (const name of ['API','Site']) await register(page,desktop.dataDir,name,'origin/main')
  await draft(page,'Base')
  for (const name of ['API','Site']) await page.getByRole('checkbox',{name,exact:true}).check()
  await create(page,'Base')
  await page.getByRole('button',{name:'Base',exact:true}).click({button:'right'})
  await page.getByRole('menuitem',{name:'Nova atividade com estes repositórios…'}).click()
  await page.getByLabel('Título da atividade').fill('Hotfix')
  await page.getByRole('checkbox',{name:'Site'}).uncheck()
  await page.getByLabel('Referência de API').fill('origin/hotfix')
  await create(page,'Hotfix')
  const projects = page.getByRole('list',{name:'Projetos da atividade'})
  await expect(projects.getByRole('listitem')).toHaveCount(1)
  await expect(projects).toContainText('API · origin/hotfix')
  await page.getByRole('button',{name:'Base',exact:true}).click()
  await expect(projects.getByRole('listitem')).toHaveCount(2)
  await expect(projects).toContainText('API · origin/main')
})

test('retoma a adicional selecionada e abre uma principal limpa depois do reset',async ({page,desktop})=>{
  await page.goto('/');await draft(page,'Sessões');await create(page,'Sessões')
  const message = page.getByLabel('Mensagem',{exact:true})
  const send = async (text:string)=>{await message.fill(text);await page.getByRole('button',{name:'Enviar',exact:true}).click()}
  await send('delegar')
  await page.getByRole('button',{name:'Pesquisa',exact:true}).click()
  await expect(page.getByRole('main')).toContainText('Qual o dado?')
  await page.reload()
  await expect(page.getByRole('navigation',{name:'Caminho de navegação'}).getByRole('heading',{name:'Pesquisa'})).toBeVisible()
  await page.getByRole('button',{name:'Principal',exact:true}).click()
  await expect(page.getByRole('log')).toContainText('Delegação enviada')
  await send('/new')
  await expect(page.getByRole('log')).toContainText('Nenhuma mensagem')
  await expect(page.getByRole('log')).not.toContainText('Delegação enviada')
  await page.getByRole('button',{name:'Permitir leitura das conversas anteriores'}).click()
  await send('consultar histórico pelo agente')
  await expect(page.getByRole('log')).toContainText('Delegação enviada')
  await page.reload()
  await expect(page.getByRole('navigation',{name:'Caminho de navegação'}).getByRole('heading',{name:'Principal'})).toBeVisible()
  await expect(page.getByRole('log')).toContainText('Delegação enviada')
  expect(desktop.store.events(0).filter(e=>e.kind==='session.reset')).toHaveLength(1)
})
