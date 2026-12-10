import { afterEach, expect, test, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, renameSync, unlinkSync, existsSync,readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { command,type Target } from '@mirai/contracts'
import { mkdirSync,symlinkSync } from 'node:fs'
import { assertNoLinuxMounts, removeActivityDisk } from '../../apps/service/src/lifecycle/removeActivityDisk'
import { CleanupScheduler } from '../../apps/service/src/lifecycle/scheduler'
import { queueCleanup,recoverCleanup } from '../../apps/service/src/lifecycle/remove'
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
    const t=await s.create('Memória'), other=await s.create('Outra atividade')
    await s.send(t,'observação inicial')
    await dispatch(s.store,command('memory.generate',t,{authorized:true}))
    await dispatch(s.store,command('memory.approve',t,{text:'Conclusão revisada'}))
    s.reopen()
    const archives=s.store.sql.prepare(`SELECT w.id,w.title,m.approved FROM workspaces w
      JOIN archived_workspaces a ON a.workspace_id=w.id JOIN activity_memory m ON m.workspace=w.id`).all()
    expect(archives).toEqual([{id:t.workspaceId,title:'Memória',approved:'Conclusão revisada'}])
    expect(await dispatch(s.store,command('memory.read',other))).toMatchObject({state:'none',approved:null})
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
    await dispatch(s.store,command('memory.generate',activity,{authorized:true,token:(await dispatch(s.store,command('archive.preview',activity))).token}))
    expect(await inspect()).toMatchObject([{id:tree.worktreeId,reason:expect.stringContaining('Memória')}])
    const clean=()=>dispatch(s.store,command('cleanup.confirm',activity,{confirmed:true,worktreeIds:[tree.worktreeId]}))
    const file=join(tree.path,'base.txt')
    const before=readFileSync(file)
    expect((await clean()).items).toEqual([{id:tree.worktreeId,state:'preserved',reason:expect.stringContaining('Memória')}])
    expect(readFileSync(file)).toEqual(before)
    expect(git(tree.path,'branch','--show-current')).toBe(tree.branch)
    await dispatch(s.store,command('memory.dismiss',activity))
    expect(await inspect()).toMatchObject([{id:tree.worktreeId,reason:null}])
    expect((await clean()).items).toEqual([{id:tree.worktreeId,state:'done',reason:null}])
    expect(existsSync(tree.path)).toBe(false)
  } finally {s.close()}
})

