import { test, expect, vi } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { command,type Target,type Data } from '@mirai/contracts'
import { Store } from '../../apps/service/src/storage/database'
import { chatsFor,dispatch } from '../../apps/service/src/commands'
import { readyTrees } from '../../apps/service/src/delegations/assign'

async function activity(count=1) {
  const root=mkdtempSync(join(tmpdir(),'mirai-assign-')), env={environmentId:'test'}
  vi.stubEnv('MIRAI_WORKSPACE_ROOT',join(root,'activities'));vi.stubEnv('MIRAI_CODEX_PATH',resolve('tests/fixtures/codex.mjs'))
  const state={store:new Store(join(root,'db'),'test')}
  const run=(action:string,target:Target,payload:Data={})=>dispatch(state.store,command(action,target,payload))
  const selection=[]
  for(let n=0;n<count;n++) {
    const name='App '+n,path=join(root,name)
    execFileSync('git',['init','-q','-b','main',path])
    execFileSync('git',['-C',path,'-c','user.name=Mirai','-c','user.email=mirai@example.test','commit','--allow-empty','-qm','base'])
    execFileSync('git',['clone','--bare','-q',path,path+'.git']);execFileSync('git',['-C',path,'remote','add','origin',path+'.git'])
    execFileSync('git',['-C',path,'fetch','-q','origin'])
    const {id}=await run('project.save',env,{name,path,reference:'origin/main'})
    selection.push({projectId:id,reference:'origin/main'})
  }
  const target=(await run('workspace.create',env,{title:'Atividade',selection})).target as Target
  await expect.poll(()=>readyTrees(chatsFor(state.store),target.workspaceId!)).toHaveLength(count)
  const trees=readyTrees(chatsFor(state.store),target.workspaceId!)
  const start=async(title:string,intent:string,ids:string[],instruction:string)=>(await run('assignment.start',target,{title,intent,worktreeIds:ids,instruction})).target as Target
  const reopen=()=>{chatsFor(state.store).close();state.store.close();state.store=new Store(join(root,'db'),'test')}
  return {state,run,target,trees,start,reopen,close:()=>{chatsFor(state.store).close();state.store.close();vi.unstubAllEnvs();rmSync(root,{recursive:true,force:true})}}
}

test('DEL-02 vincula intenção e destino ao mesmo workspace',async()=>{
  const a=await activity()
  try {
    const [tree]=a.trees
    const child=await a.start('Rever API','read',[tree.id],'Examinar respostas')
    const root=await a.start('Contexto','read',[],'Ler notas')
    expect(chatsFor(a.state.store).session(child)).toMatchObject({cwd:tree.path,workspace:a.target.workspaceId,parent:a.target.sessionId})
    expect(chatsFor(a.state.store).session(root).cwd).toBe(chatsFor(a.state.store).session(a.target).cwd)
    expect(a.state.store.events(0).find(e=>e.kind==='assignment.updated' && e.target.delegationId===child.delegationId)?.payload)
      .toMatchObject({goal:'Examinar respostas',intent:'read',trees:[tree],state:'active'})
    const other=(await a.run('workspace.create',{environmentId:'test'},{title:'Outra',selection:[]})).target as Target
    await expect(a.run('assignment.start',other,{title:'Invasora',instruction:'Outro checkout',worktreeIds:[tree.id]})).rejects.toThrow(/indisponível/)
  } finally {a.close()}
})

test('DEL-12 conserva resultado na delegação após reset',async()=>{
  const a=await activity(0)
  try {
    const child=await a.start('Pesquisa','read',[],'pergunta do contrato')
    await expect.poll(()=>a.state.store.events(0).some(e=>e.kind==='chat.question')).toBe(true)
    const current=(await a.run('chat.send',a.target,{text:'/new'})).target as Target
    await a.run('chat.send',child,{text:'prova-azul'})
    await expect.poll(()=>a.state.store.events(0).filter(e=>e.kind==='delivery.delivered')).toMatchObject([{target:current,payload:{delegationId:child.delegationId}}])
    expect(a.state.store.events(0).filter(e=>e.kind==='delivery.queued')).toMatchObject([{target:child,payload:{destination:current}}])
    expect(a.state.store.events(0).findLast(e=>e.kind==='assignment.updated')?.payload.state).toBe('completed')
  } finally {a.close()}
})

