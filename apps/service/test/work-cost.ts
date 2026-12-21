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
      db.append(command('chat.send',{...target,turnId:'one'}),'turn.completed',{usage:{costUsd,apiEstimate:target===child}})
    db.append(command('session.end',child),'session.ended',{})
    db.append(command('session.reset',reset),'session.reset',{})
    db.append(command('chat.send',{...reset,turnId:'two'}),'turn.completed',{})
  }finally{db.close()}
  const reopened=new Store(file,environmentId)
  try{
    const events=reopened.events(0)
    const [group]=projectActivitySessionGroups(projectSessions(events),events).values()
    assert.deepEqual(group.open[0].cost,{usd:1,partial:true})
    assert.deepEqual(group.ended[0].cost,{usd:2,partial:false,apiEstimate:true})
    assert.deepEqual(group.cost,{usd:3,partial:true,apiEstimate:true})
  }finally{reopened.close()}
})

test('Claude e OpenCode distinguem leitura e gravação de cache e preservam modelos desconhecidos',()=>{
  const tokens={inputTokens:1000,cachedReadTokens:2000,cachedWriteTokens:100,outputTokens:100}
  for(const model of ['claude-sonnet-4-5-20250929','anthropic/claude-sonnet-4-6','github-copilot/claude-sonnet-4.6'])
    assert.equal(promptUsage(tokens,model)?.costUsd,.005475)
  assert.equal(promptUsage(tokens,'local/claude-sonnet-4-6')?.costUsd,undefined)
  assert.equal(promptUsage(tokens,'openai/gpt-5.4')?.costUsd,undefined)
  assert.equal(promptUsage({...tokens,cachedWriteTokens:0},'openai/gpt-5.4')?.costUsd,.0045)
  assert.match(costLabel({usd:1,partial:true,apiEstimate:true}),/API/)
})
