import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect } from './fixture'

export async function register(page: Page, base: string, name: string, reference: string) {
  const path = join(base,name)
  execFileSync('git',['init','-q',path])
  await page.getByRole('button',{name:'Projetos e grupos'}).click()
  await page.getByLabel('Nome do projeto').fill(name)
  await page.getByLabel('Caminho do clone').fill(path)
  await page.getByLabel('Referência padrão').fill(reference)
  await page.getByRole('button',{name:'Salvar projeto'}).click()
  await expect(page.getByText(path,{exact:true})).toBeVisible()
  return path
}
