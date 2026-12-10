import { test, expect } from 'vitest'
import { resolve } from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { Codex, type ProviderEvent } from '../../apps/service/src/providers/codex'

test('Codex negocia a API, publica pergunta e resultado e retoma a thread após falha do processo', async () => {
  const cwd = mkdtempSync(tmpdir() + '/mirai-adapter-')
  const events: ProviderEvent[] = []
  const connect = () => new Codex(cwd, event => events.push(event), resolve('tests/fixtures/codex.mjs'))
  let app = connect()
  try {
    const thread = await app.open()
    const turn = await app.send(thread, 'pergunta do contrato', 'op-a')
    await expect.poll(() => events.map(e => e.kind)).toContain('question')
    const question = events.find(event => event.kind === 'question')!
    expect(question).toMatchObject({ threadId: thread, turnId: turn, questions: [{ id: 'token', question: 'Qual o dado?' }] })
    app.answer(question.requestId!, { token: { answers: ['dado azul'] } })
    await expect.poll(() => events).toContainEqual(expect.objectContaining({ kind: 'message', threadId: thread, turnId: turn, text: 'dado azul' }))
    expect(events).toContainEqual(expect.objectContaining({ kind: 'completed', status: 'completed', turnId: turn }))
    await expect(app.send(thread, 'encerrar processo', 'op-b')).rejects.toThrow(/Codex/)
    app = connect()
    expect(await app.open(thread)).toBe(thread)
    await app.compact(thread)
    await expect.poll(() => events).toContainEqual(expect.objectContaining({ kind: 'compacted', threadId: thread }))
    const history = await app.history(thread)
    expect(history).toContainEqual(expect.objectContaining({ id: turn, items: expect.arrayContaining([
      expect.objectContaining({ id: 'op-a', type: 'userMessage' }),
    ]) }))
  } finally { app.close(); rmSync(cwd, { recursive: true, force: true }) }
})
