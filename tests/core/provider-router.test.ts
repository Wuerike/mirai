import { expect,test,vi } from 'vitest'
import { mkdtempSync,readFileSync,writeFileSync,rmSync } from 'node:fs'
import { join,resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { command,type Target } from '@mirai/contracts'
import { Chats } from '../../apps/service/src/sessions/delegate'
import { createWorkspace } from '../../apps/service/src/workspaces/create'
import { Store } from '../../apps/service/src/storage/database'
import { startAssignment } from '../../apps/service/src/delegations/assign'
import { pendingQuestion } from '../../apps/service/src/delegations/questions'
import { claudeTransport } from '../fixtures/claudeTransport'

function mixed() {
  const root=mkdtempSync(join(tmpdir(),'mirai-mixed-')),store=new Store(join(root,'db'),'teste')
  const sdk=claudeTransport(),chats=new Chats(store,resolve('tests/fixtures/codex.mjs'),sdk)
  const send=(target:Target,text:string)=>chats.send(command('chat.send',target,{text}))
  vi.stubEnv('MIRAI_WORKSPACE_ROOT',root)
  const open=async(provider:string)=>(await createWorkspace(chats,command('workspace.create',{environmentId:'teste'},{title:'Atividade',selection:[],provider}))).target
  return {root,store,chats,send,open,close:()=>{chats.close();store.close();vi.unstubAllEnvs();rmSync(root,{recursive:true,force:true})}}
}

test('PORT-05 entrega resultado entre provedores nos dois sentidos',async()=>{
  for(const [origin,destination] of [['codex','claude'],['claude','codex']]) {
    const a=mixed()
    try {
      const primary=await a.open(origin)
      await a.send(primary,'delegar '+JSON.stringify({provider:destination,title:'Revisora',instruction:'pergunta do contrato'}))
      await expect.poll(()=>a.store.events(0).filter(e=>e.kind==='chat.question')).toHaveLength(1)
      const child=a.store.events(0).find(e=>e.kind==='chat.question')!.target
      expect(a.chats.session(child)).toMatchObject({provider:destination,parent:primary.sessionId,workspace:primary.workspaceId})
      const current=(await a.send(primary,'/new')).target as Target
      expect(current.sessionId).toBe(primary.sessionId)
      expect(current.conversationId).not.toBe(primary.conversationId)
      const question=pendingQuestion(a.store,child.conversationId!)!
      await a.chats.send(command('chat.answer',child,{requestId:question.requestId,text:'confirmação '+destination}))
      await expect.poll(()=>a.store.events(0).filter(e=>e.kind==='delivery.delivered')).toMatchObject([{target:current,
        payload:{delegationId:child.delegationId,source:{sessionId:child.sessionId}}}])
      const row=a.chats.session(current),adapter=await a.chats.connect(row)
      const external=await adapter.history(row.thread_id!)
      expect(JSON.stringify(external).split('Mirai · resultado')).toHaveLength(2)
      expect(a.store.events(0).filter(e=>e.kind==='chat.message' && e.payload.role==='result')).toMatchObject([{target:current,payload:{text:'confirmação '+destination}}])
    } finally {a.close()}
  }
})

test('PORT-06 mantém pergunta e autorização em delegação mista',async()=>{
  for(const [origin,destination] of [['codex','claude'],['claude','codex']]) {
    const a=mixed()
    try {
      const primary=await a.open(origin)
      const start=async(title:string,intent:string,provider:string)=>(await startAssignment(a.chats,command('assignment.start',primary,
        {title,intent,provider,instruction:'Ler arquivo'}))).target
      const writer=await start('Original','edit',origin),review=await start('Revisão','read',destination)
      const file=join(a.chats.session(review).cwd,'relato')
      writeFileSync(file,'original')
      const edit='arquivo '+JSON.stringify({operation:'write',path:'relato',content:'decisão humana'})
      const ask=async(target:Target,text:string)=>{
        const after=a.store.events(0).at(-1)!.sequence
        await a.send(target,text)
        await expect.poll(()=>{
          const events=a.store.events(after)
          const turn=events.findLast(e=>e.kind==='turn.started' && e.target.sessionId===target.sessionId)
          return !!turn && events.some(e=>e.kind==='turn.completed' && e.target.turnId===turn.target.turnId)
        }).toBe(true)
      }
      await ask(review,edit)
      expect(a.store.events(0).some(e=>e.target.sessionId===review.sessionId && String(e.payload.text).startsWith('Somente leitura'))).toBe(true)
      expect(readFileSync(file,'utf8')).toBe('original')
      await a.chats.access(command('assignment.promote',review))
      const conflict=a.store.events(0).findLast(e=>e.kind==='assignment.conflict')!
      expect(conflict.payload.blockers).toMatchObject([{target:writer}])
      await expect(a.chats.access(command('assignment.decide',review,{decision:'allow',token:'outra'}))).rejects.toThrow()
      expect(readFileSync(file,'utf8')).toBe('original')
      await a.chats.access(command('assignment.decide',review,{decision:'allow',token:conflict.payload.token}))
      await ask(review,edit)
      expect(readFileSync(file,'utf8')).toBe('decisão humana')
      await a.send(review,'pergunta do contrato')
      await expect.poll(()=>pendingQuestion(a.store,review.conversationId!)?.questions).toMatchObject([{question:'Qual o dado?'}])
      const foreign=await a.open(origin)
      await a.send(foreign,'encaminhar '+JSON.stringify({delegationId:review.delegationId,text:'alheia'}))
      await expect.poll(()=>a.store.events(0).some(e=>e.target.sessionId===foreign.sessionId && String(e.payload.text).includes('outra principal'))).toBe(true)
      await a.send(primary,'encaminhar '+JSON.stringify({delegationId:review.delegationId,text:'orientação correta'}))
      await expect.poll(()=>a.store.events(0).filter(e=>e.kind==='chat.answered')).toMatchObject([{target:{sessionId:review.sessionId}}])
      expect(a.store.events(0).filter(e=>e.payload.role==='user' && e.payload.text==='orientação correta')).toMatchObject([{target:review}])
    } finally {a.close()}
  }
})
