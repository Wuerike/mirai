import { afterEach, expect, test, vi } from 'vitest'
import { mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { command,type Target } from '@mirai/contracts'
import { Store } from '../../apps/service/src/storage/database'
import { dispatch,chatsFor } from '../../apps/service/src/commands'
import { restorePrincipals } from '../../apps/service/src/sessions/restore'
afterEach(()=>vi.unstubAllEnvs())

function setup() {
  const dir=mkdtempSync(join(tmpdir(),'mirai-restore-'))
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

test('WS-11 restaura uma principal e a navegação',async ()=>{
  const s=setup()
  try {
    const a=await s.create('A'), b=await s.create('B')
    await s.send(b,'delegar')
    await expect.poll(()=>s.store.events(0).some(e=>e.kind==='chat.question')).toBe(true)
    const dest=s.store.events(0).find(e=>e.kind==='session.opened' && e.payload.role==='additional')!.target
    await dispatch(s.store,command('navigation.select',dest))
    const original=[a,b].map(t=>chatsFor(s.store).session(t).thread_id)
    s.reopen()
    await restorePrincipals(chatsFor(s.store))
    expect((await dispatch(s.store,command('navigation.read',{environmentId:'local'}))).target).toEqual(dest)
    const reopened=s.store.events(0).filter(e=>e.kind==='provider.restored').map(e=>e.target.sessionId)
    expect(new Set(reopened)).toEqual(new Set([a.sessionId,b.sessionId]))
    expect(s.store.sql.prepare("SELECT workspace,count(*) AS count FROM chat_sessions WHERE role='principal' GROUP BY workspace").all())
      .toEqual(expect.arrayContaining([a,b].map(t=>({workspace:t.workspaceId,count:1}))))
    expect([a,b].map(t=>chatsFor(s.store).session(t).thread_id)).toEqual(original)
    await s.send(a,'Após reinício')
    await expect.poll(()=>s.store.events(0).some(e=>e.target.sessionId===a.sessionId && e.payload.role==='assistant' && e.payload.text==='Após reinício')).toBe(true)
  } finally {s.close()}
})

test('reabre a principal vazia quando o Codex ainda não gravou a thread',async ()=>{
  const s=setup()
  try {
    const target=await s.create('Vazia')
    const initial=chatsFor(s.store).session(target)
    s.reopen()
    rmSync(join(initial.cwd,initial.thread_id+'.json'))
    await restorePrincipals(chatsFor(s.store))
    const restored=chatsFor(s.store).session(target)
    expect(restored.thread_id).not.toBe(initial.thread_id)
    expect(s.store.events(0).filter(e=>e.kind==='provider.replaced')).toMatchObject([{target,payload:{previous:initial.thread_id,thread:restored.thread_id,reason:'empty'}}])
    expect(s.store.events(0).filter(e=>e.kind==='provider.intervention')).toHaveLength(0)
    await s.send(target,'Pronta')
    await expect.poll(()=>s.store.events(0).some(e=>e.target.conversationId===target.conversationId && e.payload.role==='assistant' && e.payload.text==='Pronta')).toBe(true)
  }finally{s.close()}
})

test('WS-12 conserva papel da principal após clear e new',async ()=>{
  const s=setup()
  try {
    const first=await s.create('A')
    let target=first
    const threads=new Set<string>()
    for (const reset of ['/clear','/new']) {
      const old=chatsFor(s.store).session(target)
      threads.add(old.thread_id!)
      const req=command('chat.send',target,{text:reset})
      const result=await dispatch(s.store,req)
      expect(await dispatch(s.store,req)).toEqual(result)
      target=result.target as Target
      expect(target).toMatchObject({workspaceId:first.workspaceId,sessionId:first.sessionId})
      expect(target.conversationId).not.toBe(old.conversation)
      expect(chatsFor(s.store).session(target).role).toBe('principal')
      expect(s.store.sql.prepare('SELECT thread_id FROM previous_conversations WHERE session_id=? AND conversation=?')
        .get(first.sessionId!,old.conversation)?.thread_id).toBe(old.thread_id)
    }
    threads.add(chatsFor(s.store).session(target).thread_id!)
    expect(threads.size).toBe(3)
  }finally{s.close()}
})

test('WS-13 exige aceite para ler histórico descartado',async ()=>{
  const s=setup()
  try {
    const first=await s.create('A')
    await s.send(first,'segredo-7a019')
    await expect.poll(()=>s.store.events(0).filter(e=>e.payload.text==='segredo-7a019')).toHaveLength(2)
    const second=(await s.send(first,'/new')).target as Target
    const session=chatsFor(s.store).session(second)
    const {turns}=JSON.parse(readFileSync(join(session.cwd,session.thread_id+'.json'),'utf8'))
    expect(turns).toEqual([])
    const responses=()=>s.store.events(0).filter(e=>e.target.conversationId===second.conversationId && e.payload.role==='assistant').map(e=>String(e.payload.text))
    await s.send(second,'consultar histórico pelo agente')
    await expect.poll(responses).toEqual(['Autorize a leitura das conversas anteriores nesta sessão.'])
    await dispatch(s.store,command('chat.allowHistory',second))
    await s.send(second,'consultar histórico pelo agente')
    await expect.poll(()=>responses().at(-1)).toContain('segredo-7a019')
    const third=(await s.send(second,'/clear')).target as Target
    await s.send(third,'consultar histórico pelo agente')
    await expect.poll(()=>s.store.events(0).filter(e=>e.target.conversationId===third.conversationId && e.payload.role==='assistant').map(e=>e.payload.text))
      .toEqual(['Autorize a leitura das conversas anteriores nesta sessão.'])
  }finally{s.close()}
})

test('WS-14 reconecta e sinaliza falha da sessão',async ()=>{
  const s=setup()
  try {
    const a=await s.create('A'), b=await s.create('B')
    const {cwd,thread_id}=chatsFor(s.store).session(a)
    await expect(s.send(a,'encerrar processo')).rejects.toThrow()
    await expect.poll(()=>s.store.events(0).some(e=>e.kind==='provider.reconnected' && e.target.sessionId===a.sessionId)).toBe(true)
    expect(chatsFor(s.store).session(a).thread_id).toBe(thread_id)
    const file=join(cwd,thread_id+'.json')
    renameSync(file,file+'.backup')
    await expect(s.send(a,'encerrar processo')).rejects.toThrow()
    await expect.poll(()=>s.store.events(0).filter(e=>e.kind==='provider.intervention').map(e=>e.target.sessionId)).toEqual([a.sessionId])
    await s.send(b,'Outro chat ativo')
    await expect.poll(()=>s.store.events(0).some(e=>e.target.sessionId===b.sessionId && e.payload.role==='assistant' && e.payload.text==='Outro chat ativo')).toBe(true)
    renameSync(file+'.backup',file)
    await dispatch(s.store,command('chat.reconnect',a))
    await s.send(a,'Após intervenção')
    await expect.poll(()=>s.store.events(0).some(e=>e.target.sessionId===a.sessionId && e.payload.role==='assistant' && e.payload.text==='Após intervenção')).toBe(true)
  }finally{s.close()}
})