test('LIFE-09 preserva checkout ocupado ou com arquivo local',async()=>{
  const s=setup()
  let detach:(()=>void)|undefined
  try {
    const {activity,rows:[tree,local]}=await trees(s,['API','Web'])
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
    await s.send(activity,'aguardar liberação')
    await expect.poll(reason).toContain('Principal')
    const stale=command('worktree.remove',tree.target,{confirmed:true})
    expect((await dispatch(s.store,stale)).items).toMatchObject([{state:'preserved',reason:expect.stringContaining('Principal')}])
    writeFileSync(join(chatsFor(s.store).session(activity).cwd,'release-turn'),'fim')
    await expect.poll(reason).toBe(null)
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
    const file=join(local.path,'ignorado')
    writeFileSync(file,'configuração particular')
    const expected=[
      {id:tree.worktreeId,state:'preserved',reason:'Tarefa em uso: Revisão'},
      {id:local.worktreeId,state:'preserved',reason:'Trabalho local: ignorado'},
    ]
    const verifyFiles=()=>{
      expect(readFileSync(join(tree.path,'base.txt'),'utf8')).toBe('base\n')
      expect(readFileSync(file,'utf8')).toBe('configuração particular')
    }
    for(const [index,row] of [tree,local].entries()) {
      const result=await dispatch(s.store,command('worktree.remove',row.target,{confirmed:true}))
      expect(result.items).toEqual([expected[index]])
      verifyFiles()
    }

    await dispatch(s.store,command('workspace.archive',activity,{days:365,token:(await dispatch(s.store,command('archive.preview',activity))).token}))
    const manual=await dispatch(s.store,command('cleanup.confirm',activity,{confirmed:true,worktreeIds:[tree.worktreeId,local.worktreeId]}))
    expect(manual.items).toEqual(expected)
    verifyFiles()

    await dispatch(s.store,command('cleanup.setPolicy',activity,{days:1}))
    vi.useFakeTimers()
    vi.setSystemTime(Date.now()+day+1)
    detach=new CleanupScheduler(s.store).attach()
    vi.advanceTimersByTime(1)
    const automatic=()=>dispatch(s.store,command('cleanup.preview',activity)).then(result=>result.items)
    expect(await automatic()).toMatchObject(expected.map(row=>({id:row.id,lastAutomaticReason:row.reason})))
    verifyFiles()
    const counts=()=>['cleanup_jobs','events','operations'].map(table=>s.store.sql.prepare('SELECT count(*) AS n FROM '+table).get()!.n)
    const firstCheck=counts()
    vi.advanceTimersByTime(180000)
    expect(counts()).toEqual(firstCheck)
    verifyFiles()
    // Clear the first blocker between checks. A fresh preview must still report what the scheduler actually saw.
    unlinkSync(file)
    writeFileSync(join(local.path,'novo'),'trabalho mais recente')
    expect(await automatic()).toMatchObject([{}, {id:local.worktreeId,reason:'Trabalho local: novo',lastAutomaticReason:'Trabalho local: ignorado'}])
    vi.advanceTimersByTime(60000)
    detach();detach=undefined;vi.useRealTimers()
    s.reopen()
    expect(await automatic()).toMatchObject([
      {id:tree.worktreeId,lastAutomaticReason:'Tarefa em uso: Revisão'},
      {id:local.worktreeId,lastAutomaticReason:'Trabalho local: novo'},
    ])
    expect(readFileSync(join(local.path,'novo'),'utf8')).toBe('trabalho mais recente')
    unlinkSync(join(local.path,'novo'))
    vi.useFakeTimers()
    vi.setSystemTime(Date.now()+day+1)
    detach=new CleanupScheduler(s.store).attach()
    vi.advanceTimersByTime(1)
    expect(existsSync(local.path)).toBe(false)
    expect(readFileSync(join(tree.path,'base.txt'),'utf8')).toBe('base\n')
    detach();detach=undefined;vi.useRealTimers()
    await dispatch(s.store,command('assignment.end',job.target as Target))
    // The fixture provider keeps its own transcript in the checkout, so this file is local work too.
    expect(await reason()).toContain('Trabalho local')
    renameSync(tree.path,tree.path+'.movida')
    expect(await reason()).toContain('inspecionar')
  } finally {detach?.();vi.useRealTimers();s.close()}
})

test('LIFE-02 remove somente a inclusão e worktree selecionadas',async()=>{
  const s=setup()
  try {
    const {activity,rows:[api,web],selection}=await trees(s,['API','Web'])
    const other=await s.create('Outra',[selection[0]])
    const otherRow=async()=> ((await dispatch(s.store,command('workspace.projects',other))).projects as {state:string;path:string}[])[0]
    await expect.poll(async()=>(await otherRow()).state).toBe('Pronta')
    const req=command('worktree.remove',api.target,{confirmed:true})
    await expect(dispatch(s.store,command('worktree.remove',api.target))).rejects.toThrow('Confirme')
    await expect(dispatch(s.store,command('worktree.remove',{...api.target,workspaceId:other.workspaceId},{confirmed:true}))).rejects.toThrow()
    const result=await dispatch(s.store,req)
    expect(result.items).toMatchObject([{state:'done'}])
    expect(await dispatch(s.store,req)).toEqual(result)
    expect(existsSync(api.path)).toBe(false)
    expect(existsSync((await otherRow()).path)).toBe(true)
    expect(existsSync(web.path)).toBe(true)
    expect((await dispatch(s.store,command('workspace.selection',activity))).selection).toEqual([selection[1]])
    expect((await dispatch(s.store,command('catalog.list',activity))).projects).toHaveLength(2)
  } finally {s.close()}
})

