import {exclusive} from '../src/git/baseIntegration'
import {insertSnippet,composerKey,composerFills} from '../../ui/src/chat/composerTarget'
import {untitledDraftPath,type TabStrip,type UntitledTab} from '@mirai/contracts'
import {imageBytes} from '../../ui/src/files/ImageView'
import {relativePath as documentPath} from '../../ui/src/files/fileLinks'
import {releaseFiles,openFilePaths} from '../src/files/use'
import {openPulls} from '../src/projects/pulls'
import { loadOrder, moveItem, orderedItems, persistOrder, readOrder } from '../../ui/src/workspaces/sidebarOrder'
import './fixtures/portuguese'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { tracingChannel } from 'node:diagnostics_channel'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import test, { type TestContext } from 'node:test'
import { ApplicationError, command, copyName, fileNameError, formatMessage, parseStatus, changedCount, tabKey, type Data, type Target, type WorkspaceTab } from '@mirai/contracts'
import { ancestors, clipboardPaths, fileKind, projectRows, searchFiles, selectRows, sortEntries, treeKey, typeahead, type Cache, type Row } from '../../ui/src/explorer/tree'
import { badgeText, checkState, checkSummary, checksDot, checksRefresh, clampExplorerWidth, decorations, mentionText, menuItems, pasteSource, prStateLabel,
  readExplorerWidth, rootOpen, toggleCollapsed, readView, retarget, saveExplorerWidth, sortChecks, undoCreatedFile, UndoStack, writeView } from '../../ui/src/explorer/rules'
import { createdFile, createdFolder, duplicated, moved, pasted, renamed, type Call } from '../../ui/src/explorer/operations'
import { VisibleFiles } from '../../ui/src/explorer/visibleFiles'
import { parseClipboardFiles, readClipboardFiles } from '../../desktop/src/clipboardFiles'
import { tabTitle } from '../../ui/src/tabs/WorkspaceTabs'
import { chatsFor, dispatch } from '../src/commands'
import { closeTerminals } from '../src/environment/terminal'
import { platform, revealFolder, trashPaths } from '../src/environment/native'
import { closeWatchers, idleMs, sweepWatchers, watchFiles, watchLimit } from '../src/files/watch'
import { Store } from '../src/storage/database'

const env = { environmentId: 'test' }
const gitIn = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=Teste', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8', windowsHide:true }).trim()

async function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'mirai-sidebar-'))
  const old = process.env.MIRAI_WORKSPACE_ROOT
  const gitConfig = process.env.GIT_CONFIG_GLOBAL
  process.env.MIRAI_WORKSPACE_ROOT = join(dir, 'workspaces')
  const store = new Store(join(dir, 'mirai.sqlite'), env.environmentId), chats = chatsFor(store)
  const trashed: string[][] = [], revealed: string[] = []
  t.mock.method(platform, 'trash', async (paths: string[]) => { trashed.push(paths); for (const p of paths) rmSync(p, { recursive: true, force: true }); return { count: paths.length } })
  t.mock.method(platform, 'reveal', async (path: string) => { revealed.push(path) })
  t.after(async () => {
    closeWatchers(store); await chats.close(); closeTerminals(store); store.close()
    if (gitConfig === undefined) delete process.env.GIT_CONFIG_GLOBAL; else process.env.GIT_CONFIG_GLOBAL = gitConfig
    if (old === undefined) delete process.env.MIRAI_WORKSPACE_ROOT; else process.env.MIRAI_WORKSPACE_ROOT = old
    rmSync(dir, { recursive: true, force: true })
  })
  const call = (action: string, target: Target, payload: Data = {}) => dispatch(store, command(action, target, payload))
  const activity = await call('workspace.create', env, { title: 'Barra direita', selection: [], accessMode: 'full-access' })
  const scope = activity.target as Target, root = String(activity.path)
  /** A ready project whose checkout is a real git repository with one commit. */
  function checkout(files: Record<string, string> = { 'README.md': 'oi\n' }) {
    const tree = randomUUID(), project = randomUUID(), cwd = join(root, 'worktrees', tree)
    mkdirSync(cwd, { recursive: true })
    // Commits made via dispatch do not inherit the gitIn flags.
    process.env.GIT_CONFIG_GLOBAL = join(dir, 'gitconfig')
    writeFileSync(process.env.GIT_CONFIG_GLOBAL, '[user]\nname = Teste\nemail = teste@example.org\n')
    gitIn(cwd, 'init', '-q', '-b', 'main')
    for (const [name, content] of Object.entries(files)) { mkdirSync(join(cwd, name, '..'), { recursive: true }); writeFileSync(join(cwd, name), content) }
    gitIn(cwd, 'add', '-A'); gitIn(cwd, 'commit', '-q', '-m', 'inicio')
    const head = gitIn(cwd, 'rev-parse', 'HEAD')
    store.sql.prepare('INSERT INTO projects VALUES(?,?,?,?)').run(project, 'api', cwd, 'main')
    store.sql.prepare('INSERT INTO inclusions VALUES(?,?,?,?)').run(scope.workspaceId!, project, 'main', 'Pronta')
    store.sql.prepare('INSERT INTO worktrees(id,workspace_id,project_id,path,commit_id) VALUES(?,?,?,?,?)').run(tree, scope.workspaceId!, project, cwd, head)
    return { target: { ...scope, projectId: project, worktreeId: tree } as Target, cwd }
  }
  function archive() {
    call('archive.state', scope).catch(() => {})
    store.sql.exec('CREATE TABLE IF NOT EXISTS archived_workspaces (workspace_id TEXT PRIMARY KEY, archived_at INTEGER NOT NULL)')
    store.sql.prepare('INSERT INTO archived_workspaces(workspace_id,archived_at) VALUES(?,?)').run(scope.workspaceId!, Date.now())
  }
  return { store, dir, scope, root, call, checkout, archive, trashed, revealed }
}
const names = (result: Data) => (result.entries as { name: string }[]).map(e => e.name)
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

test('catálogo consulta o clone sem janelas e atualiza referências e contagens após fetch e pull', async t => {
  const {dir,call,checkout} = await fixture(t)
  const {cwd:source} = checkout()
  const path = join(dir, 'clone local')
  gitIn(dir, 'clone', '-q', source, path)
  gitIn(source, 'branch', 'nova')
  gitIn(source, 'commit', '--allow-empty', '-qm', 'segundo')
  gitIn(source, 'tag', 'v2')
  writeFileSync(join(path, 'README.md'), 'stage')
  gitIn(path, 'add', 'README.md')
  writeFileSync(join(path, 'README.md'), 'local')
  const calls: {args:string[]; windowsHide:boolean}[] = []
  const channel = tracingChannel('child_process.spawn').start
  const record = (event:unknown) => {
    const {options} = event as {options:{file:string; args:string[]; windowsHide:boolean}}
    if (options.file==='git') calls.push({args:options.args,windowsHide:options.windowsHide})
  }
  channel.subscribe(record)
  t.after(()=>{channel.unsubscribe(record)})
  const payload = {path,reference:'origin/main'}
  const branches = await call('project.branches',env,payload)
  assert.equal(branches.defaultBranch,'origin/main')
  assert.equal(branches.current,'main')
  assert.ok(calls.length>0 && calls.length<=2)
  assert.ok(calls.every(c=>c.windowsHide))
  calls.length=0
  const fetched = await call('project.fetch',env,payload)
  assert.equal(calls.filter(c=>c.args.includes('fetch')).length,1)
  assert.ok(calls.length<=6)
  assert.ok(calls.every(c=>c.windowsHide))
  assert.equal(fetched.upstream,'origin/main')
  assert.equal(fetched.ahead,0)
  assert.equal(fetched.behind,1)
  assert.equal(fetched.changes,1)
  assert.equal(fetched.tag,'v2')
  assert.equal(typeof fetched.fetchedAt,'number')
  assert.ok((fetched.branches as string[]).includes('origin/nova'))
  gitIn(path,'restore','--staged','--worktree','README.md')
  const pulled = await call('project.pull',env,payload)
  assert.equal(pulled.behind,0)
  assert.equal(pulled.changes,0)
  assert.ok(calls.every(c=>c.windowsHide))
})

test('catálogo mantém a validação da raiz, HEAD destacado e repetição de salvamento',async t=>{
  const {store,dir,call,checkout}=await fixture(t)
  const {cwd}=checkout()
  const subdir=join(cwd,'sub')
  mkdirSync(subdir)
  await assert.rejects(call('project.fetch',env,{path:subdir}),/raiz/i)
  gitIn(cwd,'checkout','-q','--detach')
  const info=await call('project.details',env,{path:cwd})
  assert.equal(info.current,'')
  assert.equal(info.upstream,'')
  assert.equal(info.ahead,undefined)
  const path=join(dir,'novo')
  mkdirSync(path)
  gitIn(path,'init','-q','-b','main')
  assert.equal((await call('project.branches',env,{path})).current,'main')
  gitIn(path,'commit','--allow-empty','-qm','primeiro')
  const save=command('project.save',env,{path,reference:'main'})
  const saved=await dispatch(store,save)
  renameSync(path,path+'-movido')
  assert.deepEqual(await dispatch(store,save),saved)
})

/* ---------- S1 ---------- */

test('files.list na raiz da atividade esconde worktrees e .git', async t => {
  const f = await fixture(t)
  f.checkout()
  writeFileSync(join(f.root, 'notas.md'), '')
  mkdirSync(join(f.root, '.git'))
  const listed = names(await f.call('files.list', f.scope, { path: '' }))
  assert.ok(listed.includes('notas.md'))
  assert.ok(!listed.includes('worktrees'))
  assert.ok(!listed.includes('.git'))
})

test('files.list mostra dotfiles e esconde só .git num projeto', async t => {
  const f = await fixture(t)
  const { target, cwd } = f.checkout({ '.env': 'A=1', '.github/ci.yml': '', 'build/out.js': '', '.gitignore': 'build\n', 'worktrees/x.txt': '' })
  const listed = names(await f.call('files.list', target, { path: '' }))
  assert.deepEqual(listed.sort(), ['.env', '.github', '.gitignore', 'build', 'worktrees'].sort())
  assert.ok(existsSync(join(cwd, '.git')))
})

test('visão salva volta por atividade, com as raízes fechadas e as pastas abertas de cada uma', () => {
  const data = new Map<string, string>()
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) } }
  assert.deepEqual(readView(storage, 'a1'), { tab: 'files', expanded: {}, collapsed: [] })
  writeView(storage, 'a1', { tab: 'changes', expanded: { p1: ['src'], '': ['notas'] }, collapsed: ['p2', 'changes:p1'] })
  const a1 = readView(storage, 'a1')
  assert.equal(a1.tab, 'changes')
  assert.deepEqual(a1.expanded, { p1: ['src'], '': ['notas'] })
  assert.deepEqual(a1.collapsed, ['p2', 'changes:p1'])
  assert.deepEqual(readView(storage, 'a2').collapsed, [])
  // A view saved by an earlier build (a "scope" and no "collapsed") still opens.
  data.set('mirai.explorer.a3', JSON.stringify({ scope: { kind: 'project', projectId: 'p1' }, expanded: { p1: ['src'] }, tab: 'nada' }))
  assert.deepEqual(readView(storage, 'a3'), { tab: 'files', expanded: { p1: ['src'] }, collapsed: [] })
  data.set('mirai.explorer.a4', 'quebrado')
  assert.deepEqual(readView(storage, 'a4'), { tab: 'files', expanded: {}, collapsed: [] })
})

test('abrir e fechar a pasta da atividade', () => {
  const view = { tab: 'files' as const, expanded: {}, collapsed: [] as string[] }
  const closed = toggleCollapsed(view, '')
  assert.deepEqual(closed.collapsed, [''])
  assert.equal(toggleCollapsed(view, '', true), view)
  assert.equal(toggleCollapsed(closed, '', false), closed)
  assert.deepEqual(toggleCollapsed(closed, ''), view)
})

test('projetos novos começam recolhidos e os abertos são lembrados por atividade', () => {
  const data = new Map<string,string>()
  const storage = {getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>data.set(k,v)}
  const view = readView(storage,'a')
  assert.equal(rootOpen(view,'p1'),false)
  assert.equal(rootOpen(view,'changes:p1'),true)
  writeView(storage,'a',toggleCollapsed(view,'p1'))
  const restored = readView(storage,'a')
  assert.equal(rootOpen(restored,'p1'),true)
  assert.equal(rootOpen(restored,'p2'),false)
  assert.equal(rootOpen(readView(storage,'b'),'p1'),false)
  assert.equal(rootOpen(toggleCollapsed(restored,'p1'),'p1'),false)
})

test('ordem da árvore: pastas primeiro e nome sem caixa', () => {
  const sorted = sortEntries([{ name: 'src', directory: true }, { name: 'README.md', directory: false }, { name: '.github', directory: true },
    { name: 'b.ts', directory: false }, { name: 'A.ts', directory: false }])
  assert.deepEqual(sorted.map(e => e.name), ['.github', 'src', 'A.ts', 'b.ts', 'README.md'])
})

test('projeção da árvore segue as pastas expandidas', () => {
  const cache: Cache = {
    '': { entries: [{ name: 'src', directory: true }, { name: 'docs', directory: true }, { name: 'a.md', directory: false }] },
    src: { entries: [{ name: 'auth', directory: true }, { name: 'main.ts', directory: false }] },
    'src/auth': { entries: [{ name: 'session.ts', directory: false }] },
  }
  const closed = projectRows(cache, new Set())
  assert.deepEqual(closed.map(r => r.path), ['docs', 'src', 'a.md'])
  const open = projectRows(cache, new Set(['src', 'src/auth', 'docs']))
  assert.deepEqual(open.map(r => [r.path, r.depth]), [['docs', 0], ['src', 0], ['src/auth', 1], ['src/auth/session.ts', 2], ['src/main.ts', 1], ['a.md', 0]])
  const docs = open.find(r => r.path === 'docs')
  assert.ok(docs?.kind === 'entry' && docs.loading && docs.expanded)
})

test('revelar expande os pais do arquivo ativo', () => {
  assert.deepEqual(ancestors('src/auth/session.ts'), ['src', 'src/auth'])
  assert.deepEqual(ancestors('README.md'), [])
})

test('teclado da árvore', () => {
  const cache: Cache = { '': { entries: [{ name: 'src', directory: true }, { name: 'a.md', directory: false }] }, src: { entries: [{ name: 'x.ts', directory: false }] } }
  const closed = projectRows(cache, new Set()), open = projectRows(cache, new Set(['src']))
  assert.deepEqual(treeKey('ArrowDown', 0, closed), { kind: 'move', index: 1 })
  assert.deepEqual(treeKey('ArrowDown', 1, closed), { kind: 'move', index: 1 })
  assert.deepEqual(treeKey('ArrowUp', 1, closed), { kind: 'move', index: 0 })
  assert.deepEqual(treeKey('ArrowRight', 0, closed), { kind: 'expand', path: 'src' })
  assert.deepEqual(treeKey('ArrowRight', 0, open), { kind: 'move', index: 1 })
  assert.deepEqual(treeKey('ArrowLeft', 0, open), { kind: 'collapse', path: 'src' })
  assert.deepEqual(treeKey('ArrowLeft', 1, open), { kind: 'move', index: 0 })
  assert.deepEqual(treeKey('Home', 2, open), { kind: 'move', index: 0 })
  assert.deepEqual(treeKey('End', 0, open), { kind: 'move', index: 2 })
  assert.deepEqual(treeKey('Enter', 2, open), { kind: 'open', path: 'a.md' })
  assert.deepEqual(treeKey('Enter', 0, closed), { kind: 'expand', path: 'src' })
})

function folderWatcher(f: Awaited<ReturnType<typeof fixture>>, watcherId: string, dirs: string[]) {
  const poll = (cursor: number) => f.call('files.watch', f.scope, { watcherId, dirs, cursor }) as Promise<{
    cursor: number; changed: string[]; generation: string; watching: number
  }>
  async function next(cursor: number) {
    const deadline = performance.now() + 2000
    do {
      const result = await poll(cursor)
      if (result.changed.length) {
        assert.ok(result.cursor > cursor, `${watcherId} não avançou a partir de ${cursor}`)
        return result
      }
      await sleep(20)
    } while (performance.now() < deadline)
    assert.fail(`${watcherId} sem alterações após cursor ${cursor} em ${dirs.length} pastas`)
  }
  return { poll, next }
}

test('files.watch avisa criação, renomeação e exclusão', async t => {
  const f = await fixture(t)
  mkdirSync(join(f.root, 'notas'))
  const watch = folderWatcher(f, 'w1', ['', 'notas'])
  let state = await watch.poll(0)
  const until = async () => {
    state = await watch.next(state.cursor)
    return state.changed
  }
  writeFileSync(join(f.root, 'notas', 'a.md'), '')
  assert.deepEqual(await until(), ['notas'])
  renameSync(join(f.root, 'notas', 'a.md'), join(f.root, 'notas', 'b.md'))
  assert.deepEqual(await until(), ['notas'])
  rmSync(join(f.root, 'notas', 'b.md'))
  assert.deepEqual(await until(), ['notas'])
  writeFileSync(join(f.root, 'raiz.md'), '')
  assert.deepEqual(await until(), [''])
})

test('files.watch descarta watcher ocioso e limita pastas', async t => {
  const f = await fixture(t)
  const dirs = Array.from({ length: watchLimit + 10 }, (_, i) => `d${i}`)
  for (const d of dirs) mkdirSync(join(f.root, d))
  const first = await folderWatcher(f, 'w2', dirs).poll(0)
  assert.equal(first.watching, watchLimit)
  sweepWatchers(f.store, Date.now() + 10_001)
  writeFileSync(join(f.root, 'd0', 'x'), '')
  const again = await folderWatcher(f, 'w2', ['d0']).poll(0)
  assert.notEqual(again.generation, first.generation)
  assert.deepEqual(again.changed, [])
  assert.equal(again.watching, 1)
})

test('PACK observador recriado recupera pasta e arquivo gravado durante o registro', async t => {
  const f = await fixture(t)
  const folder = join(f.root, 'tardia'), file = join(folder, 'nota.md')
  const nativeWatch = fs.watch
  const mocked = t.mock.method(fs, 'watch', (path: string, options: fs.WatchOptions) => {
    const handle = nativeWatch(path, options, () => {})
    if (path === folder) writeFileSync(file, 'durante o registro')
    return handle
  })
  syncBuiltinESMExports()
  t.after(() => { mocked.mock.restore(); syncBuiltinESMExports() })
  const dirs = ['', 'tardia'], files = ['tardia/nota.md']
  const poll = (now: number, cursor: number, generation?: string, reconcile = false) =>
    watchFiles(f.store, command('files.watch', f.scope, {watcherId:'tardia',dirs,files,cursor,generation,reconcile}), now)
  const first = await poll(0, 0, undefined, true)
  assert.equal(first.watching, 1)
  assert.equal(first.cursor, 0)
  assert.ok(first.generation)
  assert.deepEqual(first.versions?.files, [['tardia/nota.md', 'error:ENOENT']])
  mkdirSync(folder)
  sweepWatchers(f.store, idleMs + 1)
  const restarted = await poll(idleMs + 2, first.cursor, first.generation)
  assert.equal(restarted.reset, true)
  assert.notEqual(restarted.generation, first.generation)
  assert.equal(restarted.watching, 2)
  assert.match(restarted.versions?.files[0]?.[1] ?? '', /^\d+:/)
  assert.deepEqual(names(await f.call('files.list', f.scope, {path:'tardia'})), ['nota.md'])
  assert.equal((await f.call('files.read', f.scope, {path:'tardia/nota.md'})).content, 'durante o registro')
})

test('PACK reconciliação cobre a pasta acima do limite e ignora subárvores fechadas', async t => {
  const f = await fixture(t)
  const dirs = Array.from({length:watchLimit+1}, (_, index) => `p${index}`)
  for (const dir of dirs) mkdirSync(join(f.root,dir))
  const last = dirs.at(-1)!, hidden = join(f.root,dirs[0],'fechada')
  mkdirSync(hidden)
  const path = `${last}/nova.md`
  const poll = (cursor: number, generation?: string) =>
    watchFiles(f.store, command('files.watch', f.scope, {watcherId:'limite',dirs,files:[],cursor,generation,reconcile:true}))
  const first = await poll(0)
  assert.equal(first.watching, watchLimit)
  const before = new Map(first.versions?.directories)
  assert.equal(before.size, watchLimit+1)
  writeFileSync(join(hidden,'ignorada.md'), 'fechada')
  writeFileSync(join(f.root,path), 'perdida')
  const reconciled = await poll(first.cursor,first.generation)
  const after = new Map(reconciled.versions?.directories)
  assert.equal(reconciled.watching, watchLimit)
  assert.deepEqual(reconciled.changed, [])
  assert.deepEqual([...after].filter(([dir, value]) => value !== before.get(dir)).map(([dir]) => dir), [last])
  assert.equal(after.has(`${dirs[0]}/fechada`), false)
  assert.equal((await f.call('files.read',f.scope,{path})).content,'perdida')
})

