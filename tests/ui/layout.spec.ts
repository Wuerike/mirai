import { command, type Target } from '@mirai/contracts'
import { expect, test } from './fixture'

test('o explorador devolve o espaço ao chat e mantém o rascunho em janelas menores', async ({page, desktop}) => {
  const activity = await desktop.request(command('workspace.create', {environmentId: desktop.environmentId}, {title: 'Revisão', selection: []}))
  const target = activity.target as Target
  for (let index = 0; index < 50; index++) {
    desktop.store.append(command('chat.send', target), 'chat.message', {role: 'assistant', text: 'Observação sobre o projeto ' + index})
  }
  await page.setViewportSize({width: 1280, height: 800})
  await page.goto('/')
  const explorer = page.getByRole('complementary', {name:'Explorador da atividade'})
  const toggle = page.getByRole('button', {name:'Explorador', exact:true})
  const draft = page.getByLabel('Mensagem', {exact:true})
  await expect(explorer).toBeVisible()
  await expect(page.getByText('Observação sobre o projeto 49')).toBeInViewport()
  await draft.fill('Comparar as alterações')
  const main = page.getByRole('main')
  const originalWidth = (await main.boundingBox())!.width
  await toggle.click()
  await expect(explorer).toBeHidden()
  expect((await main.boundingBox())!.width).toBeGreaterThan(originalWidth)
  await page.setViewportSize({width: 700, height: 500})
  await toggle.click()
  await expect(explorer).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(toggle).toBeFocused()
  await expect(draft).toHaveValue('Comparar as alterações')
  await expect(page.getByRole('button', {name:'Enviar'})).toBeInViewport()
  const navToggle = page.getByRole('button', {name:'Navegação', exact:true})
  await navToggle.click()
  await expect(page.getByRole('button', {name:'Nova atividade', exact:true})).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(navToggle).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(700)
})