import { pendingQuestion } from '../../apps/service/src/delegations/questions'

test('DEL-05 encaminha à mesma sessão da resposta direta',async()=>{
  const a=await activity(0)
  try {
    const child=await a.start('Dúvida','read',[],'pergunta do contrato')
    const other=await a.start('Observadora','read',[],'Observar')
    await expect.poll(()=>pendingQuestion(a.state.store,child.conversationId!)?.questions).toMatchObject([{question:'Qual o dado?'}])
    a.reopen()
    expect(pendingQuestion(a.state.store,child.conversationId!)?.requestId).toBe('question')
    await a.run('chat.answer',child,{requestId:'question',text:'orientação direta'})
    expect(pendingQuestion(a.state.store,child.conversationId!)).toBeUndefined()
    await a.run('chat.send',child,{text:'pergunta do contrato'})
    await expect.poll(()=>pendingQuestion(a.state.store,child.conversationId!)?.requestId).toBe('question')
    const foreign=(await a.run('workspace.create',{environmentId:'test'},{title:'Outra',selection:[]})).target as Target
    await expect(a.run('assignment.forward',foreign,{delegationId:child.delegationId,text:'intrusa'})).rejects.toThrow(/outra principal/)
    await a.run('chat.send',a.target,{text:'encaminhar '+JSON.stringify({delegationId:child.delegationId,text:'orientação encaminhada'})})
    await expect.poll(()=>a.state.store.events(0).filter(e=>e.kind==='chat.answered' && e.target.sessionId===child.sessionId)).toHaveLength(2)
    const answers=a.state.store.events(0).filter(e=>e.kind==='chat.message' && e.payload.role==='user' && String(e.payload.text).startsWith('orientação'))
    expect(answers.map(e=>[e.target,e.payload.text])).toEqual([[child,'orientação direta'],[child,'orientação encaminhada']])
    await expect.poll(()=>a.state.store.events(0).find(e=>e.kind==='delivery.queued' && e.target.sessionId===child.sessionId)?.payload.text).toBe('orientação encaminhada')
    expect(a.state.store.events(0).filter(e=>e.target.sessionId===other.sessionId && e.kind==='chat.answered')).toEqual([])
  } finally {a.close()}
})

import { existsSync,readFileSync,writeFileSync } from 'node:fs'
import { userInfo } from 'node:os'

test('DEL-06 permite revisão durante outra edição',async()=>{
  const a=await activity(),[tree]=a.trees
  try {
    const writer=await a.start('Original','edit',[tree.id],'Trabalhar')
    const reader=await a.start('Revisar','read',[tree.id],'Revisar')
    writeFileSync(join(tree.path,'codigo'),'original')
    for (let i=0;i<2;i++) {
      if (i) a.reopen()
      await a.run('chat.send',reader,{text:'arquivo '+JSON.stringify({operation:'read',path:'codigo'})})
      await expect.poll(()=>a.state.store.events(0).filter(e=>e.target.sessionId===reader.sessionId && e.payload.role==='assistant' && String(e.payload.text).includes('"content":"original"')).length).toBe(i+1)
      const session=chatsFor(a.state.store).session(reader),thread=JSON.parse(readFileSync(join(tree.path,session.thread_id+'.json'),'utf8'))
      expect(thread.policy).toMatchObject({sandbox:'read-only',approvalPolicy:'never',config:{features:{shell_tool:false,multi_agent:false,apps:false,plugins:false},mcp_servers:{external:{enabled:false}}}})
      await a.run('chat.send',reader,{text:'arquivo '+JSON.stringify({operation:'write',path:'codigo',content:'indevida'})})
      await expect.poll(()=>a.state.store.events(0).filter(e=>e.target.sessionId===reader.sessionId && String(e.payload.text).startsWith('Somente leitura')).length).toBe(i+1)
      expect(readFileSync(join(tree.path,'codigo'),'utf8')).toBe('original')
    }
    expect(a.state.store.sql.prepare('SELECT job FROM write_reservations').all()).toEqual([{job:writer.delegationId}])
  } finally {a.close()}
})