test('PACK-052 Evento perdido se recupera dentro de dez segundos', async t => {
  const f = await fixture(t)
  mkdirSync(join(f.root,'aberta'))
  writeFileSync(join(f.root,'aba.md'),'original')
  writeFileSync(join(f.root,'intacto.md'),'intacto')
  const nativeWatch = fs.watch
  const muted = t.mock.method(fs,'watch',(path:string,options:fs.WatchOptions)=>nativeWatch(path,options,()=>{}))
  syncBuiltinESMExports()
  t.after(()=>{ muted.mock.restore(); syncBuiltinESMExports() })
  const notifications:string[] = []
  const observer = new VisibleFiles(async (target,payload)=>{
    const result = await watchFiles(f.store,command('files.watch',target,payload))
    notifications.push(...result.changed)
    return result
  })
  const read = new Map<string,string[]>()
  const listed:string[][] = []
  const tabs = observer.observe(f.scope,'files',['aba.md','intacto.md'],paths=>{
    for(const path of paths) void f.call('files.read',f.scope,{path}).then(result=>{
      read.set(path,[...(read.get(path)??[]),String(result.content)])
    })
  })
  const tree = observer.observe(f.scope,'directories',['aberta'],paths=>{
    for(const path of paths) void f.call('files.list',f.scope,{path}).then(result=>listed.push(names(result)))
  })
  t.after(()=>{ tabs.close(); tree.close() })
  const until = async (condition:()=>boolean, deadline:number) => {
    while(!condition() && performance.now()<deadline) await sleep(20)
    assert.ok(condition())
  }
  await until(()=>read.size===2 && listed.length===1,performance.now()+2000)
  assert.deepEqual(listed,[[]])
  writeFileSync(join(f.root,'aberta','novo.md'),'nova entrada')
  writeFileSync(join(f.root,'aba.md'),'nova versão')
  const written = performance.now()
  await until(()=>listed.at(-1)?.[0]==='novo.md' && read.get('aba.md')?.at(-1)==='nova versão',written+10_000)
  assert.ok(performance.now()-written<=10_000)
  assert.deepEqual(notifications,[])
  assert.deepEqual(read.get('aba.md'),['original','nova versão'])
  assert.deepEqual(read.get('intacto.md'),['intacto'])
  assert.deepEqual(listed,[[],['novo.md']])
  t.diagnostic(`Árvore e arquivo renderizáveis após ${Math.round(performance.now()-written)} ms sem evento`)
})

test('PACK arquivo visível mantém observação própria com explorador fechado e libera o alvo ao sair', async t => {
  t.mock.timers.enable({apis:['setTimeout','Date'],now:1_000})
  const calls:{target:Target; payload:Data}[] = []
  let revision = 'inicial'
  const observer = new VisibleFiles(async (target,payload)=>{
    calls.push({target,payload})
    const dirs = payload.dirs as string[], files = payload.files as string[]
    return {changed:[],cursor:42,generation:target.environmentId,watching:dirs.length,
      versions:{directories:dirs.map(path=>[path,'dir']),files:files.map(path=>[path,revision])}}
  })
  const activity = {...env,workspaceId:'mesma-atividade'}
  const paths:string[][] = [], otherPaths:string[][] = []
  const left = observer.observe(activity,'files',['esquerda.md'],paths.push.bind(paths))
  const right = observer.observe({...activity,sessionId:'ignorada'},'files',['direita.md'],paths.push.bind(paths))
  const other = observer.observe({...activity,environmentId:'outro'},'files',['direita.md'],otherPaths.push.bind(otherPaths))
  const tick = async (ms:number) => {
    t.mock.timers.tick(ms)
    await Promise.resolve()
    await Promise.resolve()
  }
  await tick(0)
  assert.deepEqual(paths,[['esquerda.md'],['direita.md']])
  assert.deepEqual(otherPaths,[['direita.md']])
  assert.deepEqual(calls.map(c=>[c.target.environmentId,c.payload.dirs,c.payload.files]),[
    ['test',[],['esquerda.md','direita.md']],['outro',[],['direita.md']],
  ])
  assert.notEqual(calls[0].payload.watcherId,calls[1].payload.watcherId)
  left.close()
  other.close()
  await tick(0)
  assert.deepEqual(calls.findLast(c=>c.target.environmentId==='test')?.payload.files,['direita.md'])
  assert.deepEqual(calls.findLast(c=>c.target.environmentId==='outro')?.payload.files,[])
  revision='depois da conexão'
  observer.resume()
  await tick(0)
  assert.deepEqual(paths,[['esquerda.md'],['direita.md'],['direita.md']])
  assert.deepEqual(otherPaths,[['direita.md']])
  assert.equal(calls.at(-1)?.payload.cursor,0)
  assert.equal(calls.at(-1)?.payload.reconcile,true)
  const callsBeforeClose = calls.length
  right.close()
  await tick(0)
  assert.deepEqual(calls.at(-1)?.payload.files,[])
  await tick(10_000)
  assert.equal(calls.length,callsBeforeClose+1)
})

test('projeção mostra erro da pasta no lugar dos filhos', () => {
  const rows = projectRows({ '': { entries: [{ name: 'trava', directory: true }, { name: 'ok.md', directory: false }] }, trava: { error: 'EACCES: permissão negada' } }, new Set(['trava']))
  assert.deepEqual(rows.map(r => r.kind === 'error' ? `erro:${r.message}` : r.path), ['trava', 'erro:EACCES: permissão negada', 'ok.md'])
})

test('largura do painel direito fica entre 240 e 560', () => {
  assert.equal(clampExplorerWidth(100), 240)
  assert.equal(clampExplorerWidth(239.6), 240)
  assert.equal(clampExplorerWidth(400), 400)
  assert.equal(clampExplorerWidth(9999), 560)
})

/* ---------- S2 ---------- */

test('itens do menu de contexto por tipo de linha, em grupos', () => {
  assert.deepEqual(menuItems({ directory: false }, false), [['newFile', 'newFolder'], ['cut', 'copy', 'paste'], ['rename', 'duplicate'],
    ['copyPath', 'copyRelativePath', 'mention'], ['reveal', 'vscode'], ['trash']])
  assert.ok(!menuItems({ directory: true }, false).flat().includes('duplicate'))
  assert.equal(menuItems({ directory: true }, false).flat().length, 12)
  assert.deepEqual(menuItems(undefined, false), [['newFile', 'newFolder'], ['paste'], ['copyPath', 'reveal']])
  assert.deepEqual(menuItems({ directory: false }, true), [['copy'], ['copyPath', 'copyRelativePath', 'mention'], ['reveal', 'vscode']])
  assert.deepEqual(menuItems(undefined, true), [['copyPath', 'reveal']])
})

test('files.mkdir cria pasta e recusa nome existente', async t => {
  const f = await fixture(t)
  assert.deepEqual(await f.call('files.mkdir', f.scope, { path: 'notas' }), { path: 'notas' })
  assert.ok(existsSync(join(f.root, 'notas')))
  await assert.rejects(f.call('files.mkdir', f.scope, { path: 'notas' }), /Já existe um item com esse nome/)
  await f.call('files.create', f.scope, { path: 'notas/a.md' })
  assert.ok(existsSync(join(f.root, 'notas', 'a.md')))
})

test('files.rename renomeia e recusa nome existente', async t => {
  const f = await fixture(t)
  writeFileSync(join(f.root, 'a.md'), 'x'); writeFileSync(join(f.root, 'b.md'), 'y')
  assert.deepEqual(await f.call('files.rename', f.scope, { path: 'a.md', name: 'c.md' }), { path: 'c.md' })
  assert.equal(readFileSync(join(f.root, 'c.md'), 'utf8'), 'x')
  await assert.rejects(f.call('files.rename', f.scope, { path: 'c.md', name: 'b.md' }), /Já existe um item com esse nome/)
  assert.equal(readFileSync(join(f.root, 'b.md'), 'utf8'), 'y')
})

test('abas de arquivo seguem a renomeação', () => {
  const scope: Target = { environmentId: 'e', workspaceId: 'w' }, project: Target = { ...scope, projectId: 'p', worktreeId: 't' }
  const tab = (target: Target, path: string): WorkspaceTab => ({ kind: 'file', target, path })
  assert.deepEqual(retarget(tab(project, 'src/a.ts'), project, 'src', 'lib'), tab(project, 'lib/a.ts'))
  assert.deepEqual(retarget(tab(project, 'src/a.ts'), project, 'src/a.ts', 'src/b.ts'), tab(project, 'src/b.ts'))
  assert.deepEqual(retarget(tab(project, 'src2/a.ts'), project, 'src', 'lib'), tab(project, 'src2/a.ts'))
  assert.deepEqual(retarget(tab(scope, 'src/a.ts'), project, 'src', 'lib'), tab(scope, 'src/a.ts'))
})

test('nomes inválidos', async t => {
  for (const name of ['', '/', 'a/b', 'a\\b', 'a\0b', '.', '..', '.git', '.GIT']) assert.equal(fileNameError(name), 'Nome inválido', JSON.stringify(name))
  assert.equal(fileNameError('worktrees', true), 'Nome reservado para os projetos da atividade')
  assert.equal(fileNameError('worktrees', false), undefined)
  assert.equal(fileNameError('.env'), undefined)
  const f = await fixture(t)
  await assert.rejects(f.call('files.mkdir', f.scope, { path: 'worktrees' }), /Nome reservado para os projetos da atividade/)
  await assert.rejects(f.call('files.create', f.scope, { path: '.git' }), /Nome inválido/)
  writeFileSync(join(f.root, 'a.md'), '')
  await assert.rejects(f.call('files.rename', f.scope, { path: 'a.md', name: '..' }), /Nome inválido/)
})

test('nome da cópia ao duplicar', () => {
  const none = () => false
  assert.equal(copyName('a.ts', none), 'a copy.ts')
  assert.equal(copyName('a.ts', n => n === 'a copy.ts'), 'a copy 2.ts')
  assert.equal(copyName('a.ts', n => ['a copy.ts', 'a copy 2.ts'].includes(n)), 'a copy 3.ts')
  assert.equal(copyName('Makefile', none), 'Makefile copy')
  assert.equal(copyName('.env', none), '.env copy')
  assert.equal(copyName('arquivo.tar.gz', none), 'arquivo.tar copy.gz')
})

test('files.duplicate copia arquivo', async t => {
  const f = await fixture(t)
  mkdirSync(join(f.root, 'notas')); writeFileSync(join(f.root, 'notas', 'a.md'), 'conteúdo')
  assert.deepEqual(await f.call('files.duplicate', f.scope, { path: 'notas/a.md' }), { path: 'notas/a copy.md' })
  assert.deepEqual(await f.call('files.duplicate', f.scope, { path: 'notas/a.md' }), { path: 'notas/a copy 2.md' })
  assert.equal(readFileSync(join(f.root, 'notas', 'a copy 2.md'), 'utf8'), 'conteúdo')
  await assert.rejects(f.call('files.duplicate', f.scope, { path: 'notas' }), /Só arquivos podem ser duplicados/)
})

test('files.move move itens e recusa mover para dentro de si', async t => {
  const f = await fixture(t)
  mkdirSync(join(f.root, 'a/b'), { recursive: true }); mkdirSync(join(f.root, 'destino'))
  writeFileSync(join(f.root, 'x.md'), ''); writeFileSync(join(f.root, 'y.md'), '')
  assert.deepEqual(await f.call('files.move', f.scope, { paths: ['x.md', 'y.md'], to: 'destino' }), { paths: ['destino/x.md', 'destino/y.md'] })
  assert.deepEqual(readdirSync(join(f.root, 'destino')).sort(), ['x.md', 'y.md'])
  await assert.rejects(f.call('files.move', f.scope, { paths: ['a'], to: 'a/b' }), /Não é possível mover uma pasta para dentro dela mesma/)
  await assert.rejects(f.call('files.move', f.scope, { paths: ['a'], to: 'a' }), /Não é possível mover uma pasta para dentro dela mesma/)
  writeFileSync(join(f.root, 'x.md'), 'novo')
  await assert.rejects(f.call('files.move', f.scope, { paths: ['x.md'], to: 'destino' }), /Já existe um item com esse nome/)
  // A project's checkout is another scope: its paths do not resolve in the activity's own folder.
  const { target } = f.checkout()
  await assert.rejects(f.call('files.move', target, { paths: ['README.md'], to: 'worktrees' }))
  await assert.rejects(f.call('files.move', f.scope, { paths: ['destino/x.md'], to: 'worktrees' }), /fora da área|reservado/)
})

test('files.trash passa os caminhos absolutos para a lixeira nativa', async t => {
  const f = await fixture(t)
  writeFileSync(join(f.root, 'a.md'), ''); mkdirSync(join(f.root, 'pasta'))
  assert.deepEqual(await f.call('files.trash', f.scope, { paths: ['a.md', 'pasta'] }), { trashed: ['a.md', 'pasta'] })
  assert.deepEqual(f.trashed[0].map(p => relative(f.root, p)), ['a.md', 'pasta'])
  await assert.rejects(f.call('files.trash', f.scope, { paths: [] }), /Selecione ao menos um item/)
})

test('files.trash sem lixeira não apaga nada', async t => {
  const f = await fixture(t)
  t.mock.method(platform, 'trash', async () => { throw Error('A lixeira do sistema não está disponível (gio)') })
  writeFileSync(join(f.root, 'a.md'), 'x')
  await assert.rejects(f.call('files.trash', f.scope, { paths: ['a.md'] }), /A lixeira do sistema não está disponível \(gio\)/)
  assert.equal(readFileSync(join(f.root, 'a.md'), 'utf8'), 'x')
})

test('caminhos copiados absolutos e relativos', () => {
  assert.equal(clipboardPaths(['src/a.ts', 'README.md'], '/repo/', 'absolute'), '/repo/src/a.ts\n/repo/README.md')
  assert.equal(clipboardPaths(['src/a.ts', 'README.md'], '/repo', 'relative'), 'src/a.ts\nREADME.md')
})

test('menção relativa à pasta da sessão', () => {
  assert.equal(mentionText('/atv/worktrees/t1/src/a.ts', '/atv'), '@worktrees/t1/src/a.ts')
  assert.equal(mentionText('/atv/notas/meu plano.md', '/atv/'), '@"notas/meu plano.md"')
  assert.equal(mentionText('/outro/a.ts', '/atv'), '@/outro/a.ts')
})

test('files.reveal abre a pasta do item', async t => {
  const f = await fixture(t)
  mkdirSync(join(f.root, 'notas')); writeFileSync(join(f.root, 'notas', 'a.md'), '')
  await f.call('files.reveal', f.scope, { path: 'notas/a.md' })
  await f.call('files.reveal', f.scope, { path: 'notas' })
  assert.deepEqual(f.revealed.map(p => relative(f.root, p)), ['notas', 'notas'])
})

test('Revelar resolve arquivo e pasta com espaços para o desktop autenticado',async t=>{
  const f=await fixture(t)
  const folder=join(f.root,'Pasta de revisão')
  mkdirSync(folder);writeFileSync(join(folder,'Resumo da atividade.md'),'# Resumo')
  const resolveForDesktop=(path:string,desktop=true)=>dispatch(f.store,command('files.revealPath',f.scope,{path}),f.store,desktop)
  assert.deepEqual(await resolveForDesktop('Pasta de revisão'),{path:folder})
  assert.deepEqual(await resolveForDesktop('Pasta de revisão/Resumo da atividade.md'),{path:folder})
  await assert.rejects(resolveForDesktop('../mirai.sqlite'),(err:unknown)=>err instanceof ApplicationError && err.issue.code==='pathOutsideTheSelectedArea')
  await assert.rejects(resolveForDesktop('Pasta de revisão',false),(err:unknown)=>err instanceof ApplicationError && err.issue.code==='invalidAccess')
  assert.deepEqual(f.revealed,[])
})

if(process.platform==='linux')test('xdg-open tem prioridade e Gio recebe a pasta como um argumento e herda a sessão gráfica do lançador',async t=>{
  const f=await fixture(t)
  const folder=join(f.root,'Pasta de revisão'),log=join(f.dir,'gio.txt')
  mkdirSync(folder)
  const graphical={PATH:f.dir,DISPLAY:':83',WAYLAND_DISPLAY:'wayland-ensaio',DBUS_SESSION_BUS_ADDRESS:'unix:path=/tmp/mirai-ensaio',
    GTK_THEME:'Adwaita:dark',QT_STYLE_OVERRIDE:'Breeze',XDG_CURRENT_DESKTOP:'GNOME',MIRAI_TEST_GIO_LOG:log}
  const previous=Object.fromEntries(Object.keys(graphical).map(name=>[name,process.env[name]]))
  t.after(()=>{for(const [name,value] of Object.entries(previous)){if(value===undefined)delete process.env[name];else process.env[name]=value}})
  Object.assign(process.env,graphical)
  writeFileSync(join(f.dir,'gio'),'#!/bin/sh\nprintf "%s\\n" "$#" "$@" "$DISPLAY" "$WAYLAND_DISPLAY" "$DBUS_SESSION_BUS_ADDRESS" "$GTK_THEME" "$QT_STYLE_OVERRIDE" "$XDG_CURRENT_DESKTOP" > "$MIRAI_TEST_GIO_LOG"\n',{mode:0o700})
  writeFileSync(join(f.dir,'xdg-open'),'#!/bin/sh\nprintf "%s\\n" "$#" "$@" > "$MIRAI_TEST_GIO_LOG"\n',{mode:0o700})
  await revealFolder(folder)
  assert.deepEqual(readFileSync(log,'utf8').trimEnd().split('\n'),['1',folder])
  rmSync(join(f.dir,'xdg-open'))
  await revealFolder(folder)
  assert.deepEqual(readFileSync(log,'utf8').trimEnd().split('\n'),['3','open','--',folder,graphical.DISPLAY,graphical.WAYLAND_DISPLAY,
    graphical.DBUS_SESSION_BUS_ADDRESS,graphical.GTK_THEME,graphical.QT_STYLE_OVERRIDE,graphical.XDG_CURRENT_DESKTOP])
})

if(process.platform==='linux')test('Gio ausente ou com falha preserva o motivo traduzível',async t=>{
  const f=await fixture(t)
  const currentPath=process.env.PATH
  t.after(()=>{if(currentPath===undefined)delete process.env.PATH;else process.env.PATH=currentPath})
  process.env.PATH=f.dir
  await assert.rejects(revealFolder(f.root),(err:unknown)=>{
    assert.ok(err instanceof ApplicationError)
    assert.deepEqual(err.issue,{code:'fileManagerUnavailableGio',args:[]})
    assert.equal(formatMessage(err.issue,'en'),'File manager unavailable (gio)')
    return true
  })
  writeFileSync(join(f.dir,'gio'),'#!/bin/sh\nprintf "%s\\n" "sessão gráfica indisponível" >&2\nexit 1\n',{mode:0o700})
  await assert.rejects(revealFolder(f.root),(err:unknown)=>{
    assert.ok(err instanceof ApplicationError)
    assert.deepEqual(err.issue,{code:'couldNotOpenTheFileManager',args:['sessão gráfica indisponível']})
    assert.equal(formatMessage(err.issue,'pt-BR'),'Não foi possível abrir o gerenciador de arquivos: sessão gráfica indisponível')
    return true
  })
})

test('pilha de desfazer guarda 50 operações e refaz', async () => {
  const stack = new UndoStack()
  const log: string[] = []
  for (let i = 0; i < 55; i++) stack.push({ label: `op${i}`, undo: async () => { log.push(`u${i}`) }, redo: async () => { log.push(`r${i}`) } })
  assert.equal(stack.size, 50)
  let undone = 0
  while (await stack.undo()) undone++
  assert.equal(undone, 50)
  assert.equal(log.at(-1), 'u5')
  await stack.redo()
  assert.equal(log.at(-1), 'r5')
  // A rename undone puts the name back.
  let name = 'b.md'
  const rename = new UndoStack()
  rename.push({ label: 'Renomear', undo: async () => { name = 'a.md' }, redo: async () => { name = 'b.md' } })
  await rename.undo(); assert.equal(name, 'a.md')
  await rename.redo(); assert.equal(name, 'b.md')
})

test('desfazer criação recusa arquivo alterado', async () => {
  let removed = false
  await assert.rejects(undoCreatedFile(async () => 'texto', async () => { removed = true }), /O arquivo mudou depois de criado; desfazer foi cancelado/)
  assert.equal(removed, false)
  await undoCreatedFile(async () => '', async () => { removed = true })
  assert.equal(removed, true)
})

test('busca por nome e caminho', () => {
  const files = ['src/auth/session.ts', 'src/main.ts', 'docs/sessions.md', 'README.md']
  assert.deepEqual(searchFiles(files, 'sess'), ['docs/sessions.md', 'src/auth/session.ts'])
  assert.deepEqual(searchFiles(files, 'AUTH/S'), ['src/auth/session.ts'])
  assert.deepEqual(searchFiles(files, 'nada'), [])
  assert.equal(searchFiles(Array.from({ length: 300 }, (_, i) => `f${i}.ts`), 'f').length, 200)
})

test('lista recursiva ignora .git e node_modules e marca o limite', async t => {
  const f = await fixture(t)
  const { target } = f.checkout({ 'src/a.ts': '', 'node_modules/x/i.js': '' })
  const listed = await f.call('files.list', target, { path: '', recursive: true }) as { files: string[]; truncated: boolean }
  assert.deepEqual(listed.files.sort(), ['src/a.ts'])
  assert.equal(listed.truncated, false)
  mkdirSync(join(f.root, 'muitos'))
  for (let i = 0; i < 5005; i++) writeFileSync(join(f.root, 'muitos', `f${i}`), '')
  const many = await f.call('files.list', f.scope, { path: '', recursive: true }) as { files: string[]; truncated: boolean }
  assert.equal(many.files.length, 5000)
  assert.equal(many.truncated, true)
  assert.ok(many.files.every(p => !p.startsWith('worktrees/')))
})

test('ações de escrita recusam atividade arquivada', async t => {
  const f = await fixture(t)
  const { target } = f.checkout()
  writeFileSync(join(f.root, 'a.md'), '')
  f.archive()
  for (const [action, payload] of [['files.mkdir', { path: 'n' }], ['files.rename', { path: 'a.md', name: 'b.md' }], ['files.move', { paths: ['a.md'], to: '' }],
    ['files.duplicate', { path: 'a.md' }], ['files.trash', { paths: ['a.md'] }]] as [string, Data][])
    await assert.rejects(f.call(action, f.scope, payload), /Atividade arquivada/, action)
  for (const action of ['git.stage', 'git.unstage', 'git.commit', 'git.pull', 'git.push'])
    await assert.rejects(f.call(action, target, { message: 'x' }), /Atividade arquivada/, action)
  await assert.rejects(f.call('git.discard', target, { paths: ['README.md'] }), /Atividade arquivada/)
  assert.equal((await f.call('git.status', target)).branch, 'main')
  await f.call('files.reveal', f.scope, { path: 'a.md' })
})