test('LIFE-10 preserva branch clone notas chats e memória',async()=>{
  const s=setup()
  try {
    const {activity,rows:[tree]}=await trees(s,['API'])
    const root=chatsFor(s.store).session(activity).cwd, clone=join(s.dir,'API')
    writeFileSync(join(tree.path,'base.txt'),'resultado no Git')
    git(tree.path,'commit','-qam','resultado')
    const hash=git(tree.path,'rev-parse','HEAD')
    writeFileSync(join(clone,'base.txt'),'edição no clone')
    for(const file of ['nota.md','resultado.json']) writeFileSync(join(root,file),file)
    await s.send(activity,'discutimos o resultado')
    await dispatch(s.store,command('memory.generate',activity,{authorized:true,token:(await dispatch(s.store,command('archive.preview',activity))).token}))
    await dispatch(s.store,command('memory.approve',activity,{text:'Decisão registrada'}))
    const result=await dispatch(s.store,command('cleanup.confirm',activity,{confirmed:true,worktreeIds:[tree.worktreeId]}))
    expect(result.items).toMatchObject([{state:'done'}])
    expect(existsSync(tree.path)).toBe(false)
    expect(git(clone,'rev-parse',tree.branch)).toBe(hash)
    expect(git(clone,'branch','--show-current')).toBe('main')
    expect(readFileSync(join(clone,'base.txt'),'utf8')).toBe('edição no clone')
    for(const file of ['nota.md','resultado.json']) expect(readFileSync(join(root,file),'utf8')).toBe(file)
    expect(s.store.events(0).some(e=>e.target.workspaceId===activity.workspaceId && e.kind==='chat.message' && e.payload.text==='discutimos o resultado')).toBe(true)
    expect(await dispatch(s.store,command('memory.read',activity))).toMatchObject({approved:'Decisão registrada'})
  } finally {s.close()}
})

test('LIFE-14 retoma limpeza sem repetir a remoção',async()=>{
  const s=setup()
  try {
    const {activity,rows:[a,b,c]}=await trees(s,['API','Web','Jobs'])
    await dispatch(s.store,command('workspace.archive',activity,{days:365,token:(await dispatch(s.store,command('archive.preview',activity))).token}))
    const req=command('cleanup.confirm',activity,{confirmed:true,worktreeIds:[a.worktreeId,b.worktreeId,c.worktreeId]})
    queueCleanup(s.store,req)
    // Stop just after the first Git removal, before its SQLite commit.
    s.store.sql.exec("CREATE TRIGGER interrupt_cleanup BEFORE UPDATE OF state ON inclusions WHEN NEW.state='Recolhida' BEGIN SELECT RAISE(ABORT,'interrupção'); END")
    expect(()=>recoverCleanup(s.store)).toThrow('interrupção')
    expect(existsSync(a.path)).toBe(false)
    expect(existsSync(b.path)).toBe(true)
    writeFileSync(join(b.path,'ignorado'),'trabalho salvo após a prévia')
    s.reopen()
    s.store.sql.exec('DROP TRIGGER interrupt_cleanup')
    recoverCleanup(s.store)
    expect((await dispatch(s.store,req)).items).toEqual([
      {id:a.worktreeId,state:'done',reason:null},{id:b.worktreeId,state:'preserved',reason:expect.stringContaining('ignorado')},
      {id:c.worktreeId,state:'done',reason:null}])
    expect(readFileSync(join(b.path,'ignorado'),'utf8')).toBe('trabalho salvo após a prévia')
    expect(existsSync(c.path)).toBe(false)
    expect(s.store.events(0).filter(e=>e.kind==='worktree.removed')).toHaveLength(2)
  } finally {s.close()}
})

