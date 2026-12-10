import { expect, test, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchEditor } from '../../apps/service/src/environment/editor'

test('passa o checkout com espaços como argumento individual',async () => {
  const path = '/tmp/Teste de checkout/$pasta & cópia'
  const launch = vi.fn(async () => {})
  await launchEditor(path,launch)
  expect(launch).toHaveBeenCalledWith(expect.any(String),['--new-window',path],path)
})

test('explica a falta do executável de VS Code ao pedir abertura',async () => {
  const folder = mkdtempSync(join(tmpdir(),'mirai editor '))
  vi.stubEnv('MIRAI_VSCODE_PATH',join(folder,'inexistente'))
  try { await expect(launchEditor(folder)).rejects.toThrow('VS Code não encontrado') }
  finally { vi.unstubAllEnvs(); rmSync(folder,{recursive:true}) }
})
