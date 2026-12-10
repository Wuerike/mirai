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
