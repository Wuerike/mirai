import {join} from 'node:path'
import {command} from '@mirai/contracts'
import {git} from '../fixtures/lifecycle'
import {expect,test} from './fixture'

test('WT19 REPO-01.03 o seletor de pastas é a primeira ação do formulário',async({page,desktop})=>{
  await page.goto('/');await page.getByRole('button',{name:'Projetos'}).click()
  await expect(page.getByLabel('Nome do projeto')).toHaveCount(0)
  await expect(page.getByLabel('Caminho do clone')).toHaveCount(0)
  await expect(page.getByRole('button',{name:'Salvar projeto'})).toHaveCount(0)
  await expect(page.getByRole('main').locator('form').getByRole('button').first()).toHaveText('Escolher pastas')
  desktop.pick([]);await page.getByRole('button',{name:'Escolher pastas'}).click()
  await expect(page.getByRole('button',{name:'Salvar projeto'})).toHaveCount(0)
})
test('WT19 REPO-01.04 lista oferece branches locais e remotas e pré-seleciona a atual',async({page,desktop})=>{
  const dir=desktop.dataDir,path=join(dir,'refs'),empty=join(dir,'vazio'),absent=join(dir,'ausente')
  git(dir,'init','-q','-b','main',path);git(path,'commit','-qm','base','--allow-empty')
  git(path,'update-ref','refs/remotes/origin/release/1.x','HEAD');git(dir,'init','-q',empty)
  await page.goto('/');await page.getByRole('button',{name:'Projetos'}).click()
  desktop.pick([path,empty,absent]);await page.getByRole('button',{name:'Escolher pastas'}).click()
  const select=page.getByRole('combobox',{name:'Referência de refs'})
  await expect(select.locator('option')).toHaveText(['Selecionar branch','main','origin/release/1.x'])
  await expect(select).toHaveValue('main')
  await expect(page.getByRole('combobox',{name:'Referência de vazio'}).locator('option')).toHaveText('Nenhuma branch disponível')
  await expect(page.getByRole('alert')).toHaveCount(1)
  await expect(page.getByRole('button',{name:'Salvar projetos'})).toBeDisabled()
  await page.getByRole('button',{name:'Remover'}).last().click()
  await page.getByRole('button',{name:'Remover'}).last().click()
  await expect(page.getByRole('button',{name:'Salvar projeto',exact:true})).toBeEnabled()
})
test('WT19 REPO-01.06 cadastra vários clones escolhidos juntos e aplica uma branch a todos',async({page,desktop})=>{
  const dir=desktop.dataDir,paths=['API','Infra','Site'].map(name=>join(dir,name))
  for(const path of paths){git(dir,'init','-q','-b','main',path);git(path,'commit','-qm','base','--allow-empty')}
  git(paths[0],'update-ref','refs/remotes/origin/release','HEAD');git(paths[2],'update-ref','refs/remotes/origin/release','HEAD')
  await page.goto('/');await page.getByRole('button',{name:'Projetos'}).click()
  desktop.pick(paths);await page.getByRole('button',{name:'Escolher pastas'}).click()
  await page.getByLabel('Aplicar branch a todos').selectOption('origin/release')
  await expect(page.getByLabel('Referência de API')).toHaveValue('origin/release')
  await expect(page.getByLabel('Referência de Site')).toHaveValue('origin/release')
  await expect(page.getByLabel('Referência de Infra')).toHaveValue('main')
  await page.getByRole('button',{name:'Salvar projetos'}).click()
  const region=page.getByRole('region',{name:'Clones cadastrados'})
  for(const path of paths)await expect(region.getByText(path,{exact:true})).toBeVisible()
  const {projects}=await desktop.request(command('catalog.list',{environmentId:desktop.environmentId}))
  expect(projects).toMatchObject([
    {name:'API',reference:'origin/release'},{name:'Infra',reference:'main'},{name:'Site',reference:'origin/release'}])
  await expect(page.getByRole('button',{name:'Salvar projetos'})).toHaveCount(0)
})
