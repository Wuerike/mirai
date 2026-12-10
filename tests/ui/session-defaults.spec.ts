import { expect, test } from './fixture'

test('WT5 AGENT-01.04 configurações oferecem os três modos',async({page,desktop})=>{
  await page.goto('/')
  for (const mode of ['read-only','workspace-write','full-access']) {
    await page.getByRole('button',{name:'Configurações',exact:true}).click()
    const field=page.getByLabel('Modo de acesso padrão')
    await expect(field.locator('option')).toHaveText(['Somente leitura','Editar na atividade','Acesso total (YOLO)'])
    await field.selectOption(mode)
    await page.getByRole('button',{name:'Salvar padrões'}).click()
    await page.reload()
    await page.getByRole('button',{name:'Nova atividade',exact:true}).click()
    await expect(page.getByLabel('Modo de acesso da principal')).toHaveValue(mode)
  }
  expect(desktop.store.events(0).filter(e=>e.kind==='session.opened')).toHaveLength(0)
})

test('WT5 AGENT-01.05 criação direta permite substituir a preferência',async({page,desktop})=>{
  await page.goto('/')
  await page.getByRole('button',{name:'Configurações',exact:true}).click()
  await page.getByLabel('Modo de acesso padrão').selectOption('read-only')
  await page.getByRole('button',{name:'Salvar padrões'}).click()
  await page.getByRole('button',{name:'Nova atividade',exact:true}).click()
  const field=page.getByLabel('Modo de acesso da principal')
  await expect(field).toHaveValue('read-only')
  await field.selectOption('workspace-write')
  await page.getByLabel('Título da atividade').fill('Nova principal')
  await page.getByRole('button',{name:'Criar atividade',exact:true}).click()
  await expect(page.getByLabel('Modo de acesso da sessão')).toHaveText('Editar na atividade')
  await page.getByRole('button',{name:'Abrir outra conversa'}).click()
  await expect(field).toHaveValue('read-only')
  await field.selectOption('full-access')
  await page.getByLabel('Pasta do workspace').fill(desktop.dataDir)
  await page.getByRole('button',{name:'Abrir conversa principal'}).click()
  await expect(page.getByRole('heading',{name:'Principal',exact:true})).toBeVisible()
  await expect(page.getByLabel('Modo de acesso da sessão')).toHaveText('Acesso total (YOLO)')
  expect(desktop.store.events(0).filter(e=>e.kind==='session.opened').map(e=>[e.payload.role,e.payload.accessMode]))
    .toEqual([['principal','workspace-write'],['principal','full-access']])
})
