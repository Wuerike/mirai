import { expect, test, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchEditor } from '../../apps/service/src/environment/editor'

test('encaminha a distribuição WSL e o checkout com espaços em argumentos individuais',async () => {
  const path = '/mnt/c/Teste de checkout/$pasta & cópia'
  const launch = vi.fn(async () => {})
  await launchEditor(path,'wsl:Ubuntu Teste',launch)
  expect(launch).toHaveBeenCalledWith(expect.any(String),['--new-window','--remote','wsl+Ubuntu Teste',path],path)
  await launchEditor(path,'native:linux',launch)
  expect(launch).toHaveBeenLastCalledWith(expect.any(String),['--new-window',path],path)
})

test('explica a falta do executável de VS Code ao pedir abertura',async () => {
  const folder = mkdtempSync(join(tmpdir(),'mirai editor '))
  vi.stubEnv('MIRAI_VSCODE_PATH',join(folder,'inexistente'))
  try { await expect(launchEditor(folder,'wsl:Ubuntu')).rejects.toThrow('VS Code não encontrado') }
  finally { vi.unstubAllEnvs(); rmSync(folder,{recursive:true}) }
})
