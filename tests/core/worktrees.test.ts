import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { command, type Target } from '@mirai/contracts'
import { dispatch, chatsFor } from '../../apps/service/src/commands'
import { Store } from '../../apps/service/src/storage/database'

const target = {environmentId:'local'}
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
  return {dir,store,project,create,close() { chatsFor(store).close(); store.close(); rmSync(dir,{recursive:true,force:true}) }}
}
afterEach(()=>vi.unstubAllEnvs())

test('TREE-01 inicia todos os repos ao confirmar',async()=>{
  const f = fixture()
  try {
    const selected = await Promise.all(['Um','Dois','Três','Quatro','Cinco'].map(f.project))
    const activity = await f.create([...selected,selected[1]])
    const started = f.store.events(0).filter(e=>e.target.workspaceId===activity.workspaceId && e.kind==='worktree.started')
    expect(started.map(e=>e.target.projectId).sort()).toEqual(selected.map(s=>s.projectId).sort())
    f.store.sql.prepare("UPDATE inclusions SET state='AguardaEscolha' WHERE project_id=?").run(selected[0].projectId)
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
