import { expect, test } from './fixture'

test('as configurações definem o ambiente e o provedor padrão da nova atividade', async ({page}) => {
  await page.addInitScript(() => {
    const environments = [{id:'native:win32',label:'Windows'}, {id:'wsl:Ubuntu',label:'Ubuntu (WSL)'}]
    window.mirai = {
      async command(request) {
        if (request.action === 'desktop.environments') return {environments}
        if (request.action === 'catalog.list') {
          const id = request.target.environmentId
          return {projects:[{id, name:id, reference:'main', path:'/repo', environmentId:id}], groups:[]}
        }
        if (request.action === 'workspace.preview') return {path:request.target.environmentId + '/' + request.payload.title}
        return {}
      },
      subscribe(environmentId, _after, receive) {
        receive({environmentId, connected:true, events:[]})
        return () => {}
      },
    }
  })
  await page.goto('/')
  const sidebar = page.getByRole('navigation', {name:'Conversas'})
  await expect(sidebar.getByRole('combobox')).toHaveCount(0)
  await page.getByRole('button',{name:'Configurações',exact:true}).click()
  const settings = page.getByRole('dialog',{name:'Configurações do Mirai'})
  await settings.getByLabel('Ambiente padrão').selectOption('wsl:Ubuntu')
  await settings.getByLabel('Provedor padrão').selectOption('claude')
  await settings.getByRole('button',{name:'Salvar padrões'}).click()
  await page.reload()
  await expect(page.getByLabel('Provedor da principal')).toHaveValue('claude')
  await expect(page.getByRole('combobox',{name:'Ambiente',exact:true})).toHaveValue('wsl:Ubuntu')
  await sidebar.getByRole('button',{name:'Nova atividade'}).click()
  const form = page.getByRole('main').locator('form')
  const environment = form.getByRole('combobox',{name:'Ambiente',exact:true})
  const provider = form.getByRole('combobox',{name:'Provedor da principal'})
  await expect(environment).toHaveValue('wsl:Ubuntu')
  const envBounds = await environment.boundingBox()
  const providerBounds = await provider.boundingBox()
  expect(envBounds?.width).toBe(providerBounds?.width)
  expect(envBounds!.y).toBeGreaterThanOrEqual(providerBounds!.y + providerBounds!.height)
  await form.getByLabel('Título da atividade').fill('Investigação')
  await provider.selectOption('codex')
  await form.getByRole('checkbox',{name:'wsl:Ubuntu'}).check()
  await environment.selectOption('native:win32')
  await expect(environment).toBeFocused()
  await expect(provider).toHaveValue('codex')
  await expect(form.getByLabel('Título da atividade')).toHaveValue('Investigação')
  await expect(form.getByLabel('Caminho de criação')).toHaveText('native:win32/Investigação')
  await expect(form.getByRole('checkbox',{name:'native:win32'})).not.toBeChecked()
  await expect(form.getByRole('checkbox',{name:'wsl:Ubuntu'})).toHaveCount(0)
})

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