test('seleção com ctrl e shift', () => {
  const rows = projectRows({ '': { entries: ['a', 'b', 'c', 'd'].map(name => ({ name, directory: false })) } }, new Set())
  let sel = selectRows({ paths: [] }, 'b', 'replace', rows)
  assert.deepEqual(sel.paths, ['b'])
  sel = selectRows(sel, 'd', 'toggle', rows)
  assert.deepEqual(sel.paths, ['b', 'd'])
  sel = selectRows(sel, 'b', 'toggle', rows)
  assert.deepEqual(sel.paths, ['d'])
  sel = selectRows({ paths: ['a'], anchor: 'a' }, 'c', 'range', rows)
  assert.deepEqual(sel.paths, ['a', 'b', 'c'])
  sel = selectRows({ paths: ['d'], anchor: 'd' }, 'b', 'range', rows)
  assert.deepEqual(sel.paths, ['b', 'c', 'd'])
})

/* ---------- S3 ---------- */

test('git.status num repositório com upstream', async t => {
  const f = await fixture(t)
  const { target, cwd } = f.checkout({ 'a.md': '1\n', 'b.md': '1\n' })
  const remote = join(f.dir, 'remote.git')
  gitIn(f.dir, 'init', '-q', '-b', 'main', '--bare', remote)
  gitIn(cwd, 'remote', 'add', 'origin', remote); gitIn(cwd, 'push', '-q', '-u', 'origin', 'main')
  writeFileSync(join(cwd, 'a.md'), '2\n'); gitIn(cwd, 'commit', '-qam', 'dois')
  writeFileSync(join(cwd, 'b.md'), '2\n'); gitIn(cwd, 'add', 'b.md'); writeFileSync(join(cwd, 'b.md'), '3\n')
  writeFileSync(join(cwd, 'novo.md'), '')
  const status = await f.call('git.status', target)
  assert.equal(status.branch, 'main')
  assert.equal(status.upstream, 'origin/main')
  assert.equal(status.ahead, 1); assert.equal(status.behind, 0)
  assert.deepEqual(status.staged, [{ path: 'b.md', letter: 'M' }])
  assert.deepEqual(status.changes, [{ path: 'b.md', letter: 'M' }, { path: 'novo.md', letter: 'U' }])
  assert.deepEqual(status.conflicts, [])
})

test('porcelain v2 vira grupos e letras', () => {
  const h = '0'.repeat(40)
  const records = ['# branch.oid ' + h, '# branch.head feat/x', '# branch.upstream origin/feat/x', '# branch.ab +2 -3',
    `1 .M N... 100644 100644 100644 ${h} ${h} a.ts`, `1 M. N... 100644 100644 100644 ${h} ${h} b.ts`, `1 MM N... 100644 100644 100644 ${h} ${h} c.ts`,
    '? x', `2 R. N... 100644 100644 100644 ${h} ${h} R100 novo.ts`, 'velho.ts', `u UU N... 100644 100644 100644 100644 ${h} ${h} ${h} d.ts`,
    `1 A. N... 000000 100644 100644 ${h} ${h} e.ts`, `1 .D N... 100644 100644 000000 ${h} ${h} f.ts`]
  const s = parseStatus(records.join('\0') + '\0')
  assert.equal(s.branch, 'feat/x'); assert.equal(s.upstream, 'origin/feat/x'); assert.equal(s.ahead, 2); assert.equal(s.behind, 3)
  assert.deepEqual(s.staged, [{ path: 'b.ts', letter: 'M' }, { path: 'c.ts', letter: 'M' }, { path: 'e.ts', letter: 'A' }, { path: 'novo.ts', letter: 'R', from: 'velho.ts' }])
  assert.deepEqual(s.changes, [{ path: 'a.ts', letter: 'M' }, { path: 'c.ts', letter: 'M' }, { path: 'f.ts', letter: 'D' }, { path: 'x', letter: 'U' }])
  assert.deepEqual(s.conflicts, [{ path: 'd.ts', letter: 'C' }])
  assert.equal(parseStatus('# branch.head (detached)\0').branch, null)
})

test('worktree.diff de um arquivo staged e não staged', async t => {
  const f = await fixture(t)
  const { target, cwd } = f.checkout({ 'a.md': 'um\n' })
  writeFileSync(join(cwd, 'a.md'), 'dois\n'); gitIn(cwd, 'add', 'a.md'); writeFileSync(join(cwd, 'a.md'), 'três\n')
  writeFileSync(join(cwd, 'novo.md'), 'oi\n')
  const staged = String((await f.call('worktree.diff', target, { file: 'a.md', staged: true })).diff)
  assert.match(staged, /^-um$/m); assert.match(staged, /^\+dois$/m)
  const working = String((await f.call('worktree.diff', target, { file: 'a.md' })).diff)
  assert.match(working, /^-dois$/m); assert.match(working, /^\+três$/m)
  assert.match(String((await f.call('worktree.diff', target, { file: 'novo.md' })).diff), /^\+oi$/m)
  await assert.rejects(f.call('worktree.diff', target, { file: '../fora' }), /Arquivo inválido/)
})

test('chave da aba diff inclui arquivo e lado', () => {
  const target: Target = { environmentId: 'e', workspaceId: 'w', projectId: 'p', worktreeId: 't' }
  const whole = tabKey({ kind: 'diff', target, name: 'api', path: '/x' })
  const working = tabKey({ kind: 'diff', target, name: 'api', path: '/x', file: 'a.ts' })
  const staged = tabKey({ kind: 'diff', target, name: 'api', path: '/x', file: 'a.ts', staged: true })
  assert.equal(new Set([whole, working, staged]).size, 3)
  assert.equal(whole, JSON.stringify(['diff', 'e', 'w', 'p', 't', null]))
})

test('git.stage e git.unstage', async t => {
  const f = await fixture(t)
  const { target, cwd } = f.checkout({ 'a.md': '1\n', 'b.md': '1\n' })
  writeFileSync(join(cwd, 'a.md'), '2\n'); writeFileSync(join(cwd, 'b.md'), '2\n')
  let s = await f.call('git.stage', target, { paths: ['a.md'] })
  assert.deepEqual((s.staged as { path: string }[]).map(c => c.path), ['a.md'])
  s = await f.call('git.stage', target, {})
  assert.deepEqual((s.staged as { path: string }[]).map(c => c.path), ['a.md', 'b.md'])
  s = await f.call('git.unstage', target, { paths: ['b.md'] })
  assert.deepEqual((s.staged as { path: string }[]).map(c => c.path), ['a.md'])
  s = await f.call('git.unstage', target, {})
  assert.deepEqual(s.staged, [])
  assert.equal((s.changes as unknown[]).length, 2)
})

test('git.discard restaura e manda novos para a lixeira', async t => {
  const f = await fixture(t)
  const { target, cwd } = f.checkout({ 'a.md': 'original\n' })
  writeFileSync(join(cwd, 'a.md'), 'mudou\n'); writeFileSync(join(cwd, 'novo.md'), '')
  const s = await f.call('git.discard', target, { paths: ['a.md', 'novo.md'] })
  assert.equal(readFileSync(join(cwd, 'a.md'), 'utf8'), 'original\n')
  assert.deepEqual(f.trashed.map(list => list.map(p => relative(cwd, p))), [['novo.md']])
  assert.deepEqual(s.changes, [])
})

test('git.commit com e sem stage', async t => {
  const f = await fixture(t)
  const { target, cwd } = f.checkout({ 'a.md': '1\n' })
  writeFileSync(join(cwd, 'a.md'), '2\n')
  await assert.rejects(f.call('git.commit', target, { message: '   ' }), /Escreva a mensagem do commit/)
  await assert.rejects(f.call('git.commit', target, { message: 'sem stage' }), /Nada para commit/)
  const s = await f.call('git.commit', target, { message: 'tudo', all: true })
  assert.deepEqual(s.staged, []); assert.deepEqual(s.changes, [])
  assert.equal(gitIn(cwd, 'log', '-1', '--format=%s'), 'tudo')
  writeFileSync(join(cwd, 'a.md'), '3\n'); gitIn(cwd, 'add', 'a.md')
  await f.call('git.commit', target, { message: 'com stage' })
  assert.equal(gitIn(cwd, 'log', '-1', '--format=%s'), 'com stage')
})

test('git.pull e git.push com remote local', async t => {
  const f = await fixture(t)
  const { target, cwd } = f.checkout({ 'a.md': '1\n' })
  const remote = join(f.dir, 'remote.git')
  gitIn(f.dir, 'init', '-q', '-b', 'main', '--bare', remote)
  gitIn(cwd, 'remote', 'add', 'origin', remote)
  let s = await f.call('git.push', target)
  assert.equal(s.upstream, 'origin/main')
  const other = join(f.dir, 'outro')
  gitIn(f.dir, 'clone', '-q', remote, other)
  writeFileSync(join(other, 'b.md'), 'do outro\n'); gitIn(other, 'add', '-A'); gitIn(other, 'commit', '-qm', 'outro'); gitIn(other, 'push', '-q')
  gitIn(cwd, 'fetch', '-q')
  assert.equal((await f.call('git.status', target)).behind, 1)
  s = await f.call('git.pull', target)
  assert.equal(s.behind, 0)
  assert.equal(readFileSync(join(cwd, 'b.md'), 'utf8'), 'do outro\n')
  writeFileSync(join(cwd, 'c.md'), ''); gitIn(cwd, 'add', '-A'); gitIn(cwd, 'commit', '-qm', 'meu')
  assert.equal((await f.call('git.status', target)).ahead, 1)
  s = await f.call('git.push', target)
  assert.equal(s.ahead, 0)
})

test('git.pull recusa histórico divergente com a última linha do git', async t => {
  const f = await fixture(t)
  const { target, cwd } = f.checkout({ 'a.md': '1\n' })
  const remote = join(f.dir, 'remote.git')
  gitIn(f.dir, 'init', '-q', '-b', 'main', '--bare', remote)
  gitIn(cwd, 'remote', 'add', 'origin', remote); gitIn(cwd, 'push', '-q', '-u', 'origin', 'main')
  const other = join(f.dir, 'outro')
  gitIn(f.dir, 'clone', '-q', remote, other)
  writeFileSync(join(other, 'b.md'), ''); gitIn(other, 'add', '-A'); gitIn(other, 'commit', '-qm', 'outro'); gitIn(other, 'push', '-q')
  writeFileSync(join(cwd, 'c.md'), ''); gitIn(cwd, 'add', '-A'); gitIn(cwd, 'commit', '-qm', 'meu')
  const head = gitIn(cwd, 'rev-parse', 'HEAD')
  await assert.rejects(f.call('git.pull', target), /^Error: Não foi possível fazer pull: .*(fast-forward|Not possible)/i)
  assert.equal(gitIn(cwd, 'rev-parse', 'HEAD'), head)
})

test('contagem de alterações por escopo', () => {
  const c = (path: string, letter: 'M' | 'U' | 'C' = 'M') => ({ path, letter })
  assert.equal(changedCount({ staged: [c('a')], changes: [c('a'), c('b', 'U')], conflicts: [] }), 2)
  assert.equal(changedCount({ staged: [], changes: [], conflicts: [] }), 0)
  assert.equal(changedCount({ staged: [], changes: [], conflicts: [c('x', 'C')] }), 1)
})

test('decoração da árvore pelo status do git', () => {
  const { files, folders } = decorations({ staged: [{ path: 'src/a.ts', letter: 'A' }], changes: [{ path: 'src/auth/b.ts', letter: 'M' }, { path: 'c.md', letter: 'U' }], conflicts: [] })
  assert.equal(files.get('src/a.ts'), 'A'); assert.equal(files.get('src/auth/b.ts'), 'M'); assert.equal(files.get('c.md'), 'U')
  assert.deepEqual([...folders].sort(), ['src', 'src/auth'])
  assert.equal(decorations(undefined).files.size, 0)
})

/* ---------- S4 ---------- */

test('PR do gh vira o resumo da aba', () => {
  assert.equal(prStateLabel({ state: 'OPEN', draft: false }), 'Aberto')
  assert.equal(prStateLabel({ state: 'OPEN', draft: true }), 'Rascunho')
  assert.equal(prStateLabel({ state: 'MERGED', draft: false }), 'Mergeado')
  assert.equal(prStateLabel({ state: 'CLOSED', draft: false }), 'Fechado')
})

test('checks classificados e ordenados', () => {
  const check = (name: string, status: string | null, conclusion: string | null) => ({ name, status, conclusion, url: null })
  const table: [string | null, string | null, string][] = [
    ['COMPLETED', 'FAILURE', 'failed'], ['COMPLETED', 'TIMED_OUT', 'failed'], ['COMPLETED', 'CANCELLED', 'failed'], ['COMPLETED', 'ACTION_REQUIRED', 'failed'],
    ['QUEUED', null, 'pending'], ['IN_PROGRESS', null, 'pending'], ['PENDING', null, 'pending'], ['WAITING', null, 'pending'],
    ['COMPLETED', 'SUCCESS', 'success'], ['COMPLETED', 'SKIPPED', 'skipped'], ['COMPLETED', 'NEUTRAL', 'skipped'],
  ]
  assert.equal(table.length, 11)
  for (const [status, conclusion, state] of table) assert.equal(checkState({ status, conclusion }), state, `${status} ${conclusion}`)
  // A commit status context carries its state where a check run carries its conclusion.
  assert.equal(checkState({ status: null, conclusion: 'PENDING' }), 'pending')
  assert.equal(checkState({ status: null, conclusion: 'ERROR' }), 'failed')
  const sorted = sortChecks([check('z ok', 'COMPLETED', 'SUCCESS'), check('skip', 'COMPLETED', 'SKIPPED'), check('run', 'IN_PROGRESS', null), check('bad', 'COMPLETED', 'FAILURE')])
  assert.deepEqual(sorted.map(c => c.name), ['bad', 'run', 'z ok', 'skip'])
  assert.deepEqual(checkSummary(sorted), { failed: 1, pending: 1, success: 1, skipped: 1 })
})

