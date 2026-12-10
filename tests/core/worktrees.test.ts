import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, renameSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { command, type Target } from '@mirai/contracts'
import { dispatch, chatsFor } from '../../apps/service/src/commands'
import { Store } from '../../apps/service/src/storage/database'

const target = {environmentId:'local'}
function git(cwd:string,...args:string[]) {
  return execFileSync('git',['-C',cwd,'-c','user.name=Mirai','-c','user.email=mirai@example.test',...args],{encoding:'utf8'}).trim()
}
function fixture() {
  const dir = mkdtempSync(join(tmpdir(),'mirai-worktree-'))
  vi.stubEnv('MIRAI_WORKSPACE_ROOT',join(dir,'activities'))
  vi.stubEnv('MIRAI_CODEX_PATH',resolve('tests/fixtures/codex.mjs'))
  const store = new Store(join(dir,'db'),target.environmentId)
  async function project(name:string) {
    const path = join(dir,name)
    execFileSync('git',['init','-q','-b','main',path])
    const result = await dispatch(store,command('project.save',target,{name,path,reference:'origin/main'}))
    return {projectId:String(result.id),reference:'origin/main'}
  }
  async function create(selection:unknown[],title='Atividade') {
    return (await dispatch(store,command('workspace.create',target,{title,selection}))).target as Target
  }
  function row(activity:Target,projectId:string) {
    return store.sql.prepare(`SELECT w.*,i.state FROM worktrees w JOIN inclusions i USING(workspace_id,project_id)
      WHERE w.workspace_id=? AND w.project_id=?`).get(activity.workspaceId!,projectId)!
  }
  return {dir,store,project,create,row,close() { chatsFor(store).close(); store.close(); rmSync(dir,{recursive:true,force:true}) }}
}
afterEach(()=>vi.unstubAllEnvs())

test('TREE-01 inicia todos os repos ao confirmar',async()=>{
  const f = fixture()
  try {
    const selected = await Promise.all(['Um','Dois','Três','Quatro','Cinco'].map(f.project))
    git(join(f.dir,'Um'),'commit','-q','--allow-empty','-m','local')
    const activity = await f.create([...selected,selected[1]])
    const started = f.store.events(0).filter(e=>e.target.workspaceId===activity.workspaceId && e.kind==='worktree.started')
    expect(started.map(e=>e.target.projectId).sort()).toEqual(selected.map(s=>s.projectId).sort())
    await expect.poll(()=>f.row(activity,selected[0].projectId).state).toBe('AguardaEscolha')
    const sixth = await f.project('Seis')
    await dispatch(f.store,command('workspace.addProjects',activity,{selection:[sixth]}))
    expect(f.store.sql.prepare('SELECT state FROM inclusions WHERE project_id=?').get(selected[0].projectId)?.state).toBe('AguardaEscolha')
    expect(f.store.events(0).filter(e=>e.kind==='worktree.started' && e.target.projectId===sixth.projectId)).toHaveLength(1)
  } finally { f.close() }
})

test('TREE-02 deduplica inclusão e worktree concorrentes',async()=>{
  const f = fixture()
  try {
    const activity = await f.create([])
    const project = await f.project('API')
    const add = () => dispatch(f.store,command('workspace.addProjects',activity,{selection:[project,project]}))
    await Promise.all([add(),add()])
    expect((await dispatch(f.store,command('workspace.selection',activity))).selection).toEqual([project])
    expect(f.store.sql.prepare('SELECT project_id FROM worktrees').all()).toEqual([{project_id:project.projectId}])
    expect(f.store.events(0).filter(e=>e.kind==='worktree.started')).toHaveLength(1)
  } finally { f.close() }
})

test('resolve o remoto atualizado e fixa o commit local somente após escolha explícita',async()=>{
  const f = fixture()
  try {
    const online = await f.project('Online')
    const offline = await f.project('Offline')
    const missing = await f.project('Ausente')
    const repo = join(f.dir,'Online'), local = join(f.dir,'Offline')
    git(repo,'commit','-q','--allow-empty','-m','primeiro')
    const remote = join(f.dir,'upstream.git')
    git(f.dir,'clone','-q','--bare',repo,remote)
    git(repo,'remote','add','origin',remote)
    const producer = join(f.dir,'producer')
    git(f.dir,'clone','-q',remote,producer)
    git(producer,'commit','-q','--allow-empty','-m','remoto novo')
    git(producer,'push','-q','origin','main')
    git(local,'commit','-q','--allow-empty','-m','local')
    const shown = git(local,'rev-parse','HEAD')
    const activity = await f.create([online,offline,missing])
    await expect.poll(()=>f.row(activity,online.projectId).commit_id).toBe(git(producer,'rev-parse','HEAD'))
    await expect.poll(()=>f.row(activity,offline.projectId).state).toBe('AguardaEscolha')
    expect(f.row(activity,offline.projectId)).toMatchObject({local_commit:shown,commit_id:null})
    await expect.poll(()=>f.row(activity,missing.projectId).state).toBe('Falhou')
    git(local,'commit','-q','--allow-empty','-m','outra versão')
    const choice = {...activity,projectId:offline.projectId}
    await expect(dispatch(f.store,command('worktree.useLocal',choice,{commit:git(local,'rev-parse','HEAD')}))).rejects.toThrow()
    await dispatch(f.store,command('worktree.useLocal',choice,{commit:shown}))
    expect(f.row(activity,offline.projectId).commit_id).toBe(shown)
    renameSync(remote,join(f.dir,'moved.git'))
    git(join(f.dir,'Ausente'),'remote','add','origin',join(f.dir,'moved.git'))
    await dispatch(f.store,command('worktree.retry',{...activity,projectId:missing.projectId}))
    await expect.poll(()=>f.row(activity,missing.projectId).commit_id).toBe(git(producer,'rev-parse','HEAD'))
  } finally { f.close() }
})
