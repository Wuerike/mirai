import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {command} from '@mirai/contracts'
import {Store} from '../src/storage/database'
import {promptUsage} from '../src/providers/turnUsage'
import {projectActivitySessionGroups,projectSessions} from '../../ui/src/navigation'
import {costLabel} from '../../ui/src/workCost'

test('Codex cobra cache separado e mantém preços desconhecidos sem valor',()=>{
  const tokens={inputTokens:1000,cachedReadTokens:2000,outputTokens:100,thoughtTokens:50}
  assert.equal(promptUsage(tokens,'gpt-5.4')?.costUsd,.0045)
  assert.equal(promptUsage(tokens,'default')?.costUsd,undefined)
  assert.equal(promptUsage({inputTokens:2},'gpt-5.4'),undefined)
  assert.equal(costLabel({partial:true}),'--')
})

test('custos sobrevivem ao reinício, com delegação, conversa nova e turno sem valor',t=>{
  const dir=mkdtempSync(join(tmpdir(),'mirai-cost-')),file=join(dir,'mirai.sqlite')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const environmentId='local'
  const db=new Store(file,environmentId)
  const parent={environmentId,workspaceId:'work',sessionId:'parent',conversationId:'first'}
  const child={...parent,sessionId:'child',conversationId:'second'}
  const reset={...parent,conversationId:'next'}
  try{
    for(const target of [parent,child])db.append(command('session.open',target),'session.opened',{})
    for(const [target,costUsd] of [[parent,1],[child,2]] as const)
      db.append(command('chat.send',{...target,turnId:'one'}),'turn.completed',{usage:{costUsd}})
    db.append(command('session.end',child),'session.ended',{})
    db.append(command('session.reset',reset),'session.reset',{})
    db.append(command('chat.send',{...reset,turnId:'two'}),'turn.completed',{})
  }finally{db.close()}
  const reopened=new Store(file,environmentId)
  try{
    const events=reopened.events(0)
    const [group]=projectActivitySessionGroups(projectSessions(events),events).values()
    assert.deepEqual(group.open[0].cost,{usd:1,partial:true})
    assert.deepEqual(group.ended[0].cost,{usd:2,partial:false})
    assert.deepEqual(group.cost,{usd:3,partial:true})
  }finally{reopened.close()}
})
