import { register } from './catalog-helpers'
import { expect, test } from './fixture'

test('PROJ-01 reabre cadastro com caminho e referência', async ({page,desktop}) => {
  await page.goto('/')
  const path = await register(page,desktop.dataDir,'API','origin/develop')
  await page.reload()
  await page.getByRole('button',{name:'Projetos'}).click()
  const region = page.getByRole('region',{name:'Clones cadastrados'})
  for (const field of ['API',path,'origin/develop']) await expect(region.getByText(field,{exact:true})).toBeVisible()
})
test('PROJ-02 preenche a referência padrão do projeto', async ({page,desktop}) => {
  await page.goto('/')
  await register(page,desktop.dataDir,'API','origin/develop')
  await page.getByRole('button',{name:'Nova atividade'}).click()
  await page.getByRole('checkbox',{name:'API',exact:true}).check()
  await expect(page.getByLabel('Referência de API')).toHaveValue('origin/develop')
})
