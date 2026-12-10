import {trackBranch} from '../fixtures/catalog'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, renameSync, readFileSync, writeFileSync, mkdirSync, symlinkSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { command, type Target } from '@mirai/contracts'
import { dispatch, chatsFor } from '../../apps/service/src/commands'
import { recoverPreparations } from '../../apps/service/src/worktrees/prepare'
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
    const dropTracking=trackBranch(path,'origin/main')
    const result = await dispatch(store,command('project.save',target,{name,path,reference:'origin/main'}))
    dropTracking()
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
    const clone = join(f.dir,'API')
    publish(f.dir,clone)
    const add = () => dispatch(f.store,command('workspace.addProjects',activity,{selection:[project,project]}))
    await Promise.all([add(),add()])
    await expect.poll(()=>f.row(activity,project.projectId).state).toBe('Pronta')
    expect(git(clone,'worktree','list','--porcelain').match(/^worktree /gm)).toHaveLength(2)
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

function publish(dir:string,clone:string) {
  git(clone,'add','.')
  git(clone,'commit','-q','--allow-empty','-m','base')
  const bare = clone+'.git'
  git(dir,'clone','-q','--bare',clone,bare)
  git(clone,'remote','add','origin',bare)
  return git(clone,'rev-parse','HEAD')
}

test('TREE-03 cria nova branch no commit remoto resolvido',async()=>{
  const f = fixture()
  try {
    const project = await f.project('API')
    const clone = join(f.dir,'API'), base = publish(f.dir,clone)
    const activities = await Promise.all([f.create([project],'A'),f.create([project],'B')])
    await expect.poll(()=>f.store.events(0).filter(e=>e.kind==='worktree.checkout').length).toBe(2)
    const rows = activities.map(a=>f.row(a,project.projectId))
    expect(new Set(rows.map(r=>r.branch)).size).toBe(2)
    expect(new Set(rows.map(r=>r.path)).size).toBe(2)
    for (const [i,r] of rows.entries()) {
      expect(String(r.path).startsWith(join(f.dir,'activities',i===0?'a':'b','worktrees')+'/')).toBe(true)
      expect(git(String(r.path),'rev-parse','HEAD')).toBe(base)
      expect(git(String(r.path),'branch','--show-current')).toBe(r.branch)
      expect(r.branch).not.toBe('main')
      expect(r.commit_id).toBe(base)
    }
    expect(git(clone,'worktree','list','--porcelain').match(/^worktree /gm)).toHaveLength(3)
  } finally { f.close() }
})

test('TREE-04 preserva índice arquivos e branch do clone',async()=>{
  const f = fixture()
  try {
    const project = await f.project('Site'), clone = join(f.dir,'Site')
    writeFileSync(join(clone,'site.txt'),'base')
    const base = publish(f.dir,clone)
    git(clone,'switch','-q','-c','edicoes')
    writeFileSync(join(clone,'site.txt'),'index'); git(clone,'add','site.txt')
    writeFileSync(join(clone,'site.txt'),'arquivo')
    writeFileSync(join(clone,'rascunho'),'não rastreado')
    const index = readFileSync(join(clone,'.git','index'))
    const activity = await f.create([project])
    await expect.poll(()=>f.store.events(0).filter(e=>e.kind==='worktree.checkout').length).toBe(1)
    expect(readFileSync(join(clone,'.git','index'))).toEqual(index)
    expect(git(clone,'branch','--show-current')).toBe('edicoes')
    expect(git(clone,'rev-parse','HEAD')).toBe(base)
    expect(readFileSync(join(clone,'site.txt'),'utf8')).toBe('arquivo')
    expect(readFileSync(join(clone,'rascunho'),'utf8')).toBe('não rastreado')
    expect(readFileSync(join(String(f.row(activity,project.projectId).path),'site.txt'),'utf8')).toBe('base')
  } finally { f.close() }
})

function manifest(clone:string,files:string[]) {
  writeFileSync(join(clone,'mirai.json'),JSON.stringify({worktree:{copyFromLocalClone:files}}))
}
test('TREE-07 copia cada arquivo do manifesto da worktree',async()=>{
  const f = fixture()
  try {
    const project = await f.project('Site'), clone = join(f.dir,'Site')
    manifest(clone,['.env.local','config/dev.json'])
    publish(f.dir,clone)
    manifest(clone,['outro'])
    writeFileSync(join(clone,'.env.local'),'local')
    mkdirSync(join(clone,'config')); writeFileSync(join(clone,'config/dev.json'),'segundo')
    const activity = await f.create([project])
    await expect.poll(()=>f.row(activity,project.projectId).state).toBe('Pronta')
    const path = String(f.row(activity,project.projectId).path)
    expect(readFileSync(join(path,'.env.local'),'utf8')).toBe('local')
    expect(readFileSync(join(path,'config/dev.json'),'utf8')).toBe('segundo')
  } finally { f.close() }
})

