import assert from 'node:assert/strict'
import { isRecord, type Data, type Event, type Target } from '@mirai/contracts'

export function assertChatProof(events: Event[], main: Target, child: Target, token: string, turns: Data[]) {
  assert.notEqual(main.sessionId, child.sessionId)
  assert.equal(main.workspaceId, child.workspaceId)
  const messages = events.filter(e => e.kind === 'chat.message')
  assert.deepEqual(messages.filter(e => e.payload.role === 'user' && e.payload.text === token).map(e => e.target.sessionId), [child.sessionId])
  const deliveries = events.filter(e => e.kind === 'delivery.delivered')
  assert.equal(deliveries.length, 1, 'quantidade de entregas confirmadas pelo Mirai')
  assert.equal(deliveries[0].payload.delegationId, child.delegationId)
  assert.deepEqual(deliveries[0].target, main)
  assert.equal(deliveries[0].payload.evidence, 'history')
  const matching = turns.filter(turn => Array.isArray(turn.items) && turn.items.some(item =>
    isRecord(item) && item.type === 'userMessage' && Array.isArray(item.content) &&
    item.content.some(p => isRecord(p) && typeof p.text === 'string' && p.text.startsWith('[Mirai · resultado ') && p.text.includes(token))))
  assert.equal(matching.length, 1, 'quantidade de turnos de resultado no histórico do provedor')
  assert.equal(matching[0].id, deliveries[0].payload.turnId)
  assert.ok(messages.some(e => e.target.sessionId === main.sessionId && e.target.turnId === matching[0].id &&
    e.payload.role === 'assistant' && String(e.payload.text).includes(token)))
}
