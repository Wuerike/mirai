import { test, expect } from 'vitest'
import { mkdtempSync, writeFileSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { command, type Target } from '@mirai/contracts'
import { Store } from '../../apps/service/src/storage/database'
import { Chats } from '../../apps/service/src/sessions/delegate'

test('ferramenta da principal entrega a instrução na raiz e rejeita outro workspace', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mirai-delegate-'))
  const store = new Store(join(dir, 'store.db'), 'test')
  const chats = new Chats(store, resolve('tests/fixtures/codex.mjs'))
  try {
    const { target } = await chats.open(command('chat.open', { environmentId: 'test' }, { cwd: dir }))
    await chats.send(command('chat.send', target, { text: 'delegar' }))
    await expect.poll(() => store.events(0).map(e => e.payload.text)).toContain('Qual o dado?')
    const child = store.events(0).find(e => e.kind === 'session.opened' && e.payload.role === 'additional')!
    expect(child.target).toMatchObject({ workspaceId: target.workspaceId, environmentId: 'test' })
    expect(child.target.sessionId).not.toBe(target.sessionId)
    const files = readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(join(dir,f), 'utf8')))
    expect(files).toHaveLength(2)
    expect(files.find(f => f.id !== chats.session(target).thread_id)).toMatchObject({
      cwd: dir, turns: [{ items: [{ type: 'userMessage', content: [{text:'pergunta do contrato'}] }] }],
    })
    await expect(chats.send(command('chat.send', { ...child.target, workspaceId: 'alheio' } as Target, {text:'vazar'}))).rejects.toThrow(/Destino/)
    await chats.send(command('chat.send', target, { text: 'delegar alheio' }))
    await expect.poll(() => store.events(0).map(e => e.payload.text)).toContain('Destino de delegação inválido')
    expect(readdirSync(dir).filter(f => f.endsWith('.json'))).toHaveLength(2)
  } finally { chats.close(); store.close(); rmSync(dir, { recursive:true, force:true }) }
})

test('reconcilia evidência visível só após o fim do turno no destino', async () => {
  const dir = mkdtempSync(join(tmpdir(),'mirai-late-result-'))
  const store = new Store(join(dir,'store.db'),'test')
  const chats = new Chats(store,resolve('tests/fixtures/codex.mjs'))
  try {
    const {target} = await chats.open(command('chat.open',{environmentId:'test'},{cwd:dir}))
    await chats.send(command('chat.send',target,{text:'delegar'}))
    await expect.poll(() => store.events(0).some(e => e.kind === 'chat.question')).toBe(true)
    const child = store.events(0).find(e => e.kind === 'session.opened' && e.payload.role === 'additional')!
    writeFileSync(join(dir,'late-history'),'')
    await chats.send(command('chat.send',child.target,{text:'azul-205'}))
    await expect.poll(() => store.events(0).filter(e => e.kind === 'delivery.delivered')).toMatchObject([
      {target,payload:{evidence:'history',delegationId:child.target.delegationId}},
    ])
    expect(store.events(0).filter(e => e.kind === 'delivery.uncertain')).toHaveLength(1)
    expect(store.events(0).filter(e => e.kind === 'delivery.sending')).toHaveLength(1)
    const thread = chats.session(target).thread_id!
    const external = JSON.parse(readFileSync(join(dir,thread+'.json'),'utf8'))
    expect(external.turns).toHaveLength(2)
    expect(external.turns[1].items).toMatchObject([{content:[{text:expect.stringContaining('azul-205')}]},{text:'Recebi azul-205'}])
  } finally { chats.close(); store.close(); rmSync(dir,{recursive:true,force:true}) }
})
