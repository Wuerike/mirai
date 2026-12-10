import { afterEach, expect, test, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, renameSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { command,type Target } from '@mirai/contracts'
import { git,project } from '../fixtures/lifecycle'
import { releaseFiles } from '../../apps/service/src/files/use'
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
    dir,
    store:new Store(file,env.environmentId),
    async create(title:string,selection:unknown[]=[]) { return (await dispatch(state.store,command('workspace.create',env,{title,selection}))).target as Target },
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

type ActivityFixture=ReturnType<typeof setup>
async function trees(s:ActivityFixture,names:string[]) {
  const selection=[]
  for(const name of names) selection.push(await project(s.dir,name,'local',req=>dispatch(s.store,req)))
  const activity=await s.create('Investigação',selection)
  const list=async()=> (await dispatch(s.store,command('workspace.projects',activity))).projects as {worktreeId:string;projectId:string;path:string;state:string;branch:string}[]
  await expect.poll(async()=>(await list()).map(row=>row.state)).toEqual(names.map(()=>'Pronta'))
  return {activity,selection,rows:(await list()).map(row=>({...row,target:{...activity,projectId:row.projectId,worktreeId:row.worktreeId}}))}
}

test('LIFE-07 protege worktrees durante revisão da memória',async()=>{
  const s=setup()
  try {
    const {activity,rows:[tree]}=await trees(s,['Web'])
    const inspect=async()=> (await dispatch(s.store,command('cleanup.preview',tree.target))).items
    await dispatch(s.store,command('memory.generate',activity,{authorized:true}))
    expect(await inspect()).toMatchObject([{id:tree.worktreeId,reason:expect.stringContaining('Memória')}])
    await dispatch(s.store,command('memory.dismiss',activity))
    expect(await inspect()).toMatchObject([{id:tree.worktreeId,reason:null}])
  } finally {s.close()}
})

test('LIFE-09 preserva checkout ocupado ou com arquivo local',async()=>{
  const s=setup()
  try {
    const {activity,rows:[tree]}=await trees(s,['API'])
    const reason=async()=>((await dispatch(s.store,command('cleanup.preview',tree.target))).items as {reason:string|null}[])[0].reason
    expect(await reason()).toBe(null)
    writeFileSync(join(tree.path,'base.txt'),'editado')
    expect(await reason()).toContain('base.txt')
    git(tree.path,'add','base.txt')
    expect(await reason()).toContain('base.txt')
    git(tree.path,'restore','--staged','base.txt');git(tree.path,'restore','base.txt')
    for(const file of ['novo','ignorado']) {
      writeFileSync(join(tree.path,file),'preservar')
      expect(await reason()).toContain(file)
      unlinkSync(join(tree.path,file))
    }
    const owner={}
    await dispatch(s.store,command('files.hold',tree.target,{editorId:'editor',path:'base.txt'}),owner)
    expect(await reason()).toContain('Arquivo em uso: base.txt')
    releaseFiles(s.store,owner)
    const terminal=await dispatch(s.store,command('terminal.open',tree.target))
    expect(await reason()).toContain('Terminal')
    await dispatch(s.store,command('terminal.close',tree.target,{id:terminal.id}))
    await expect.poll(reason).toBe(null)
    const job=await dispatch(s.store,command('assignment.start',activity,{title:'Revisão',instruction:'Verificar',intent:'read',worktreeIds:[tree.worktreeId]}))
    expect(await reason()).toContain('Tarefa em uso: Revisão')
    await dispatch(s.store,command('assignment.end',job.target as Target))
    // The fixture provider keeps its own transcript in the checkout, so this file is local work too.
    expect(await reason()).toContain('Trabalho local')
    renameSync(tree.path,tree.path+'.movida')
    expect(await reason()).toContain('inspecionar')
  } finally {s.close()}
})
