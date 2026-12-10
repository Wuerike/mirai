import { expect, test } from '@playwright/test'

test('a janela apresenta o Mirai em português', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle('Mirai')
  await expect(page.getByRole('heading', { name: 'Mirai', exact: true })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR')
})
