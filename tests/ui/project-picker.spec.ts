import {mkdirSync,symlinkSync} from 'node:fs'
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
test('WT19 REPO-01.04 lista oferece branches locais e remotas e pré-seleciona a padrão',async({page,desktop})=>{
  const dir=desktop.dataDir,path=join(dir,'refs'),empty=join(dir,'vazio'),plain=join(dir,'sem-git')
  git(dir,'init','-q','-b','main',path);git(path,'commit','-qm','base','--allow-empty')
  git(path,'update-ref','refs/remotes/origin/release/1.x','HEAD');git(path,'symbolic-ref','refs/remotes/origin/HEAD','refs/remotes/origin/release/1.x');git(dir,'init','-q',empty);mkdirSync(plain)
  await page.goto('/');await page.getByRole('button',{name:'Projetos'}).click()
  desktop.pick([path,empty,plain]);await page.getByRole('button',{name:'Escolher pastas'}).click()
  const select=page.getByRole('combobox',{name:'Referência de refs'})
  await expect(select.locator('option')).toHaveText(['Selecionar branch','main','origin/release/1.x'])
  await expect(select).toHaveValue('origin/release/1.x')
  await expect(page.getByRole('combobox',{name:'Referência de vazio'}).locator('option')).toHaveText('Nenhuma branch disponível')
  await expect(page.getByRole('alert')).toHaveText('Não é um repositório Git')
  await expect(page.getByRole('button',{name:'Salvar projetos'})).toBeDisabled()
  await page.getByRole('button',{name:'Remover'}).last().click()
  await page.getByRole('button',{name:'Remover'}).last().click()
  await expect(page.getByRole('button',{name:'Salvar projeto',exact:true})).toBeEnabled()
})
test('WT19 REPO-01.06 cadastra vários clones escolhidos juntos',async({page,desktop})=>{
  const dir=desktop.dataDir,paths=['API','Infra','Site'].map(name=>join(dir,name))
  for(const path of paths){git(dir,'init','-q','-b','main',path);git(path,'commit','-qm','base','--allow-empty')}
  git(paths[0],'update-ref','refs/remotes/origin/release','HEAD');git(paths[2],'update-ref','refs/remotes/origin/release','HEAD')
  git(paths[1],'update-ref','refs/remotes/origin/feature/um-nome-de-branch-bem-comprido-para-alargar-o-seletor','HEAD')
  await page.goto('/');await page.getByRole('button',{name:'Projetos'}).click()
  desktop.pick(paths);await page.getByRole('button',{name:'Escolher pastas'}).click()
  await expect(page.getByRole('combobox',{name:/^Referência de /})).toHaveCount(3)
  const widths=await page.getByRole('combobox',{name:/^Referência de /}).evaluateAll(list=>list.map(el=>el.getBoundingClientRect().width))
  expect(new Set(widths).size).toBe(1)
  await expect(page.getByText(/^Referência de /)).toHaveCount(0)
  const long=page.getByLabel('Referência de Infra').locator('option',{hasText:'origin/feature/'})
  await expect(long).toHaveText(/…$/)
  await expect(long).toHaveAttribute('value','origin/feature/um-nome-de-branch-bem-comprido-para-alargar-o-seletor')
  for(const name of ['API','Site'])await page.getByLabel('Referência de '+name).selectOption('origin/release')
  await expect(page.getByLabel('Referência de API')).toHaveValue('origin/release')
  await expect(page.getByLabel('Referência de Site')).toHaveValue('origin/release')
  await expect(page.getByLabel('Referência de Infra')).toHaveValue('main')
  const gap=(select:import('@playwright/test').Locator)=>select.evaluate(el=>{
    const button=el.parentElement!.querySelector('button')!
    return button.getBoundingClientRect().left-el.getBoundingClientRect().right
  })
  const pending=await gap(page.getByLabel('Referência de API'))
  await page.getByRole('button',{name:'Salvar projetos'}).click()
  const region=page.getByRole('region',{name:'Clones cadastrados'})
  for(const path of paths)await expect(region.getByText(path,{exact:true})).toBeVisible()
  expect(await gap(region.getByLabel('Branch padrão de API'))).toBe(pending)
  const {projects}=await desktop.request(command('catalog.list',{environmentId:desktop.environmentId}))
  expect(projects).toMatchObject([
    {name:'API',reference:'origin/release'},{name:'Infra',reference:'main'},{name:'Site',reference:'origin/release'}])
  await expect(page.getByRole('button',{name:'Salvar projetos'})).toHaveCount(0)
})
test('WT19 REPO-01.09 ignora pastas já escolhidas ou já cadastradas, inclusive por link',async({page,desktop})=>{
  const dir=desktop.dataDir,[api,site]=['API','Site'].map(name=>join(dir,name)),alias=join(dir,'atalho-api')
  for(const path of [api,site]){git(dir,'init','-q','-b','main',path);git(path,'commit','-qm','base','--allow-empty')}
  symlinkSync(api,alias)
  await page.goto('/');await page.getByRole('button',{name:'Projetos'}).click()
  desktop.pick([api]);await page.getByRole('button',{name:'Escolher pastas'}).click()
  await page.getByRole('button',{name:'Salvar projeto'}).click()
  await expect(page.getByRole('region',{name:'Clones cadastrados'}).getByText(api,{exact:true})).toBeVisible()
  desktop.pick([api,alias,site,site]);await page.getByRole('button',{name:'Escolher pastas'}).click()
  await expect(page.getByLabel('Referência de Site')).toHaveCount(1)
  desktop.pick([site]);await page.getByRole('button',{name:'Escolher pastas'}).click()
  await expect(page.getByRole('combobox',{name:/^Referência de /})).toHaveCount(1)
  await expect(page.getByRole('alert')).toHaveCount(0)
})
