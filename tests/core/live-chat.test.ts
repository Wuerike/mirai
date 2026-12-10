import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { delimiter, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { Codex } from '../../apps/service/src/providers/codex'
import { expect, test } from 'vitest'
import { assertChatProof } from '../live/chat-proof'
import type { Event } from '@mirai/contracts'

test('a prova de duas conversas detecta turno duplicado e resposta humana no destinatário errado', () => {
  const main = {environmentId:'env',workspaceId:'w',sessionId:'p'}
  const child = {...main,sessionId:'a',delegationId:'job'}
  const events: Event[] = [
    {sequence:1,operationId:'1',target:child,kind:'chat.message',payload:{role:'user',text:'azul'}},
    {sequence:2,operationId:'2',target:main,kind:'delivery.delivered',payload:{turnId:'turn',evidence:'history',delegationId:'job'}},
    {sequence:3,operationId:'3',target:{...main,turnId:'turn'},kind:'chat.message',payload:{role:'assistant',text:'Recebi azul'}},
  ]
  const turn = {id:'turn',items:[{type:'userMessage',content:[{text:'[Mirai · resultado job] azul'}]}]}
  expect(() => assertChatProof(events,main,child,'azul',[turn])).not.toThrow()
  expect(() => assertChatProof(events,main,child,'azul',[turn,{...turn,id:'other'}])).toThrow()
  expect(() => assertChatProof([{...events[0],target:main},...events.slice(1)],main,child,'azul',[turn])).toThrow()
})

test('o transporte do ensaio corta a confirmação antes e depois de um único turno externo', async () => {
  const dir = mkdtempSync(join(tmpdir(),'mirai-live-transport-'))
  const bin = join(dir,'bin')
  mkdirSync(bin)
  symlinkSync(resolve('tests/fixtures/codex.mjs'),join(bin,'codex'))
  const path = process.env.PATH
  process.env.PATH = bin + delimiter + path
  const provider = new Codex(dir, () => {}, resolve('tests/live/codex-fault.mjs'))
  try {
    const thread = await provider.open()
    const marker = join(dir,'.mirai-proof')
    const text = '[Mirai · resultado job] token'
    writeFileSync(marker,'before')
    await expect(provider.send(thread,text,'one')).rejects.toThrow('Confirmação interrompida')
    expect(await provider.history(thread)).toEqual([])
    expect(readFileSync(marker,'utf8')).toBe('after')
    await expect(provider.send(thread,text,'two')).rejects.toThrow('Confirmação interrompida')
    expect(await provider.history(thread)).toMatchObject([{ items:[
      {type:'userMessage',id:'two',content:[{text}]}, {type:'agentMessage'},
    ] }])
    expect(readFileSync(marker,'utf8')).toBe('forwarded')
  } finally { provider.close(); process.env.PATH = path; rmSync(dir,{recursive:true,force:true}) }
})

import { assertWorkspaceProof } from '../live/workspace-proof'

test('a prova de atividade rejeita autorização posterior e entrega em workspace alheio',()=>{
  const main={environmentId:'wsl',workspaceId:'activity',sessionId:'main',conversationId:'main-chat'}
  const [original,review,third]=['original','review','third'].map(id=>({...main,sessionId:id,conversationId:id+'-chat',delegationId:'job-'+id}))
  const events:Event[]=[]
  function add(kind:string,target:typeof main,payload:Record<string,unknown>) {
    events.push({sequence:events.length+1,kind,target,operationId:'op-'+events.length,payload})
  }
  add('assignment.conflict',review,{})
  add('assignment.authorized',review,{actor:'tester',blockers:[{target:original}]})
  add('chat.message',review,{role:'user',text:'token'})
  add('chat.message',original,{role:'user',text:'concluir'})
  events[events.length-1].operationId='forward-request'
  add('chat.answered',original,{})
  events[events.length-1].operationId='forward-request'
  for(const job of [original,review,third]) {
    add('assignment.updated',job,{state:'completed'});add('delivery.delivered',main,{delegationId:job.delegationId})
  }
  add('chat.message',main,{role:'result',text:'token'})
  const check=(rows:Event[])=>assertWorkspaceProof(rows,main,original,review,third,'token','tester','concluir')
  expect(()=>check(events)).not.toThrow()
  expect(()=>check(events.map(e=>e.kind==='assignment.authorized' ? {...e,sequence:10} : e))).toThrow()
  expect(()=>check(events.map(e=>e.kind==='assignment.authorized' ? {...e,payload:{...e.payload,actor:'agent'}} : e))).toThrow()
  expect(()=>check(events.map(e=>e.kind==='delivery.delivered' ? {...e,target:{...main,workspaceId:'other'}} : e))).toThrow()
})