test('comentários e reviews com bots separados', async t => {
  const f = await fixture(t)
  const { target, cwd } = f.checkout()
  gitIn(cwd, 'remote', 'add', 'origin', 'git@github.com:acme/api.git')
  const bin = join(f.dir, 'bin'); mkdirSync(bin)
  const fake = { 'pr view': { number: 7, title: 'Corrige login', state: 'OPEN', isDraft: false, url: 'https://github.com/acme/api/pull/7', updatedAt: '2026-12-11T10:00:00Z',
    statusCheckRollup: [{ name: 'build', status: 'COMPLETED', conclusion: 'SUCCESS', detailsUrl: 'u' }, { context: 'ci/legacy', state: 'PENDING', targetUrl: 'v' }] },
    comments: [{ user: { login: 'ana', type: 'User' }, body: 'oi', created_at: '2026-12-11T09:00:00Z' }, { user: { login: 'revisor', type: 'Bot' }, body: 'ok', created_at: '2026-12-11T11:00:00Z' }],
    reviews: [{ user: { login: 'leo', type: 'User' }, body: '', state: 'APPROVED', submitted_at: '2026-12-11T10:30:00Z' }] }
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\ncase "$*" in\n  *"pr view"*) cat <<'J'\n${JSON.stringify(fake['pr view'])}\nJ\n;;\n  *issues*) cat <<'J'\n${JSON.stringify(fake.comments)}\nJ\n;;\n  *reviews*) cat <<'J'\n${JSON.stringify(fake.reviews)}\nJ\n;;\nesac\n`, { mode: 0o755 })
  const path = process.env.PATH
  process.env.PATH = `${bin}:${path}`
  t.after(() => { process.env.PATH = path })
  const result = await f.call('github.pr', target) as { pr: { number: number; state: string }; checks: { name: string; conclusion: string }[]; comments: { author: string; bot: boolean; kind: string }[] }
  assert.equal(result.pr.number, 7)
  assert.deepEqual(result.checks.map(c => [c.name, c.conclusion]), [['build', 'SUCCESS'], ['ci/legacy', 'PENDING']])
  assert.deepEqual(result.comments.map(c => [c.author, c.bot, c.kind]), [['ana', false, 'comment'], ['leo', false, 'review'], ['revisor', true, 'comment']])
})

test('github.pr sem PR, sem gh e fora do GitHub', async t => {
  const f = await fixture(t)
  const { target, cwd } = f.checkout()
  await assert.rejects(f.call('github.pr', target), /Configure o remoto origin do GitHub/)
  gitIn(cwd,'remote','add','origin','https://gitlab.com/acme/api.git')
  await assert.rejects(f.call('github.pr', target), /O remote origin não está no GitHub/)
  gitIn(cwd,'remote','remove','origin')
  gitIn(cwd, 'remote', 'add', 'origin', 'https://github.com/acme/api.git')
  const bin = join(f.dir, 'bin'); mkdirSync(bin)
  writeFileSync(join(bin, 'gh'), '#!/bin/sh\necho \'no pull requests found for branch "main"\' >&2\nexit 1\n', { mode: 0o755 })
  const path = process.env.PATH
  t.after(() => { process.env.PATH = path })
  process.env.PATH = `${bin}:${path}`
  assert.deepEqual(await f.call('github.pr', target), { pr: null, branch: 'main', checks: [], comments: [] })
  // gh is missing while git still runs: a folder holding only git.
  const only = join(f.dir, 'so-git'); mkdirSync(only)
  symlinkSync(execFileSync('sh', ['-c', 'command -v git'], { env: { PATH: path }, encoding: 'utf8' }).trim(), join(only, 'git'))
  process.env.PATH = only
  await assert.rejects(f.call('github.pr', target), /Instale o GitHub CLI \(gh\) para ver os pull requests/)
})

test('intervalo de atualização das verificações', () => {
  assert.equal(checksRefresh([{ name: 'a', status: 'IN_PROGRESS', conclusion: null, url: null }]), 30_000)
  assert.equal(checksRefresh([{ name: 'a', status: 'COMPLETED', conclusion: 'SUCCESS', url: null }]), undefined)
  assert.equal(checksRefresh([]), undefined)
})

test('ponto do ícone de verificações', () => {
  const c = (conclusion: string | null, status = 'COMPLETED') => ({ name: 'x', status, conclusion, url: null })
  assert.equal(checksDot([c('SUCCESS'), c('FAILURE'), c(null, 'IN_PROGRESS')]), 'failed')
  assert.equal(checksDot([c('SUCCESS'), c(null, 'QUEUED')]), 'pending')
  assert.equal(checksDot([c('SUCCESS'), c('SKIPPED')]), undefined)
  assert.equal(checksDot([]), undefined)
})

/* ---------- Cross-cutting ---------- */

test('chamadas nativas ficam em native.ts com nota de plataforma', () => {
  const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? sources(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : [])
  const nativePath = join('apps/service/src', 'environment', 'native.ts')
  const offenders = sources('apps/service/src').filter(file => file !== nativePath && /['"](gio|xdg-open|explorer\.exe|osascript)['"]/.test(readFileSync(file, 'utf8')))
  assert.deepEqual(offenders, [])
  const native = readFileSync(nativePath, 'utf8')
  const calls = [...native.matchAll(/run\('gio',\['(\w+)'/g)].map(m => m[1])
  assert.deepEqual(calls, ['trash', 'open'])
  assert.equal([...native.matchAll(/PLATFORM\(linux\): .+ Windows: .+/g)].length, calls.length)
  assert.equal([...native.matchAll(/macOS: /g)].length, calls.length)
})

test('ações novas recusam caminhos fora da área', async t => {
  const f = await fixture(t)
  mkdirSync(join(f.root, 'pasta')); writeFileSync(join(f.root, 'a.md'), '')
  symlinkSync(f.dir, join(f.root, 'link'))
  const cases: [string, Data][] = [['files.mkdir', { path: '../fora' }], ['files.rename', { path: '../a', name: 'b' }], ['files.rename', { path: 'link', name: 'b' }],
    ['files.move', { paths: ['a.md'], to: 'link' }], ['files.move', { paths: ['../x'], to: 'pasta' }], ['files.duplicate', { path: 'link/mirai.sqlite' }],
    ['files.trash', { paths: ['../mirai.sqlite'] }], ['files.trash', { paths: ['link'] }], ['files.reveal', { path: '/etc' }], ['files.watch', { watcherId: 'w', dirs: ['..'] }]]
  for (const [action, payload] of cases) {
    const result = f.call(action, f.scope, payload)
    if (action === 'files.watch') { assert.equal(((await result) as { watching: number }).watching, 0); continue }
    await assert.rejects(result, /Caminho|Link|área/, `${action} ${JSON.stringify(payload)}`)
  }
  assert.ok(existsSync(join(f.dir, 'mirai.sqlite')))
  assert.deepEqual(f.trashed, [])
})

/* ---------- Verifier findings ---------- */

test('renomear só a caixa não sobrescreve outro arquivo', async t => {
  const f = await fixture(t)
  writeFileSync(join(f.root, 'readme.md'), 'minúsculo'); writeFileSync(join(f.root, 'README.md'), 'maiúsculo')
  await assert.rejects(f.call('files.rename', f.scope, { path: 'readme.md', name: 'README.md' }), /Já existe um item com esse nome/)
  assert.equal(readFileSync(join(f.root, 'README.md'), 'utf8'), 'maiúsculo')
  assert.equal(readFileSync(join(f.root, 'readme.md'), 'utf8'), 'minúsculo')
  writeFileSync(join(f.root, 'nota.md'), 'x')
  assert.deepEqual(await f.call('files.rename', f.scope, { path: 'nota.md', name: 'Nota.md' }), { path: 'Nota.md' })
  assert.equal(readFileSync(join(f.root, 'Nota.md'), 'utf8'), 'x')
})

test('stage e descartar tratam o caminho como nome, não padrão', async t => {
  const f = await fixture(t)
  const { target, cwd } = f.checkout({ 'a.md': '1\n', 'b.md': '1\n', '[ab].md': '1\n' })
  for (const name of ['a.md', 'b.md', '[ab].md']) writeFileSync(join(cwd, name), '2\n')
  const staged = await f.call('git.stage', target, { paths: ['[ab].md'] })
  assert.deepEqual((staged.staged as { path: string }[]).map(c => c.path), ['[ab].md'])
  await f.call('git.unstage', target, { paths: ['[ab].md'] })
  await f.call('git.discard', target, { paths: ['[ab].md'] })
  assert.equal(readFileSync(join(cwd, '[ab].md'), 'utf8'), '1\n')
  assert.equal(readFileSync(join(cwd, 'a.md'), 'utf8'), '2\n')
  assert.equal(readFileSync(join(cwd, 'b.md'), 'utf8'), '2\n')
})

test('files.watch recriado devolve todas as pastas a um cursor adiantado', async t => {
  const f = await fixture(t)
  mkdirSync(join(f.root, 'notas'))
  const watch = folderWatcher(f, 'w3', ['', 'notas'])
  const first = await watch.poll(0)
  writeFileSync(join(f.root, 'notas', 'a.md'), '')
  const seen = await watch.next(first.cursor)
  assert.deepEqual(seen.changed, ['notas'])
  sweepWatchers(f.store, Date.now() + 10_001)
  const again = await watch.poll(seen.cursor)
  assert.notEqual(again.generation, seen.generation)
  assert.deepEqual(again.changed.sort(), ['', 'notas'])
  writeFileSync(join(f.root, 'notas', 'b.md'), '')
  assert.deepEqual((await watch.next(again.cursor)).changed, ['notas'])
})

test('mover uma pasta com uma subpasta selecionada move a pasta inteira', async t => {
  const f = await fixture(t)
  mkdirSync(join(f.root, 'a/b'), { recursive: true }); writeFileSync(join(f.root, 'a/b/x.md'), ''); mkdirSync(join(f.root, 'destino'))
  assert.deepEqual(await f.call('files.move', f.scope, { paths: ['a', 'a/b'], to: 'destino' }), { paths: ['destino/a'] })
  assert.ok(existsSync(join(f.root, 'destino/a/b/x.md')))
})

test('lixeira real para no primeiro item que falha e informa os movidos', async t => {
  const f = await fixture(t)
  t.mock.method(platform, 'trash', trashPaths)
  const bin = join(f.dir, 'bin'); mkdirSync(bin)
  writeFileSync(join(bin, 'gio'), '#!/bin/sh\ncase "$3" in *falha*) echo "Erro ao mover: $3" >&2; exit 1;; esac\nrm -rf "$3"\n', { mode: 0o755 })
  const path = process.env.PATH
  process.env.PATH = `${bin}:${path}`
  t.after(() => { process.env.PATH = path })
  for (const name of ['a.md', 'falha.md', 'c.md']) writeFileSync(join(f.root, name), '')
  const result = await f.call('files.trash', f.scope, { paths: ['a.md', 'falha.md', 'c.md'] })
  assert.deepEqual(result.trashed, ['a.md'])
  assert.equal(result.failed, 'falha.md')
  assert.match(String(result.error), /Não foi possível mover para a lixeira: Erro ao mover/)
  assert.ok(!existsSync(join(f.root, 'a.md')))
  assert.ok(existsSync(join(f.root, 'falha.md')) && existsSync(join(f.root, 'c.md')))
  await assert.rejects(f.call('files.trash', f.scope, { paths: ['falha.md'] }), /Não foi possível mover para a lixeira/)
  process.env.PATH = join(f.dir, 'vazio')
  await assert.rejects(f.call('files.trash', f.scope, { paths: ['c.md'] }), /A lixeira do sistema não está disponível \(gio\)/)
  assert.ok(existsSync(join(f.root, 'c.md')))
})

test('desfazer e refazer as operações da árvore no serviço', async t => {
  const f = await fixture(t)
  const call: Call = (action, payload = {}) => f.call(action, f.scope, payload)
  const tabs: string[] = []
  const follow = (a: string, b: string) => tabs.push(`${a}->${b}`)
  // Novo arquivo: desfaz vazio, recusa alterado.
  await call('files.create', { path: 'n.md' })
  const created = createdFile(call, 'n.md')
  await created.undo(); assert.ok(!existsSync(join(f.root, 'n.md')))
  await created.redo(); assert.ok(existsSync(join(f.root, 'n.md')))
  writeFileSync(join(f.root, 'n.md'), 'texto')
  await assert.rejects(created.undo(), /O arquivo mudou depois de criado; desfazer foi cancelado/)
  // Nova pasta: desfaz vazia, recusa com conteúdo.
  await call('files.mkdir', { path: 'p' })
  const folder = createdFolder(call, 'p')
  await folder.undo(); assert.ok(!existsSync(join(f.root, 'p')))
  await folder.redo(); writeFileSync(join(f.root, 'p', 'x'), '')
  await assert.rejects(folder.undo(), /A pasta mudou depois de criada; desfazer foi cancelado/)
  // Duplicar: desfaz a cópia igual, recusa a cópia alterada.
  writeFileSync(join(f.root, 'o.md'), 'orig')
  const copy = String((await call('files.duplicate', { path: 'o.md' })).path)
  const dup = duplicated(call, 'o.md', copy)
  await dup.undo(); assert.ok(!existsSync(join(f.root, copy)))
  await dup.redo(); writeFileSync(join(f.root, 'o copy.md'), 'mexi')
  await assert.rejects(dup.undo(), /A cópia mudou depois de criada; desfazer foi cancelado/)
  // Renomear: volta o nome e as abas.
  writeFileSync(join(f.root, 'r.md'), 'r')
  await call('files.rename', { path: 'r.md', name: 's.md' })
  const ren = renamed(call, 'r.md', 's.md', follow)
  await ren.undo(); assert.ok(existsSync(join(f.root, 'r.md')) && !existsSync(join(f.root, 's.md')))
  await ren.redo(); assert.ok(existsSync(join(f.root, 's.md')))
  assert.deepEqual(tabs.splice(0), ['s.md->r.md', 'r.md->s.md'])
  // Mover: volta cada item à pasta de origem.
  mkdirSync(join(f.root, 'de')); mkdirSync(join(f.root, 'para')); writeFileSync(join(f.root, 'de', 'm.md'), '')
  const dest = (await call('files.move', { paths: ['de/m.md', 's.md'], to: 'para' })).paths as string[]
  const mv = moved(call, ['de/m.md', 's.md'], dest, 'para', follow)
  await mv.undo()
  assert.ok(existsSync(join(f.root, 'de', 'm.md')) && existsSync(join(f.root, 's.md')))
  await mv.redo()
  assert.ok(existsSync(join(f.root, 'para', 'm.md')) && existsSync(join(f.root, 'para', 's.md')))
  assert.deepEqual(tabs, ['para/m.md->de/m.md', 'para/s.md->s.md', 'de/m.md->para/m.md', 's.md->para/s.md'])
})

test('limite da lista recursiva só com o arquivo 5.001', async t => {
  const f = await fixture(t)
  mkdirSync(join(f.root, 'muitos')); mkdirSync(join(f.root, 'vazia'))
  for (let i = 0; i < 5000; i++) writeFileSync(join(f.root, 'muitos', `f${i}`), '')
  const exact = await f.call('files.list', f.scope, { path: '', recursive: true }) as { files: string[]; truncated: boolean }
  assert.equal(exact.files.length, 5000); assert.equal(exact.truncated, false)
  writeFileSync(join(f.root, 'vazia', 'mais'), '')
  const over = await f.call('files.list', f.scope, { path: '', recursive: true }) as { files: string[]; truncated: boolean }
  assert.equal(over.files.length, 5000); assert.equal(over.truncated, true)
})

test('push e commit que falham devolvem a última linha do git e não mudam nada', async t => {
  const f = await fixture(t)
  const { target, cwd } = f.checkout({ 'a.md': '1\n' })
  await assert.rejects(f.call('git.push', target), /^Error: Não foi possível fazer push: .+/)
  writeFileSync(join(cwd, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\necho "lint falhou em a.md" >&2\nexit 1\n', { mode: 0o755 })
  writeFileSync(join(cwd, 'a.md'), '2\n'); gitIn(cwd, 'add', 'a.md')
  const head = gitIn(cwd, 'rev-parse', 'HEAD')
  await assert.rejects(f.call('git.commit', target, { message: 'x' }), /^Error: Não foi possível criar o commit: lint falhou em a.md$/)
  assert.equal(gitIn(cwd, 'rev-parse', 'HEAD'), head)
  assert.deepEqual((await f.call('git.status', target)).staged, [{ path: 'a.md', letter: 'M' }])
})

test('files.watch observa as 256 primeiras pastas e mantém o watcher com menos de 10 s', async t => {
  const f = await fixture(t)
  const dirs = Array.from({ length: watchLimit + 1 }, (_, i) => `d${i}`)
  for (const d of dirs) mkdirSync(join(f.root, d))
  const watch = folderWatcher(f, 'w4', dirs)
  const first = await watch.poll(0)
  sweepWatchers(f.store, Date.now() + 9_000)
  writeFileSync(join(f.root, `d${watchLimit}`, 'x'), ''); writeFileSync(join(f.root, 'd0', 'x'), '')
  const { changed } = await watch.next(first.cursor)
  assert.deepEqual(changed, ['d0'])
})

test('largura salva e número do ícone', () => {
  const data = new Map<string, string>()
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) } }
  assert.equal(readExplorerWidth(storage), 300)
  assert.equal(saveExplorerWidth(storage, 1000), 560)
  assert.equal(readExplorerWidth(storage), 560)
  saveExplorerWidth(storage, 333.4)
  assert.equal(readExplorerWidth(storage), 333)
  assert.equal(badgeText(0), undefined); assert.equal(badgeText(1), '1'); assert.equal(badgeText(99), '99'); assert.equal(badgeText(100), '99+')
})

test('aba diff sem arquivo mostra a worktree inteira', async t => {
  const f = await fixture(t)
  const { target, cwd } = f.checkout({ 'a.md': '1\n' })
  writeFileSync(join(cwd, 'a.md'), '2\n'); writeFileSync(join(cwd, 'novo.md'), 'n\n')
  const whole = await f.call('worktree.diff', target)
  assert.match(String(whole.working), /^\+2$/m); assert.match(String(whole.working), /^\+n$/m)
  assert.equal(whole.diff, undefined)
  assert.equal(tabTitle({ kind: 'diff', target, name: 'api', path: cwd }, []), 'Diff · api')
  assert.equal(tabTitle({ kind: 'diff', target, name: 'api', path: cwd, file: 'src/a.ts' }, []), 'Diff · a.ts')
})

/* ---------- Revisão de UX: colar, importar, digitar para achar, Projetos embaixo ---------- */

test('files.copy cola de outro lugar, renomeia o que já existe e copia pastas inteiras', async t => {
  const f = await fixture(t)
  const outside = mkdtempSync(join(tmpdir(), 'mirai-fora-'))
  t.after(() => rmSync(outside, { recursive: true, force: true }))
  writeFileSync(join(outside, 'nota.md'), 'de fora'); mkdirSync(join(outside, 'pasta.v1/sub'), { recursive: true }); writeFileSync(join(outside, 'pasta.v1/sub/a.txt'), 'a')
  mkdirSync(join(f.root, 'destino'))
  assert.deepEqual(await f.call('files.copy', f.scope, { sources: [join(outside, 'nota.md'), join(outside, 'pasta.v1')], to: 'destino' }),
    { paths: ['destino/nota.md', 'destino/pasta.v1'] })
  assert.equal(readFileSync(join(f.root, 'destino/pasta.v1/sub/a.txt'), 'utf8'), 'a')
  assert.deepEqual(await f.call('files.copy', f.scope, { sources: [join(outside, 'nota.md'), join(outside, 'pasta.v1')], to: 'destino' }),
    { paths: ['destino/nota copy.md', 'destino/pasta.v1 copy'] })
  // Pasting into the item's own folder duplicates it, folders included.
  assert.deepEqual(await f.call('files.copy', f.scope, { sources: [join(f.root, 'destino/nota.md')], to: 'destino' }), { paths: ['destino/nota copy 2.md'] })
  assert.equal(readFileSync(join(outside, 'nota.md'), 'utf8'), 'de fora')
})

test('files.copy recusa pasta dentro dela mesma, links, caminhos relativos e atividade arquivada', async t => {
  const f = await fixture(t)
  mkdirSync(join(f.root, 'a/b'), { recursive: true })
  await assert.rejects(f.call('files.copy', f.scope, { sources: [join(f.root, 'a')], to: 'a/b' }), /copiar uma pasta para dentro dela mesma/)
  symlinkSync(join(f.root, 'a'), join(f.root, 'link'))
  await assert.rejects(f.call('files.copy', f.scope, { sources: [join(f.root, 'link')], to: '' }), /é um link/)
  await assert.rejects(f.call('files.copy', f.scope, { sources: ['a'], to: '' }), /Caminho inválido/)
  await assert.rejects(f.call('files.copy', f.scope, { sources: [join(f.root, 'sumiu.md')], to: '' }), /sumiu.md não existe mais/)
  await assert.rejects(f.call('files.copy', f.scope, { sources: [], to: '' }), /Selecione ao menos um item/)
  await assert.rejects(f.call('files.copy', f.scope, { sources: [join(f.root, 'a')], to: 'worktrees' }), /fora da área/)
  f.archive()
  await assert.rejects(f.call('files.copy', f.scope, { sources: [join(f.root, 'a/b')], to: '' }), /Atividade arquivada/)
})

test('colar desfaz para a lixeira e refaz copiando de novo', async t => {
  const f = await fixture(t)
  writeFileSync(join(f.root, 'a.md'), 'x')
  const call: Call = (action, payload) => f.call(action, f.scope, payload)
  const copies = (await call('files.copy', { sources: [join(f.root, 'a.md')], to: '' })).paths as string[]
  const closed: string[][] = []
  const op = pasted(call, [join(f.root, 'a.md')], '', copies, paths => closed.push(paths))
  await op.undo()
  assert.ok(!existsSync(join(f.root, 'a copy.md')))
  assert.deepEqual(closed, [['a copy.md']])
  await op.redo()
  assert.ok(existsSync(join(f.root, 'a copy.md')))
})

test('o que Colar usa: arquivos novos do sistema, recortar no mesmo escopo ou copiar', () => {
  const clip = { scope: 's1', root: '/atv/', paths: ['notas/a.md'], cut: false, system: ['/home/x.png'] }
  assert.deepEqual(pasteSource(undefined, [], 's1'), { kind: 'none' })
  assert.deepEqual(pasteSource(undefined, ['/home/x.png'], 's1'), { kind: 'copy', sources: ['/home/x.png'], from: 'system' })
  assert.deepEqual(pasteSource(clip, ['/home/x.png'], 's2'), { kind: 'copy', sources: ['/atv/notas/a.md'], from: 'tree' })
  assert.deepEqual(pasteSource(clip, ['/home/y.png'], 's1'), { kind: 'copy', sources: ['/home/y.png'], from: 'system' })
  assert.deepEqual(pasteSource({ ...clip, cut: true }, ['/home/x.png'], 's1'), { kind: 'move', paths: ['notas/a.md'] })
  assert.deepEqual(pasteSource({ ...clip, cut: true }, ['/home/x.png'], 's2'), { kind: 'otherScope' })
})

test('arquivos copiados no gerenciador do sistema', () => {
  assert.deepEqual(parseClipboardFiles('copy\nfile:///home/eu/a%20b.md\nfile:///home/eu/pasta', ''), ['/home/eu/a b.md', '/home/eu/pasta'])
  assert.deepEqual(parseClipboardFiles('cut\nfile:///tmp/x', ''), ['/tmp/x'])
  assert.deepEqual(parseClipboardFiles('', '# comentário\r\nfile:///tmp/x\r\nhttps://site/y\r\nfile:///tmp/x'), ['/tmp/x'])
  assert.deepEqual(parseClipboardFiles('', 'só texto'), [])
})

test('digitar leva à próxima linha que começa com o texto', () => {
  const row = (name: string): Row => ({ kind: 'entry', path: name, name, directory: false, depth: 0, expanded: false, loading: false })
  const rows = [row('alpha'), row('beta'), row('bravo'), row('Charlie')]
  assert.equal(typeahead(rows, -1, 'b'), 1)
  assert.equal(typeahead(rows, 1, 'b'), 2)
  assert.equal(typeahead(rows, 2, 'b'), 1)
  assert.equal(typeahead(rows, 1, 'br'), 2)
  assert.equal(typeahead(rows, 0, 'be'), 1)
  assert.equal(typeahead(rows, 0, 'c'), 3)
  assert.equal(typeahead(rows, 0, 'z'), -1)
})

test('ícone do arquivo pelo tipo', () => {
  assert.equal(fileKind('App.tsx'), 'code')
  assert.equal(fileKind('README.md'), 'text')
  assert.equal(fileKind('package.json'), 'data')
  assert.equal(fileKind('.env'), 'data')
  assert.equal(fileKind('logo.SVG'), 'image')
  assert.equal(fileKind('Dockerfile'), 'code')
  assert.equal(fileKind('LICENSE'), 'file')
})

test('nome da cópia de uma pasta mantém o ponto', () => {
  assert.equal(copyName('pasta.v1', () => false, true), 'pasta.v1 copy')
})

test('ordem de inclusão antiga, reordenação isolada e inclusão posterior',async t=>{
  const f=await fixture(t)
  const a=f.checkout().target.projectId!, b=f.checkout().target.projectId!
  const other=(await f.call('workspace.create',env,{title:'Outra',selection:[]})).target as Target
  for(const id of [a,b])f.store.sql.prepare('INSERT INTO inclusions(workspace_id,project_id,reference,state) VALUES(?,?,?,?)').run(other.workspaceId!,id,'main','Pronta')
  const order=async(target:Target)=>((await f.call('workspace.projects',target)).projects as {projectId:string}[]).map(p=>p.projectId)
  assert.deepEqual(await order(f.scope),[a,b])
  await f.call('workspace.reorderProjects',f.scope,{projectIds:[b,a]})
  assert.deepEqual(await order(other),[a,b])
  await assert.rejects(f.call('workspace.reorderProjects',f.scope,{previousProjectIds:[a,b],projectIds:[a,b]}),
    error=>error instanceof ApplicationError&&error.issue.code==='theActivityProjectsChangedRefreshTheList')
  assert.deepEqual(await order(f.scope),[b,a])
  const c=f.checkout().target.projectId!
  assert.deepEqual(await order(f.scope),[b,a,c])
  await assert.rejects(f.call('workspace.reorderProjects',f.scope,{projectIds:[a,b,b]}))
  assert.deepEqual(await order(f.scope),[b,a,c])
})

test('GIT-05 par idêntico único aparece como rename antes e depois do stage',async t=>{
  const f=await fixture(t), from='antiga/arquivo [1].md', path='nova/arquivo movido.md'
  const {cwd,target}=f.checkout({[from]:'primeira versão\n'})
  writeFileSync(join(cwd,from),'versão do índice\n')
  gitIn(cwd,'add','--',from)
  mkdirSync(join(cwd,'nova'))
  renameSync(join(cwd,from),join(cwd,path))
  const index=readFileSync(join(cwd,'.git/index'))
  const pair={path,from,letter:'R'}
  const before=await f.call('git.status',target)
  assert.deepEqual(before.changes,[pair])
  assert.deepEqual(before.staged,[{path:from,letter:'M'}])
  assert.deepEqual(readFileSync(join(cwd,'.git/index')),index)
  assert.equal(readFileSync(join(cwd,path),'utf8'),'versão do índice\n')
  assert.equal(existsSync(join(cwd,from)),false)
  // A different index blob cannot match the original HEAD content.
  writeFileSync(join(cwd,path),'primeira versão\n')
  assert.deepEqual((await f.call('git.status',target)).changes,[{path:from,letter:'D'},{path,letter:'U'}])
  // Git itself reports the staged rename when the staged content matches HEAD.
  gitIn(cwd,'add','-A')
  const after=await f.call('git.status',target)
  assert.deepEqual(after.staged,[pair])
  assert.deepEqual(after.changes,[])

  await t.test('movimentos de links reais e pendentes preservam o tipo do blob',async linkTest=>{
    const links=f.checkout({'notes.md':'conteúdo do destino','regular-a':'notes.md'})
    const inLinks=(name:string)=>join(links.cwd,name)
    try { symlinkSync('notes.md',inLinks('atalho-a')) }
    catch(error) {
      if(process.platform!=='win32' || (error as NodeJS.ErrnoException).code!=='EPERM')throw error
      linkTest.skip('A conta do Windows não pode criar links simbólicos neste volume')
      return
    }
    gitIn(links.cwd,'config','core.symlinks','true')
    symlinkSync('ausente',inLinks('pendente-a'))
    gitIn(links.cwd,'add','-A')
    gitIn(links.cwd,'commit','-qm','links relativos')
    const pairs=[
      {from:'atalho-a',path:'atalho-b',letter:'R'},
      {from:'pendente-a',path:'pendente-b',letter:'R'},
      {from:'regular-a',path:'regular-b',letter:'R'},
    ]
    for(const {from,path} of pairs)renameSync(inLinks(from),inLinks(path))
    assert.deepEqual((await f.call('git.status',links.target)).changes,pairs)
    // No type-compatible destination exists for the regular file, despite the link's equal blob.
    rmSync(inLinks('regular-b'))
    assert.deepEqual((await f.call('git.status',links.target)).changes,[pairs[0],pairs[1],{path:'regular-a',letter:'D'}])
    // Two untracked links with the same target are ambiguous.
    symlinkSync('notes.md',inLinks('duplicado'))
    assert.deepEqual((await f.call('git.status',links.target)).changes,[
      {path:'atalho-a',letter:'D'},{path:'atalho-b',letter:'U'},{path:'duplicado',letter:'U'},pairs[1],{path:'regular-a',letter:'D'}])
    rmSync(inLinks('duplicado'))
    writeFileSync(inLinks('regular-b'),'notes.md')
    gitIn(links.cwd,'add','-A')
    const staged=await f.call('git.status',links.target)
    assert.deepEqual(staged.staged,pairs)
    assert.deepEqual(staged.changes,[])
  })
})

test('GIT-07 pares ambíguos permanecem como entradas separadas',async t=>{
  const f=await fixture(t), {cwd,target}=f.checkout({a:'igual\n',b:'igual\n',c:'único\n'})
  for(const file of ['a','b','c'])rmSync(join(cwd,file))
  for(const file of ['d','e'])writeFileSync(join(cwd,file),'igual\n')
  for(const file of ['f','g'])writeFileSync(join(cwd,file),'único\n')
  const before=await f.call('git.status',target)
  assert.deepEqual(before.changes,[...['a','b','c'].map(path=>({path,letter:'D'})),...['d','e','f','g'].map(path=>({path,letter:'U'}))])
  rmSync(join(cwd,'e'));rmSync(join(cwd,'g'))
  assert.deepEqual((await f.call('git.status',target)).changes,[
    {path:'a',letter:'D'},{path:'b',letter:'D'},{path:'d',letter:'U'},{path:'f',from:'c',letter:'R'}])
})

test('stage e unstage do rename preservam o projeto e os lados parciais',async t=>{
  const f=await fixture(t)
  const from='antes/velho [x].txt', path='depois/nome novo.txt'
  const files={[from]:'base\n','outro.txt':'original\n'}, {cwd,target}=f.checkout(files), other=f.checkout(files)
  mkdirSync(join(cwd,'depois'))
  renameSync(join(cwd,from),join(cwd,path))
  writeFileSync(join(cwd,'outro.txt'),'no índice\n')
  gitIn(cwd,'add','outro.txt')
  writeFileSync(join(cwd,'outro.txt'),'no disco\n')
  const pair={path,from,letter:'R'}
  const staged=await f.call('git.stage',target,{paths:[path]})
  assert.deepEqual(staged.staged,[pair,{path:'outro.txt',letter:'M'}])
  assert.equal(gitIn(cwd,'show',':'+path),'base')
  assert.equal(gitIn(cwd,'ls-files','--',from),'')
  writeFileSync(join(cwd,path),'edição local\n')
  const before=await f.call('git.status',target)
  assert.deepEqual(before.changes,[{path,letter:'M'},{path:'outro.txt',letter:'M'}])
  const unstaged=await f.call('git.unstage',target,{paths:[path]})
  assert.deepEqual(unstaged.staged,[{path:'outro.txt',letter:'M'}])
  assert.equal(gitIn(cwd,'show',':'+from),'base')
  assert.equal(gitIn(cwd,'ls-files','--',path),'')
  assert.equal(gitIn(cwd,'show',':outro.txt'),'no índice')
  assert.equal(readFileSync(join(cwd,path),'utf8'),'edição local\n')
  assert.equal(readFileSync(join(cwd,'outro.txt'),'utf8'),'no disco\n')
  assert.equal(gitIn(other.cwd,'status','--porcelain'),'')
  await assert.rejects(f.call('git.stage',target,{paths:['não existe']}))
  assert.deepEqual(await f.call('git.status',target),unstaged)
})

test('GIT-06 rename com edição compara as duas versões pelos caminhos corretos',async t=>{
  const f=await fixture(t), from='origem anterior/a [1].txt', file='destino atual/b [2].txt'
  const original=Array.from({length:24},(_,i)=>'linha '+i+'\n').join(''), modified=original.replace('linha 12','nova linha')
  const {cwd,target}=f.checkout({[from]:original})
  mkdirSync(join(cwd,'destino atual'))
  gitIn(cwd,'mv','--',from,file)
  writeFileSync(join(cwd,file),modified)
  gitIn(cwd,'add','--',file)
  writeFileSync(join(cwd,file),modified+'mais uma\n')
  const staged=await f.call('worktree.diff',target,{file,staged:true})
  assert.deepEqual(staged.versions,{kind:'text',original,modified})
  assert.equal(staged.previousPath,from)
  assert.deepEqual(String(staged.diff).split('\n').filter(line=>/^[+-](?![+-]{2})/.test(line)),['-linha 12','+nova linha'])
  const local=await f.call('worktree.diff',target,{file})
  assert.deepEqual(local.versions,{kind:'text',original:modified,modified:modified+'mais uma\n'})
  assert.deepEqual(String(local.diff).split('\n').filter(line=>/^[+-](?![+-]{2})/.test(line)),['+mais uma'])
  gitIn(cwd,'restore','--staged','--',from,file)
  writeFileSync(join(cwd,file),original)
  const pure=await f.call('worktree.diff',target,{file})
  assert.deepEqual(pure.versions,{kind:'text',original,modified:original})
  assert.equal(pure.previousPath,from)
  assert.doesNotMatch(String(pure.diff),/^@@/m)
  gitIn(cwd,'add','-N','--',file)
  writeFileSync(join(cwd,file),modified)
  const unstagedRename=await f.call('worktree.diff',target,{file})
  assert.deepEqual(unstagedRename.versions,{kind:'text',original,modified})
  assert.equal(unstagedRename.previousPath,from)
  assert.deepEqual(String(unstagedRename.diff).split('\n').filter(line=>/^[+-](?![+-]{2})/.test(line)),['-linha 12','+nova linha'])
})

test('versões do diff distinguem lado ausente, vazio e binário no índice e na pasta',async t=>{
  const f=await fixture(t),{cwd,target}=f.checkout({'removido.txt':'base\n','vazio.txt':''})
  const versions=async(file:string,staged=false)=>(await f.call('worktree.diff',target,{file,staged})).versions
  rmSync(join(cwd,'removido.txt'))
  rmSync(join(cwd,'vazio.txt'))
  writeFileSync(join(cwd,'novo.txt'),'')
  // Stage separately so Git does not collapse the two empty files into a rename.
  assert.deepEqual(await versions('removido.txt'),{kind:'text',original:'base\n',modified:null})
  gitIn(cwd,'add','-u')
  assert.deepEqual(await versions('removido.txt',true),{kind:'text',original:'base\n',modified:null})
  assert.deepEqual(await versions('vazio.txt',true),{kind:'text',original:'',modified:null})
  assert.deepEqual(await versions('novo.txt'),{kind:'text',original:null,modified:''})
  gitIn(cwd,'commit','-qm','exclusões')
  gitIn(cwd,'add','novo.txt')
  assert.deepEqual(await versions('novo.txt',true),{kind:'text',original:null,modified:''})
  writeFileSync(join(cwd,'bytes.bin'),Buffer.from([1,0,255]))
  assert.deepEqual(await versions('bytes.bin'),{kind:'binary'})
  gitIn(cwd,'add','bytes.bin')
  assert.deepEqual(await versions('bytes.bin',true),{kind:'binary'})
  for(const file of ['../fora','C:\\fora.txt','/fora','.git/config'])
    await assert.rejects(versions(file),/Arquivo inválido/)
})

test('ordem manual persiste, permite subir e descer e coloca novas atividades no fim', () => {
  let saved = ''
  const storage = {getItem:()=>saved,setItem:(_:string,value:string)=>{saved=value}}
  const keys = ['a','b','c']
  assert.deepEqual(readOrder(storage,'activities'),[])
  assert.deepEqual(moveItem(storage,'activities',keys,'a','c'),['b','c','a'])
  const restored = orderedItems(['d',...keys],readOrder(storage,'activities'),key=>key)
  assert.deepEqual(restored,['b','c','a','d'])
  assert.deepEqual(moveItem(storage,'activities',restored,'a','b'),[...keys,'d'])
  assert.equal(moveItem(storage,'activities',keys,'missing','b'),undefined)
})

test('mover vizinhas preserva a posição manual da atividade exibida no topo', () => {
  let saved = ''
  const storage = {getItem:()=>saved,setItem:(_:string,value:string)=>{saved=value}}
  const keys = ['a','b','c','d']
  assert.equal(moveItem(storage,'activities',keys,'b','c','b'),undefined)
  assert.equal(moveItem(storage,'activities',keys,'a','b','b'),undefined)
  assert.equal(saved,'')
  const next = moveItem(storage,'activities',keys,'d','a','b')
  assert.deepEqual(next,['d','b','a','c'])
  assert.deepEqual(readOrder(storage,'activities'),next)
  assert.deepEqual(moveItem(storage,'activities',next,'d','c','b'),keys)
})

test('ordens de sessões e terminais são independentes por atividade e sobrevivem à atualização dos itens', () => {
  const data = new Map<string,string>()
  const storage = {getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>data.set(key,value)}
  const keys = ['a','b','c']
  moveItem(storage,'sessions.1',keys,'c','a')
  moveItem(storage,'terminals.1',keys,'b','c')
  const refresh = (scope:string)=>orderedItems(keys.map(id=>({id})),readOrder(storage,scope),item=>item.id).map(item=>item.id)
  assert.deepEqual(refresh('sessions.1'),['c','a','b'])
  assert.deepEqual(refresh('terminals.1'),['a','c','b'])
  assert.deepEqual(refresh('sessions.2'),keys)
})
import './baseT2'
import './baseT3'
import './baseT4'
import './baseT6'

test('Sincronização local · consulta o recibo sem repetir pull e bloqueia uma revisão desatualizada',async t=>{
  const {dir,store,call,checkout}=await fixture(t)
  const {cwd:source}=checkout()
  const path=join(dir,'Portal')
  gitIn(dir,'clone','-q',source,path)
  const reference='main'
  const {id:projectId}=await call('project.save',env,{path,reference})
  const details=(syncOperationId:string)=>call('project.details',env,{path,reference,projectId,syncOperationId})
  const initial=await details('unknown')
  assert.equal(initial.syncState,'unknown')
  assert.equal(initial.busy,false)
  assert.equal(initial.head,gitIn(path,'rev-parse','HEAD'))
  const payload={projectId,path,reference,expectedHead:initial.head,expectedCurrent:initial.current,expectedUpstream:initial.upstream}
  const first=command('project.pull',env,payload)
  gitIn(source,'commit','--allow-empty','-qm','segunda revisão')
  const expected=gitIn(source,'rev-parse','HEAD')
  await dispatch(store,first)
  gitIn(source,'commit','--allow-empty','-qm','terceira revisão')
  const receipt=await details(first.operationId)
  assert.equal(receipt.syncState,'completed')
  assert.equal(receipt.head,expected)
  assert.equal((await dispatch(store,first)).head,expected)
  await assert.rejects(dispatch(store,{...first,payload:{...payload,expectedHead:expected}}),
    error=>(error as {issue?:{code:string}}).issue?.code==='invalidProject')
  for(let i=0;i<10;i++)assert.equal((await details(first.operationId)).head,expected)
  const stale=command('project.pull',env,payload)
  await assert.rejects(dispatch(store,stale),error=>(error as {issue?:{code:string}}).issue?.code==='invalidProject')
  assert.equal((await details(stale.operationId)).syncState,'failed')
  assert.equal(gitIn(path,'rev-parse','HEAD'),expected)
  const reopened=new Store(join(dir,'mirai.sqlite'),env.environmentId)
  try{
    const query=command('project.details',env,{path,reference,projectId,syncOperationId:first.operationId})
    assert.equal((await dispatch(reopened,query)).syncState,'unknown')
  }finally{reopened.close()}
  for(let i=0;i<128;i++){
    await assert.rejects(dispatch(store,command('project.pull',env,payload)),{issue:{code:'invalidProject',args:[]}})
  }
  assert.equal((await details(first.operationId)).syncState,'unknown')
  assert.equal(gitIn(path,'rev-parse','HEAD'),expected)
  const refreshed=await call('project.pull',env,{...payload,expectedHead:expected})
  assert.equal(refreshed.head,gitIn(source,'rev-parse','HEAD'))
  assert.equal(refreshed.busy,false)
})

test('Sincronização local · uma segunda janela não inicia outro Git no mesmo clone durante o pull',async t=>{
  const {dir,store,call,checkout}=await fixture(t)
  const {cwd:source}=checkout()
  const path=join(dir,'Portal')
  gitIn(dir,'clone','-q',source,path)
  const reference='main'
  const {id:projectId}=await call('project.save',env,{path,reference})
  const payload={projectId,path,reference,expectedHead:gitIn(path,'rev-parse','HEAD'),expectedCurrent:'main',expectedUpstream:'origin/main'}
  gitIn(source,'commit','--allow-empty','-qm','outra revisão')
  const hook=join(path,'.git','hooks','post-merge')
  writeFileSync(hook,'#!/bin/sh\ntouch .git/started\nfor i in $(seq 1 100); do test -e .git/release && break; sleep 0.05; done\n',{mode:0o755})
  const first=command('project.pull',env,payload)
  const operation=dispatch(store,first)
  try{
    await t.waitFor(()=>assert.ok(existsSync(join(path,'.git','started'))),{timeout:8000})
    const snapshot=await call('project.details',env,{path,projectId,reference,syncOperationId:first.operationId})
    assert.equal(snapshot.busy,true)
    assert.equal(snapshot.syncState,'running')
    await assert.rejects(call('project.remove',env,{path,projectId}),
      error=>error instanceof ApplicationError&&error.issue.code==='operationInProgress')
    await assert.rejects(call('project.fetch',env,payload),error=>(error as {issue?:{code:string}}).issue?.code==='operationInProgress')
  }finally{
    writeFileSync(join(path,'.git','release'),'')
    assert.equal((await operation).syncState,'completed')
  }
})

test('Pull requests do projeto · separa falta de acesso, lista vazia e destino alterado sem expor stderr',async t=>{
  const {checkout,store,call}=await fixture(t)
  const {cwd:path,target}=checkout()
  const expectedOrigin='https://github.com/Example/Portal'
  const request=command('project.pulls',env,{path,projectId:target.projectId,expectedOrigin})
  const issue=(code:string)=>(error:unknown)=>{
    assert.ok(error instanceof ApplicationError)
    assert.equal(error.issue.code,code)
    assert.doesNotMatch(JSON.stringify(error.issue),/SECRET/)
    return true
  }
  await assert.rejects(call('project.pulls',env,request.payload),issue('githubOriginMissing'))
  gitIn(path,'remote','add','origin','git@github.com:Example/Portal.git')
  for(const [code,stderr,expected] of [['ENOENT','','installTheGithubCliGhToSeePull'],[4,'','githubSignIn'],
    [1,'HTTP 401','githubSignIn'],[1,'HTTP 403','projectPullsDenied'],[1,'timeout','pullsUnavailable']] as const){
    await assert.rejects(openPulls(store,request,async()=>{throw Object.assign(Error('SECRET'),{code,stderr:stderr+' SECRET'})}),issue(expected))
  }
  assert.deepEqual(await openPulls(store,request,async origin=>{assert.equal(origin,expectedOrigin);return '[]'}),{pulls:[]})
  const row={number:8,title:'Example',headRefName:'example',url:expectedOrigin+'/pull/8',author:{login:'demo'},isDraft:false,updatedAt:'2026-01-02T00:00:00Z'}
  const result=await openPulls(store,request,async()=>JSON.stringify([row]))
  assert.equal(result.pulls[0].author,'demo')
  for(const response of ['SECRET','{}',JSON.stringify([row,row]),JSON.stringify([{...row,url:'https://example.org/SECRET'}])]){
    await assert.rejects(openPulls(store,request,async()=>response),issue('invalidResponse'))
  }
  await assert.rejects(openPulls(store,request,async()=>{
    gitIn(path,'remote','set-url','origin','git@github.com:Example/Other.git')
    return '[]'
  }),issue('theOriginRemoteIsNotOnGithub'))
})

test('Pull requests do projeto · conta gerenciada e autor removido usam o mesmo contrato da interface',async t=>{
  const {checkout,store}=await fixture(t)
  const {cwd:path,target}=checkout()
  const expectedOrigin='https://github.com/example_team/portal'
  gitIn(path,'remote','add','origin',expectedOrigin)
  const request=command('project.pulls',env,{path,projectId:target.projectId,expectedOrigin})
  const row={number:1,title:'Test',author:null,headRefName:'test',url:expectedOrigin+'/pull/1',isDraft:false,updatedAt:'2026-01-02T00:00:00Z'}
  const {pulls}=await openPulls(store,request,async()=>JSON.stringify([row]))
  const {checkedPulls}=await import('../../ui/src/projects/pullRequests')
  assert.equal(checkedPulls(pulls,expectedOrigin)[0].author,'')
})

test('Descadastro · bloqueia projetos em uso por uma ou várias atividades e conserva os vínculos',async t=>{
  const {checkout,call,store}=await fixture(t)
  const {target,cwd:path}=checkout()
  const projectId=target.projectId!
  const attempt=()=>call('project.remove',env,{projectId,path})
  await assert.rejects(attempt(),error=>error instanceof ApplicationError&&error.issue.code==='projectInUseOne')
  const second=await call('workspace.create',env,{title:'Outra',selection:[],accessMode:'full-access'})
  store.sql.prepare('INSERT INTO inclusions VALUES(?,?,?,?)').run((second.target as Target).workspaceId!,projectId,'main','Pronta')
  const before=await call('catalog.list',env)
  await assert.rejects(attempt(),error=>error instanceof ApplicationError&&error.issue.code==='projectInUseMany')
  assert.deepEqual(await call('catalog.list',env),before)
  assert.equal(readFileSync(join(path,'README.md'),'utf8'),'oi\n')
})

test('Descadastro · repetir a confirmação não remove um cadastro novo no mesmo caminho',async t=>{
  const {dir,checkout,call,store}=await fixture(t)
  const {cwd}=checkout()
  const path=join(dir,'Portal')
  gitIn(dir,'clone','-q',cwd,path)
  const save=()=>call('project.save',env,{path,reference:'main',registerOnly:true})
  const {id:projectId}=await save()
  const draft=join(path,'draft.txt')
  writeFileSync(draft,'draft')
  await assert.rejects(call('project.remove',env,{projectId,path:cwd}),
    error=>error instanceof ApplicationError&&error.issue.code==='unknownProject')
  const request=command('project.remove',env,{projectId,path})
  assert.deepEqual(await dispatch(store,request),{removed:true})
  const replacement=await save()
  assert.notEqual(replacement.id,projectId)
  assert.deepEqual(await dispatch(store,request),{removed:true})
  await assert.rejects(call('project.remove',env,{projectId,path}),
    error=>error instanceof ApplicationError&&error.issue.code==='unknownProject')
  const {projects}=await call('catalog.list',env)
  assert.deepEqual((projects as Data[]).filter(item=>item.path===path).map(item=>item.id),[replacement.id])
  assert.equal(readFileSync(draft,'utf8'),'draft')
  assert.equal(gitIn(path,'rev-parse','HEAD'),gitIn(cwd,'rev-parse','HEAD'))
})

test('Nova atividade · verifica a reserva sem gravar e retoma a mesma atividade após falha na sessão',async t=>{
  const {store,call}=await fixture(t)
  const payload={title:'Revisar relatório',selection:[],accessMode:'full-access'}
  const create=command('workspace.create',env,payload)
  const check=()=>call('workspace.created',env,{operationId:create.operationId,payload})
  assert.equal((await check()).status,'missing')
  const pause=t.mock.method(chatsFor(store),'insertSession',()=>{throw Error('paused')})
  const attempt=dispatch(store,create)
  assert.equal((await check()).status,'running')
  await assert.rejects(attempt,/paused/)
  pause.mock.restore()
  const reserved=store.receipt(create)!
  assert.equal((await check()).status,'pending')
  assert.equal(store.events(0).filter(e=>e.operationId===create.operationId).length,0)
  await assert.rejects(call('workspace.created',env,{operationId:create.operationId,payload:{...payload,title:'Another'}}),
    error=>error instanceof ApplicationError&&error.issue.code==='operationKeyAlreadyUsedForADifferentRequest')
  const result=await dispatch(store,create)
  assert.equal((result.target as Target).workspaceId,reserved.id)
  assert.deepEqual(await check(),{status:'created',result})
  assert.deepEqual(await dispatch(store,create),result)
  assert.equal(store.events(0).filter(e=>e.operationId===create.operationId&&e.kind==='workspace.created').length,1)
  store.sql.prepare('INSERT INTO archived_workspaces(workspace_id,archived_at) VALUES(?,?)').run(String(reserved.id),Date.now())
  assert.equal((await check()).status,'closed')
})

test('Nova atividade · raiz ocupada não cria reserva nem altera o arquivo',async t=>{
  const {call,dir,store}=await fixture(t)
  const root=join(dir,'occupied')
  writeFileSync(root,'original')
  process.env.MIRAI_WORKSPACE_ROOT=root
  const payload={title:'Projeto',selection:[],accessMode:'full-access'}
  const operationId=randomUUID()
  const blocked=(error:unknown)=>error instanceof ApplicationError&&error.issue.code==='activityFolderUnavailable'
  await assert.rejects(call('workspace.preview',env,{title:payload.title}),blocked)
  await assert.rejects(dispatch(store,command('workspace.create',env,payload,operationId)),blocked)
  assert.equal(readFileSync(root,'utf8'),'original')
  assert.equal((await call('workspace.created',env,{operationId,payload})).status,'missing')
})

test('Lateral · ordem local resiste a recusa de gravação sem sobrescrever outra janela',()=>{
  let value='["a","b"]',deny=true
  const source=()=>({getItem:()=>value,setItem:(_:string,next:string)=>{if(deny)throw Error('blocked');value=next}})
  const first=loadOrder('test',source)
  const local=persistOrder('test',first,['b','a'],source)
  assert.equal(local.failure,'save')
  assert.deepEqual(local.keys,['b','a'])
  deny=false
  value='["c","a","b"]'
  assert.equal(persistOrder('test',local,local.keys,source).failure,'conflict')
  assert.equal(value,'["c","a","b"]')
  assert.equal(loadOrder('test',()=>{throw Error()}).failure,'read')
  value='{'
  const malformed=loadOrder('test',source)
  assert.equal(malformed.failure,'invalid')
  assert.equal(value,'{')
  assert.equal(persistOrder('test',malformed,[],source).failure,undefined)
  assert.equal(value,'[]')
})

test('Lateral · nome salvo prevalece sobre uma alteração atrasada e reenvio do mesmo pedido',async t=>{
  const {call,scope,store}=await fixture(t)
  const {title:previousTitle}=await call('workspace.name',scope)
  const request=command('workspace.rename',scope,{previousTitle,title:'Atual'})
  await dispatch(store,request)
  await assert.rejects(call('workspace.rename',scope,{previousTitle,title:'Atrasado'}),
    error=>error instanceof ApplicationError&&error.issue.code==='invalidTitle')
  assert.deepEqual(await call('workspace.name',scope),{title:'Atual'})
  await call('workspace.rename',scope,{previousTitle:'Atual',title:'Outro'})
  await dispatch(store,request)
  assert.deepEqual(await call('workspace.name',scope),{title:'Outro'})
  assert.equal(store.events(0).filter(e=>e.operationId===request.operationId).length,1)
})

test('Preparação recusa commit e referência que mudaram após a consulta',async t=>{
  const {store,checkout,call}=await fixture(t)
  const {target,cwd}=checkout()
  const commit=gitIn(cwd,'rev-parse','HEAD')
  store.sql.prepare("UPDATE inclusions SET state='AguardaEscolha' WHERE project_id=?").run(target.projectId!)
  store.sql.prepare('UPDATE worktrees SET local_commit=? WHERE id=?').run(commit,target.worktreeId!)
  const expectedState='AguardaEscolha'
  await assert.rejects(call('worktree.useLocal',target,{expectedState,expectedReference:'main',commit:'0'.repeat(40)}),
    error=>error instanceof ApplicationError&&error.issue.code==='commitDiffersFromTheAvailableChoice')
  await assert.rejects(call('worktree.retry',target,{expectedState,expectedReference:'old'}),
    error=>error instanceof ApplicationError&&error.issue.code==='theActivityProjectsChangedRefreshTheList')
  assert.equal(store.sql.prepare('SELECT local_commit FROM worktrees WHERE id=?').get(target.worktreeId!)?.local_commit,commit)
  assert.equal(store.sql.prepare('SELECT state FROM inclusions WHERE project_id=?').get(target.projectId!)?.state,expectedState)
})

test('Arquivo · inspeção incompleta aponta apenas o projeto afetado e invalida a confirmação anterior',async t=>{
  const {checkout,store,scope,call}=await fixture(t)
  const a=checkout(),b=checkout()
  store.sql.prepare("UPDATE projects SET name='Portal' WHERE id=?").run(b.target.projectId!)
  store.sql.prepare("UPDATE worktrees SET branch='main' WHERE workspace_id=?").run(scope.workspaceId!)
  const before=await call('archive.preview',scope)
  assert.deepEqual(before.issues,[])
  const metadata=join(b.cwd,'.git'),temp=join(b.cwd,'metadata')
  renameSync(metadata,temp)
  try{
    const incomplete=await call('archive.preview',scope)
    assert.deepEqual(incomplete.issues,[{kind:'inspection',name:'Portal',project:b.target.worktreeId}])
    assert.equal((incomplete.projectNames as Data)[a.target.worktreeId!],'api')
    assert.equal((incomplete.projectNames as Data)[b.target.worktreeId!],'Portal')
    await assert.rejects(call('workspace.archive',scope,{token:before.token}),{issue:{code:'reviewTheCurrentPendingItemsAndConfirmArchiving',args:[]}})
    assert.equal((await call('archive.state',scope)).archived,false)
  }finally{renameSync(temp,metadata)}
  assert.deepEqual((await call('archive.preview',scope)).issues,[])
})

test('Limpeza · prévia antiga, interrupção e consulta do resultado não removem trabalho novo',async t=>{
  const {store,dir,checkout,call}=await fixture(t)
  const {queueCleanup,recoverCleanup}=await import('../src/lifecycle/remove')
  const {cwd,target}=checkout()
  const clone=join(dir,'clone')
  renameSync(cwd,clone)
  gitIn(clone,'worktree','add','-b','recent',cwd)
  store.sql.prepare('UPDATE projects SET path=? WHERE id=?').run(clone,target.projectId!)
  store.sql.prepare("UPDATE worktrees SET branch='recent' WHERE id=?").run(target.worktreeId!)
  const preview=async()=>({confirmed:true,token:(await call('cleanup.preview',target)).token})
  const before=await preview()
  const action='worktree.remove'
  const skipped=randomUUID()
  await assert.rejects(call(action,target,{confirmed:true}),{issue:{code:'theSelectionChangedReviewThePreview',args:[]}})
  await assert.rejects(call(action,target,{...before,worktreeIds:['another']}),{issue:{code:'invalidWorktreeSelection',args:[]}})
  writeFileSync(join(cwd,'nova.txt'),'preservar')
  await assert.rejects(dispatch(store,command(action,target,before,skipped)),{issue:{code:'theSelectionChangedReviewThePreview',args:[]}})
  assert.equal((await call('cleanup.status',target,{operationId:skipped,action,payload:before})).status,'missing')
  assert.equal(readFileSync(join(cwd,'nova.txt'),'utf8'),'preservar')
  gitIn(cwd,'add','nova.txt');gitIn(cwd,'commit','-qm','trabalho')
  await assert.rejects(call(action,target,before),{issue:{code:'theSelectionChangedReviewThePreview',args:[]}})
  const payload=await preview()
  const request=command(action,target,payload)
  const status=(operationId:string)=>call('cleanup.status',target,{action,operationId,payload})
  queueCleanup(store,request)
  assert.equal((await status(request.operationId)).status,'pending')
  recoverCleanup(store)
  assert.equal(((await status(request.operationId)).items as Data[])[0].state,'preserved')
  assert.ok(existsSync(cwd))
  const id=randomUUID()
  const result=await dispatch(store,command(action,target,payload,id))
  assert.deepEqual(result.items,[{id:target.worktreeId,state:'done',reason:null}])
  assert.equal(existsSync(cwd),false)
  assert.equal(gitIn(clone,'show','recent:nova.txt'),'preservar')
  const events=store.events(0)
  assert.deepEqual(await status(id),{status:'completed',items:result.items})
  assert.deepEqual(await dispatch(store,command(action,target,payload,id)),result)
  assert.deepEqual(store.events(0),events)
})

test('Limpeza · prazo concorrente e falha temporária do agendador',async t=>{
  const {store,call}=await fixture(t)
  const {CleanupScheduler}=await import('../src/lifecycle/scheduler')
  const scheduler=new CleanupScheduler(store)
  t.after(()=>scheduler.suspend(true))
  const payload={previousDays:null,days:12}
  await call('cleanup.setPolicy',env,payload)
  await assert.rejects(call('cleanup.setPolicy',env,{...payload,days:5}),{issue:{code:'theSelectionChangedReviewThePreview',args:[]}})
  await assert.rejects(call('cleanup.setPolicy',env,{days:0}),{issue:{code:'enterAPositiveWholeNumberOfDays',args:[]}})
  const original=store.sql.exec.bind(store.sql)
  const hook=t.mock.method(store.sql,'exec',(sql:string)=>{
    if(sql.includes('CREATE TABLE IF NOT EXISTS workspace_ownership'))throw Error('SECRET')
    return original(sql)
  })
  scheduler.refresh()
  await sleep(30)
  assert.deepEqual(await call('cleanup.policy',env),{days:12,inspectionFailed:true})
  hook.mock.restore()
  scheduler.refresh()
  await sleep(30)
  assert.deepEqual(await call('cleanup.policy',env),{days:12,inspectionFailed:false})
})

test('Limpeza · recuperação após o Git reconhece a pasta já removida sem refazer a operação',async t=>{
  const {store,dir,checkout,call}=await fixture(t)
  const {queueCleanup,recoverCleanup}=await import('../src/lifecycle/remove')
  const {cwd,target}=checkout(),clone=join(dir,'clone')
  renameSync(cwd,clone)
  gitIn(clone,'worktree','add','-b','recent',cwd)
  store.sql.prepare('UPDATE projects SET path=? WHERE id=?').run(clone,target.projectId!)
  store.sql.prepare("UPDATE worktrees SET branch='recent' WHERE id=?").run(target.worktreeId!)
  const payload={confirmed:true,token:(await call('cleanup.preview',target)).token}
  const req=command('worktree.remove',target,payload)
  queueCleanup(store,req)
  store.sql.prepare("UPDATE cleanup_jobs SET state='removing' WHERE operation=?").run(req.operationId)
  gitIn(clone,'worktree','remove','--',cwd)
  recoverCleanup(store)
  recoverCleanup(store)
  const check=await call('cleanup.status',target,{operationId:req.operationId,action:req.action,payload})
  assert.deepEqual(check,{status:'completed',items:[{id:target.worktreeId,state:'done',reason:null}]})
  assert.equal(store.events(0).filter(e=>e.kind==='worktree.removed'&&e.operationId===req.operationId).length,1)
})

test('Raízes · pasta ausente ou redirecionada não esconde o outro projeto',async t=>{
  const {checkout,store,scope,call,dir}=await fixture(t)
  const a=checkout(),b=checkout()
  const inspect=async()=>(await call('workspace.projects',scope,{inspectRoots:true})).projects as Data[]
  store.sql.prepare("UPDATE worktrees SET error_issue='quebrado',error='SECRET' WHERE id=?").run(a.target.worktreeId!)
  const original=join(dir,'held')
  renameSync(a.cwd,original)
  const [missing,ready]=await inspect()
  assert.deepEqual(missing.checkoutIssue,{code:'checkoutUnavailableInThisActivity',args:[]})
  assert.equal(missing.error,null)
  assert.equal(ready.worktreeId,b.target.worktreeId)
  assert.equal(ready.checkoutIssue,undefined)
  assert.ok(names(await call('files.list',b.target,{path:''})).includes('README.md'))
  symlinkSync(b.cwd,a.cwd,'junction')
  assert.deepEqual((await inspect())[0].checkoutIssue,{code:'checkoutOutsideTheActivity',args:[]})
  fs.unlinkSync(a.cwd)
  renameSync(original,a.cwd)
  assert.ok((await inspect()).every(row=>row.state==='Pronta'&&!row.checkoutIssue))
})

test('Raízes · falha de leitura e pasta inválida mantêm as expansões válidas',()=>{
  const errors:unknown[]=[]
  const failed=(error:unknown)=>errors.push(error)
  const view=readView({getItem:()=>{throw Error('SECRET')}},'id',failed)
  assert.deepEqual(view,{tab:'files',collapsed:[],expanded:{}})
  assert.deepEqual(readView({getItem:()=>JSON.stringify({expanded:{a:['folder'],b:5}})},'id',failed).expanded,{a:['folder']})
  assert.equal(errors.length,2)
})

test('Raízes · leitura recusada exige escolha explícita antes de substituir a visualização',async()=>{
  const {explorerView}=await import('../../ui/src/explorer/ExplorerView')
  let saved='anterior'
  const storage=()=>({getItem(){throw Error('SECRET')},setItem(_key:string,value:string){saved=value}} as unknown as Storage)
  const id=randomUUID()
  const manager=explorerView(id,storage)
  manager.save(view=>toggleCollapsed(view,'project'))
  manager.save(view=>({...view,tab:'checks'}))
  assert.equal(saved,'anterior')
  const reopened=explorerView(id,storage)
  assert.equal(reopened.get().view.tab,'checks')
  reopened.recover()
  assert.equal(JSON.parse(saved).tab,'checks')
  assert.equal(reopened.get().issue,undefined)
})

test('Árvore · falha persistente preserva a lista e retoma sem aguardar o próximo ciclo', async t=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now:1_000})
  const issues:unknown[]=[], reads:string[][]=[]
  let failures=2
  const observer=new VisibleFiles(async (_target,{dirs})=>{
    if(failures-->0)throw new Error('/private/token')
    return {generation:'fresh',changed:[],cursor:1,watching:dirs.length,versions:{directories:dirs.map(path=>[path,'v2']),files:[]}}
  })
  const tree=observer.observe(env,'directories',['src'],paths=>reads.push(paths),issue=>issues.push(issue))
  const tick=async(ms:number)=>{t.mock.timers.tick(ms);await Promise.resolve()}
  await tick(0)
  assert.deepEqual(issues,[])
  await tick(1000)
  assert.equal(issues.length,1)
  assert.doesNotMatch(JSON.stringify(issues),/private|token/)
  assert.deepEqual(reads,[['src']])
  tree.retry()
  await tick(0)
  assert.equal(issues.length,2)
  assert.equal(issues[1],undefined)
  assert.deepEqual(reads,[['src'],['src']])
  tree.close()
  tree.retry()
  await tick(0)
  assert.equal(issues.length,2)
})

test('Árvore · compara versões durante falha do observador nativo',async t=>{
  const f=await fixture(t)
  mkdirSync(join(f.root,'area'))
  const muted=t.mock.method(fs,'watch',()=>{throw new Error('watch unavailable')})
  syncBuiltinESMExports()
  t.after(()=>{muted.mock.restore();syncBuiltinESMExports()})
  const payload={watcherId:'fallback',dirs:['area'],files:['area/a.txt'],cursor:0}
  const first=await watchFiles(f.store,command('files.watch',f.scope,payload))
  assert.equal(first.watching,0)
  writeFileSync(join(f.root,'area','a.txt'),'a')
  const next=await watchFiles(f.store,command('files.watch',f.scope,{...payload,generation:first.generation}))
  assert.equal(next.versions?.files[0]?.[0],'area/a.txt')
  assert.notEqual(first.versions?.files[0]?.[1],next.versions?.files[0]?.[1])
})

test('Nomes · recibo confirma só a entrada criada e não repete uma ação após troca',async t=>{
  const f=await fixture(t)
  for(const action of ['files.create','files.mkdir','files.rename']){
    const name=action.slice(6)
    if(action==='files.rename')writeFileSync(join(f.root,'before'),'original')
    const payload={treeName:true,...action==='files.rename'?{path:'before',name}:{path:name}}
    const req=command(action,f.scope,payload)
    const status=async()=> (await f.call('files.nameStatus',f.scope,{action,payload,operationId:req.operationId})).status
    assert.equal(await status(),'unknown')
    const job=dispatch(f.store,req)
    assert.equal(await status(),'pending')
    const result=await job
    assert.equal(await status(),'confirmed')
    assert.deepEqual(await dispatch(f.store,req),result)
    renameSync(join(f.root,name),join(f.root,name+'-old'))
    writeFileSync(join(f.root,name),'new')
    assert.equal(await status(),'changed')
    await assert.rejects(dispatch(f.store,req),/item mudou/i)
    assert.equal(readFileSync(join(f.root,name),'utf8'),'new')
  }
})

test('Nomes · duas janelas não podem renomear para o mesmo destino',async t=>{
  const f=await fixture(t)
  for(const path of ['a','b'])writeFileSync(join(f.root,path),path)
  const results=await Promise.allSettled(['a','b'].map(path=>f.call('files.rename',f.scope,{treeName:true,path,name:'c'})))
  assert.deepEqual(results.map(result=>result.status),['fulfilled','rejected'])
  assert.equal(readFileSync(join(f.root,'c'),'utf8'),'a')
  assert.equal(readFileSync(join(f.root,'b'),'utf8'),'b')
})

test('Nomes · rejeita origem substituída e renomeação de pasta com rascunho',async t=>{
  const f=await fixture(t)
  mkdirSync(join(f.root,'docs'))
  const path='docs/a.txt',full=join(f.root,path)
  writeFileSync(full,'one')
  const list=await f.call('files.list',f.scope,{path:'docs',identities:true})
  const expectedIdentity=(list.entries as Data[])[0].identity
  assert.equal(typeof expectedIdentity,'string')
  renameSync(full,full+'.old')
  writeFileSync(full,'two')
  await assert.rejects(f.call('files.rename',f.scope,{path,name:'b',treeName:true,expectedIdentity}),/item mudou/i)
  const {revision,base}=await f.call('draft.read',f.scope,{path})
  await f.call('draft.put',f.scope,{path,content:'edited',revision,base})
  await assert.rejects(f.call('files.rename',f.scope,{path:'docs',name:'guides',treeName:true}),/alterações pendentes/)
  assert.equal((await f.call('draft.read',f.scope,{path})).content,'edited')
  assert.equal(readFileSync(full,'utf8'),'two')
})

test('Transferência · interrupção de pasta confirma o prefixo sem publicar a cópia incompleta',async t=>{
  const f=await fixture(t)
  mkdirSync(join(f.root,'dest'))
  mkdirSync(join(f.root,'docs'))
  writeFileSync(join(f.root,'a.txt'),'a')
  writeFileSync(join(f.root,'docs','original.txt'),'b')
  const sources=['a.txt','docs'].map(item=>join(f.root,item))
  const interrupted=t.mock.method(fs.promises,'cp',async (_from:string,to:string)=>{
    mkdirSync(to)
    writeFileSync(join(to,'temp'),'incomplete')
    throw Object.assign(Error('SECRET'),{code:'ENOSPC'})
  })
  syncBuiltinESMExports()
  t.after(()=>{interrupted.mock.restore();syncBuiltinESMExports()})
  const req=command('files.copy',f.scope,{treeTransfer:true,sources,to:'dest'})
  const result=await dispatch(f.store,req)
  assert.deepEqual(result.paths,['dest/a.txt'])
  assert.deepEqual(result.issue,{code:'treeStorageFull',args:[]})
  assert.doesNotMatch(JSON.stringify(result),/SECRET/)
  assert.deepEqual(await dispatch(f.store,req),result)
  assert.deepEqual(readdirSync(join(f.root,'dest')),['a.txt'])
  assert.equal(readFileSync(join(f.root,'docs','original.txt'),'utf8'),'b')
  const status=await f.call('files.transferStatus',f.scope,{action:req.action,payload:req.payload,operationId:req.operationId})
  assert.deepEqual(status,{status:'confirmed',result})
  assert.ok(!String(f.store.sql.prepare('SELECT request FROM operations WHERE id=?').get(req.operationId)?.request).includes(f.root))
})

test('Transferência · mudança em arquivo interno protege a cópia ao desfazer',async t=>{
  const f=await fixture(t)
  mkdirSync(join(f.root,'dest'))
  mkdirSync(join(f.root,'docs','sub'),{recursive:true})
  writeFileSync(join(f.root,'docs','sub','a.txt'),'one')
  const req=command('files.copy',f.scope,{treeTransfer:true,sources:[join(f.root,'docs')],to:'dest'})
  const result=await dispatch(f.store,req)
  const full=join(f.root,'dest','docs','sub','a.txt')
  writeFileSync(full,'changed')
  const status=await f.call('files.transferStatus',f.scope,{action:req.action,payload:req.payload,operationId:req.operationId})
  assert.deepEqual(status,{status:'changed'})
  await assert.rejects(f.call('files.trash',f.scope,{treeTransfer:true,paths:result.paths,expectedIdentities:result.identities}),/item mudou/i)
  assert.equal(readFileSync(full,'utf8'),'changed')
  assert.deepEqual(f.trashed,[])
})

test('Transferência · movimento interrompido não repete o primeiro item e mantém a segunda origem',async t=>{
  const f=await fixture(t)
  mkdirSync(join(f.root,'dest'))
  for(const name of ['a','b'])writeFileSync(join(f.root,name),name)
  const nativeRename=fs.promises.rename
  const interrupted=t.mock.method(fs.promises,'rename',async (from:string,to:string)=>{
    if(from===join(f.root,'b'))throw Object.assign(Error('SECRET'),{code:'EACCES'})
    return nativeRename(from,to)
  })
  syncBuiltinESMExports()
  t.after(()=>{interrupted.mock.restore();syncBuiltinESMExports()})
  const req=command('files.move',f.scope,{treeTransfer:true,paths:['a','b'],to:'dest'})
  const result=await dispatch(f.store,req)
  assert.deepEqual(result.paths,['dest/a'])
  assert.deepEqual(result.issue,{code:'treeAccessDenied',args:[]})
  assert.deepEqual(await dispatch(f.store,req),result)
  assert.equal(interrupted.mock.callCount(),2)
  assert.equal(readFileSync(join(f.root,'dest','a'),'utf8'),'a')
  assert.equal(readFileSync(join(f.root,'b'),'utf8'),'b')
})

test('Transferência · área de transferência vazia, indisponível e com formato alternativo',async()=>{
  assert.deepEqual(await readClipboardFiles(async()=>[]),[])
  const deny=async()=>{throw Error('SECRET /private')}
  await assert.rejects(readClipboardFiles(deny),{message:'clipboardUnavailable'})
  await assert.rejects(readClipboardFiles(async()=>[{types:['text/uri-list'],getType:deny}]),{message:'clipboardUnavailable'})
  const item={types:['x-special/gnome-copied-files','text/uri-list'],getType:async(type:string)=>
    type==='text/uri-list'?deny():new Blob(['copy\nfile:///tmp/a.txt'])}
  assert.deepEqual(await readClipboardFiles(async()=>[item]),['/tmp/a.txt'])
})

test('Lixeira · edição ou rascunho posterior à prévia cancela o lote antes do primeiro envio',async t=>{
  const f=await fixture(t)
  const paths=['a','b']
  for(const path of paths)writeFileSync(join(f.root,path),path)
  const preview=()=>f.call('files.trashPreview',f.scope,{paths})
  const send=(expectedIdentities:unknown)=>f.call('files.trash',f.scope,{paths,treeTrash:true,expectedIdentities})
  const initial=await preview()
  writeFileSync(join(f.root,'b'),'external')
  await assert.rejects(send(initial.identities),/item mudou/i)
  const current=await preview()
  const {revision,base}=await f.call('draft.read',f.scope,{path:'b'})
  await f.call('draft.put',f.scope,{path:'b',revision,base,content:'edited'})
  await assert.rejects(send(current.identities),/alterações pendentes/)
  await assert.rejects(preview(),/alterações pendentes/)
  assert.deepEqual(f.trashed,[])
  assert.equal(readFileSync(join(f.root,'a'),'utf8'),'a')
  assert.equal((await f.call('draft.read',f.scope,{path:'b'})).content,'edited')
})

test('Lixeira · falha parcial guarda somente o prefixo confirmado e não repete o envio',async t=>{
  const f=await fixture(t)
  const paths=['a','b','c']
  for(const path of paths)writeFileSync(join(f.root,path),path)
  const moved=join(f.dir,'moved')
  const native=t.mock.method(platform,'trash',async ([file]:string[])=>{
    if(file===join(f.root,'b'))throw Error('SECRET /private')
    renameSync(file,moved)
    return {count:1}
  })
  const {identities}=await f.call('files.trashPreview',f.scope,{paths})
  const req=command('files.trash',f.scope,{paths,treeTrash:true,expectedIdentities:identities})
  const status=()=>f.call('files.trashStatus',f.scope,{action:req.action,payload:req.payload,operationId:req.operationId})
  const job=dispatch(f.store,req)
  assert.deepEqual(await status(),{status:'pending'})
  const result=await job
  assert.deepEqual(result.trashed,['a'])
  assert.deepEqual(result.issue,{code:'couldNotMoveToTrash',args:[]})
  assert.deepEqual(await status(),{status:'confirmed',result})
  assert.deepEqual(await dispatch(f.store,req),result)
  assert.equal(native.mock.callCount(),2)
  assert.equal(readFileSync(moved,'utf8'),'a')
  for(const path of paths.slice(1))assert.equal(readFileSync(join(f.root,path),'utf8'),path)
  writeFileSync(join(f.root,'a'),'new')
  assert.deepEqual(await status(),{status:'changed'})
  await assert.rejects(dispatch(f.store,req),/item mudou/i)
  assert.equal(readFileSync(join(f.root,'a'),'utf8'),'new')
})

test('Lixeira · sem confirmação nativa a ausência não comprova envio',async t=>{
  const f=await fixture(t)
  const paths=['a']
  writeFileSync(join(f.root,'a'),'a')
  const native=t.mock.method(platform,'trash',async ([file]:string[])=>{
    renameSync(file,join(f.dir,'unknown'))
    throw Error('SECRET')
  })
  const {identities}=await f.call('files.trashPreview',f.scope,{paths})
  const req=command('files.trash',f.scope,{paths,treeTrash:true,expectedIdentities:identities})
  await assert.rejects(dispatch(f.store,req),{issue:{code:'invalidResponse',args:[]}})
  assert.deepEqual(await f.call('files.trashStatus',f.scope,{action:req.action,payload:req.payload,operationId:req.operationId}),{status:'unknown'})
  assert.equal(native.mock.callCount(),1)
})

test('Lixeira · revalida o item seguinte se o disco mudar durante a confirmação nativa',async t=>{
  const f=await fixture(t)
  const paths=['a','b']
  for(const path of paths)writeFileSync(join(f.root,path),path)
  const {identities}=await f.call('files.trashPreview',f.scope,{paths})
  const native=t.mock.method(platform,'trash',async ([file]:string[])=>{
    renameSync(file,join(f.dir,'moved'))
    writeFileSync(join(f.root,'b'),'new')
    return {count:1}
  })
  const result=await f.call('files.trash',f.scope,{paths,treeTrash:true,expectedIdentities:identities})
  assert.deepEqual(result.trashed,['a'])
  assert.deepEqual(result.issue,{code:'treeItemChanged',args:[]})
  assert.equal(readFileSync(join(f.root,'b'),'utf8'),'new')
  assert.equal(native.mock.callCount(),1)
})

test('Busca · recusa na raiz é diferente de uma consulta sem arquivos e de uma subpasta inacessível',async t=>{
  const f=await fixture(t)
  const list=()=>f.call('files.list',f.scope,{path:'',recursive:true})
  const native=fs.promises.readdir
  let hidden=f.root
  const blocked=t.mock.method(fs.promises,'readdir',async(path:string,options:{withFileTypes:true})=>{
    if(path===hidden)throw Object.assign(Error('SECRET /private'),{code:'EACCES'})
    return native(path,options)
  })
  syncBuiltinESMExports()
  t.after(()=>{blocked.mock.restore();syncBuiltinESMExports()})
  await assert.rejects(list(),{issue:{code:'treeReadDenied',args:[]}})
  hidden=join(f.root,'private')
  assert.deepEqual(await list(),{files:[],path:f.root,truncated:false})
  mkdirSync(hidden)
  writeFileSync(join(hidden,'SECRET.txt'),'data')
  writeFileSync(join(f.root,'visible.txt'),'visible')
  const partial=await list()
  assert.deepEqual(partial,{files:['visible.txt'],path:f.root,truncated:false,partial:true,inaccessible:1})
  hidden=''
  assert.deepEqual((await list()).files,['visible.txt','private/SECRET.txt'])
})

test('Busca · uma pasta substituída por link durante a busca não expõe os arquivos externos',async t=>{
  const f=await fixture(t)
  const dir=join(f.root,'docs')
  mkdirSync(dir)
  writeFileSync(join(f.dir,'SECRET.txt'),'data')
  const native=fs.promises.readdir
  const swapped=t.mock.method(fs.promises,'readdir',async(path:string,options:{withFileTypes:true})=>{
    const entries=await native(path,options)
    if(path===f.root){
      renameSync(dir,join(f.dir,'original'))
      symlinkSync(f.dir,dir,'junction')
    }
    return entries
  })
  syncBuiltinESMExports()
  t.after(()=>{swapped.mock.restore();syncBuiltinESMExports()})
  const result=await f.call('files.list',f.scope,{recursive:true})
  assert.deepEqual(result,{files:[],path:f.root,truncated:false,partial:true,inaccessible:1})
})

test('Busca · nomes incompatíveis em disco não invalidam os demais resultados',{skip:process.platform==='win32'},async t=>{
  const f=await fixture(t)
  for(const name of ['a.txt','c:example.txt','item\\name.txt'])writeFileSync(join(f.root,name),'')
  assert.deepEqual(await f.call('files.list',f.scope,{recursive:true}),
    {files:['a.txt'],path:f.root,truncated:false,partial:true,inaccessible:2})
})

test('Documento · reserva por proprietário, confirmação e desconexão',async t=>{
  const f=await fixture(t),{target}=f.checkout(),owner={}
  const run=(action:string,socket=owner,path='README.md')=>dispatch(f.store,command(action,target,{editorId:'a',path}),socket)
  await run('files.hold')
  await run('files.hold')
  assert.deepEqual(await run('files.held'),{held:true})
  for(const action of ['files.hold','files.held','files.release']){
    await assert.rejects(run(action,{}))
    await assert.rejects(run(action,owner,'other'))
  }
  assert.deepEqual(openFilePaths(f.store,target.worktreeId!),['README.md'])
  await run('files.release')
  await run('files.release')
  assert.deepEqual(await run('files.held'),{held:false})
  await run('files.hold')
  releaseFiles(f.store,owner)
  assert.deepEqual(await run('files.held'),{held:false})
})

test('Documento · arquivo ausente preserva o rascunho sem expor caminho',async t=>{
  const f=await fixture(t),{target,cwd}=f.checkout(),path='README.md'
  await assert.rejects(f.call('draft.read',target,{path:'ausente.md'}),error=>
    error instanceof ApplicationError&&error.issue.code==='fileReadMissing')
  const {revision,base}=await f.call('draft.read',target,{path})
  await f.call('draft.put',target,{path,revision,base,content:'local'})
  rmSync(join(cwd,path))
  const result=await f.call('draft.read',target,{path})
  assert.equal(result.missing,'ENOENT')
  assert.equal(result.content,'local')
  assert.equal(result.conflict,true)
})

test('Código · falha na substituição conserva o original e o rascunho até a retomada',async t=>{
  const f=await fixture(t),path='codigo.ts',original='const x=1',content='const x=2'
  const {target,cwd}=f.checkout({[path]:original}),full=join(cwd,path)
  const {base,revision}=await f.call('draft.read',target,{path})
  await assert.rejects(f.call('draft.put',target,{path,base,content}))
  const put=await f.call('draft.put',target,{path,base,revision,content})
  await assert.rejects(f.call('draft.save',target,{path}))
  const rename=fs.promises.rename
  let code='EROFS'
  const blocked=t.mock.method(fs.promises,'rename',async(from:string,to:string)=>{
    if(to===full&&code)throw Object.assign(Error('SECRET'),{code})
    return rename(from,to)
  })
  syncBuiltinESMExports()
  t.after(()=>{blocked.mock.restore();syncBuiltinESMExports()})
  const save=()=>f.call('draft.save',target,{path,revision:put.revision})
  for(const [failure,expected] of [['EROFS','draftStorageDenied'],['EDQUOT','draftStorageFull'],['ENOSPC','draftStorageFull']]){
    code=failure
    await assert.rejects(save(),error=>error instanceof ApplicationError&&error.issue.code===expected&&!error.message.includes('SECRET'))
    assert.equal(readFileSync(full,'utf8'),original)
    assert.equal((await f.call('draft.read',target,{path})).content,content)
    assert.equal(readdirSync(cwd).some(name=>name.startsWith('.mirai-write-')),false)
  }
  code=''
  await save()
  assert.equal(readFileSync(full,'utf8'),content)
  assert.equal((await f.call('draft.read',target,{path})).dirty,false)
})

test('Código · files.save não trunca ao falhar e respeita o conteúdo esperado',async t=>{
  const f=await fixture(t),path='arquivo.ts',content='novo'
  const {target,cwd}=f.checkout({[path]:'original'}),full=join(cwd,path)
  const swap=t.mock.method(fs.promises,'rename',async()=>{throw Object.assign(Error(),{code:'ENOSPC'})})
  syncBuiltinESMExports()
  try{await assert.rejects(f.call('files.save',target,{path,content}),{code:'ENOSPC'})}
  finally{swap.mock.restore();syncBuiltinESMExports()}
  await assert.rejects(f.call('files.save',target,{path,content,expectedContent:'outra versão'}))
  assert.equal(readFileSync(full,'utf8'),'original')
  assert.equal(readdirSync(cwd).some(name=>name.startsWith('.mirai-write-')),false)
  await f.call('files.save',target,{path,content})
  assert.equal(readFileSync(full,'utf8'),content)
})

test('Markdown · caminhos inválidos e saídas da área não disparam leitura',()=>{
  for(const source of ['../privado.png','%2e%2e%2fprivado.png','/etc','%2Fexterna','%zz','%00','%5C','//externo','#bloco','https://example.org/foto','file:///tmp/a']){
    assert.equal(documentPath('README.md',source),undefined)
  }
  assert.equal(documentPath('docs/README.md','../a%20b.png?x=1#item'),'a b.png')
})

test('Markdown · bytes inválidos são recusados antes de criar a imagem',()=>{
  for(const value of [{},{size:-1,base64:''},{size:3,base64:'YQ=='},{size:1,base64:'$$$$'},{size:2,base64:1234}]){
    assert.throws(()=>imageBytes(value),error=>error instanceof ApplicationError&&error.issue.code==='invalidResponse')
  }
})

test('Markdown · imagem local ausente, restaurada e link fora da área',async t=>{
  const f=await fixture(t),{target,cwd}=f.checkout(),path='diagrama.png'
  const read=()=>f.call('files.readBinary',target,{path})
  await assert.rejects(read(),error=>error instanceof ApplicationError&&error.issue.code==='fileReadMissing')
  const bytes=Buffer.from('89504e470d0a1a0a','hex')
  writeFileSync(join(cwd,path),bytes)
  assert.deepEqual(Buffer.from(imageBytes(await read())),bytes)
  if(process.platform!=='win32'){
    symlinkSync(join(cwd,'..','privado.png'),join(cwd,'externa.png'))
    await assert.rejects(f.call('files.readBinary',target,{path:'externa.png'}),error=>
      error instanceof ApplicationError&&error.issue.code==='linkOutsideTheFileTree')
  }
})

test('Imagem · limite de 30 MiB e recuperação após redução',async t=>{
  const f=await fixture(t),path='amostra.png',file=join(f.root,path)
  writeFileSync(file,'')
  fs.truncateSync(file,30*2**20+1)
  const read=()=>f.call('files.readBinary',f.scope,{path})
  await assert.rejects(read(),error=>error instanceof ApplicationError&&error.issue.code==='fileTooLargeToPreviewMb')
  fs.truncateSync(file,30*2**20)
  assert.equal((await read()).size,30*2**20)
})

test('Imagem · recusa de acesso e troca durante a leitura mantêm o caminho privado',async t=>{
  const f=await fixture(t),path='privada.png',file=join(f.root,path)
  writeFileSync(file,'old')
  let deny=true
  const open=fs.promises.open
  const changed=t.mock.method(fs.promises,'open',async (name:string,flags:number)=>{
    if(name===file&&deny)throw Object.assign(Error('SECRET'),{code:'EACCES'})
    const handle=await open(name,flags)
    if(name===file){
      const stat=handle.stat.bind(handle)
      t.mock.method(handle,'stat',async()=>{
        const before=await stat()
        writeFileSync(file,'new image')
        return before
      })
    }
    return handle
  })
  syncBuiltinESMExports()
  const read=()=>f.call('files.readBinary',f.scope,{path})
  try{
    await assert.rejects(read(),error=>error instanceof ApplicationError&&error.issue.code==='fileReadDenied'&&!error.message.includes('SECRET'))
    deny=false
    await assert.rejects(read(),error=>error instanceof ApplicationError&&error.issue.code==='treeItemChanged')
  }finally{changed.mock.restore();syncBuiltinESMExports()}
  assert.equal(Buffer.from(imageBytes(await read())).toString(),'new image')
})

test('Consulta · linha sem SQL ou dados, revisão e resultado vazio',async t=>{
  const f=await fixture(t),path='privado.csv',{target}=f.checkout({[path]:'valor\nSECRET\n'})
  const run=(sql:string)=>f.call('data.query',target,{path,sql})
  for(const [sql,expected] of [[' ','emptyQuery'],['-- comentário','emptyQuery'],['/* vazio */ ;','emptyQuery'],['SELECT * FROM','querySyntax'],['x'.repeat(100001),'queryTooLong'],
    ['SELECT\n SECRET FROM data','querySyntax'],["SELECT * FROM read_csv_auto('/private/SECRET.csv')",'queryAccessDenied']]){
    await assert.rejects(run(sql),error=>{
      assert.ok(error instanceof ApplicationError)
      assert.equal(error.issue.code,expected)
      assert.doesNotMatch(JSON.stringify(error.issue),/SECRET|privado|SELECT|private/)
      if(expected==='querySyntax')assert.deepEqual(error.issue.args,[sql.includes('SECRET')?'2':'1'])
      return true
    })
    assert.deepEqual(openFilePaths(f.store,target.worktreeId!),[])
  }
  const result=await run('SELECT * FROM data WHERE false')
  assert.deepEqual(result.rows,[])
  assert.equal(result.more,false)
  assert.deepEqual((await run('SELECT * FROM data')).rows,[['SECRET']])
})

test('Consulta · arquivo ausente, JSON e Parquet inválidos e retomada',async t=>{
  const f=await fixture(t),{target,cwd}=f.checkout({'x.json':'{"SECRET":','x.parquet':'SECRET'})
  const run=(path:string)=>f.call('data.query',target,{path,sql:'SELECT * FROM data'})
  for(const [path,expected] of [['ausente.csv','fileReadMissing'],['x.json','queryDataInvalid'],['x.parquet','queryParquetInvalid']]){
    await assert.rejects(run(path),error=>{
      assert.ok(error instanceof ApplicationError)
      assert.equal(error.issue.code,expected)
      assert.doesNotMatch(JSON.stringify(error.issue),/SECRET|\.json|\.parquet|\.csv/)
      return true
    })
    assert.deepEqual(openFilePaths(f.store,target.worktreeId!),[])
  }
  writeFileSync(join(cwd,'x.json'),'[{"id":3}]')
  assert.deepEqual((await run('x.json')).rows,[['3']])
})

test('Consulta · resultado de arquivo substituído é descartado',async t=>{
  const f=await fixture(t),path='mudou.csv',full=join(f.root,path)
  writeFileSync(full,'id\n1\n')
  const stat=fs.promises.lstat
  let checks=0
  const changed=t.mock.method(fs.promises,'lstat',async(name:string)=>{
    if(name===full&&++checks===3)writeFileSync(full,'id\n1234\n')
    return stat(name)
  })
  syncBuiltinESMExports()
  const read=()=>f.call('data.query',f.scope,{path,sql:'SELECT * FROM data'})
  try{await assert.rejects(read(),error=>error instanceof ApplicationError&&error.issue.code==='treeItemChanged')}
  finally{changed.mock.restore();syncBuiltinESMExports()}
  assert.deepEqual((await read()).rows,[['1234']])
})

async function unsavedDocument(t:TestContext){
  const f=await fixture(t),state=await f.call('tabs.read',f.scope) as TabStrip
  const source:UntitledTab={kind:'untitled',target:f.scope,id:randomUUID(),number:1}
  const path=untitledDraftPath(source.id)
  await f.call('tabs.save',f.scope,{revision:state.revision,tabs:[...state.tabs,source],selected:tabKey(source)})
  const loaded=await f.call('draft.read',f.scope,{path})
  const put=await f.call('draft.put',f.scope,{path,revision:loaded.revision,base:loaded.base,content:'texto local'})
  const save={path,revision:put.revision,destination:f.scope,filePath:'docs/guia.txt'}
  mkdirSync(join(f.root,'docs'))
  return {f,save,file:join(f.root,'docs/guia.txt')}
}

test('Salvar como · rejeita troca do diretório e confirma a gravação uma única vez',async t=>{
  const {f,save,file}=await unsavedDocument(t)
  const list=()=>f.call('files.list',f.scope,{path:'docs',directoryIdentity:true})
  const before=await list()
  assert.equal(typeof before.directoryIdentity,'string')
  renameSync(join(f.root,'docs'),join(f.root,'original'))
  mkdirSync(join(f.root,'docs'))
  await assert.rejects(f.call('draft.saveUntitled',f.scope,{...save,directoryIdentity:before.directoryIdentity}),
    error=>error instanceof ApplicationError&&error.issue.code==='treeItemChanged')
  assert.equal(existsSync(file),false)
  const request=command('draft.saveUntitled',f.scope,{...save,directoryIdentity:(await list()).directoryIdentity})
  const saved=await dispatch(f.store,request)
  assert.deepEqual(await dispatch(f.store,request),saved)
  assert.equal(readFileSync(file,'utf8'),'texto local')
  assert.deepEqual(readdirSync(join(f.root,'docs')),['guia.txt'])
})

test('Salvar como · falha depois da criação conserva o rascunho e o arquivo',async t=>{
  const {f,save,file}=await unsavedDocument(t)
  const stop=t.mock.method(f.store,'once',()=>{throw Error('SECRET')})
  try{await assert.rejects(f.call('draft.saveUntitled',f.scope,save),
    error=>error instanceof ApplicationError&&error.issue.code==='draftDestinationCreated')}
  finally{stop.mock.restore()}
  assert.equal(readFileSync(file,'utf8'),'texto local')
  assert.equal((await f.call('draft.read',f.scope,{path:save.path})).content,'texto local')
  writeFileSync(file,'outra edição')
  await assert.rejects(f.call('draft.saveUntitled',f.scope,save),
    error=>error instanceof ApplicationError&&error.issue.code==='anItemWithThatNameAlreadyExists')
  assert.equal(readFileSync(file,'utf8'),'outra edição')
})

test('Pendentes · comprovante do descarte continua verificável após remover arquivo',async t=>{
  const f=await fixture(t),path='rascunho.txt',full=join(f.root,path)
  writeFileSync(full,'original')
  const {base,revision}=await f.call('draft.read',f.scope,{path})
  const put=await f.call('draft.put',f.scope,{path,revision,base,content:'local'})
  rmSync(full)
  const discard=command('draft.put',f.scope,{path,base,revision:put.revision,discard:true,content:''})
  await dispatch(f.store,discard)
  const check=await f.call('draft.read',f.scope,{path,verifyOperation:discard.operationId})
  assert.deepEqual([check.confirmed,check.dirty,check.missing],[true,false,'ENOENT'])
  await assert.rejects(f.call('draft.read',f.scope,{path,verifyOperation:randomUUID()}))
  await assert.rejects(f.call('draft.read',f.scope,{path}))
  assert.equal(existsSync(full),false)
})

test('Pendentes · gravação concorrente não confirma outra operação com o mesmo texto',async t=>{
  const f=await fixture(t),path='janela.txt'
  writeFileSync(join(f.root,path),'original')
  const {base,revision}=await f.call('draft.read',f.scope,{path})
  const put=await f.call('draft.put',f.scope,{path,revision,base,content:'local'})
  const save=command('draft.save',f.scope,{path,revision:put.revision})
  await dispatch(f.store,save)
  const check=(verifyOperation:string)=>f.call('draft.read',f.scope,{path,verifyOperation})
  assert.equal((await check(save.operationId)).confirmed,true)
  assert.equal((await check(randomUUID())).confirmed,false)
  assert.equal(readFileSync(join(f.root,path),'utf8'),'local')
})

test('Recuperação · recibo da cópia distingue alterações e não guarda o texto',async t=>{
  const f=await fixture(t),path='copia.txt',content='SECRET-MIRAI-COPY'
  const request=command('files.create',f.scope,{path,content,treeName:true,draftCopy:true})
  const {action,payload,operationId}=request
  const check=()=>f.call('files.nameStatus',f.scope,{action,payload,operationId})
  assert.equal((await check()).status,'unchanged')
  const result=await dispatch(f.store,request)
  assert.deepEqual(await dispatch(f.store,request),result)
  assert.equal((await check()).status,'confirmed')
  const log=f.store.sql.prepare('SELECT request,result FROM operations WHERE id=?').get(operationId)
  assert.ok(log)
  assert.doesNotMatch(JSON.stringify(log),/SECRET-MIRAI-COPY/)
  assert.equal(readFileSync(join(f.root,path),'utf8'),content)
  await assert.rejects(f.call('files.nameStatus',f.scope,{action,payload:{...payload,content:'outro'},operationId}))
  writeFileSync(join(f.root,path),'externo')
  assert.equal((await check()).status,'changed')
  await assert.rejects(dispatch(f.store,request))
  assert.equal(readFileSync(join(f.root,path),'utf8'),'externo')
})

test('Recuperação · colisão real com conteúdo idêntico nunca confirma uma criação anterior',async t=>{
  const f=await fixture(t),path='copia.txt',content='mesmo texto'
  const request=command('files.create',f.scope,{path,content,treeName:true,draftCopy:true})
  writeFileSync(join(f.root,path),content)
  await assert.rejects(dispatch(f.store,request),error=>error instanceof ApplicationError&&error.issue.code==='anItemWithThatNameAlreadyExists')
  const {action,payload,operationId}=request
  assert.equal((await f.call('files.nameStatus',f.scope,{action,payload,operationId})).status,'changed')
  assert.equal(readFileSync(join(f.root,path),'utf8'),content)
  await assert.rejects(f.call('files.read',f.scope,{path:'ausente.txt',compareDraft:true}),
    error=>error instanceof ApplicationError&&error.issue.code==='fileReadMissing')
})

test('Trecho · confirma a conversa antes da inserção sem enviar mensagem',async t=>{
  const f=await fixture(t)
  const state=await f.call('tabs.read',f.scope) as TabStrip
  const destination=state.tabs.find(tab=>tab.kind==='session')!.target
  const check=(target=destination)=>f.call('session.lifecycle',target,{snippet:true})
  assert.deepEqual(await check(),{target:destination,ended:false,archived:false})
  await assert.rejects(check({...destination,conversationId:randomUUID()}))
  await f.call('session.end',destination)
  assert.equal((await check()).ended,true)
  f.archive()
  assert.equal((await check()).archived,true)
})

test('Trecho · leitura recusada, cota, resposta perdida e edição posterior',t=>{
  const target={...env,workspaceId:randomUUID(),sessionId:randomUUID(),conversationId:randomUUID()}
  const key=composerKey(target)
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  let value='anterior',mode='read',writes=0
  const received:string[]=[]
  const listener=(event:Event)=>received.push((event as CustomEvent).detail.text)
  composerFills.addEventListener(key,listener)
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem(id:string){
      assert.equal(id,'mirai.draft.'+key)
      if(mode==='read')throw new DOMException('SECRET','SecurityError')
      return value
    },
    setItem(id:string,next:string){
      assert.equal(id,'mirai.draft.'+key)
      writes++
      if(mode==='full')throw new DOMException('SECRET','QuotaExceededError')
      value=next
      if(mode==='lost'){mode='read';throw Error('SECRET')}
    },
  }})
  t.after(()=>{
    composerFills.removeEventListener(key,listener)
    if(original)Object.defineProperty(globalThis,'localStorage',original)
    else Reflect.deleteProperty(globalThis,'localStorage')
  })
  const block='trecho'
  assert.equal(insertSnippet(target,block).cause,'EACCES')
  assert.equal(writes,0)
  mode='full'
  assert.equal(insertSnippet(target,block).cause,'ENOSPC')
  assert.equal(value,'anterior')
  mode='lost'
  const lost=insertSnippet(target,block)
  assert.equal(lost.status,'unknown')
  assert.deepEqual(received,[])
  mode='normal'
  assert.equal(insertSnippet(target,block,lost.attempt).status,'confirmed')
  assert.deepEqual(received,['anterior\n\ntrecho'])
  value='edição em outra janela'
  assert.equal(insertSnippet(target,block,lost.attempt).status,'changed')
  assert.equal(insertSnippet({...target,conversationId:randomUUID()},block,lost.attempt).status,'changed')
  assert.equal(value,'edição em outra janela')
  assert.equal(writes,2)
})

test('Índice · recibo vinculado à versão, aos caminhos e ao checkout',async t=>{
  const f=await fixture(t)
  const {target,cwd}=f.checkout({'a':'base','b':'base'})
  const other=f.checkout({'a':'base'})
  writeFileSync(join(cwd,'a'),'nova')
  const status=await f.call('git.status',target,{inspectIndex:true})
  const operationId=randomUUID(),action='git.stage',payload={paths:['a'],expectedVersion:status.version}
  const check={inspectIndex:true,operationId,action,payload}
  assert.equal((await f.call('git.status',target,check)).result,'unchanged')
  const receipt=await f.call(action,target,{...payload,operationId})
  assert.equal(receipt.result,'confirmed')
  assert.equal((await f.call('git.status',target,check)).result,'confirmed')
  assert.equal((await f.call(action,target,{...payload,operationId})).version,receipt.version)
  assert.equal((await f.call('git.status',other.target,check)).result,'unknown')
  assert.equal((await f.call('git.status',target,{...check,action:'git.discard'})).result,'unknown')
  writeFileSync(join(cwd,'a'),'mais recente')
  assert.equal((await f.call('git.status',target,check)).result,'changed')
  await assert.rejects(f.call(action,target,{...payload,operationId}))
  assert.equal(gitIn(cwd,'show',':a'),'nova')
})

test('Índice · recusa descarte após outra edição ou com rascunho pendente',async t=>{
  const f=await fixture(t)
  const path='a.md',{target,cwd}=f.checkout({[path]:'base'})
  writeFileSync(join(cwd,path),'primeira')
  const read=()=>f.call('git.status',target,{inspectIndex:true})
  const discard=(expectedVersion:unknown)=>f.call('git.discard',target,{paths:[path],expectedVersion,operationId:randomUUID()})
  const before=await read()
  writeFileSync(join(cwd,path),'nova alteração')
  await assert.rejects(discard(before.version),e=>e instanceof ApplicationError&&e.issue.code==='treeItemChanged')
  const {revision,base}=await f.call('draft.read',target,{path})
  await f.call('draft.put',target,{path,revision,base,content:'rascunho'})
  await assert.rejects(discard((await read()).version),e=>e instanceof ApplicationError&&e.issue.code==='treeDraftPending')
  assert.equal(readFileSync(join(cwd,path),'utf8'),'nova alteração')
  assert.equal((await f.call('draft.read',target,{path})).content,'rascunho')
})

test('Índice · trava real não altera o índice nem autoriza reenvio automático',async t=>{
  const f=await fixture(t)
  const {target,cwd}=f.checkout({'a':'base'})
  writeFileSync(join(cwd,'a'),'editado')
  const {version}=await f.call('git.status',target,{inspectIndex:true})
  const operationId=randomUUID(),action='git.stage',payload={paths:['a'],expectedVersion:version}
  const lock=gitIn(cwd,'rev-parse','--absolute-git-dir')+'/index.lock'
  writeFileSync(lock,'ocupado')
  await assert.rejects(f.call(action,target,{...payload,operationId}))
  assert.equal((await f.call('git.status',target,{inspectIndex:true,operationId,action,payload})).result,'unchanged')
  rmSync(lock)
  await assert.rejects(f.call(action,target,{...payload,operationId}))
  assert.equal(gitIn(cwd,'show',':a'),'base')
  assert.equal((await f.call(action,target,{...payload,operationId:randomUUID()})).result,'confirmed')
})

test('Índice · retirar antes do primeiro commit preserva o conteúdo no disco',async t=>{
  const f=await fixture(t)
  const {target,cwd}=f.checkout({'a':'base'})
  gitIn(cwd,'switch','--orphan','inicio')
  writeFileSync(join(cwd,'a'),'primeiro')
  gitIn(cwd,'add','a')
  const {version}=await f.call('git.status',target,{inspectIndex:true})
  const next=await f.call('git.unstage',target,{paths:['a'],expectedVersion:version,operationId:randomUUID()})
  assert.deepEqual(next.staged,[])
  assert.deepEqual(next.changes,[{path:'a',letter:'U'}])
  assert.equal(readFileSync(join(cwd,'a'),'utf8'),'primeiro')
})

test('Índice · versão de descarte obsoleta produz recusa verificável',async t=>{
  const f=await fixture(t)
  const {target,cwd}=f.checkout({'a':'base'})
  writeFileSync(join(cwd,'a'),'primeira')
  const {version}=await f.call('git.status',target,{inspectIndex:true})
  const operationId=randomUUID(),action='git.discard',payload={paths:['a'],expectedVersion:version}
  assert.equal((await f.call('git.status',target,{inspectIndex:true,operationId,action,payload})).result,'unknown')
  writeFileSync(join(cwd,'a'),'mais recente')
  await assert.rejects(f.call(action,target,{...payload,operationId}))
  assert.equal((await f.call('git.status',target,{inspectIndex:true,operationId,action,payload})).result,'changed')
  assert.equal(readFileSync(join(cwd,'a'),'utf8'),'mais recente')
})

test('Índice · consulta durante operação exclusiva não confirma sucesso',async t=>{
  const f=await fixture(t)
  const {target,cwd}=f.checkout()
  const {version}=await f.call('git.status',target,{inspectIndex:true})
  const check={inspectIndex:true,operationId:randomUUID(),action:'git.stage',payload:{paths:['README.md'],expectedVersion:version}}
  await exclusive(cwd,async()=>{
    const read=await f.call('git.status',target,check)
    assert.equal(read.busy,true)
    assert.equal(read.result,'pending')
  })
  assert.equal((await f.call('git.status',target,check)).result,'unchanged')
})

test('Índice · renomeação requer o par completo no descarte',async t=>{
  const f=await fixture(t)
  const {target,cwd}=f.checkout({'a':'base'})
  renameSync(join(cwd,'a'),join(cwd,'b'))
  const {version,changes}=await f.call('git.status',target,{inspectIndex:true})
  assert.deepEqual(changes,[{path:'b',letter:'R',from:'a'}])
  await assert.rejects(f.call('git.discard',target,{paths:['b'],expectedVersion:version,operationId:randomUUID()}))
  assert.equal(readFileSync(join(cwd,'b'),'utf8'),'base')
  assert.deepEqual(f.trashed,[])
  const after=await f.call('git.discard',target,{paths:['b','a'],expectedVersion:version,operationId:randomUUID()})
  assert.equal(after.result,'confirmed')
  assert.equal(readFileSync(join(cwd,'a'),'utf8'),'base')
  assert.deepEqual(after.changes,[])
})

test('Commit · recibo confere o histórico mesmo com nova edição e não duplica o commit',async t=>{
  const f=await fixture(t)
  const {target,cwd}=f.checkout({'a':'base'})
  writeFileSync(join(cwd,'a'),'preparado')
  gitIn(cwd,'add','a')
  writeFileSync(join(cwd,'a'),'pendente')
  const {version}=await f.call('git.status',target,{inspectIndex:true})
  const action='git.commit',operationId=randomUUID(),payload={all:false,message:'uma mudança',expectedVersion:version}
  const check={inspectIndex:true,action,operationId,payload}
  const send=()=>f.call(action,target,{...payload,operationId})
  assert.equal((await send()).result,'confirmed')
  assert.equal(gitIn(cwd,'show','HEAD:a'),'preparado')
  // A missing receipt cannot prove a commit was refused, even if the
  // inspected version matches. Queries must never run the commit again.
  const missing={...check,operationId:randomUUID(),payload:{...payload,expectedVersion:(await f.call('git.status',target,{inspectIndex:true})).version}}
  for(let i=0;i<10;i++){
    assert.equal((await f.call('git.status',target,missing)).result,'unknown')
    assert.equal((await f.call('git.status',target,check)).result,'confirmed')
  }
  writeFileSync(join(cwd,'a'),'edição posterior')
  assert.equal((await f.call('git.status',target,check)).result,'confirmed')
  assert.equal((await send()).result,'confirmed')
  assert.equal(gitIn(cwd,'rev-list','--count','HEAD'),'2')
  assert.equal((await f.call('git.status',target,{...check,payload:{...payload,message:'outra'}})).result,'unknown')
  const reopened=new Store(join(f.dir,'mirai.sqlite'),env.environmentId)
  try{
    assert.equal((await dispatch(reopened,command('git.status',target,check))).result,'unknown')
  }finally{reopened.close()}
  for(let i=0;i<256;i++){
    await assert.rejects(f.call(action,target,{...payload,operationId:randomUUID()}),{issue:{code:'treeItemChanged',args:[]}})
  }
  assert.equal((await f.call('git.status',target,check)).result,'unknown')
  assert.equal(gitIn(cwd,'rev-list','--count','HEAD'),'2')
  gitIn(cwd,'commit','-qam','próximo')
  assert.equal((await f.call('git.status',target,check)).result,'unknown')
  await assert.rejects(send())
  assert.equal(gitIn(cwd,'rev-list','--count','HEAD'),'3')
})

test('Commit · recusa do hook após preparar tudo mantém o índice e a revisão anterior',async t=>{
  const f=await fixture(t)
  const {target,cwd}=f.checkout({'a':'base'})
  const before=gitIn(cwd,'rev-parse','HEAD')
  writeFileSync(join(cwd,'a'),'novo')
  writeFileSync(join(cwd,'.git','hooks','pre-commit'),'#!/bin/sh\nexit 1\n',{mode:0o755})
  const {version}=await f.call('git.status',target,{inspectIndex:true})
  const action='git.commit',operationId=randomUUID(),payload={all:true,message:'uma mudança',expectedVersion:version}
  await assert.rejects(f.call(action,target,{...payload,operationId}),e=>e instanceof ApplicationError&&e.issue.code==='gitCommit')
  const check=await f.call('git.status',target,{inspectIndex:true,action,operationId,payload})
  assert.equal(check.result,'changed')
  assert.equal(gitIn(cwd,'rev-parse','HEAD'),before)
  assert.equal(gitIn(cwd,'show',':a'),'novo')
})

test('Commit · mensagem vazia, falta de identidade e versão antiga não preparam arquivos',async t=>{
  const f=await fixture(t)
  const {target,cwd}=f.checkout({'a':'base'})
  writeFileSync(join(cwd,'a'),'novo')
  const {version}=await f.call('git.status',target,{inspectIndex:true})
  const send=(message:string)=>f.call('git.commit',target,{message,all:true,operationId:randomUUID(),expectedVersion:version})
  await assert.rejects(send('  '),e=>e instanceof ApplicationError&&e.issue.code==='enterACommitMessage')
  gitIn(cwd,'config','user.email','')
  gitIn(cwd,'config','user.name','')
  await assert.rejects(send('mensagem'),e=>e instanceof ApplicationError&&e.issue.code==='gitCommitIdentity')
  writeFileSync(join(cwd,'a'),'edição posterior')
  await assert.rejects(send('mensagem'),e=>e instanceof ApplicationError&&e.issue.code==='treeItemChanged')
  assert.equal(gitIn(cwd,'show',':a'),'base')
})

async function localRemote(t:TestContext){
  const f=await fixture(t)
  const {target,cwd}=f.checkout({'a':'base'})
  const remote=join(f.dir,'remote.git')
  gitIn(f.dir,'init','-q','-b','main','--bare',remote)
  gitIn(cwd,'remote','add','origin',remote)
  const read=()=>f.call('git.status',target,{inspectIndex:true})
  async function operation(action:string){
    const operationId=randomUUID(),payload={expectedVersion:(await read()).version}
    return {
      send:()=>f.call(action,target,{...payload,operationId}),
      check:()=>f.call('git.status',target,{inspectIndex:true,operationId,action,payload}),
    }
  }
  return {...f,cwd,target,remote,read,operation}
}

test('Remoto · push sem recibo é incerto, publicação confirmada e pull preservam o histórico',async t=>{
  const f=await localRemote(t)
  const push=await f.operation('git.push')
  assert.equal((await push.check()).result,'unknown')
  assert.equal((await push.send()).upstream,'origin/main')
  assert.equal((await push.check()).result,'confirmed')
  assert.equal((await push.send()).result,'confirmed')
  const other=join(f.dir,'other')
  gitIn(f.dir,'clone','-q',f.remote,other)
  writeFileSync(join(other,'a'),'nova edição')
  gitIn(other,'commit','-qam','novo')
  gitIn(other,'push','-q')
  const pull=await f.operation('git.pull')
  assert.equal((await pull.send()).result,'confirmed')
  assert.equal((await pull.check()).result,'confirmed')
  assert.equal(gitIn(f.cwd,'rev-parse','HEAD'),gitIn(other,'rev-parse','HEAD'))
  assert.equal(readFileSync(join(f.cwd,'a'),'utf8'),'nova edição')
})

test('Remoto · troca da URL ou pushurl impede publicação e preserva ambos os destinos',async t=>{
  const f=await localRemote(t)
  const alternate=join(f.dir,'alternate.git')
  gitIn(f.dir,'init','-q','-b','main','--bare',alternate)
  const first=await f.operation('git.push')
  gitIn(f.cwd,'remote','set-url','origin',alternate)
  await assert.rejects(first.send(),e=>e instanceof ApplicationError&&e.issue.code==='treeItemChanged')
  assert.equal((await first.check()).result,'changed')
  const second=await f.operation('git.push')
  gitIn(f.cwd,'remote','set-url','--push','origin',f.remote)
  await assert.rejects(second.send())
  assert.equal(gitIn(alternate,'branch','--list'),'')
  assert.equal(gitIn(f.remote,'branch','--list'),'')
  assert.ok(!JSON.stringify(await f.read()).includes(f.dir))
})

test('Remoto · pull bloqueia rascunho e recusa divergência sem rebase ou merge',async t=>{
  const f=await localRemote(t)
  await (await f.operation('git.push')).send()
  const other=join(f.dir,'other')
  gitIn(f.dir,'clone','-q',f.remote,other)
  for(const path of [other,f.cwd]){
    writeFileSync(join(path,'a'),path===other?'recebido':'local')
    gitIn(path,'commit','-qam','edição')
  }
  gitIn(other,'push','-q')
  const before=gitIn(f.cwd,'rev-parse','HEAD')
  const pull=await f.operation('git.pull')
  await assert.rejects(pull.send(),e=>e instanceof ApplicationError&&e.issue.code==='gitRemoteDiverged')
  assert.equal((await pull.check()).result,'changed')
  const {base,revision}=await f.call('draft.read',f.target,{path:'a'})
  await f.call('draft.put',f.target,{path:'a',base,revision,content:'pendente'})
  await assert.rejects((await f.operation('git.pull')).send(),e=>e instanceof ApplicationError&&e.issue.code==='treeDraftPending')
  assert.equal(gitIn(f.cwd,'rev-parse','HEAD'),before)
  assert.equal(readFileSync(join(f.cwd,'a'),'utf8'),'local')
})

test('Diff · referência inicial ausente preserva as seções válidas sem indicar projeto limpo',async t=>{
  const f=await fixture(t)
  const {target,cwd}=f.checkout({'a':'base'})
  f.store.sql.prepare('UPDATE worktrees SET commit_id=? WHERE id=?').run('0'.repeat(40),target.worktreeId!)
  const read=()=>f.call('worktree.diff',target,{inspectDiff:true})
  await assert.rejects(read(),e=>e instanceof ApplicationError&&e.issue.code==='gitDiffFailed'&&!e.message.includes(cwd))
  writeFileSync(join(cwd,'a'),'no índice')
  gitIn(cwd,'add','a')
  writeFileSync(join(cwd,'a'),'no disco')
  const result=await read()
  assert.deepEqual(result.missing,['committed'])
  assert.match(String(result.staged),/\+no índice/)
  assert.match(String(result.working),/\+no disco/)
  await assert.rejects(f.call('worktree.diff',target))
  f.store.sql.prepare('UPDATE worktrees SET commit_id=? WHERE id=?').run(gitIn(cwd,'rev-parse','HEAD'),target.worktreeId!)
  assert.equal((await read()).missing,undefined)
})

test('Diff · versão local ilegível mantém patch e pode ser relida sem modificar arquivos',async t=>{
  const f=await fixture(t)
  const {target,cwd}=f.checkout({'a':'base'})
  const path=join(cwd,'a')
  writeFileSync(path,'edição')
  const read=()=>f.call('worktree.diff',target,{file:'a',inspectDiff:true})
  const old=fs.promises.readFile
  const mock=t.mock.method(fs.promises,'readFile',async (file:string,...args:[])=>{
    if(file===path)throw Error('SECRET')
    return old(file,...args)
  })
  syncBuiltinESMExports()
  try{
    const result=await read()
    assert.deepEqual(result.versions,{kind:'unavailable'})
    assert.match(String(result.diff),/\+edição/)
    assert.doesNotMatch(JSON.stringify(result),/SECRET/)
  }finally{mock.mock.restore();syncBuiltinESMExports()}
  assert.deepEqual((await read()).versions,{kind:'text',original:'base',modified:'edição'})
  assert.equal(gitIn(cwd,'show',':a'),'base')
})

test('GitHub · dados parciais preservam checks, falha de acesso invalida a leitura completa',async t=>{
  const f=await fixture(t)
  const {target,cwd}=f.checkout()
  gitIn(cwd,'remote','add','origin','https://github.com/acme/api.git')
  const bin=join(f.dir,'mock-gh')
  mkdirSync(bin)
  const old=process.env.PATH
  t.after(()=>{process.env.PATH=old})
  process.env.PATH=bin+':'+old
  const pr={number:7,title:'Correção',state:'OPEN',isDraft:false,headRefName:'main',updatedAt:'2026-12-12T18:30:00Z',url:'https://github.com/acme/api/pull/7',
    statusCheckRollup:[{name:'build',status:'COMPLETED',conclusion:'FAILURE',detailsUrl:'file:///SECRET'}]}
  const fake=(comments:string,details:unknown=pr)=>writeFileSync(join(bin,'gh'),`#!/bin/sh
