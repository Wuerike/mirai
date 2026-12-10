import assert from 'node:assert/strict'
import { isRecord,type Event,type Target } from '@mirai/contracts'

export function assertWorkspaceProof(events:Event[],main:Target,original:Target,review:Target,third:Target,secret:string,actor:string,guidance:string) {
  const jobs=[original,review,third]
  assert.equal(new Set(jobs.map(t=>t.sessionId)).size,3)
  for(const job of jobs) {
    assert.equal(job.workspaceId,main.workspaceId)
    const results=events.filter(e=>e.kind==='delivery.delivered' && e.payload.delegationId===job.delegationId)
    assert.deepEqual(results.map(e=>e.target),[main])
    assert.ok(events.some(e=>e.kind==='assignment.updated' && e.target.sessionId===job.sessionId && e.payload.state==='completed'))
  }
  const request=events.find(e=>e.kind==='assignment.conflict' && e.target.sessionId===review.sessionId)
  const permission=events.find(e=>e.kind==='assignment.authorized' && e.target.sessionId===review.sessionId)
  assert.ok(request && permission && permission.sequence>request.sequence)
  assert.equal(permission.payload.actor,actor)
  const blockers=permission.payload.blockers
  assert.ok(Array.isArray(blockers) && blockers.some(b=>isRecord(b) && isRecord(b.target) && b.target.delegationId===original.delegationId))
  const direct=events.filter(e=>e.kind==='chat.message' && e.payload.role==='user' && e.payload.text===secret)
  assert.deepEqual(direct.map(e=>e.target),[review])
  assert.ok(direct[0].sequence>permission.sequence)
  const forwarded=events.filter(e=>e.kind==='chat.message' && e.payload.role==='user' && e.operationId.startsWith('forward-'))
  assert.deepEqual(forwarded.map(e=>[e.target,e.payload.text]),[[original,guidance]])
  assert.ok(events.some(e=>e.kind==='chat.answered' && e.target.sessionId===original.sessionId && e.operationId===forwarded[0].operationId))
  assert.ok(events.some(e=>e.kind==='chat.message' && e.target.sessionId===main.sessionId && e.payload.role==='result' && String(e.payload.text).includes(secret)))
}
