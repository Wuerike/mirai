import { command,type Target } from '@mirai/contracts'
import type { Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect,test,type DesktopFixture } from './fixture'

async function create(desktop:DesktopFixture,title:string) {
  const created=await desktop.request(command('workspace.create',{environmentId:desktop.environmentId},{title,selection:[]}))
  writeFileSync(join(String(created.path),title+'.md'),title)
  return created.target as Target
}
async function file(page:Page,name:string) {
  await page.getByRole('button',{name:'Nova aba',exact:true}).click()
  const picker=page.getByRole('dialog',{name:'Nova aba'})
  await picker.getByRole('button',{name:'Arquivo',exact:true}).click()
  await picker.getByRole('button',{name,exact:true}).click()
}
async function two(page:Page,desktop:DesktopFixture) {
  await create(desktop,'Alfa'); await create(desktop,'Beta');await page.goto('/')
  await page.getByRole('button',{name:'Alfa',exact:true}).click()
  await file(page,'Alfa.md')
  await page.getByRole('button',{name:'Beta',exact:true}).click()
}
async function globals(page:Page,desktop:DesktopFixture) {
  for(let i=0;i<2;i++) await desktop.request(command('global.open',{environmentId:desktop.environmentId}))
  await page.goto('/')
  await page.getByRole('button',{name:'Global 1',exact:true}).click()
  await page.getByRole('button',{name:'Global 2',exact:true}).click()
}
test('WT9 TABS-01.01 selecionar B troca para as abas de B',async({page,desktop})=>{
  await two(page,desktop)
  await file(page,'Beta.md')
  await page.getByRole('button',{name:'Alfa',exact:true}).click()
  await expect(page.getByRole('tab')).toHaveText(['Principal','Alfa.md'])
  await page.getByRole('button',{name:'Beta',exact:true}).click()
  await expect(page.getByRole('tab')).toHaveText(['Principal','Beta.md'])
  await expect(page.getByRole('tab',{name:'Beta.md'})).toHaveAttribute('aria-selected','true')
  await expect(page.getByLabel('Conteúdo do arquivo')).toHaveValue('Beta')
})
test('WT9 TABS-01.02 retornar a A restaura as abas de A',async({page,desktop})=>{
  await two(page,desktop)
  await file(page,'Beta.md')
  await page.getByRole('button',{name:'Alfa',exact:true}).click()
  await expect(page.getByRole('tab')).toHaveText(['Principal','Alfa.md'])
  await expect(page.getByRole('tab',{name:'Alfa.md'})).toHaveAttribute('aria-selected','true')
  await expect(page.getByLabel('Conteúdo do arquivo')).toHaveValue('Alfa')
})
test('WT9 TABS-01.04 fechar aba remove o item do conjunto persistido',async({page,desktop})=>{
  const target=await create(desktop,'Alfa');await page.goto('/');await file(page,'Alfa.md')
  await page.getByRole('button',{name:'Fechar aba Alfa.md'}).click()
  await expect(page.getByRole('tab')).toHaveCount(1)
  expect(await desktop.request(command('tabs.read',target))).toMatchObject({tabs:[{kind:'session'}]})
  await page.reload()
  await expect(page.getByRole('tab',{name:'Principal'})).toHaveAttribute('aria-selected','true')
})
test('WT9 TABS-01.11 duas globais compartilham uma faixa',async({page,desktop})=>{
  await globals(page,desktop)
  const strip=page.getByRole('tablist',{name:'Abas de Globais'})
  await expect(strip.getByRole('tab')).toHaveText(['Global 1','Global 2'])
  await expect(strip.getByRole('tab',{name:'Global 2'})).toHaveAttribute('aria-selected','true')
})
test('WT9 TABS-01.12 faixa global sobrevive à visita à atividade',async({page,desktop})=>{
  await create(desktop,'Alfa');await globals(page,desktop)
  await page.getByRole('button',{name:'Alfa',exact:true}).click()
  await expect(page.getByRole('tablist',{name:'Abas da atividade'})).toBeVisible()
  await page.getByRole('button',{name:'Global 1',exact:true}).click()
  await expect(page.getByRole('tab')).toHaveText(['Global 1','Global 2'])
})
test('WT9 TABS-01.16 mais oferece sessão arquivo e terminal',async({page,desktop})=>{
  await create(desktop,'Alfa');await page.goto('/')
  await page.getByRole('button',{name:'Nova aba'}).click()
  for(const name of ['Sessão','Arquivo','Terminal']) await expect(page.getByRole('dialog').getByRole('button',{name,exact:true})).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
test('WT9 TABS-01.20 seletor abre ou foca sem perder abas irmãs',async({page,desktop})=>{
  await create(desktop,'Alfa');await page.goto('/')
  await file(page,'Alfa.md')
  await page.getByRole('tab',{name:'Principal'}).click()
  await file(page,'Alfa.md')
  await expect(page.getByRole('tab')).toHaveText(['Principal','Alfa.md'])
  const tab=page.getByRole('tab',{name:'Alfa.md'})
  await expect(tab).toHaveAttribute('aria-selected','true')
  await tab.focus();await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('tab',{name:'Principal'})).toBeFocused()
  await expect(page.getByRole('tab',{name:'Principal'})).toHaveAttribute('aria-selected','true')
  await page.getByRole('button',{name:'Fechar aba Principal'}).click()
  for (let visit=0;visit<2;visit++) {
    await page.getByRole('tab',{name:'Alfa.md'}).click()
    await page.getByRole('button',{name:'Nova aba'}).click()
    const picker=page.getByRole('dialog',{name:'Nova aba'})
    await picker.getByRole('button',{name:'Sessão',exact:true}).click()
    await picker.getByRole('button',{name:'Principal',exact:true}).click()
    await expect(page.getByRole('tab')).toHaveText(['Alfa.md','Principal'])
    await expect(page.getByRole('tab',{name:'Principal'})).toHaveAttribute('aria-selected','true')
  }
})
test('WT9 TABS-01.21 mais continua disponível na faixa vazia',async({page,desktop})=>{
  await create(desktop,'Alfa');await page.goto('/')
  await page.getByRole('button',{name:'Fechar aba Principal'}).click()
  await expect(page.getByRole('tab')).toHaveCount(0)
  await page.reload();await file(page,'Alfa.md')
  await expect(page.getByRole('tab')).toHaveText(['Alfa.md'])
})

test('WT10 TABS-01.18 arquivo muda no disco apenas após Salvar',async({page,desktop})=>{
  const target=await create(desktop,'Alfa');await page.goto('/');await file(page,'Alfa.md')
  await page.getByLabel('Conteúdo do arquivo').fill('Edição manual')
  await expect(page.getByText('Não salvo',{exact:true})).toBeVisible()
  expect((await desktop.request(command('files.read',target,{path:'Alfa.md'}))).content).toBe('Alfa')
  await page.getByRole('button',{name:'Salvar arquivo'}).click()
  await expect(page.getByText('Não salvo',{exact:true})).toHaveCount(0)
  expect((await desktop.request(command('files.read',target,{path:'Alfa.md'}))).content).toBe('Edição manual')
})
test('WT10 TABS-01.19 rascunho permanece ao trocar de aba e atividade',async({page,desktop})=>{
  await create(desktop,'Alfa');await create(desktop,'Beta');await page.goto('/');await page.getByRole('button',{name:'Alfa',exact:true}).click()
  await file(page,'Alfa.md')
  const content=page.getByLabel('Conteúdo do arquivo')
  await content.fill('Rascunho isolado')
  await page.getByRole('tab',{name:'Principal'}).click()
  await page.getByRole('button',{name:'Beta',exact:true}).click()
  await file(page,'Beta.md')
  await expect(content).toHaveValue('Beta')
  await page.getByRole('button',{name:'Alfa',exact:true}).click()
  await page.getByRole('tab',{name:'Alfa.md'}).click()
  await expect(content).toHaveValue('Rascunho isolado')
  await expect(page.getByText('Não salvo',{exact:true})).toBeVisible()
})

test('WT11 HEAD-01.06 cabeçalho textual omite ícone variável e caminhos internos',async({page,desktop})=>{
  const target=await create(desktop,'Alfa')
  await desktop.request(command('workspace.rename',target,{title:'Teste-2'}))
  await desktop.request(command('global.open',{environmentId:desktop.environmentId}))
  await page.goto('/')
  const trail=page.getByRole('navigation',{name:'Caminho de navegação'})
  async function segments(names:string[]){
    await expect(trail).toHaveCount(1)
    await expect(trail.locator(':scope > *')).toHaveText(['Ambiente de teste',...names])
    await expect(trail.locator(':scope > svg, :scope > :first-child svg')).toHaveCount(0)
    await expect(page.locator('.workspace-bar')).not.toContainText(desktop.dataDir)
    await expect(page.locator('main header.conversation-header')).toHaveCount(0)
  }
  await page.getByRole('button',{name:'Teste-2',exact:true}).click()
  await segments(['Atividades','Teste-2','Principal'])
  await file(page,'Alfa.md')
  await segments(['Atividades','Teste-2','Alfa.md'])
  await expect(page.getByRole('button',{name:'Salvar arquivo'})).toBeVisible()
  await page.getByRole('button',{name:'Global 1',exact:true}).click()
  await segments(['Globais','Global 1'])
  for(const panel of ['Nova atividade','Projetos e grupos']){
    await page.getByRole('button',{name:panel,exact:true}).click()
    await segments([panel])
    await expect(page.getByRole('heading',{name:panel,exact:true})).toHaveCount(1)
  }
})