case "$*" in
 *"pr view"*) echo '${JSON.stringify(details)}';;
 *issues*) ${comments};;
 *reviews*) echo '[[{"state":"APPROVED","body":"","user":{"login":"ana"}}]]';;
esac
`,{mode:0o755})
  const read=()=>f.call('github.pr',target,{inspectChecks:true})
  fake('echo "HTTP 403 rate limit SECRET" >&2; exit 1')
  const partial=await read()
  assert.equal(partial.repository,'acme/api')
  assert.equal(partial.originVersion,(await f.call('git.status',target,{inspectIndex:true})).originVersion)
  assert.deepEqual(partial.missing,['comments'])
  assert.deepEqual(partial.issue,{code:'githubRateLimit',args:[]})
  assert.equal((partial.checks as Data[])[0].conclusion,'FAILURE')
  assert.equal((partial.comments as Data[])[0].author,'ana')
  assert.ok(!JSON.stringify(partial).includes('SECRET'))
  for(const [code,reason] of [[403,'projectPullsDenied'],[401,'githubSignIn'],[404,'projectPullsDenied']]){
    fake('echo "HTTP '+code+' SECRET" >&2; exit 1')
    await assert.rejects(read(),e=>e instanceof ApplicationError&&e.issue.code===reason&&!e.message.includes('SECRET'))
  }
  fake("echo '[[{\"body\":\"][\",\"user\":{\"login\":\"b\"}}],[]]'")
  const full=await read()
  assert.equal(full.missing,undefined)
  assert.equal((full.comments as Data[])[0].body,'][')
  fake("echo '[]'",{...pr,headRefName:'outra'})
  await assert.rejects(read(),{issue:{code:'invalidResponse',args:[]}})
  fake("git remote set-url origin https://github.com/acme/other.git; echo '[]'")
  await assert.rejects(read(),{issue:{code:'treeItemChanged',args:[]}})
})