const day=86400000
test('LIFE-11 exige ativação e prazo para limpeza automática',async()=>{
  const s=setup()
  let detach:(()=>void)|undefined
  try {
    const {activity,rows:[tree]}=await trees(s,['API'])
    await dispatch(s.store,command('workspace.archive',activity,{days:365,token:(await dispatch(s.store,command('archive.preview',activity))).token}))
    expect(await dispatch(s.store,command('cleanup.policy',activity))).toEqual({days:null})
    for(const days of [0,-2,0.5,'7']) await expect(dispatch(s.store,command('cleanup.setPolicy',activity,{days}))).rejects.toThrow('prazo')
    vi.useFakeTimers();vi.setSystemTime(Date.now()+100*day)
    detach=new CleanupScheduler(s.store).attach()
    vi.advanceTimersByTime(60001)
    expect(existsSync(tree.path)).toBe(true)
    await dispatch(s.store,command('cleanup.setPolicy',activity,{days:7}))
    await dispatch(s.store,command('cleanup.setPolicy',activity,{days:null}))
    vi.advanceTimersByTime(60001)
    expect(existsSync(tree.path)).toBe(true)
  } finally {detach?.();vi.useRealTimers();s.close()}
})

test('LIFE-12 limpa somente elegíveis no vencimento',async()=>{
  const s=setup()
  let detach:(()=>void)|undefined
  try {
    const {activity,rows:[clean,dirty],selection}=await trees(s,['API','Web'])
    const active=await s.create('Em andamento',[selection[0]])
    const activeProject=async()=>((await dispatch(s.store,command('workspace.projects',active))).projects as {state:string;path:string}[])[0]
    await expect.poll(async()=>(await activeProject()).state).toBe('Pronta')
    writeFileSync(join(dirty.path,'ignorado'),'perfil')
    vi.useFakeTimers()
    await dispatch(s.store,command('workspace.archive',activity,{days:365,token:(await dispatch(s.store,command('archive.preview',activity))).token}))
    await dispatch(s.store,command('cleanup.setPolicy',activity,{days:3}))
    vi.setSystemTime(Date.now()+3*day-2)
    detach=new CleanupScheduler(s.store).attach()
    vi.advanceTimersByTime(1)
    expect(existsSync(clean.path)).toBe(true)
    vi.advanceTimersByTime(1)
    expect(existsSync(clean.path)).toBe(false)
    expect(existsSync((await activeProject()).path)).toBe(true)
    expect(readFileSync(join(dirty.path,'ignorado'),'utf8')).toBe('perfil')
    vi.advanceTimersByTime(60001)
    expect(s.store.events(0).filter(e=>e.kind==='worktree.removed')).toHaveLength(1)
  } finally {detach?.();vi.useRealTimers();s.close()}
})

test('LIFE-13 reavalia elegibilidade após prazo vencido fechado',async()=>{
  const s=setup()
  let detach:(()=>void)|undefined
  try {
    const {activity,rows:[dirty,clean]}=await trees(s,['API','Web'])
    vi.useFakeTimers()
    await dispatch(s.store,command('workspace.archive',activity,{days:365,token:(await dispatch(s.store,command('archive.preview',activity))).token}))
    await dispatch(s.store,command('cleanup.setPolicy',activity,{days:1}))
    const closeWindow=new CleanupScheduler(s.store).attach()
    vi.advanceTimersByTime(1)
    closeWindow()
    vi.advanceTimersByTime(day+1)
    expect(existsSync(dirty.path)).toBe(true)
    expect(existsSync(clean.path)).toBe(true)
    writeFileSync(join(dirty.path,'ignorado'),'durante o fechamento')
    s.reopen()
    detach=new CleanupScheduler(s.store).attach()
    vi.advanceTimersByTime(1)
    expect(readFileSync(join(dirty.path,'ignorado'),'utf8')).toBe('durante o fechamento')
    expect(existsSync(clean.path)).toBe(false)
    expect(await dispatch(s.store,command('cleanup.policy',activity))).toEqual({days:1})
  } finally {detach?.();vi.useRealTimers();s.close()}
})

