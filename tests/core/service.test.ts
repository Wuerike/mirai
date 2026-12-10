import { execFileSync } from 'node:child_process'
import { expect, test } from 'vitest'

test('o executável do serviço informa a versão do Mirai', () => {
  expect(execFileSync(process.execPath, ['dist/service/main.cjs', '--version'], { encoding: 'utf8' }).trim()).toBe('mirai-service 0.1.0')
})
