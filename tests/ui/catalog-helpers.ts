import {trackBranch} from '../fixtures/catalog'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, type DesktopFixture } from './fixture'

export async function register(page: Page, desktop: DesktopFixture, name: string, reference: string) {
  const path = join(desktop.dataDir,name)
  execFileSync('git',['init','-q',path])
  trackBranch(path,reference)
  desktop.pick([path])
  await page.getByRole('button',{name:'Projetos'}).click()
  await page.getByRole('button',{name:'Escolher pastas'}).click()
  await page.getByLabel('Referência de '+name).selectOption(reference)
  await page.getByRole('button',{name:'Salvar projeto'}).click()
  await expect(page.getByText(path,{exact:true})).toBeVisible()
  return path
}