test('WT21 ARCH-01.14 prévia identifica arquivo aberto alterações e branch sem merge',async()=>{
  const s=setup()
  try {
    const {activity,rows:[tree]}=await trees(s,['Web'])
    writeFileSync(join(tree.path,'sparse.txt'),'base')
    git(tree.path,'add','sparse.txt');git(tree.path,'commit','-qm','segundo arquivo')
    git(tree.path,'update-ref','refs/remotes/origin/main',git(tree.path,'rev-parse','HEAD'))
    git(tree.path,'update-index','--assume-unchanged','base.txt')
    git(tree.path,'update-index','--skip-worktree','sparse.txt')
    writeFileSync(join(tree.path,'base.txt'),'fora do status')
    writeFileSync(join(tree.path,'sparse.txt'),'edição omitida')
    const flags=git(tree.path,'ls-files','-v')
    expect(git(tree.path,'status','--porcelain')).toBe('')
    const indexPath=git(tree.path,'rev-parse','--path-format=absolute','--git-path','index')
    const index=readFileSync(indexPath)
    const flagged=await dispatch(s.store,command('archive.preview',activity))
    expect(flagged.issues).toEqual([
      {kind:'unchecked',name:'base.txt',project:tree.worktreeId},
      {kind:'unchecked',name:'sparse.txt',project:tree.worktreeId},
    ])
    await expect(dispatch(s.store,command('workspace.archive',activity))).rejects.toThrow('pendências')
    expect(readFileSync(indexPath)).toEqual(index)
    expect(git(tree.path,'ls-files','-v')).toBe(flags)
    git(tree.path,'update-index','--no-assume-unchanged','base.txt')
    git(tree.path,'commit','--allow-empty','-qm','pendente')
    writeFileSync(join(tree.path,'base.txt'),'editado')
    writeFileSync(join(tree.path,'novo.txt'),'novo')
    await dispatch(s.store,command('files.hold',tree.target,{editorId:'arquivo',path:'editor.txt'}))
    const preview=await dispatch(s.store,command('archive.preview',activity))
    expect(preview.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({kind:'file',name:'editor.txt'}),expect.objectContaining({kind:'change',name:'base.txt'}),
      expect.objectContaining({kind:'change',name:'novo.txt'}),expect.objectContaining({kind:'branch',name:tree.branch})]))
    git(tree.path,'update-ref','-d','refs/remotes/origin/main')
    expect((await dispatch(s.store,command('archive.preview',activity))).issues).toContainEqual(expect.objectContaining({kind:'inspection',name:'Web'}))
  } finally {s.close()}
})

