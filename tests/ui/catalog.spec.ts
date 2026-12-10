import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test } from './fixture'

export async function register(page: Page, base: string, name: string, reference: string) {
  const path = join(base,name)
  execFileSync('git',['init','-q',path])
  await page.getByRole('button',{name:'Projetos e grupos'}).click()
  await page.getByLabel('Nome do projeto').fill(name)
  await page.getByLabel('Caminho do clone').fill(path)
  await page.getByLabel('Referência padrão').fill(reference)
  await page.getByRole('button',{name:'Salvar projeto'}).click()
  await expect(page.getByText(path,{exact:true})).toBeVisible()
  return path
}
test('PROJ-01 reabre cadastro com ambiente caminho e referência', async ({page,desktop}) => {
  await page.goto('/')
  const path = await register(page,desktop.dataDir,'API','origin/develop')
  await page.reload()
  await page.getByRole('button',{name:'Projetos e grupos'}).click()
  const region = page.getByRole('region',{name:'Clones cadastrados'})
  for (const field of ['API','Ambiente de teste',path,'origin/develop']) await expect(region.getByText(field,{exact:true})).toBeVisible()
})
test('PROJ-02 preenche a referência padrão do projeto', async ({page,desktop}) => {
  await page.goto('/')
  await register(page,desktop.dataDir,'API','origin/develop')
  await page.getByRole('button',{name:'Nova atividade'}).click()
  await page.getByRole('checkbox',{name:'API',exact:true}).check()
  await expect(page.getByLabel('Referência de API')).toHaveValue('origin/develop')
})
test('PROJ-03 seleciona os projetos do grupo', async ({page,desktop}) => {
  await page.goto('/')
  for (const name of ['API','Site','Infra']) await register(page,desktop.dataDir,name,'origin/'+name)
  for (const name of ['API','Site']) await page.getByRole('checkbox',{name,exact:true}).check()
  await page.getByLabel('Nome do grupo').fill('Fluxo')
  await page.getByRole('button',{name:'Salvar grupo'}).click()
  await expect(page.getByLabel('Usar grupo').locator('option',{hasText:'Fluxo'})).toHaveCount(1)
  await page.getByRole('button',{name:'Nova atividade'}).click()
  await page.getByLabel('Usar grupo').selectOption({label:'Fluxo'})
  for (const name of ['API','Site']) await expect(page.getByLabel('Referência de '+name)).toHaveValue('origin/'+name)
  await expect(page.getByRole('checkbox',{name:'Infra'})).not.toBeChecked()
})
