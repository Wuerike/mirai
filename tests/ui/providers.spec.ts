import { expect,test } from './fixture'

test('PORT-04 guarda o provedor escolhido por sessão',async({page,desktop})=>{
  await page.goto('/')
  await page.getByRole('button',{name:'Nova atividade',exact:true}).click()
  await page.getByLabel('Título da atividade').fill('Provedores')
  await page.getByLabel('Provedor da principal').selectOption('codex')
  await page.getByRole('button',{name:'Criar atividade'}).click()
  await expect(page.getByRole('heading',{name:'Principal',exact:true})).toBeVisible()
  for(const [title,provider] of [['Primeira edição','codex'],['Segunda edição','claude']]) {
    await page.getByRole('button',{name:'Nova adicional · raiz'}).click()
    const form=page.getByRole('form',{name:'Nova adicional em raiz'})
    await form.getByLabel('Nome da sessão').fill(title)
    await form.getByLabel('Tarefa').fill('Atualizar o arquivo')
    await form.getByLabel('Intenção').selectOption('edit')
    await form.getByLabel('Provedor da adicional').selectOption(provider)
    await form.getByRole('button',{name:'Iniciar adicional'}).click()
    await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible()
  }
  await desktop.restart()
  await page.reload()
  await page.getByRole('button',{name:'Segunda edição',exact:true}).click()
  await expect(page.getByLabel('Provedor da sessão')).toHaveText('Claude Code')
  await expect(page.getByRole('heading',{name:'Conflito de edição'})).toBeVisible()
  await page.getByRole('button',{name:'Principal',exact:true}).click()
  await expect(page.getByLabel('Provedor da sessão')).toHaveText('Codex')
  expect(desktop.store.sql.prepare('SELECT title,provider FROM chat_sessions ORDER BY rowid').all()).toEqual([
    {title:'Principal',provider:'codex'},{title:'Primeira edição',provider:'codex'},{title:'Segunda edição',provider:'claude'},
  ])
})