test('WT22 ARCH-01.01 vencimento parte do instante do arquivamento',async()=>{
  const s=setup()
  try{
    const t=await s.create('Prazo'),instant=Date.UTC(2032,4,21,10,17,39,237)
    vi.useFakeTimers();vi.setSystemTime(instant)
    const r=await dispatch(s.store,command('workspace.archive',t))
    expect(r.archivedAt).toBe(instant)
    expect(r.expiresAt).toBe(instant+15*day)
  }finally{vi.useRealTimers();s.close()}
})
test('WT22 ARCH-01.02 restaurar cancela a geração agendada',async()=>{
  const s=setup()
  try{
    const t=await s.create('Restaurar'), req=command('workspace.archive',t,{days:2})
    const root=chatsFor(s.store).session(t).cwd
    const untouched=await s.create('Restaurada ativa'),activeRoot=chatsFor(s.store).session(untouched).cwd
    const instant=Date.UTC(2032,4,21,10,17,39,237)
    vi.useFakeTimers();vi.setSystemTime(instant)
    const first=await dispatch(s.store,req)
    const active=await dispatch(s.store,command('workspace.archive',untouched,{days:2}))
    await dispatch(s.store,command('workspace.restore',untouched,{generation:active.generation}))
    await dispatch(s.store,command('workspace.restore',t,{generation:first.generation}))
    expect(s.store.sql.prepare('SELECT * FROM archived_workspaces WHERE workspace_id=?').get(t.workspaceId!)).toBeUndefined()
    const second=await dispatch(s.store,command('workspace.archive',t,{days:3}))
    expect(second.generation).not.toBe(first.generation)
    await expect(dispatch(s.store,command('workspace.restore',t,{generation:first.generation}))).rejects.toThrow()
    new CleanupScheduler(s.store)
    vi.setSystemTime(instant+2*day);vi.advanceTimersByTime(1)
    expect(existsSync(activeRoot)).toBe(true);expect(existsSync(root)).toBe(true)
    expect(s.store.sql.prepare('SELECT generation,expires_at FROM archived_workspaces WHERE workspace_id=?').get(t.workspaceId!))
      .toEqual({generation:second.generation,expires_at:instant+3*day})
    vi.setSystemTime(instant+3*day);vi.advanceTimersByTime(60001)
    expect(existsSync(activeRoot)).toBe(true);expect(existsSync(root)).toBe(false)
  }finally{vi.useRealTimers();s.close()}
})
test('WT22 ARCH-01.07 prazo escolhido determina o vencimento individual',async()=>{
  const s=setup()
  try{
    const t=await s.create('Prazo próprio')
    const r=await dispatch(s.store,command('workspace.archive',t,{days:7}))
    expect(r.expiresAt).toBe(Number(r.archivedAt)+7*day)
  }finally{s.close()}
})
test('WT22 ARCH-01.19 confirmar encerra apenas terminais da atividade',async()=>{
  const s=setup()
  try{
    const a=await s.create('A'),b=await s.create('B')
    const shell=await dispatch(s.store,command('terminal.create',a))
    const neighbor=await dispatch(s.store,command('terminal.create',b))
    await expect(dispatch(s.store,command('workspace.archive',a))).rejects.toThrow('pendências')
    const {token}=await dispatch(s.store,command('archive.preview',a))
    await dispatch(s.store,command('workspace.archive',a,{token}))
    expect(()=>process.kill(Number(shell.pid),0)).toThrow()
    expect((await dispatch(s.store,command('terminal.list',b))).terminals).toMatchObject([{pid:neighbor.pid}])
    await dispatch(s.store,command('terminal.close',b,{id:neighbor.id}))
  }finally{s.close()}
})

test('WT23 protege montagens bind de mesmo dispositivo antes de excluir a atividade',()=>{
  const inventory=String.raw`40 1 8:2 / / rw - ext4 /dev/sda2 rw
41 40 8:2 /clone/documentos /mirai/atividade/dados\040do\040clone rw - ext4 /dev/sda2 rw`
  expect(()=>assertNoLinuxMounts('/mirai/atividade',inventory)).toThrow('dados do clone')
  expect(()=>assertNoLinuxMounts('/mirai/atividade/dados do clone',inventory)).toThrow('Volume independente')
  expect(()=>assertNoLinuxMounts('/mirai/atividade-2',inventory)).not.toThrow()
})

