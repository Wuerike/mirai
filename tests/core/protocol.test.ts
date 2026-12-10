import { expect, test } from 'vitest'
import { command, parseCommand, parseReply, success } from '@mirai/contracts'

const original = command('system.info', { environmentId: 'wsl:Ubuntu', sessionId: 'principal' })
test('protocolo rejeita versão, operação, destino e corpo inválidos', () => {
  for (const invalid of [{ version: 0 }, { operationId: '' }, { target: {} }, { action: '../../read' }, { payload: [] }]) {
    expect(() => parseCommand({ ...original, ...invalid })).toThrow()
  }
  expect(parseCommand(JSON.parse(JSON.stringify(original)))).toEqual(original)
})
test('protocolo associa resposta à operação e ao destino completos', () => {
  const response = success(original, { pid: 7 })
  for (const invalid of [{ operationId: 'outro' }, { version: 99 }, { target: { ...original.target, environmentId: 'windows' } },
    { target: { ...original.target, sessionId: 'adicional' } }]) {
    expect(() => parseReply({ ...response, ...invalid }, original)).toThrow()
  }
  expect(parseReply(response, original)).toEqual(response)
})
