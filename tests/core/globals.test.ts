import {trackBranch} from '../fixtures/catalog'
import { test, expect, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { command } from '@mirai/contracts'
import { Chats } from '../../apps/service/src/sessions/delegate'
import { Store } from '../../apps/service/src/storage/database'
import { listGlobals, openGlobal } from '../../apps/service/src/globals/sessions'

test('recupera duas globais com identidade, raiz e históricos próprios', async () => {
  const root = mkdtempSync(join(tmpdir(), 'mirai-globals-'))
  vi.stubEnv('MIRAI_WORKSPACE_ROOT',join(root,'workspaces'))
  const file = join(root,'mirai.sqlite')
  let store = new Store(file,'test')
  const executable = resolve('tests/fixtures/codex.mjs')
  let chats = new Chats(store,executable)
  try {
    const a = await openGlobal(chats,command('global.open',{environmentId:'test'}))
    const b = await openGlobal(chats,command('global.open',{environmentId:'test'}))
    expect(a.target.sessionId).not.toBe(b.target.sessionId)
    expect(a.target.workspaceId).toBeUndefined()
    for (const [i,{target}] of [a,b].entries()) await chats.send(command('chat.send',target,{text:'assunto '+i}))
    await expect.poll(()=>store.events(0).filter(e=>e.kind==='turn.completed')).toHaveLength(2)
    chats.close(); store.close()
    store = new Store(file,'test'); chats = new Chats(store,executable)
    expect(listGlobals(chats).globals).toEqual([a,b].map(({target},i)=>({target,title:'Global '+(i+1),cwd:root})))
    for (const [i,{target}] of [a,b].entries()) {
      const app = await chats.connect(chats.session(target))
      expect(await app.history(chats.session(target).thread_id!)).toMatchObject([{items:[{content:[{text:'assunto '+i}]},{text:'assunto '+i}]}])
    }
  } finally {chats.close();store.close();vi.unstubAllEnvs();rmSync(root,{recursive:true,force:true})}
})

import { execFileSync } from 'node:child_process'
import { chatsFor, dispatch } from '../../apps/service/src/commands'
import type { Target } from '@mirai/contracts'

test('GLOB-02 usa o cadastro e a regra de criação da interface',async()=>{
  const root=mkdtempSync(join(tmpdir(),'mirai-agent-create-')), env={environmentId:'test'}
  vi.stubEnv('MIRAI_WORKSPACE_ROOT',join(root,'workspaces')); vi.stubEnv('MIRAI_CODEX_PATH',resolve('tests/fixtures/codex.mjs'))
  const store=new Store(join(root,'state'),env.environmentId)
  try {
    const {target}=await openGlobal(chatsFor(store),command('global.open',env))
    const path=join(root,'app')
    execFileSync('git',['init','-q',path])
    trackBranch(path,'origin/main')
    const {id}=await dispatch(store,command('project.save',env,{name:'App',path,reference:'origin/main'}))
    const payload={title:'Atividade única',selection:[{projectId:id,reference:'HEAD'}]}
    const first=await dispatch(store,command('workspace.create',env,payload))
    await dispatch(store,command('chat.send',target,{text:'criar atividade '+JSON.stringify(payload)}))
    await expect.poll(()=>store.events(0).filter(e=>e.kind==='global.created')).toHaveLength(1)
    const dest=store.events(0).find(e=>e.kind==='global.created')!.payload.destination as Target
    expect(chatsFor(store).session(dest).cwd).toBe(first.path+'-2')
    expect((await dispatch(store,command('workspace.selection',dest))).selection).toEqual(payload.selection)
    expect(store.events(0).filter(e=>e.target.sessionId===dest.sessionId && e.kind==='chat.message')).toEqual([])
    await expect(dispatch(store,command('global.create',target,{title:'Inválida',selection:[{projectId:'inexistente',reference:'HEAD'}]}))).rejects.toThrow()
    expect((await dispatch(store,command('workspace.list',env))).workspaces).toHaveLength(2)
    await expect.poll(()=>store.events(0).filter(e=>e.kind==='worktree.updated' && e.payload.state==='Falhou')).toHaveLength(2)
  } finally {chatsFor(store).close();store.close();vi.unstubAllEnvs();rmSync(root,{recursive:true,force:true})}
})

test('GLOB-05 retoma criação e reconhece entrega inicial',async()=>{
  const root=mkdtempSync(join(tmpdir(),'mirai-resume-create-')), env={environmentId:'test'}
  vi.stubEnv('MIRAI_WORKSPACE_ROOT',join(root,'workspaces')); vi.stubEnv('MIRAI_CODEX_PATH',resolve('tests/fixtures/codex.mjs'))
  const db=join(root,'state')
  let store=new Store(db,'test')
  try {
    const {target}=await openGlobal(chatsFor(store),command('global.open',env))
    const req=command('global.create',target,{title:'Tarefa',selection:[],objective:'Examinar',context:'Contexto exclusivo'})
    const [a,b]=await Promise.all([dispatch(store,req),dispatch(store,req)])
    expect(a).toEqual(b)
    await expect.poll(()=>store.events(0).filter(e=>e.kind==='turn.completed')).toHaveLength(1)
    // Lost local acknowledgement after the provider already accepted the turn.
    store.sql.prepare("UPDATE chat_deliveries SET state='sending'").run()
    chatsFor(store).close();store.close();store=new Store(db,'test')
    expect(await dispatch(store,req)).toEqual(a)
    expect(store.events(0).filter(e=>e.kind==='global.created')).toHaveLength(1)
    expect(store.events(0).findLast(e=>e.kind==='delivery.delivered')?.payload.evidence).toBe('history')
    const dest=chatsFor(store).session(a.target as Target), provider=await chatsFor(store).connect(dest)
    expect(await provider.history(dest.thread_id!)).toMatchObject([{items:[{content:[{text:expect.stringContaining('Examinar\nContexto exclusivo')}]},{}]}])
  } finally {chatsFor(store).close();store.close();vi.unstubAllEnvs();rmSync(root,{recursive:true,force:true})}
})