test('DEL-10 registra quem autorizou antes da escrita',async()=>{
  const a=await activity(2), [first,second]=a.trees,ids=[first.id,second.id]
  try {
    const goal='arquivo '+JSON.stringify({operation:'write',path:'segunda',content:'autorizada'})
    const [writer,other]=await Promise.all([a.start('Original','edit',ids,'Trabalhar'),a.start('Segunda','edit',[...ids].reverse(),goal)])
    const conflicts=a.state.store.events(0).filter(e=>e.kind==='assignment.conflict')
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0].target).toEqual(other)
    const expectedBlockers=[first,second].map(({id,name,path})=>({tree:{id,name,path},goal:'Trabalhar',title:'Original',target:writer}))
    expect(conflicts[0].payload.goal).toBe(goal)
    expect(conflicts[0].payload.blockers).toHaveLength(2)
    expect(conflicts[0].payload.blockers).toEqual(expect.arrayContaining(expectedBlockers))
    expect(a.state.store.events(0).some(e=>e.kind==='turn.started' && e.target.sessionId===other.sessionId)).toBe(false)
    expect(chatsFor(a.state.store).session(other).thread_id).toBeNull()
    expect(existsSync(join(second.path,'segunda'))).toBe(false)
    a.reopen()
    expect(a.state.store.sql.prepare('SELECT job FROM write_reservations').all()).toEqual([{job:writer.delegationId},{job:writer.delegationId}])
    await expect(a.run('assignment.decide',other,{decision:'allow',token:'velho'})).rejects.toThrow(/desatualizada/)
    expect(a.state.store.sql.prepare('SELECT * FROM edit_authorizations').all()).toEqual([])
    expect(existsSync(join(second.path,'segunda'))).toBe(false)
    const decision=command('assignment.decide',other,{decision:'allow',token:conflicts[0].payload.token})
    const before=Date.now()
    await dispatch(a.state.store,decision)
    await expect.poll(()=>existsSync(join(second.path,'segunda'))).toBe(true)
    const written=JSON.stringify({path:join(second.path,'segunda')})
    await expect.poll(()=>a.state.store.events(0).some(e=>e.target.sessionId===other.sessionId && e.payload.role==='assistant' && e.payload.text===written)).toBe(true)
    const events=a.state.store.events(0), approved=events.find(e=>e.kind==='assignment.authorized')!
    expect(approved.target).toEqual(other)
    expect(approved.operationId).toBe(decision.operationId)
    expect(approved.payload.blockers).toEqual(conflicts[0].payload.blockers)
    expect(approved.payload.time).toBeGreaterThanOrEqual(before)
    expect(approved.payload.time).toBeLessThanOrEqual(Date.now())
    const [audit]=a.state.store.sql.prepare('SELECT * FROM edit_authorizations').all()
    expect({...audit,blockers:JSON.parse(String(audit.blockers))}).toEqual({id:decision.operationId,job:other.delegationId,
      actor:userInfo().username,time:approved.payload.time,blockers:conflicts[0].payload.blockers})
    const actualReservations=a.state.store.sql.prepare('SELECT tree,job FROM write_reservations').all()
    expect(actualReservations).toHaveLength(4)
    expect(actualReservations).toEqual(expect.arrayContaining(ids.flatMap(tree=>[writer,other].map(t=>({tree,job:t.delegationId})))))
    const timeline=events.filter(e=>e.target.delegationId===other.delegationId &&
      (e.kind==='assignment.conflict' || e.kind==='assignment.authorized' || e.kind==='assignment.updated' || e.kind==='turn.started' ||
        (e.kind==='chat.message' && [goal,written].includes(String(e.payload.text)))))
    expect(timeline.map(e=>[e.kind,e.payload.state ?? e.payload.role])).toEqual([
      ['assignment.conflict',undefined],['assignment.updated','blocked'],['assignment.authorized',undefined],
      ['assignment.updated','active'],['chat.message','user'],['turn.started',undefined],['chat.message','assistant'],
    ])
    expect(approved.payload).toMatchObject({actor:userInfo().username,delegationId:other.delegationId,time:expect.any(Number),
      blockers:expect.arrayContaining([{tree:{id:first.id,name:first.name,path:first.path},goal:'Trabalhar',title:'Original',target:writer}])})
    expect(events.find(e=>e.target.sessionId===other.sessionId && e.kind==='turn.started')!.sequence).toBeGreaterThan(approved.sequence)
    expect(readFileSync(join(second.path,'segunda'),'utf8')).toBe('autorizada')
    expect(existsSync(join(first.path,'segunda'))).toBe(false)
    await a.run('chat.send',other,{text:'concluir feito'})
    await expect.poll(()=>a.state.store.sql.prepare('SELECT count(*) AS n FROM write_reservations WHERE job=?').get(other.delegationId!)?.n).toBe(0)
    await a.run('assignment.end',writer)
    expect(a.state.store.sql.prepare('SELECT * FROM write_reservations').all()).toEqual([])
  } finally {a.close()}
})

