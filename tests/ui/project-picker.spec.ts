import {join} from 'node:path'
import {command} from '@mirai/contracts'
import {git} from '../fixtures/lifecycle'
import {expect,test} from './fixture'

test.describe('Cadastro no ambiente escolhido',()=>{
  test.use({wslDistribution:'Ubuntu',secondEnvironment:true})
  test('WT19 REPO-01.01 picker navega no ambiente escolhido',async({page,desktop})=>{
    await page.goto('/');await page.getByRole('button',{name:'Projetos e grupos'}).click()
    const destinations=[
      {environmentId:desktop.environmentId,name:'API local',branch:'main'},
      {environmentId:'test:other',name:'API do segundo ambiente',branch:'release'},
    ]
    for(const {environmentId,name,branch} of destinations){
      const path=join(desktop.dataDir,name)
      git(desktop.dataDir,'init','-q','-b',branch,path);git(path,'commit','-qm','base','--allow-empty')
      await page.getByRole('combobox',{name:'Ambiente',exact:true}).selectOption(environmentId)
      const start=desktop.browserCommands.length
      await page.getByRole('button',{name:'Escolher pasta'}).click()
      const dialog=page.getByRole('dialog',{name:'Selecionar pasta do clone'})
      await expect(dialog.getByRole('button',{name:'Selecionar esta pasta'})).toBeEnabled()
      await dialog.getByLabel('Ir para pasta').fill(desktop.dataDir)
      await dialog.getByRole('button',{name:'Ir',exact:true}).click()
      await dialog.getByRole('button',{name,exact:true}).click()
      await expect(dialog.getByLabel('Ir para pasta')).toHaveValue(path)
      await dialog.getByRole('button',{name:'Selecionar esta pasta'}).click()
      await expect(page.getByLabel('Caminho do clone')).toHaveValue(path)
      await page.getByLabel('Referência padrão').selectOption(branch)
      await page.getByRole('button',{name:'Salvar projeto'}).click()
      await expect(page.getByRole('region',{name:'Clones cadastrados'})).toContainText(path)
      const calls=desktop.browserCommands.slice(start)
      for(const action of ['project.folders','project.branches','project.save']){
        const selected=calls.filter(req=>req.action===action)
        expect(selected.length).toBeGreaterThan(0)
        expect(selected.every(req=>req.target.environmentId===environmentId)).toBe(true)
        expect(selected.some(req=>req.payload.path===path)).toBe(true)
      }
    }
    for(const {environmentId,name,branch} of destinations){
      const catalog=await desktop.request(command('catalog.list',{environmentId}))
      expect(catalog.projects).toMatchObject([{environmentId,name,path:join(desktop.dataDir,name),reference:branch}])
    }
    expect(desktop.bridgeArgs.length).toBeGreaterThan(0)
  })
})
test('WT19 REPO-01.03 formulário elimina o campo Nome do projeto',async({page,desktop})=>{
  await page.goto('/');await page.getByRole('button',{name:'Projetos e grupos'}).click()
  await expect(page.getByLabel('Nome do projeto')).toHaveCount(0)
  const field=page.getByLabel('Caminho do clone')
  await field.fill(desktop.dataDir);await page.getByRole('button',{name:'Escolher pasta'}).click()
  await page.getByRole('dialog').getByRole('button',{name:'Cancelar'}).click()
  await expect(field).toHaveValue(desktop.dataDir);await expect(page.getByRole('button',{name:'Salvar projeto'})).toBeDisabled()
})
test('WT19 REPO-01.04 lista oferece branches locais e remotas do clone',async({page,desktop})=>{
  const dir=desktop.dataDir,path=join(dir,'refs'),empty=join(dir,'vazio')
  git(dir,'init','-q','-b','main',path);git(path,'commit','-qm','base','--allow-empty')
  git(path,'update-ref','refs/remotes/origin/release/1.x','HEAD');git(dir,'init','-q',empty)
  await page.goto('/');await page.getByRole('button',{name:'Projetos e grupos'}).click()
  const field=page.getByLabel('Caminho do clone'),select=page.getByRole('combobox',{name:'Referência padrão'})
  await field.fill(path);await expect(select.locator('option')).toHaveText(['Selecionar branch','main','origin/release/1.x'])
  await select.selectOption('origin/release/1.x');await field.fill(empty)
  await expect(page.getByRole('button',{name:'Salvar projeto'})).toBeDisabled()
  await expect(select.locator('option')).toHaveText('Nenhuma branch disponível')
  await field.fill(join(dir,'ausente'));await expect(page.getByRole('alert')).toBeVisible()
  await expect(select).toBeDisabled()
})