test('TREE-08 rejeita escape por links nas duas raízes',async()=>{
  const f = fixture()
  try {
    const outside = join(f.dir,'fora')
    mkdirSync(outside);writeFileSync(join(outside,'secret'),'intacto')
    const source = await f.project('Origem'), dest = await f.project('Destino')
    const a = join(f.dir,'Origem'), b = join(f.dir,'Destino')
    manifest(a,['config/secret']);publish(f.dir,a)
    symlinkSync(outside,join(a,'config'),'dir')
    manifest(b,['config/secret']);symlinkSync(outside,join(b,'config'),'dir')
    publish(f.dir,b);rmSync(join(b,'config'));mkdirSync(join(b,'config'))
    writeFileSync(join(b,'config/secret'),'não escrever fora')
    const activity = await f.create([source,dest])
    for (const p of [source,dest]) {
      await expect.poll(()=>f.row(activity,p.projectId).state).toBe('Falhou')
      expect(f.row(activity,p.projectId).error).toContain('config/secret')
    }
    expect(existsSync(join(String(f.row(activity,source.projectId).path),'config/secret'))).toBe(false)
    expect(readFileSync(join(outside,'secret'),'utf8')).toBe('intacto')
  } finally { f.close() }
})

test('TREE-09 identifica o arquivo ausente',async()=>{
  const f = fixture()
  try {
    const p = await f.project('Config'), clone = join(f.dir,'Config')
    manifest(clone,['segredos/dev.env']);publish(f.dir,clone)
    const activity = await f.create([p])
    await expect.poll(()=>f.row(activity,p.projectId).state).toBe('Falhou')
    expect(f.row(activity,p.projectId).error).toContain('segredos/dev.env')
  } finally { f.close() }
})

test('TREE-10 só marca pronta após as cópias necessárias',async()=>{
  const f = fixture()
  try {
    const empty = await f.project('Simples'), partial = await f.project('Parcial')
    publish(f.dir,join(f.dir,'Simples'))
    const clone = join(f.dir,'Parcial')
    manifest(clone,['primeiro','segundo']);publish(f.dir,clone)
    writeFileSync(join(clone,'primeiro'),'copiado')
    const activity = await f.create([empty,partial])
    await expect.poll(()=>f.row(activity,empty.projectId).state).toBe('Pronta')
    await expect.poll(()=>f.row(activity,partial.projectId).state).toBe('Falhou')
    expect(readFileSync(join(String(f.row(activity,partial.projectId).path),'primeiro'),'utf8')).toBe('copiado')
    expect(f.store.events(0).filter(e=>e.target.projectId===partial.projectId && e.payload.state==='Pronta')).toEqual([])
    const checkout = String(f.row(activity,partial.projectId).path)
    expect(existsSync(join(checkout,'segundo'))).toBe(false)
    writeFileSync(join(clone,'segundo'),'última cópia obrigatória')
    await dispatch(f.store,command('worktree.retry',{...activity,projectId:partial.projectId}))
    await expect.poll(()=>f.row(activity,partial.projectId).state).toBe('Pronta')
    expect(readFileSync(join(checkout,'primeiro'),'utf8')).toBe('copiado')
    expect(readFileSync(join(checkout,'segundo'),'utf8')).toBe('última cópia obrigatória')
    expect(f.store.events(0).filter(e=>e.target.projectId===partial.projectId && e.payload.state==='Pronta')).toHaveLength(1)
  } finally { f.close() }
})

