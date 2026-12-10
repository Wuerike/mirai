import { randomUUID } from 'node:crypto'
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
  await page.getByRole('button',{name:'Autorizar segunda edição'}).click()
  await expect(page.getByRole('region',{name:'Atribuição Segunda edição'})).toContainText('Edição · Em andamento')
  const prompt='Consultar transporte '+randomUUID()
  for(const [title,transport] of [['Segunda edição','Claude SDK'],['Primeira edição','Codex RPC'],['Principal','Codex RPC']]) {
    await page.getByRole('button',{name:title,exact:true}).click()
    await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible()
    await page.getByLabel('Mensagem',{exact:true}).fill(prompt)
    await page.getByRole('button',{name:'Enviar',exact:true}).click()
    const record=()=>desktop.store.sql.prepare('SELECT id,conversation,thread_id FROM chat_sessions WHERE title=?').get(title)!
    await expect.poll(()=>record().thread_id).toEqual(expect.any(String))
    const row=record()
    const reply=transport+' · '+row.thread_id+' · '+prompt
    await expect(page.getByRole('log').getByText(reply,{exact:true})).toBeVisible()
    const matches=desktop.store.events(0).filter(e=>e.kind==='chat.message' && e.payload.role==='assistant' && e.payload.text===reply)
    expect(matches.map(e=>[e.target.sessionId,e.target.conversationId])).toEqual([[row.id,row.conversation]])
  }
  await page.getByRole('button',{name:'Principal',exact:true}).click()
  await expect(page.getByLabel('Provedor da sessão')).toHaveText('Codex')
  expect(desktop.store.sql.prepare('SELECT title,provider FROM chat_sessions ORDER BY rowid').all()).toEqual([
    {title:'Principal',provider:'codex'},{title:'Primeira edição',provider:'codex'},{title:'Segunda edição',provider:'claude'},
  ])
})
