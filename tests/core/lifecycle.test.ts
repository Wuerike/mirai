import { afterEach, expect, test, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { command,type Target } from '@mirai/contracts'
import { Store } from '../../apps/service/src/storage/database'
import { dispatch,chatsFor } from '../../apps/service/src/commands'
import { restorePrincipals } from '../../apps/service/src/sessions/restore'
afterEach(()=>vi.unstubAllEnvs())

function setup() {
  const dir=mkdtempSync(join(tmpdir(),'mirai-life-'))
  const file=join(dir,'db')
  vi.stubEnv('MIRAI_WORKSPACE_ROOT',join(dir,'activities'))
  vi.stubEnv('MIRAI_CODEX_PATH',resolve('tests/fixtures/codex.mjs'))
  const env={environmentId:'local'}
  const state={
    store:new Store(file,env.environmentId),
    async create(title:string) { return (await dispatch(state.store,command('workspace.create',env,{title,selection:[]}))).target as Target },
    send(target:Target,text:string) { return dispatch(state.store,command('chat.send',target,{text})) },
    reopen() { chatsFor(state.store).close();state.store.close();state.store=new Store(file,env.environmentId) },
    close() { chatsFor(state.store).close();state.store.close();rmSync(dir,{recursive:true,force:true}) },
  }
  return state
}

test('LIFE-03 arquiva sem restaurar a principal como ativa', async () => {
  const s=setup()
  try {
    const a=await s.create('Investigação'), b=await s.create('Ativa')
    await dispatch(s.store,command('files.create',a,{path:'nota.md'}))
    await dispatch(s.store,command('files.save',a,{path:'nota.md',content:'resultado'}))
    await s.send(a,'histórico')
    await expect.poll(()=>s.store.events(0).filter(e=>e.payload.text==='histórico')).toHaveLength(2)
    await dispatch(s.store,command('workspace.archive',a))
    s.reopen()
    await restorePrincipals(chatsFor(s.store))
    expect(s.store.events(0).filter(e=>e.kind==='provider.restored').map(e=>e.target)).toEqual([b])
    expect((await dispatch(s.store,command('files.read',a,{path:'nota.md'}))).content).toBe('resultado')
    expect(s.store.events(0).filter(e=>e.target.workspaceId===a.workspaceId && e.payload.text==='histórico')).toHaveLength(2)
    await expect(s.send(a,'nova')).rejects.toThrow('arquivada')
  } finally {s.close()}
})

test('LIFE-04 inclui chats anteriores ao reset na revisão autorizada',async()=>{
  const s=setup()
  try {
    const first=await s.create('Investigação'), other=await s.create('Outra')
    await s.send(first,'origem 315')
    await s.send(other,'fora do resumo')
    const current=(await s.send(first,'/new')).target as Target
    await s.send(current,'objetivo 678')
    await dispatch(s.store,command('assignment.start',current,{title:'Revisora',instruction:'achado 543'}))
    await expect(dispatch(s.store,command('memory.generate',current))).rejects.toThrow('Autorize')
    expect(await dispatch(s.store,command('memory.read',current))).toMatchObject({state:'none',approved:null,draft:null})
    const result=await dispatch(s.store,command('memory.generate',current,{authorized:true}))
    for (const text of ['origem 315','objetivo 678','achado 543','Revisora',first.conversationId!]) expect(result.draft).toContain(text)
    expect(result.draft).not.toContain('fora do resumo')
    expect(result).toMatchObject({state:'review',approved:null})
    s.reopen()
    expect(await dispatch(s.store,command('memory.read',current))).toEqual(result)
  } finally {s.close()}
})

test('LIFE-05 salva somente a versão aprovada',async()=>{
  const s=setup()
  try {
    const t=await s.create('Memória')
    await s.send(t,'observação inicial')
    await dispatch(s.store,command('memory.generate',t,{authorized:true}))
    await dispatch(s.store,command('memory.approve',t,{text:'Conclusão revisada'}))
    s.reopen()
    expect(await dispatch(s.store,command('memory.read',t))).toMatchObject({state:'approved',approved:'Conclusão revisada',draft:null})
  } finally {s.close()}
})

test('LIFE-06 encerra sem memória após dispensa ou descarte',async()=>{
  const s=setup()
  try {
    for(const generate of [false,true]) {
      const t=await s.create(generate?'Descartar':'Dispensar')
      if(generate) expect(await dispatch(s.store,command('memory.generate',t,{authorized:true}))).toMatchObject({state:'review'})
      await dispatch(s.store,command('memory.dismiss',t))
      expect(await dispatch(s.store,command('memory.read',t))).toMatchObject({state:'dismissed',draft:null,approved:null})
      expect(s.store.events(0).some(e=>e.kind==='workspace.archived' && e.target.workspaceId===t.workspaceId)).toBe(true)
    }
    const t=await s.create('Falha')
    vi.stubEnv('MIRAI_CODEX_PATH','/missing/mirai-test-codex')
    expect(await dispatch(s.store,command('memory.generate',t,{authorized:true}))).toMatchObject({state:'failed',draft:null,approved:null})
    await dispatch(s.store,command('memory.dismiss',t))
    expect(await dispatch(s.store,command('memory.read',t))).toMatchObject({state:'dismissed',approved:null})
  } finally {s.close()}
})