test('TREE-11 retoma a mesma worktree preservando edição local',async()=>{
  const f = fixture()
  try {
    for (const completed of [0,1]) {
      const name = 'Retomar'+completed, project = await f.project(name), clone = join(f.dir,name)
      manifest(clone,['.env','config']);publish(f.dir,clone)
      if (completed) writeFileSync(join(clone,'.env'),'versão inicial')
      const activity = await f.create([project],name)
      await expect.poll(()=>f.row(activity,project.projectId).state).toBe('Falhou')
      const before = f.row(activity,project.projectId), checkout = String(before.path)
      expect(before.error).toContain(completed ? 'config' : '.env')
      writeFileSync(join(checkout,'.env'),'edição no checkout')
      writeFileSync(join(checkout,'nota'),'outro trabalho')
      writeFileSync(join(clone,'.env'),'versão posterior')
      writeFileSync(join(clone,'config'),'arquivo recuperado')
      if (completed) {
        // An abrupt stop after the first copy leaves the durable operation in Preparando.
        f.store.sql.prepare("UPDATE inclusions SET state='Preparando' WHERE workspace_id=?").run(activity.workspaceId!)
        const reopened = new Store(join(f.dir,'db'),target.environmentId)
        try {
          recoverPreparations(reopened)
          await expect.poll(()=>f.row(activity,project.projectId).state).toBe('Pronta')
        } finally { reopened.close() }
      } else {
        await dispatch(f.store,command('worktree.retry',{...activity,projectId:project.projectId}))
        await expect.poll(()=>f.row(activity,project.projectId).state).toBe('Pronta')
      }
      expect(f.row(activity,project.projectId)).toMatchObject({id:before.id,path:before.path,branch:before.branch,commit_id:before.commit_id})
      expect(readFileSync(join(checkout,'.env'),'utf8')).toBe('edição no checkout')
      expect(readFileSync(join(checkout,'config'),'utf8')).toBe('arquivo recuperado')
      expect(readFileSync(join(checkout,'nota'),'utf8')).toBe('outro trabalho')
      expect(git(clone,'worktree','list','--porcelain').match(/^worktree /gm)).toHaveLength(2)
    }
  } finally { f.close() }
})

test('recusa retomada se a worktree tiver mudado de branch',async()=>{
  const f = fixture()
  try {
    const p = await f.project('Inspecionar'), clone = join(f.dir,'Inspecionar')
    manifest(clone,['segredo']);publish(f.dir,clone)
    const activity = await f.create([p])
    await expect.poll(()=>f.row(activity,p.projectId).state).toBe('Falhou')
    const checkout = String(f.row(activity,p.projectId).path)
    git(checkout,'switch','-q','-c','outra')
    writeFileSync(join(clone,'segredo'),'fora da outra branch')
    await dispatch(f.store,command('worktree.retry',{...activity,projectId:p.projectId}))
    await expect.poll(()=>f.row(activity,p.projectId).state).toBe('Falhou')
    expect(f.row(activity,p.projectId).error).toContain('branch')
    expect(git(checkout,'branch','--show-current')).toBe('outra')
    expect(existsSync(join(checkout,'segredo'))).toBe(false)
  } finally { f.close() }
})

test('WS-10 mantém nota da raiz fora do Git', async () => {
  const f = fixture()
  try {
    const project = await f.project('App')
    const clone = join(f.dir, 'App')
    publish(f.dir, clone)
    const activity = await f.create([project])
    await expect.poll(() => f.row(activity, project.projectId).state).toBe('Pronta')
    const checkout = f.row(activity, project.projectId)
    const projectTarget = {...activity, projectId: project.projectId, worktreeId: String(checkout.id)}
    for (const [destination, content] of [[activity, 'nota'], [projectTarget, 'código']] as const) {
      await dispatch(f.store, command('files.create', destination, {path: 'item.md'}))
      await dispatch(f.store, command('files.save', destination, {path: 'item.md', content}))
      expect((await dispatch(f.store, command('files.read', destination, {path: 'item.md'}))).content).toBe(content)
      expect((await dispatch(f.store, command('files.list', destination)).then(r => r.entries))).toContainEqual({name: 'item.md', directory: false})
    }
    expect(git(String(checkout.path), 'status', '--porcelain')).toBe('?? item.md')
    expect(git(clone, 'status', '--porcelain')).toBe('')
    const root = String(f.store.sql.prepare('SELECT path FROM workspaces WHERE id=?').get(activity.workspaceId!)!.path)
    expect(readFileSync(join(root, 'item.md'), 'utf8')).toBe('nota')
    symlinkSync(clone, join(root, 'fora'), 'dir')
    for (const path of ['../item.md', 'fora/arquivo', 'worktrees/item.md', '.git/config'])
      await expect(dispatch(f.store, command('files.create', activity, {path}))).rejects.toThrow()
    await expect(dispatch(f.store, command('files.read', {...projectTarget, workspaceId:'outra'}, {path:'item.md'}))).rejects.toThrow()
  } finally { f.close() }
})