test('WT23 protege clone cadastrado dentro da atividade e pasta substituída',async()=>{
  const s=setup()
  try{
    const t=await s.create('Possui clone'),root=chatsFor(s.store).session(t).cwd
    await project(root,'Clone vital','local',req=>dispatch(s.store,req))
    const clone=join(root,'Clone vital'),before=git(clone,'rev-parse','HEAD')
    const archive=await dispatch(s.store,command('workspace.archive',t))
    expect(()=>removeActivityDisk(s.store,t.workspaceId!,String(archive.generation))).toThrow('clone')
    expect(git(clone,'rev-parse','HEAD')).toBe(before)
    expect(readFileSync(join(clone,'base.txt'),'utf8')).toBe('base\n')
    const other=await s.create('Troca'),original=chatsFor(s.store).session(other).cwd
    const archived=await dispatch(s.store,command('workspace.archive',other))
    renameSync(original,original+'.original');mkdirSync(original);writeFileSync(join(original,'vizinho'),'preservar')
    expect(()=>removeActivityDisk(s.store,other.workspaceId!,String(archived.generation))).toThrow('identidade')
    expect(readFileSync(join(original,'vizinho'),'utf8')).toBe('preservar')
  }finally{s.close()}
})
test('WT23 retoma depois dos efeitos Git e rename preservando branch e alvos de links',async()=>{
  const s=setup()
  try{
    const {activity,rows:[tree]}=await trees(s,['Web']),root=chatsFor(s.store).session(activity).cwd
    git(tree.path,'commit','--allow-empty','-qm','pendência local')
    const hash=git(tree.path,'rev-parse','HEAD'),clone=join(s.dir,'Web'),external=join(clone,'base.txt')
    symlinkSync(external,join(root,'apenas-link'))
    const {token}=await dispatch(s.store,command('archive.preview',activity))
    const {generation}=await dispatch(s.store,command('workspace.archive',activity,{token}))
    const remove=()=>removeActivityDisk(s.store,activity.workspaceId!,String(generation))
    for(const step of ['moving','removing','disk-done']){
      s.store.sql.exec(`CREATE TRIGGER interrupt BEFORE UPDATE OF step ON workspace_deletions WHEN NEW.step='${step}' BEGIN SELECT RAISE(ABORT,'interrupção'); END`)
      expect(remove).toThrow('interrupção')
      s.store.sql.exec('DROP TRIGGER interrupt')
      s.reopen()
    }
    remove();expect(existsSync(root)).toBe(false)
    expect(readFileSync(external,'utf8')).toBe('base\n');expect(git(clone,'rev-parse',tree.branch)).toBe(hash)
  }finally{s.close()}
})

test('WT24 ARCH-01.04 exclusão manual conclui antes do vencimento',async()=>{
  const s=setup()
  try{
    const global=(await dispatch(s.store,command('global.open',{environmentId:'local'}))).target as Target
    const req=command('global.create',global,{title:'Exclusão manual',selection:[],objective:'secreto-atividade-teste'})
    const {target,path}=await dispatch(s.store,req),t=target as Target
    const b=await s.create('Outra')
    await s.send(b,'conversa vizinha');await s.send(global,'global independente')
    await s.send(t,'exclusivo');const reset=(await s.send(t,'/new')).target as Target
    await dispatch(s.store,command('assignment.start',reset,{title:'Revisão',instruction:'resultado exclusivo'}))
    const {token}=await dispatch(s.store,command('archive.preview',t))
    const r=await dispatch(s.store,command('memory.generate',reset,{authorized:true,days:30,token}))
    expect(r.state).toBe('review')
    const {generation,expires_at}=s.store.sql.prepare('SELECT * FROM archived_workspaces WHERE workspace_id=?').get(t.workspaceId!)!
    expect(Number(expires_at)).toBeGreaterThan(Date.now())
    const deletion=command('workspace.delete',t,{generation})
    expect(await dispatch(s.store,deletion)).toEqual({deleted:true})
    expect(await dispatch(s.store,deletion)).toEqual({deleted:true})
    expect(existsSync(String(path))).toBe(false)
    for(const table of ['previous_conversations','assignments','activity_memory','chat_deliveries'])expect(s.store.sql.prepare('SELECT * FROM '+table).all()).toEqual([])
    expect(s.store.sql.prepare('SELECT * FROM chat_sessions WHERE workspace=?').all(t.workspaceId!)).toEqual([])
    expect(s.store.events(0).filter(e=>e.target.workspaceId===t.workspaceId).map(e=>e.kind)).toEqual(['workspace.deleted'])
    expect(s.store.events(0).map(e=>e.payload.text)).toEqual(expect.arrayContaining(['conversa vizinha','global independente']))
    expect(JSON.stringify(s.store.sql.prepare('SELECT * FROM operations').all())).not.toContain('secreto-atividade-teste')
    await expect(dispatch(s.store,req)).rejects.toThrow('excluída')
  }finally{s.close()}
})

