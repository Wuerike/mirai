import { trackBranch } from '../fixtures/catalog'
import { command, type Target } from '@mirai/contracts'
import { register } from './catalog-helpers'
import { expect, test } from './fixture'

test('PROJ-01 reabre cadastro com caminho e referência', async ({page,desktop}) => {
  await page.goto('/')
  const path = await register(page,desktop,'API','origin/develop')
  await page.reload()
  await page.getByRole('button',{name:'Projetos'}).click()
  const region = page.getByRole('region',{name:'Clones cadastrados'})
  for (const field of ['API',path]) await expect(region.getByText(field,{exact:true})).toBeVisible()
  await expect(region.getByLabel('Branch padrão de API')).toHaveValue('origin/develop')
})
test('PROJ-02 preenche a referência padrão do projeto', async ({page,desktop}) => {
  await page.goto('/')
  await register(page,desktop,'API','origin/develop')
  await page.getByRole('button',{name:'Nova atividade'}).click()
  await page.getByRole('checkbox',{name:'API',exact:true}).check()
  await expect(page.getByLabel('Referência de API')).toHaveValue('origin/develop')
})
test('PROJ-05 troca a branch padrão e remove clones cadastrados', async ({page,desktop}) => {
  await page.goto('/')
  const path = await register(page,desktop,'API','origin/develop')
  trackBranch(path,'origin/release')
  await register(page,desktop,'Site','origin/main')
  await page.reload()
  await page.getByRole('button',{name:'Projetos'}).click()
  const region = page.getByRole('region',{name:'Clones cadastrados'})
  const branch = region.getByLabel('Branch padrão de API')
  await expect(branch.locator('option')).toHaveText(['origin/develop','origin/release'])
  await branch.selectOption('origin/release')
  await expect.poll(async()=>((await desktop.request(command('catalog.list',{environmentId:desktop.environmentId}))).projects as {name:string;reference:string}[])
    .find(p=>p.name==='API')?.reference).toBe('origin/release')
  const site = (await desktop.request(command('catalog.list',{environmentId:desktop.environmentId}))).projects as {id:string;name:string}[]
  await desktop.request(command('workspace.create',{environmentId:desktop.environmentId},{title:'Usa Site',selection:[{projectId:site.find(p=>p.name==='Site')!.id,reference:'origin/main'}]})) as {target:Target}
  const row = (name:string) => region.locator('article',{hasText:name})
  await row('Site').getByRole('button',{name:'Remover'}).click()
  await expect(row('Site').getByRole('alert')).toHaveText('Projeto em uso por 1 atividade')
  await row('API').getByRole('button',{name:'Remover'}).click()
  await expect(region.getByText(path,{exact:true})).toHaveCount(0)
  await expect(row('Site')).toHaveCount(1)
})