test('separa os diffs de commits, índice e arquivos locais de duas atividades', async () => {
  const f = fixture()
  try {
    const project = await f.project('App'), clone = join(f.dir,'App')
    writeFileSync(join(clone,'linha'),'base\n')
    writeFileSync(join(clone,'.gitignore'),'ignorado\n')
    publish(f.dir, clone)
    for (const title of ['Coral','Azul']) {
      const activity = await f.create([project],title)
      await expect.poll(() => f.row(activity,project.projectId).state).toBe('Pronta')
      const checkout = f.row(activity,project.projectId), path = String(checkout.path)
      writeFileSync(join(path,'linha'),title+' commit\n')
      git(path,'add','linha'); git(path,'commit','-qm',title)
      writeFileSync(join(path,'linha'),title+' índice\n')
      git(path,'add','linha')
      writeFileSync(join(path,'linha'),title+' local\n')
      writeFileSync(join(path,'novo arquivo'),title+' novo\n')
      writeFileSync(join(path,'ignorado'),'segredo\n')
    }
    for (const title of ['Coral','Azul']) {
      const workspaceId = String(f.store.sql.prepare('SELECT id FROM workspaces WHERE title=?').get(title)!.id)
      const worktreeId = String(f.row({...target,workspaceId},project.projectId).id)
      const diff = await dispatch(f.store,command('worktree.diff',{...target,workspaceId,worktreeId,projectId:project.projectId}))
      expect(diff.committed).toContain('+'+title+' commit')
      expect(diff.staged).toContain('+'+title+' índice')
      expect(diff.working).toContain('+'+title+' local')
      expect(diff.working).toContain('+'+title+' novo')
      expect(JSON.stringify(diff)).not.toMatch(/segredo|ignorado/)
      expect(JSON.stringify(diff)).not.toContain(title === 'Coral' ? 'Azul' : 'Coral')
    }
    expect(git(clone,'status','--porcelain')).toBe('')
  } finally { f.close() }
})

test('reabre o mesmo pseudoterminal interativo na worktree e aplica o tamanho informado', async () => {
  const f = fixture()
  let destination:Target|undefined
  let id:unknown
  try {
    const project = await f.project('App terminal')
    publish(f.dir,join(f.dir,'App terminal'))
    const activity = await f.create([project])
    await expect.poll(() => f.row(activity,project.projectId).state).toBe('Pronta')
    const checkout = f.row(activity,project.projectId)
    destination = {...activity,projectId:project.projectId,worktreeId:String(checkout.id)}
    const open = await dispatch(f.store,command('terminal.open',destination))
    id = open.id
    const send = (action:string,payload:Record<string,unknown>={}) => dispatch(f.store,command(action,destination!,{id,...payload}))
    await send('terminal.resize',{cols:91,rows:37})
    const input = process.platform === 'win32'
      ? '$miraiSaved = 6*7; Write-Output ("MIRAI=" + $miraiSaved + "," + $Host.UI.RawUI.WindowSize.Height + "," + $Host.UI.RawUI.WindowSize.Width); (Get-Location).Path'
      : 'MIRAI_SAVED=$((6*7)); test -t 0 && test -t 1 && printf "MIRAI=%s,%s\\n" "$MIRAI_SAVED" "$(stty size)"; pwd'
    await send('terminal.write',{input:input+'\r'})
    const output = () => send('terminal.read',{after:0}).then(r=>r.output)
    await expect.poll(output).toContain(process.platform === 'win32' ? 'MIRAI=42,37,91' : 'MIRAI=42,37 91')
    await expect.poll(output).toContain(String(checkout.path))
    expect(await dispatch(f.store,command('terminal.open',destination))).toMatchObject({id,pid:open.pid})
    await send('terminal.write',{input:(process.platform === 'win32' ? 'Write-Output ("RETORNO=" + $miraiSaved)' : 'echo RETORNO=$MIRAI_SAVED')+'\r'})
    await expect.poll(output).toContain('RETORNO=42')
    await expect(dispatch(f.store,command('terminal.read',{...destination,workspaceId:'outra'},{id,after:0}))).rejects.toThrow()
  } finally {
    if (destination && id) await dispatch(f.store,command('terminal.close',destination,{id}))
    f.close()
  }
})