test.each([
  ['10','remoção manual e por prazo apaga a raiz e checkouts'],
  ['11','remoção manual e por prazo expurga conversas da atividade'],
  ['12','clone original conserva arquivos branch e mudanças locais'],
  ['13','todas as referências de branches mantêm o mesmo commit'],
  ['17','pendências aceitas permitem exclusão manual e automática'],
])('WT25 ARCH-01.%s %s',async()=>{
  for(const automatic of [false,true]){
    const s=setup()
    try{
      const {activity,rows:[tree]}=await trees(s,['API'])
      const root=chatsFor(s.store).session(activity).cwd,clone=join(s.dir,'API')
      git(tree.path,'commit','--allow-empty','-qm','não integrado')
      writeFileSync(join(tree.path,'novo'),'pendência')
      writeFileSync(join(clone,'base.txt'),'edição local')
      writeFileSync(join(root,'arquivos'),'conteúdo')
      const refs=git(clone,'for-each-ref','--format=%(refname) %(objectname)'),branch=git(clone,'branch','--show-current')
      const preview=await dispatch(s.store,command('archive.preview',activity))
      expect(preview.issues).toContainEqual(expect.objectContaining({name:'novo'}))
      const r=await dispatch(s.store,command('workspace.archive',activity,{days:1,token:preview.token}))
      if(automatic){
        vi.useFakeTimers();vi.setSystemTime(Number(r.expiresAt)-2)
        const manager=new CleanupScheduler(s.store)
        const detach=manager.attach();vi.advanceTimersByTime(1);detach()
        expect(existsSync(root)).toBe(true)
        vi.advanceTimersByTime(2)
      }else await dispatch(s.store,command('workspace.delete',activity,{generation:r.generation}))
      expect(existsSync(root)).toBe(false);expect(existsSync(tree.path)).toBe(false)
      expect(s.store.sql.prepare('SELECT id FROM chat_sessions WHERE workspace=?').all(activity.workspaceId!)).toEqual([])
      expect(s.store.events(0).filter(e=>e.target.workspaceId===activity.workspaceId).map(e=>e.kind)).toEqual(['workspace.deleted'])
      expect(git(clone,'for-each-ref','--format=%(refname) %(objectname)')).toBe(refs)
      expect(git(clone,'branch','--show-current')).toBe(branch)
      expect(readFileSync(join(clone,'base.txt'),'utf8')).toBe('edição local')
    }finally{vi.useRealTimers();s.close()}
  }
})
test('WT25 serviço iniciado sem cliente exclui vencida e mantém arquivamento legado sem prazo',async()=>{
  const s=setup()
  try{
    const a=await s.create('Vencida'),b=await s.create('Legada')
    const path=chatsFor(s.store).session(a).cwd,legacy=chatsFor(s.store).session(b).cwd
    const r=await dispatch(s.store,command('workspace.archive',a,{days:1}))
    await dispatch(s.store,command('workspace.archive',b))
    s.store.sql.prepare('UPDATE archived_workspaces SET expires_at=NULL WHERE workspace_id=?').run(b.workspaceId!)
    s.reopen();vi.useFakeTimers();vi.setSystemTime(Number(r.expiresAt)+day)
    new CleanupScheduler(s.store);vi.advanceTimersByTime(1)
    expect(existsSync(path)).toBe(false);expect(existsSync(legacy)).toBe(true)
  }finally{vi.useRealTimers();s.close()}
})
