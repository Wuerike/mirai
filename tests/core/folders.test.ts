import { expect, test } from 'vitest'
import type { execFile } from 'node:child_process'
import { pickFolders } from '../../apps/desktop/src/folders'

type Reply = (error: (Error & { code?: number | string }) | null, stdout: string) => void
const fake = (error: (Error & { code?: number | string }) | null, stdout = '') => {
  const calls: string[][] = []
  const run = ((file: string, args: string[], _options: object, done: Reply) => { calls.push([file, ...args]); done(error, stdout) }) as unknown as typeof execFile
  return { run, calls }
}

test('seletor do sistema devolve várias pastas, cancelamento vazio e explica a falta do zenity', async () => {
  const chosen = fake(null, '/repos/API\n/repos/Site com espaço\n')
  expect(await pickFolders(chosen.run)).toEqual(['/repos/API', '/repos/Site com espaço'])
  expect(chosen.calls[0]).toEqual(expect.arrayContaining(['zenity', '--directory', '--multiple']))
  expect(await pickFolders(fake(Object.assign(Error('cancel'), { code: 1 })).run)).toEqual([])
  await expect(pickFolders(fake(Object.assign(Error('absent'), { code: 'ENOENT' })).run)).rejects.toThrow('Instale o zenity')
})
