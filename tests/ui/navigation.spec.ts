import { expect, test } from './fixture'
import { command } from '@mirai/contracts'

test('a navegação mantém o evento atrasado no chat de origem', async ({ page, desktop }) => {
  const a = { environmentId: desktop.environmentId, workspaceId: 'um', sessionId: 'a' }
  const b = { ...a, sessionId: 'b' }
  for (const [target, title] of [[a,'Principal'],[b,'Pesquisa']] as const)
    desktop.store.append(command('session.open', target), 'session.opened', { title, role: title === 'Principal' ? 'main' : 'additional' })
  await page.goto('/')
  await page.getByRole('button', { name: 'Pesquisa' }).click()
  desktop.store.append(command('chat.send', a), 'chat.message', { text: 'Resposta tardia exclusiva' })
  desktop.store.append(command('chat.send', b), 'chat.message', { text: 'Mensagem da pesquisa' })
  await expect(page.getByRole('main')).toContainText('Mensagem da pesquisa')
  await expect(page.getByRole('main')).not.toContainText('Resposta tardia exclusiva')
  await page.getByRole('button', { name: 'Principal' }).click()
  await expect(page.getByRole('main')).toContainText('Resposta tardia exclusiva')
  await expect(page.getByRole('main')).not.toContainText('Mensagem da pesquisa')
})
test('a interface distingue ambiente conectado vazio e perda de conexão', async ({ page, desktop }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Nenhuma conversa' })).toBeVisible()
  await expect(page.getByText('Conectado', { exact: true })).toBeVisible()
  desktop.disconnect()
  await expect(page.getByRole('heading', { name: 'Serviço desconectado' })).toBeVisible()
})