test('WT4 AGENT-01.03 segunda delegada aguarda autorização antes de escrever',async()=>{
  const a=await activity(),[tree]=a.trees
  try {
    const file=join(tree.path,'disputa.txt')
    const start=async(title:string,intent:string,goal:string)=>(await a.run('assignment.start',a.target,{
      title,intent,instruction:goal,accessMode:'full-access',worktreeIds:[tree.id]
    })).target as Target
    const goal=(content:string)=>'native-write '+JSON.stringify({path:'disputa.txt',content})
    const first=await start('Primeira','edit',goal('primeira'))
    await expect.poll(()=>existsSync(file)&&readFileSync(file,'utf8')).toBe('primeira')
    const second=await start('Segunda','edit',goal('segunda'))
    const dispute=(target:Target)=>a.state.store.events(0).findLast(e=>e.kind==='assignment.conflict' && e.target.sessionId===target.sessionId)!
    expect(dispute(second).payload.blockers).toMatchObject([{target:first,tree:{id:tree.id}}])
    a.reopen()
    await expect(chatsFor(a.state.store).reconnect(second)).rejects.toThrow(/indisponível|bloqueada/)
    await expect(a.run('chat.send',second,{text:goal('antes')})).rejects.toThrow()
    expect(readFileSync(file,'utf8')).toBe('primeira')
    await a.run('assignment.decide',second,{decision:'deny',token:dispute(second).payload.token})
    expect(chatsFor(a.state.store).session(second).thread_id).toBeNull()
    const review=await start('Revisora','read',goal('revisão'))
    const thread=chatsFor(a.state.store).session(review).thread_id
    await a.run('assignment.promote',review)
    await a.run('chat.send',review,{text:goal('durante')})
    expect(readFileSync(file,'utf8')).toBe('primeira')
    a.reopen()
    await a.run('assignment.decide',review,{decision:'allow',token:dispute(review).payload.token})
    await a.run('chat.send',review,{text:goal('autorizada')})
    await expect.poll(()=>readFileSync(file,'utf8')).toBe('autorizada')
    expect(chatsFor(a.state.store).session(review).thread_id).toBe(thread)
    await a.run('assignment.end',review)
    await expect(chatsFor(a.state.store).reconnect(review)).rejects.toThrow()
  } finally {a.close()}
})
