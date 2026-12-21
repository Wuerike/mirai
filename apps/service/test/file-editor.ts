import './fixtures/portuguese'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import fs from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { ApplicationError, command, tabKey, untitledDraftPath, type UntitledTab, type TabStrip, type Command, type Data, type Target } from '@mirai/contracts'
import { languageOf } from '../../ui/src/files/languages'
import { FileDraftEditor } from '../../ui/src/files/editorDrafts'
import { parseGitPatch, projectPatch, toolDiff } from '../../ui/src/chat/diff'
import { relativePath } from '../../ui/src/files/ImageView'
import { formatSnippet, markdownSnippet, sourceSnippet } from '../../ui/src/files/snippets'
import { expand, mentionName, mentionParts, shorten, workspacePath } from '../../ui/src/chat/mentions'
import { imageType, viewsOf } from '../../ui/src/files/views'
import { keepLayout } from '../../ui/src/files/markdownSource'
import { splitFrontMatter } from '../../ui/src/files/MarkdownEditor'
import { chatsFor, dispatch } from '../src/commands'
import { Store } from '../src/storage/database'

const env = { environmentId: 'test' }

async function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'mirai-editor-'))
  const old = process.env.MIRAI_WORKSPACE_ROOT
  process.env.MIRAI_WORKSPACE_ROOT = join(dir, 'workspaces')
  const store = new Store(join(dir, 'mirai.sqlite'), env.environmentId), chats = chatsFor(store)
  t.after(() => {
    chats.close(); store.close()
    if (old === undefined) delete process.env.MIRAI_WORKSPACE_ROOT; else process.env.MIRAI_WORKSPACE_ROOT = old
    rmSync(dir, { recursive: true, force: true })
  })
  const call = (action: string, target: Target, payload: Data = {}) => dispatch(store, command(action, target, payload))
  const activity = await call('workspace.create', env, { title: 'Editor', selection: [], accessMode: 'full-access' })
  const session=store.events(0).find(event=>event.kind==='workspace.created')?.payload.initialSession as Target
  return { scope: activity.target as Target, root: String(activity.path), session, call }
}

test('draft.list lista só os arquivos com rascunho diferente do disco', async t => {
  const f = await fixture(t)
  writeFileSync(join(f.root, 'a.txt'), 'a')
  writeFileSync(join(f.root, 'b.txt'), 'b')
  const a = await f.call('draft.read', f.scope, { path: 'a.txt' })
  await f.call('draft.put', f.scope, { path: 'a.txt', content: 'a2', revision: a.revision, base: a.base })
  const b = await f.call('draft.read', f.scope, { path: 'b.txt' })
  const put = await f.call('draft.put', f.scope, { path: 'b.txt', content: 'b2', revision: b.revision, base: b.base })
  assert.deepEqual((await f.call('draft.list', f.scope)).drafts, [{ worktreeId: '', path: 'a.txt' }, { worktreeId: '', path: 'b.txt' }])
  // Writing the saved text back is how "Não salvar" drops a draft.
  await f.call('draft.put', f.scope, { path: 'b.txt', content: 'b', revision: put.revision, base: put.base })
  assert.deepEqual((await f.call('draft.list', f.scope)).drafts, [{ worktreeId: '', path: 'a.txt' }])
})

test('Untitled persiste separado do disco, salva no lugar da aba e descarta sem criar arquivo', async t=>{
  const f=await fixture(t), original=await f.call('tabs.read',f.scope) as TabStrip
  const file:UntitledTab={kind:'untitled',target:f.scope,id:crypto.randomUUID(),number:1}
  const key=tabKey(file), path=untitledDraftPath(file.id)
  const before=readdirSync(f.root)
  const opened=await f.call('tabs.save',f.scope,{revision:original.revision,tabs:[...original.tabs,file],selected:key}) as TabStrip
  const blank=await f.call('draft.read',f.scope,{path})
  assert.equal(blank.content,'');assert.equal(blank.dirty,false)
  assert.deepEqual(readdirSync(f.root),before)
  const created=await f.call('draft.put',f.scope,{path,revision:blank.revision,base:blank.base,content:'Minha nota\nMais texto'})
  assert.equal(created.dirty,true)
  assert.deepEqual(readdirSync(f.root),before)
  const list=await f.call('draft.list',f.scope)
  assert.deepEqual(list.drafts,[])
  assert.deepEqual(list.untitled,[{worktreeId:'',path,title:'Minha nota'}])
  const stored=await f.call('draft.read',f.scope,{path})
  assert.equal(stored.content,'Minha nota\nMais texto')
  writeFileSync(join(f.root,'existente.txt'),'original')
  const save={path,revision:created.revision,destination:f.scope,filePath:'existente.txt'}
  await assert.rejects(f.call('draft.saveUntitled',f.scope,save),/EEXIST/)
  assert.equal(readFileSync(join(f.root,'existente.txt'),'utf8'),'original')
  assert.equal((await f.call('draft.read',f.scope,{path})).content,stored.content)
  mkdirSync(join(f.root,'notas'))
  const {file:saved}=await f.call('draft.saveUntitled',f.scope,{...save,filePath:'notas/nota.txt'})
  assert.deepEqual(saved,{kind:'file',target:f.scope,path:'notas/nota.txt'})
  assert.equal(readFileSync(join(f.root,'notas','nota.txt'),'utf8'),stored.content)
  const state=await f.call('tabs.read',f.scope) as TabStrip
  assert.equal(state.revision,opened.revision+1)
  assert.deepEqual(state.tabs,[...original.tabs,saved])
  assert.equal(state.selected,tabKey(saved as TabStrip['tabs'][number]))
  assert.deepEqual((await f.call('draft.list',f.scope)).untitled,[])
  await assert.rejects(f.call('draft.read',f.scope,{path}))
  const temporary:UntitledTab={...file,id:crypto.randomUUID()}
  const next=await f.call('tabs.save',f.scope,{revision:state.revision,tabs:[...state.tabs,temporary],selected:tabKey(temporary)}) as TabStrip
  const tempPath=untitledDraftPath(temporary.id)
  const temp=await f.call('draft.read',f.scope,{path:tempPath})
  const edited=await f.call('draft.put',f.scope,{path:tempPath,revision:temp.revision,base:temp.base,content:'descartar'})
  const empty=await f.call('draft.put',f.scope,{path:tempPath,revision:edited.revision,base:edited.base,content:''})
  assert.equal(empty.dirty,false)
  await f.call('draft.put',f.scope,{path:tempPath,revision:empty.revision,base:empty.base,content:'descartar novamente'})
  await f.call('tabs.save',f.scope,{revision:next.revision,tabs:state.tabs,selected:state.selected})
  assert.deepEqual((await f.call('draft.list',f.scope)).untitled,[])
  await assert.rejects(f.call('draft.read',f.scope,{path:tempPath}))
  assert.deepEqual(readdirSync(f.root).sort(),[...before,'existente.txt','notas'].sort())
})

type EditorFixture = Awaited<ReturnType<typeof fixture>>
type EditorTransport = (request:Command,dispatch:()=>Promise<Data>)=>Promise<Data>

function barrier() {
  let resolve!:()=>void
  const promise=new Promise<void>(finish=>{resolve=finish})
  return {promise,resolve}
}

function editorFor(t:TestContext,f:EditorFixture,path:string,intercept:EditorTransport=(_request,dispatch)=>dispatch()) {
  const original = Object.getOwnPropertyDescriptor(globalThis,'window')
  Object.defineProperty(globalThis,'window',{configurable:true,value:{
    mirai:{command:(request:Command)=>intercept(request,()=>f.call(request.action,request.target,request.payload))},
  }})
  t.after(()=>{
    if (original) Object.defineProperty(globalThis,'window',original)
    else Reflect.deleteProperty(globalThis,'window')
  })
  return new FileDraftEditor({kind:'file',target:f.scope,path})
}

test('PACK-045 Conflito mantém texto local e versão do disco',async t=>{
  const f=await fixture(t), path='nota.txt', disk=join(f.root,path)
  writeFileSync(disk,'versão original')
  const editor=editorFor(t,f,path)
  await editor.refresh()
  const base=editor.snapshot().draft?.base
  await editor.edit('edição local')
  writeFileSync(disk,'gravação externa')
  await editor.refresh()
  const inspected=editor.snapshot().draft
  assert.deepEqual([inspected?.content,inspected?.saved,inspected?.base,inspected?.dirty,inspected?.conflict],
    ['edição local','gravação externa',base,true,true])
  await editor.save()
  assert.equal(readFileSync(disk,'utf8'),'gravação externa')
  const persisted=await f.call('draft.read',f.scope,{path})
  assert.deepEqual([persisted.content,persisted.saved,persisted.base,persisted.dirty,persisted.conflict],
    ['edição local','gravação externa',base,true,true])
  assert.equal(editor.snapshot().draft?.content,'edição local')
  assert.equal(editor.snapshot().draft?.conflict,true)
})

test('PACK-046 Resposta antiga não reverte versão atual',async t=>{
  const f=await fixture(t), path='nota.txt', disk=join(f.root,path)
  writeFileSync(disk,'antiga')
  const captured=barrier(), release=barrier()
  let first=true
  const editor=editorFor(t,f,path,async(request,send)=>{
    const result=await send()
    if(request.action==='draft.read' && first) {
      first=false
      assert.equal(result.saved,'antiga')
      captured.resolve()
      await release.promise
    }
    return result
  })
  const outdated=editor.refresh()
  await captured.promise
  writeFileSync(disk,'atual')
  await editor.refresh()
  assert.deepEqual([editor.snapshot().draft?.content,editor.snapshot().draft?.saved],['atual','atual'])
  await editor.edit('edição após a leitura atual')
  release.resolve()
  await outdated
  const inspected=editor.snapshot().draft
  assert.deepEqual([inspected?.content,inspected?.saved,inspected?.dirty,inspected?.conflict],
    ['edição após a leitura atual','atual',true,false])
})

test('PACK edição durante salvamento fica no rascunho seguinte',async t=>{
  const f=await fixture(t), path='nota.txt', disk=join(f.root,path)
  writeFileSync(disk,'original')
  const started=barrier(),release=barrier()
  const editor=editorFor(t,f,path,async(request,send)=>{
    if(request.action==='draft.save') { started.resolve(); await release.promise }
    return send()
  })
  await editor.refresh()
  await editor.edit('primeira revisão')
  const saving=editor.save()
  await started.promise
  const editing=editor.edit('segunda revisão durante o salvamento')
  release.resolve()
  await Promise.all([saving,editing])
  assert.equal(readFileSync(disk,'utf8'),'primeira revisão')
  const next=editor.snapshot().draft
  assert.deepEqual([next?.content,next?.saved,next?.dirty,next?.conflict],
    ['segunda revisão durante o salvamento','primeira revisão',true,false])
  assert.equal((await f.call('draft.read',f.scope,{path})).content,next?.content)
  await editor.save()
  assert.equal(readFileSync(disk,'utf8'),'segunda revisão durante o salvamento')
  assert.equal((await f.call('draft.read',f.scope,{path})).dirty,false)
})

test('PACK salvamento revalida o disco após preparar a gravação atômica',async t=>{
  const f=await fixture(t),path='nota.txt',disk=join(f.root,path)
  writeFileSync(disk,'original')
  const editor=editorFor(t,f,path)
  await editor.refresh()
  await editor.edit('edição local')
  const open=fs.open
  const intercepted=t.mock.method(fs,'open',async (...args:Parameters<typeof open>)=>{
    const handle=await open(...args)
    if(typeof args[0]==='string' && basename(args[0]).startsWith('.mirai-write-')) {
      const replacement=join(f.root,'externa.tmp')
      writeFileSync(replacement,'gravação concorrente')
      renameSync(replacement,disk)
    }
    return handle
  })
  syncBuiltinESMExports()
  t.after(()=>{intercepted.mock.restore();syncBuiltinESMExports()})
  await editor.save()
  assert.equal(readFileSync(disk,'utf8'),'gravação concorrente')
  assert.equal(editor.snapshot().draft?.conflict,true)
  assert.equal((await f.call('draft.read',f.scope,{path})).content,'edição local')
})

test('files.read recusa arquivo grande demais para o editor', async t => {
  const f = await fixture(t)
  writeFileSync(join(f.root, 'grande.csv'), Buffer.alloc(51 * 2 ** 20, 'a'))
  await assert.rejects(f.call('files.read', f.scope, { path: 'grande.csv' }), /grande demais/)
})

test('PACK-048 Texto UTF-8 desconhecido continua editável',async t=>{
  const f=await fixture(t),path='notas.formato-local',disk=join(f.root,path)
  writeFileSync(disk,'anotações em UTF-8 — ação')
  assert.deepEqual(viewsOf(path),['code'])
  const editor=editorFor(t,f,path)
  await editor.refresh()
  assert.equal(editor.snapshot().draft?.content,'anotações em UTF-8 — ação')
  assert.equal(editor.snapshot().error,undefined)
  await editor.edit('versão editada ✓')
  await editor.save()
  assert.equal(readFileSync(disk,'utf8'),'versão editada ✓')
})

test('PACK-049 Falta de acesso não é formato incompatível',async t=>{
  const f=await fixture(t),path='privado.zip'
  const {path:canonical}=await f.call('files.list',f.scope)
  const disk=join(String(canonical),path)
  writeFileSync(disk,Buffer.from([0xff,0x00]))
  const open=fs.open
  const intercepted=t.mock.method(fs,'open',async (...args:Parameters<typeof open>)=>{
    if(args[0]===disk)throw Object.assign(Error('EACCES: permission denied'),{code:'EACCES'})
    return open(...args)
  })
  syncBuiltinESMExports()
  t.after(()=>{intercepted.mock.restore();syncBuiltinESMExports()})
  const editor=editorFor(t,f,path)
  await editor.refresh()
  assert.equal(editor.snapshot().draft,undefined)
  const error=editor.snapshot().error as NodeJS.ErrnoException
  assert.equal(error.code,'EACCES')
  assert.match(error.message,/permission denied/i)
  assert.equal(error instanceof ApplicationError,false)
  await assert.rejects(f.call('files.read',f.scope,{path:'ausente.zip'}),{code:'ENOENT'})
})

test('link absoluto do chat abre um arquivo de Rascunhos apenas dentro da atividade',async t=>{
  const f=await fixture(t)
  const path='diagramas mermaid.md'
  const absolute=join(f.root,path)
  writeFileSync(absolute,'# Diagramas')
  const link=(href:string)=>f.call('files.resolveLink',f.session,{href})
  for(const href of [absolute,encodeURI(absolute.replaceAll('\\','/'))+'#L1',encodeURIComponent(absolute)]) {
    assert.deepEqual(await link(href),{kind:'file',path,target:f.scope})
  }
  await assert.rejects(link(join(f.root,'..',path)),error=>
    error instanceof ApplicationError && error.issue.code==='fileOutsideTheActivity')
})

test('PACK binário sem leitor tem classificação própria e pode abrir por link',async t=>{
  const f=await fixture(t)
  const examples=[['invalido.zip',Buffer.from([0x50,0x4b,0xff])],['nulo.formato-local',Buffer.from([0x41,0x00])]] as const
  for(const [path,bytes] of examples) {
    writeFileSync(join(f.root,path),bytes)
    await assert.rejects(f.call('draft.read',f.scope,{path}),error=>
      error instanceof ApplicationError && error.issue.code==='binaryFile')
    assert.deepEqual(await f.call('files.resolveLink',f.session,{href:path}),{kind:'file',path,target:f.scope})
  }
})

test('linguagem do editor pelo nome, extensão ou #!', () => {
  assert.equal(languageOf('src/App.tsx'), 'tsx')
  assert.equal(languageOf('a/b/script.py'), 'python')
  assert.equal(languageOf('config.yml'), 'yaml')
  assert.equal(languageOf('Dockerfile'), 'docker')
  assert.equal(languageOf('.env.local'), 'dotenv')
  assert.equal(languageOf('include/x.hpp'), 'cpp')
  assert.equal(languageOf('tsconfig.json'), 'jsonc')
  assert.equal(languageOf('bin/run', '#!/usr/bin/env python3'), 'python')
  assert.equal(languageOf('bin/run', '#!/bin/bash'), 'shellscript')
  assert.equal(languageOf('LICENSE'), 'plaintext')
})

test('Markdown editado mantém as quebras e a indentação de fora do trecho alterado', () => {
  assert.equal(keepLayout('Um texto\nque quebra\nem linhas.', 'Um texto que quebra em várias linhas.'), 'Um texto\nque quebra\nem várias linhas.')
  assert.equal(keepLayout('1. Instale o Git\n   e autentique.', '1. Instale o Git\n e autentique já.'), '1. Instale o Git\n   e autentique já.')
  // A hard break the person typed is kept.
  assert.equal(keepLayout('linha um linha dois', 'linha um  \nlinha dois'), 'linha um  \nlinha dois')
  // A merge that would start a line with block syntax gives the serialized text instead.
  assert.equal(keepLayout('a\nb', 'a - b'), 'a - b')
})

test('front matter fica de fora do documento renderizado', () => {
  assert.deepEqual(splitFrontMatter('---\ntitle: x\n---\n# Oi\n'), { front: '---\ntitle: x\n---\n', body: '# Oi\n' })
  assert.deepEqual(splitFrontMatter('# Sem\n---\n'), { front: '', body: '# Sem\n---\n' })
})

test('data.query consulta CSV, JSON e Parquet como a tabela data', async t => {
  const f = await fixture(t)
  writeFileSync(join(f.root, 'vendas.csv'), 'id,nome,valor\n1,Ana,10.5\n2,Bruno,20\n3,Carla,7\n')
  const csv = await f.call('data.query', f.scope, { path: 'vendas.csv', sql: 'SELECT nome, valor FROM data WHERE valor > 8 ORDER BY valor DESC', schema: true })
  assert.deepEqual(csv.columns, [{ name: 'nome', type: 'VARCHAR' }, { name: 'valor', type: 'DOUBLE' }])
  assert.deepEqual(csv.rows, [['Bruno', 20], ['Ana', 10.5]])
  assert.equal(csv.more, false)
  assert.deepEqual((csv.schema as { name: string }[]).map(c => c.name), ['id', 'nome', 'valor'])
  writeFileSync(join(f.root, 'itens.json'), '[{"a":1,"b":{"c":"x"}},{"a":2,"b":{"c":"y"}}]')
  assert.deepEqual((await f.call('data.query', f.scope, { path: 'itens.json', sql: 'SELECT a, b.c FROM data' })).rows, [['1', 'x'], ['2', 'y']])
  // A Parquet file written by DuckDB itself, read back through the view.
  const { DuckDBInstance } = await import('@duckdb/node-api')
  const connection = await (await DuckDBInstance.create(':memory:')).connect()
  await connection.run(`COPY (SELECT range AS n FROM range(5000)) TO '${join(f.root, 'n.parquet')}'`)
  const parquet = await f.call('data.query', f.scope, { path: 'n.parquet', sql: 'SELECT * FROM data', limit: 100 })
  assert.equal((parquet.rows as unknown[]).length, 100)
  assert.equal(parquet.more, true)
})

test('data.query não lê outros arquivos do disco nem aceita formato sem leitor', async t => {
  const f = await fixture(t)
  writeFileSync(join(f.root, 'a.csv'), 'x\n1\n')
  writeFileSync(join(f.root, 'segredo.csv'), 'senha\n123\n')
  await assert.rejects(f.call('data.query', f.scope, { path: 'a.csv', sql: `SELECT * FROM read_csv_auto('${join(f.root, 'segredo.csv')}')` }), /Permission|access/i)
  await assert.rejects(f.call('data.query', f.scope, { path: 'a.csv', sql: 'SET enable_external_access=true' }))
  await assert.rejects(f.call('data.query', f.scope, { path: 'notas.txt', sql: 'SELECT 1' }), /Formato sem consulta/)
  await assert.rejects(f.call('data.query', f.scope, { path: '../fora.csv', sql: 'SELECT 1' }), /fora da área/)
})

test('imagens abrem pelo files.readBinary e HTML tem visualização opcional', async t => {
  const f = await fixture(t)
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
  writeFileSync(join(f.root, 'foto.png'), png)
  const read = await f.call('files.readBinary', f.scope, { path: 'foto.png' })
  assert.equal(Buffer.from(String(read.base64), 'base64').toString('hex'), png.toString('hex'))
  assert.equal(read.size, png.length)
  await assert.rejects(f.call('files.read', f.scope, { path: 'foto.png' }))
  assert.deepEqual(viewsOf('a/foto.JPG'), ['image'])
  assert.deepEqual(viewsOf('icone.svg'), ['image', 'code'])
  assert.deepEqual(viewsOf('pagina.html'), ['code', 'preview'])
  assert.equal(imageType('x.jpeg'), 'image/jpeg')
  assert.equal(relativePath('docs/guia/README.md', '../img/a b.png'), 'docs/img/a b.png')
  assert.equal(relativePath('README.md', './docs/a.png?raw=1'), 'docs/a.png')
  assert.equal(relativePath('README.md', '../fora.png'), undefined)
  assert.equal(relativePath('README.md', 'https://x/a.png'), undefined)
})

test('menções aparecem curtas no campo e voltam completas ao enviar', () => {
  const mentions = new Map<string, string>()
  const full = 'veja @worktrees/api-1/src/Probe.cs e @notas.md, @"docs/meu guia.md" e @worktrees/web-2/src/Probe.cs'
  const short = shorten(full, mentions)
  assert.equal(short, 'veja @Probe.cs e @notas.md, @"meu guia.md" e @src/Probe.cs')
  assert.equal(expand(short, mentions), full)
  // A mention edited by hand is no longer one and goes as typed.
  assert.equal(expand('@Probe.c', mentions), '@Probe.c')
  assert.deepEqual(mentionParts(short, m => mentions.has(m)).filter(p => p.mention).map(p => p.text), ['@Probe.cs', '@"meu guia.md"', '@src/Probe.cs'])
  assert.equal(mentionName('@"docs/meu guia.md"'), '@meu guia.md')
  assert.equal(mentionName('@worktrees/x/src/'), '@src')
})

test('DIFF-04 patch parcial preserva os intervalos omitidos nos dois modos', () => {
  const patch = [
    { oldStart: 4, newStart: 4, lines: [' igual', '-antiga', '+nova', '+extra'] },
    { oldStart: 12, newStart: 13, lines: [' ⋯', '--- conteúdo', '+++ conteúdo'] },
  ]
  const git = parseGitPatch(['diff --git a/a b/a', '--- a/a', '+++ b/a', '@@ -4,2 +4,3 @@', ...patch[0].lines,
    '@@ -12,2 +13,2 @@', ...patch[1].lines, 'diff --git a/b b/b', '@@ -1 +1 @@', '-A', '+B', ''].join('\n'))
  const chat = toolDiff({ name: 'Edit', input: {file_path:'a'}, patch })!
  const unknown=toolDiff({name:'MultiEdit',input:{edits:[{old_string:'a',new_string:'b'},{old_string:'c',new_string:'d'}]}})!
  function sequence(blocks:typeof chat.blocks,mode:'unified'|'split'){
    return projectPatch(blocks,mode).map(row=>row.kind==='line'
      ? row.cells.map(cell=>cell && [cell.kind,cell.oldNumber??null,cell.newNumber??null,cell.text])
      : [row.kind,row.text])
  }
  const gap=(text:string)=>['gap',text]
  const meta=(text:string)=>['meta',text]
  const old=(n:number|null,text:string)=>['-',n,null,text]
  const added=(n:number|null,text:string)=>['+',null,n,text]
  const context=(old:number|null,now:number|null,text:string)=>[' ',old,now,text]
  for(const mode of ['unified','split'] as const){
    const split=mode==='split'
    const unchanged=(a:number,b:number,text:string)=>split
      ? [context(a,null,text),context(null,b,text)] : [context(a,b,text)]
    const changed=(a:number|null,b:number|null,before:string,after:string)=>split
      ? [[old(a,before),added(b,after)]] : [[old(a,before)],[added(b,after)]]
    const firstFile=[
      gap('3 linhas omitidas'),unchanged(4,4,'igual'),...changed(5,5,'antiga','nova'),
      split ? [null,added(6,'extra')] : [added(6,'extra')],
      gap('6 linhas omitidas'),unchanged(12,13,'⋯'),...changed(13,14,'-- conteúdo','++ conteúdo'),
    ]
    assert.deepEqual(sequence(chat.blocks,mode),firstFile)
    assert.deepEqual(sequence(git,mode),[
      meta('diff --git a/a b/a'),meta('--- a/a'),meta('+++ b/a'),...firstFile,
      meta('diff --git a/b b/b'),...changed(1,1,'A','B'),
    ])
    assert.deepEqual(sequence(unknown.blocks,mode),[
      meta('Trecho sem posição informada'),...changed(null,null,'a','b'),
      gap('Intervalo omitido'),...changed(null,null,'c','d'),
    ])
  }
})

test('DIFF-01 escrita completa no cartão preserva edição esparsa e mudança só na quebra final',()=>{
  const original=Array.from({length:4000},(_,n)=>'linha '+n).join('\n')+'\n'
  const modified=original.replace('linha 20\n','mudança 20\n').replace('linha 3900\n','mudança 3900\n')
  const card=toolDiff({name:'mirai_file',before:original,input:{operation:'write',path:'notas',content:modified}})!
  assert.deepEqual([card.added,card.removed],[2,2])
  for(const mode of ['unified','split'] as const){
    const rows=projectPatch(card.blocks,mode)
    assert.deepEqual(rows.flatMap(r=>r.kind==='gap'?[r.text]:[]),['17 linhas omitidas','3873 linhas omitidas','96 linhas omitidas'])
    const cells=rows.flatMap(r=>r.kind==='line'?r.cells:[]).filter(c=>c?.kind==='+')
    assert.deepEqual(cells.map(c=>[c?.newNumber,c?.text]),[[21,'mudança 20'],[3901,'mudança 3900']])
  }
  const eol=toolDiff({name:'Write',before:'nota',input:{content:'nota\n'}})!
  const lines=projectPatch(eol.blocks,'unified').flatMap(r=>r.kind==='line'?r.cells:[])
  assert.deepEqual(lines.map(c=>[c?.kind,c?.text,!!c?.noNewline]),[['-','nota',true],['+','nota',false]])
})

test('O resolvedor distingue editor, árvore, terminal e condições opostas',async()=>{
  const {overlaps,platformKey}=await import('../../ui/src/settings/keymap')
  const base={id:'x',scope:'file' as const,label:'',defaultKey:'Ctrl+S'}
  assert.equal(overlaps(base,{...base,scope:'monaco'}),true)
  assert.equal(overlaps(base,{...base,scope:'tree'}),false)
  assert.equal(overlaps({...base,scope:'native'},{...base,scope:'terminal'}),false)
  assert.equal(overlaps({...base,scope:'monaco',when:'editorFocus && readOnly'},{...base,scope:'monaco',when:'!readOnly && editorFocus'}),false)
  assert.equal(platformKey('shift+ctrl+k ctrl+left'),'Ctrl+Shift+K Ctrl+Left')
  assert.equal(platformKey(''),'')
})

import {readConfig,editConfig} from '../../../packages/contracts/src/jsonc'
import {mergeSettings,mergeRules} from '../../../packages/contracts/src/merge'
import {invalidSetting,preferenceCatalog,defaults} from '../../../packages/contracts/src/catalog'
import {replaceProfileFile} from '../../desktop/src/profileFiles'
test('VSC-03 AC-05 Concurrent edits',()=>{
 const src='{\r\n  // manual\r\n  "x": [ 1, 2 ],\r\n  "editor.fontSize": 13,\r\n}'
 assert.equal(editConfig(src,['editor.fontSize'],18),src.replace('13','18'))
 assert.throws(()=>readConfig('{\n "foo": }'),/2:/)
})
test('VSC-03 AC-02 Concurrent edits',()=>{
 const merged=mergeSettings({a:1,b:1},{a:2,b:1},{a:1,b:3})
 assert.deepEqual(merged.value,{a:2,b:3})
 assert.deepEqual(merged.conflicts,[])
 assert.deepEqual(mergeSettings({a:1},{a:2},{a:3}).conflicts,['a'])
 const a={command:'a',key:'f7'},b={command:'b',key:'f8'}
 assert.deepEqual(mergeRules([], [a], [b]),{value:[b,a],conflicts:[]})
 assert.deepEqual(mergeRules([a,b],[{...a,key:'f9'},b],[a,{...b,key:'f10'}]),{value:[{...a,key:'f9'},{...b,key:'f10'}],conflicts:[]})
 assert.deepEqual(mergeRules([a,b],[b],[a,{...b,key:'f10'}]),{value:[{...b,key:'f10'}],conflicts:[]})
 const deleted=mergeRules([a,b],[],[a,{...b,key:'f10'}])
 assert.deepEqual(deleted.conflicts,[{id:'rules:1:2',before:[b],local:[],disk:[{...b,key:'f10'}]}])
 assert.deepEqual(mergeRules([a,b],[],[a,{...b,key:'f10'}],{'rules:1:2':false}),{value:[{...b,key:'f10'}],conflicts:[]})
 const document='[\n '+JSON.stringify(a)+',\n // retained\n '+JSON.stringify(b)+'\n]'
 const deletion=editConfig(document,[0],undefined)
 assert.match(deletion,/retained/)
 assert.deepEqual(readConfig(deletion,true),[b])
 const c={command:'c',key:'f6'}
 assert.deepEqual(mergeRules([a,b,c],[b,a,c],[a,c,b]).conflicts.map(item=>item.id),['rules:order'])
 const divergent=mergeRules([a,b],[{...a,key:'f9'},{...b,key:'f10'}],[{...a,key:'f11'},{...b,key:'f12'}])
 assert.deepEqual(divergent.conflicts.map(item=>item.id),['rules:0:1','rules:1:2'])
 assert.deepEqual(mergeRules([a,b],[{...a,key:'f9'},{...b,key:'f10'}],[{...a,key:'f11'},{...b,key:'f12'}],{'rules:0:1':true,'rules:1:2':false}).value,[{...a,key:'f9'},{...b,key:'f12'}])

})
test('CATALOG-PREF recognizes defaults and validates supported values',()=>{
 for(const [key,definition] of Object.entries(preferenceCatalog)){
  assert.deepEqual(defaults[key as keyof typeof defaults],definition.defaultValue)
  assert.equal(invalidSetting({[key]:definition.defaultValue}),undefined)
  assert.ok(definition.title.en&&definition.title['pt-BR']&&definition.description.en&&definition.description['pt-BR'])
 }
 assert.equal(invalidSetting({'mirai.locale':'invalid'}),'mirai.locale')
 assert.equal(invalidSetting({'mirai.colors':{accent:'invalid'}}),'mirai.colors')
 assert.equal(invalidSetting({'mirai.colors':{accent:'#AABBCC'},'[markdown]':{'custom.extension':true}}),undefined)
 assert.equal(invalidSetting({'editor.fontSize':65}),'editor.fontSize')
 assert.equal(invalidSetting({'terminal.integrated.fontSize':8}),undefined)
})
test('settings validate known properties and preserve extensions',()=>{
 assert.equal(invalidSetting({'editor.fontSize':'13'}),'editor.fontSize')
 assert.equal(invalidSetting({'editor.fontSize':13,'[markdown]':{}}),undefined)
})
test('profile write rejects stale revision without replacing user text',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'mirai-settings-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const file=join(dir,'settings.json')
 await replaceProfileFile(file,null,'{}')
 await assert.rejects(replaceProfileFile(file,'old','new'),/revision/)
 assert.equal(readFileSync(file,'utf8'),'{}')
})

import {Preferences} from '../../desktop/src/preferences'
function profileFixture(t:TestContext){
 const dir=mkdtempSync(join(tmpdir(),'mirai-profile-'))
 const p=new Preferences(dir,()=>{})
 t.after(()=>{p.close();rmSync(dir,{recursive:true,force:true})})
 return {dir,p}
}
test('profile pair rolls back a settings write when keybinding write fails',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'mirai-pair-'))
 const p=new Preferences(dir,()=>{},async(path,base,next)=>{
  if(path.endsWith('keybindings.json')&&next.includes('fail'))throw Error('write failed')
  return replaceProfileFile(path,base,next)
 })
 t.after(()=>{p.close();rmSync(dir,{recursive:true,force:true})})
 const original={settings:'{"editor.fontSize":18}',keys:'[]'}
 await p.open(original.settings,original.keys)
 await assert.rejects(p.savePair(original,{settings:'{"editor.fontSize":20}',keys:'[{"key":"f7","command":"fail"}]'}),/write failed/)
 assert.deepEqual(await p.open('{}','[]'),original)
})
test('profile migration preserves both initial files on retry',async t=>{
 const {p}=profileFixture(t)
 await p.open('{"editor.fontSize":16}','[{"key":"ctrl+b","command":"x"}]')
 assert.deepEqual(await p.open('{}','[]'),{settings:'{"editor.fontSize":16}',keys:'[{"key":"ctrl+b","command":"x"}]'})
})
test('profile merges unrelated disk changes',async t=>{
 const {p,dir}=profileFixture(t)
 await p.open('{}','[]')
 writeFileSync(join(dir,'settings.json'),'{"editor.fontSize":18}')
 const result=await p.save('settings','{}','{"editor.wordWrap":"on"}')
 assert.deepEqual(JSON.parse(result.text),{'editor.fontSize':18,'editor.wordWrap':'on'})
})
test('profile conflicting edits keep disk untouched',async t=>{
 const {p,dir}=profileFixture(t)
 await p.open('{}','[]')
 writeFileSync(join(dir,'settings.json'),'{"editor.fontSize":18}')
 const r=await p.save('settings','{}','{"editor.fontSize":14}')
 assert.deepEqual(r.conflicts,['editor.fontSize'])
 assert.equal(readFileSync(join(dir,'settings.json'),'utf8'),r.text)
})
test('profile merges independent keybinding changes in file order',async t=>{
 const {p,dir}=profileFixture(t)
 const base='[{"command":"a","key":"x"},{"command":"b","key":"y"}]'
 await p.open('{}',base)
 writeFileSync(join(dir,'keybindings.json'),base.replace('"x"','"w"'))
 const r=await p.save('keys',base,base.replace('"y"','"z"'))
 assert.deepEqual(JSON.parse(r.text),[{command:'a',key:'w'},{command:'b',key:'z'}])
})
test('profile merges independent inserted rules and preserves comments',async t=>{
 const {p,dir}=profileFixture(t)
 const base='[\n  // keep this rule\n  {"command":"a","key":"x","extension":true}\n]'
 await p.open('{}',base)
 const path=join(dir,'keybindings.json')
 const disk=editConfig(base,[-1],{command:'b',key:'z'})
 writeFileSync(path,disk)
 const next=editConfig(base,[-1],{command:'c',key:'w'})
 const result=await p.save('keys',base,next)
 assert.deepEqual(result.conflicts,[])
 assert.deepEqual(readConfig(result.text,true),[{command:'a',key:'x',extension:true},{command:'b',key:'z'},{command:'c',key:'w'}])
 assert.match(result.text,/keep this rule/)
 assert.equal(readFileSync(path,'utf8'),result.text)
})
import {findPreferences} from '../../../packages/contracts/src/catalog'
test('preference search by key and localized title',()=>{
 assert.deepEqual(findPreferences('EDITOR.FONTSIZE'),['editor.fontSize'])
 assert.ok(findPreferences('tamanho da fonte').includes('terminal.integrated.fontSize'))
})
test('restore removes only selected override',()=>{
 assert.deepEqual(readConfig(editConfig('{"editor.fontSize":14,"other":5}',["editor.fontSize"],undefined)),{other:5})
})
import {assignmentId,normalizeKey,presentAssignments,primaryAssignment,resolveKeys} from '../../../packages/contracts/src/bindings'
import {conditionKeys,conditionsOverlap,matchesWhen} from '../../../packages/contracts/src/when'
const shared=[{key:'ctrl+b',command:'global'},{key:'ctrl+b',command:'bold',when:'markdownFocus'}]
function resolve(rules:typeof shared,keys='ctrl+b',base:typeof shared=[]){
 return resolveKeys(base,rules,keys,{markdownFocus:true},new Set(['global','bold']))
}
test('VSC-06 AC-01 Keyboard rules',()=>{
 assert.equal(resolve(shared).rule?.command,'bold')
 assert.equal(resolve(shared.toReversed()).rule?.command,'global')
})
test('VSC-06 AC-03 Keyboard rules',()=>{
 assert.equal(resolve([{key:'ctrl+b',command:'-bold'}],'ctrl+b',shared).rule?.command,'global')
 const updated=[...shared,{key:'f7',command:'bold'}]
 assert.equal(resolveKeys(updated,[{key:'',command:'-bold'}],'f7',{markdownFocus:true},new Set(['bold','global'])).rule,undefined)
})
test('VSC-06 AC-04 Keyboard rules',()=>{
 assert.equal(resolve([...shared,{command:'unknown',key:'ctrl+b'},{command:'global',key:'ctrl+b',when:'!unknown'}]).rule?.command,'bold')
})
test('VSC-06 AC-05 Keyboard rules',()=>{
 assert.ok(resolve([...shared,{key:'ctrl+b x',command:'global'}]).pending)
})
test('VSC-06 AC-06 Keyboard rules',()=>{
 const rule={command:'global',key:'ctrl+b x',args:{n:42}}
 assert.deepEqual(resolve([rule],'ctrl+b x').rule,rule)
})
test('VSC-06 AC-07 Keyboard rules',async()=>{
 const {possibleShortcutFocus}=await import('../../ui/src/settings/keymap')
 const ctx={editorTextFocus:true,editorReadonly:false,editorLangId:'sql'}
 assert.ok(matchesWhen('editorTextFocus && (!editorReadonly || editorLangId == markdown) && editorLangId != javascript',ctx))
 assert.ok(!matchesWhen('!editorTextFocus || editorLangId == markdown',ctx))
 assert.ok(!matchesWhen('!extensionMissing || editorTextFocus',ctx))
 assert.equal(conditionsOverlap('editorTextFocus && !editorReadonly','editorReadonly'),false)
 assert.equal(conditionsOverlap('mirai.scope.app','terminalFocus',possibleShortcutFocus),false)
 assert.equal(conditionsOverlap('editorTextFocus','editorTextFocus && editorLangId == sql'),true)
})
import {ChordState} from '../../../packages/contracts/src/chords'
test('COMMAND-CATALOG groups alternative technical IDs and contextual defaults',async ()=>{
 const {appBindings,baseRules,commandId,describeBinding}=await import('../../ui/src/settings/keymap')
 const previous=Object.getOwnPropertyDescriptor(globalThis,'navigator')
 try{
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{platform:'Linux'}})
  const rows=appBindings()
  assert.equal(commandId('app.tabNextNeighbor'),commandId('app.tabNext'))
  assert.equal(commandId('tree.menu.2'),commandId('tree.menu'))
  assert.equal(commandId('monaco:editor.action.formatDocument:Ctrl+K:'),'editor.action.formatDocument')
  assert.equal(commandId('markdown:bold.Ctrl+B'),'mirai.markdown.bold')
  assert.equal(describeBinding(rows.find(row=>row.id==='tree.copy')!).category,'files')
  const defaults=baseRules(rows)
  assert.equal(defaults.filter(rule=>rule.command==='workbench.action.nextEditor').length,2)
  assert.equal(normalizeKey('shift+ctrl+k CTRL+ArrowLeft'),'ctrl+shift+k ctrl+left')
  assert.deepEqual(conditionKeys('editorTextFocus && (!editorReadonly || editorLangId == markdown)'),['editorTextFocus','editorReadonly','editorLangId'])
  assert.equal(conditionKeys('editorTextFocus && ('),undefined)
 }finally{if(previous)Object.defineProperty(globalThis,'navigator',previous)}
})
test('RULE-PRESENTATION separates main selection and visual order from execution',async t=>{
 const {p}=profileFixture(t)
 const a={command:'a',key:'f7'},b={command:'a',key:'f8'}
 const meta={order:[assignmentId(b),assignmentId(a)],primary:assignmentId(a),disabled:[{command:'a',key:'f9'}]}
 const items=presentAssignments([a,b],meta)
 assert.deepEqual(items.map(item=>[item.rule.key,item.disabled]),[['f8',false],['f7',false],['f9',true]])
 assert.equal(primaryAssignment(items,meta)?.rule.key,'f7')
 const contextual=[{...a,when:'editorTextFocus'},{...b,when:'terminalFocus'}],selected={primary:assignmentId(contextual[0])}
 assert.equal(primaryAssignment(presentAssignments(contextual,selected),selected,{editorTextFocus:false,terminalFocus:true})?.rule.key,'f8')
 assert.equal(primaryAssignment(presentAssignments(contextual,selected),selected,{editorTextFocus:true,terminalFocus:false})?.rule.key,'f7')
 assert.equal(resolveKeys([], [a,b], 'f8', {}, new Set(['a'])).rule?.key,'f8')
 const rival={command:'b',key:'f7'}
 const ordered=[a,b,rival],known=new Set(['a','b'])
 assert.equal(resolveKeys([],ordered,'f7',{},known).rule?.command,'b')
 assert.equal(primaryAssignment(presentAssignments([a,b],{...meta,primary:assignmentId(b)}),{...meta,primary:assignmentId(b)})?.rule.key,'f8')
 assert.equal(resolveKeys([],ordered,'f7',{},known).rule?.command,'b')
 await p.open('{}','[]')
 const next={settings:JSON.stringify({'mirai.keybindingsPresentation':{a:meta}}),keys:JSON.stringify([a,b])}
 const result=await p.savePair({settings:'{}',keys:'[]'},next)
 assert.deepEqual(result.settings.conflicts,[])
 assert.deepEqual(await p.open('{}','[]'),next)
})
test('shortcut filters combine categories context state and key',async ()=>{
 const {shortcutActions,matchesShortcut,groupShortcuts,duplicateAssignment}=await import('../../ui/src/settings/shortcutView')
 const {appBindings,baseRules}=await import('../../ui/src/settings/keymap')
 const rows=appBindings(),actions=shortcutActions(rows,baseRules(rows),[],{})
 const action=actions.find(action=>action.id==='workbench.action.nextEditor')
 assert.equal(action?.items.length,2)
 assert.equal(groupShortcuts(actions).get('navigation')?.some(item=>item.id===action?.id),true)
 assert.ok(action&&matchesShortcut(action,{query:'Ctrl+Tab',categories:['navigation','files'],origin:'mirai',state:'default',editable:'editable'}))
 assert.ok(action&&!matchesShortcut(action,{query:'Ctrl+Tab',categories:['files'],origin:'mirai'}))
 assert.ok(action&&matchesShortcut(action,{query:'workbench.action.nextEditor',categories:['navigation'],scope:'app'}))
 assert.ok(action&&matchesShortcut(action,{query:'Ctrl+Tab',categories:['navigation'],scope:'terminal'}))
 const typed={command:'cursorMove',key:'F9',when:'editorTextFocus',args:{to:'left'}}
 const cursor=shortcutActions([{id:'monaco:cursorMove:F9:editorTextFocus',scope:'monaco',label:'Move',defaultKey:'F9'}],[typed],[typed],{})[0]
 assert.equal(duplicateAssignment(cursor,{...typed,key:'f9',args:{to:'right'}}),true)
 assert.equal(duplicateAssignment(cursor,{...typed,when:'terminalFocus'}),false)
 assert.ok(action&&matchesShortcut(action,{query:action.row.label.toUpperCase(),categories:[]}))
 assert.ok(action&&matchesShortcut(action,{query:action.description,categories:[]}))
 const sequenced=shortcutActions(cursor.rows,[{...typed,key:'F7 F8'}],[],{})[0]
 assert.equal(matchesShortcut(sequenced,{query:'f7 f8',categories:[],origin:'monaco'}),true)
})
test('prefix expires or resets when focus moves',()=>{
 const state=new ChordState()
 state.begin('ctrl+k',1,0)
 assert.equal(state.next('x',1,100),'ctrl+k x')
 state.begin('ctrl+k',1,0)
 assert.equal(state.next('x',2,110),'x')
 state.begin('ctrl+k',1,0)
 assert.equal(state.next('x',1,6000),'x')
})
import {planImport} from '../../../packages/contracts/src/importPlan'
import {exportSettings} from '../../../packages/contracts/src/exportSettings'
test('VSC-01 AC-01 Import preview',()=>{
 const items=planImport('settings','{"editor.fontSize":15}','{"editor.fontSize":18,"unknown":true,"editor.wordWrap":"on"}',[])
 assert.deepEqual(items.map(i=>i.status),['conflict','unsupported','ready'])
 const unknown=planImport('keys','[{"key":"f7","command":"a"}]','[{"key":"f7","command":"b","when":"extensionMissing"}]',['a','b'])
 assert.equal(unknown[0].status,'unsupported')
 assert.equal(unknown[0].selected,false)
})
test('VSC-01 AC-02 Import preview',()=>{
 const rows=planImport('keys','[{"key":"ctrl+w","command":"a"}]','[{"key":"ctrl+w","command":"b"}]',['a','b'])
 assert.equal(rows[0].status,'conflict')
 assert.equal(rows[0].selected,false)
 const standard=[{key:'f7',command:'a',when:'editorTextFocus'}]
 const conflict=planImport('keys','[]','[{"key":"f7","command":"b","when":"editorTextFocus"}]',['a','b'],standard)
 assert.equal(conflict[0].status,'conflict')
 assert.equal(conflict[0].selected,false)
 const independent=planImport('keys','[]','[{"key":"f7","command":"b","when":"!editorTextFocus"}]',['a','b'],standard)
 assert.equal(independent[0].status,'ready')
 assert.equal(independent[0].selected,true)
})
test('VSC-05 AC-09 Settings and migration',()=>{
 const result=exportSettings('settings','{"editor.fontSize":15,"mirai.locale":"en","unknown":1}',[])
 assert.deepEqual(JSON.parse(result.text),{'editor.fontSize':15})
 assert.deepEqual(result.omitted,['mirai.locale','unknown'])
 const rules=[{key:'f7',command:'workbench.action.nextEditor'},{key:'f8',command:'mirai.markdown.bold'},{key:'f9',command:'workbench.action.nextEditor',when:'mirai.markdownFocus'},{key:'',command:'-workbench.action.nextEditor'}]
 const keys=exportSettings('keys',JSON.stringify(rules),['workbench.action.nextEditor','mirai.markdown.bold'])
 assert.deepEqual(JSON.parse(keys.text),[rules[0]])
 assert.deepEqual(keys.omitted,rules.slice(1).map(rule=>rule.command))
})
import {zipSync,strToU8} from 'fflate'
import {loadThemes} from '../../desktop/src/themePackage'
import {installThemes,scanThemes,themeManager} from '../../desktop/src/themeCatalog'
import {resolveTheme} from '../../ui/src/settings/themeResolution'
const manifest={version:'1.0.0',main:'main.js',contributes:{themes:[{label:'Demo',path:'themes/test.json'}]}}
test('theme import reads declarative VSIX without running JavaScript',async t=>{
 const {dir}=profileFixture(t)
 writeFileSync(join(dir,'theme.vsix'),zipSync({'extension/package.json':strToU8(JSON.stringify(manifest)),'extension/main.js':strToU8('throw Error("unexpected execution")'),'extension/themes/test.json':strToU8('{"colors":{"editor.background":"#123456"}}')}))
 const [theme]=await loadThemes(join(dir,'theme.vsix'))
 assert.equal(theme.colors['editor.background'],'#123456')
})
test('theme resources cannot escape extension root',async t=>{
 const {dir}=profileFixture(t)
 writeFileSync(join(dir,'package.json'),JSON.stringify({...manifest,contributes:{themes:[{label:'Escape',path:'../secret.json'}]}}))
 await assert.rejects(loadThemes(dir),/inválido/)
})
test('local catalog survives deletion and identifies available updates',async t=>{
 const {dir}=profileFixture(t)
 const ext=join(dir,'extensions','demo')
 mkdirSync(join(ext,'themes'),{recursive:true})
 writeFileSync(join(ext,'package.json'),JSON.stringify(manifest))
 writeFileSync(join(ext,'themes/test.json'),'{"colors":{"editor.background":"#123456"}}')
 const data=await loadThemes(ext)
 await installThemes(dir,data)
 writeFileSync(join(ext,'package.json'),JSON.stringify({...manifest,version:'2.0.0'}))
 assert.equal((await scanThemes(dir,join(dir,'extensions')))[0].update,'2.0.0')
 rmSync(ext,{recursive:true})
 assert.equal((await scanThemes(dir,join(dir,'extensions')))[0].colors['editor.background'],'#123456')
})
test('missing icon theme cannot replace color theme',()=>{
 assert.equal(resolveTheme('color','dark',[],undefined).missing,false)
 assert.equal(resolveTheme('icon','absent',[],undefined).missing,true)
})

test('rejects invalid session defaults before persisting the profile',()=>{
 for(const [key,value] of Object.entries({'mirai.sessions.accessMode':'ask','mirai.sessions.defaultAgent':'unknown','mirai.sessions.toolCalls':'show'})){
  assert.equal(invalidSetting({[key]:value}),key)
 }
 assert.equal(invalidSetting({'mirai.sessions.accessMode':'ask-for-approval','mirai.sessions.defaultAgent':'codex','mirai.sessions.toolCalls':'hidden'}),undefined)
})

import {discoverLocalThemes} from '../../desktop/src/themeSources'
test('VS Code discovery merges versioned and classic installations with user extensions',async t=>{
 const {dir}=profileFixture(t)
 const user=join(dir,'user')
 const classic=join(dir,'classic')
 const versioned=join(dir,'versioned')
 function add(root:string,id:string,version:string){
  const ext=join(root,'theme-defaults')
  mkdirSync(ext,{recursive:true})
  writeFileSync(join(ext,'package.json'),JSON.stringify({version,contributes:{
   themes:[{id,uiTheme:'hc-light',path:'theme.json'}],
   iconThemes:[{id:'minimal',label:'%minimal%',path:'icons.json'}]
  }}))
  writeFileSync(join(ext,'package.nls.json'),'{"minimal":"Minimal Icons"}')
  writeFileSync(join(ext,'theme.json'),'{"colors":{"editor.background":"#eeeeee"}}')
  writeFileSync(join(ext,'icons.json'),'{"iconDefinitions":{"file":{"iconPath":"file.svg"}}}')
  writeFileSync(join(ext,'file.svg'),'<svg/>')
 }
 add(user,'Modern','2.0.0')
 add(join(classic,'resources/app/extensions'),'Classic','1.0.0')
 add(join(versioned,'b0a88f1ae0/resources/app/extensions'),'Modern','10.0.0')
 const themes=await discoverLocalThemes({users:[user],installs:[classic,versioned,join(dir,'missing')]})
 assert.equal(themes.length,3)
 assert.equal(themes.find(t=>t.id==='Modern')?.version,'10.0.0')
 assert.equal(themes.find(t=>t.id==='Classic')?.light,true)
 assert.equal(themes.find(t=>t.id==='minimal')?.label,'Minimal Icons')
})

test('background scan keeps unselected colors and icons after VS Code removal',async t=>{
 const {dir}=profileFixture(t)
 const root=join(dir,'extensions')
 const ext=join(root,'demo')
 mkdirSync(ext,{recursive:true})
 const pkg={version:'1.0.0',contributes:{themes:[{label:'Unused',path:'theme.json'}],iconThemes:[{id:'icons',path:'icons.json'}]}}
 writeFileSync(join(ext,'package.json'),JSON.stringify(pkg))
 writeFileSync(join(ext,'theme.json'),'{"colors":{"editor.background":"#112233"},"tokenColors":[{"scope":"string"}]}')
 writeFileSync(join(ext,'icons.json'),'{"file":"dot","iconDefinitions":{"dot":{"iconPath":"dot.svg"}}}')
 writeFileSync(join(ext,'dot.svg'),'<svg/>')
 const manager=themeManager(dir,root)
 assert.equal((await manager('cached')).items.length,0)
 await Promise.all([manager('list'),manager('list')])
 const path=join(dir,'themes.json')
 const first=await fs.stat(path)
 writeFileSync(join(ext,'package.json'),JSON.stringify({...pkg,version:'2.0.0'}))
 writeFileSync(join(ext,'theme.json'),'{"colors":{"editor.background":"#ffffff"}}')
 assert.equal((await manager('list')).items[0].update,'2.0.0')
 assert.equal((await fs.stat(path)).mtimeMs,first.mtimeMs)
 rmSync(root,{recursive:true})
 const restart=themeManager(dir,root)
 const {items}=await restart('cached')
 assert.deepEqual((await restart('list')).items,items)
 assert.equal(items[0].colors['editor.background'],'#112233')
 assert.equal(items[0].tokenColors.length,1)
 assert.equal(items[0].update,undefined)
 assert.match(items[1].images.dot,/^data:image\/svg\+xml;base64,/)
 assert.ok(items.every(t=>t.installed))
})

import {resolveFileIcon} from '../../ui/src/explorer/FileIcon'
test('Seti-style icons persist font data, variants and language mappings offline',async t=>{
 const {dir}=profileFixture(t)
 const root=join(dir,'extensions')
 const ext=join(root,'icons')
 mkdirSync(ext,{recursive:true})
 writeFileSync(join(ext,'package.json'),JSON.stringify({version:'1',contributes:{iconThemes:[{id:'demo',path:'icons.json'}]}}))
 writeFileSync(join(ext,'icons.json'),JSON.stringify({
  fonts:[{id:'demo',src:[{path:'icons.woff'}],size:'150%'}],
  iconDefinitions:{py:{fontCharacter:'\\\\E099',fontColor:'#519aba'},lightPy:{fontCharacter:'\\E099',fontColor:'#498ba7'}},
  file:'fallback',languageIds:{python:'py',typescriptreact:'react',markdown:'md'},
  fileExtensions:{'d.ts':'declaration',ts:'ts'},fileNames:{'readme.md':'info'},
  light:{languageIds:{python:'lightPy'}},folderNamesExpanded:{src:'open'}
 }))
 writeFileSync(join(ext,'icons.woff'),'fixture')
 const manager=themeManager(dir,root)
 await manager('list')
 rmSync(root,{recursive:true})
 const [theme]=(await themeManager(dir,root)('list')).items
 assert.match(theme.iconFont?.url??'',/^data:font\/woff;base64,/)
 assert.equal(theme.iconFont?.size,150)
 assert.deepEqual(theme.glyphs?.py,{character:'\ue099',color:'#519aba'})
 assert.equal(resolveFileIcon(theme,'dark','test.py'),'py')
 assert.equal(resolveFileIcon(theme,'amora-light','test.py'),'lightPy')
 assert.equal(resolveFileIcon(theme,'dark','Panel.tsx'),'react')
 assert.equal(resolveFileIcon(theme,'dark','README.md'),'info')
 assert.equal(resolveFileIcon(theme,'dark','notes.md'),'md')
 assert.equal(resolveFileIcon(theme,'dark','demo.d.ts'),'declaration')
 assert.equal(resolveFileIcon(theme,'dark','src',true,true),'open')
})

test('legacy icon snapshots gain mask and language metadata at the same version',async t=>{
 const {dir}=profileFixture(t)
 const root=join(dir,'extensions')
 const ext=join(root,'modern')
 mkdirSync(ext,{recursive:true})
 await installThemes(dir,[{id:'modern',kind:'icon',version:'1',light:false,colors:{},images:{},tokenColors:[]}])
 writeFileSync(join(ext,'package.json'),JSON.stringify({version:'1',contributes:{iconThemes:[{id:'modern',path:'icons.json'}]}}))
 writeFileSync(join(ext,'icons.json'),'{"usesCurrentColor":true,"languageIds":{"json":"json"},"iconDefinitions":{"json":{"iconPath":"json.svg"}}}')
 writeFileSync(join(ext,'json.svg'),'<svg/>')
 await scanThemes(dir,root)
 const [theme]=(await themeManager(dir,root)('cached')).items
 assert.equal(theme.usesCurrentColor,true)
 assert.equal(resolveFileIcon(theme,'dark','package.json'),'json')
})

test('FINDING-027 excluído durante edição conserva o rascunho até copiar e descartar',async t=>{
  const f=await fixture(t)
  const path='relatorio.txt'
  writeFileSync(join(f.root,path),'inicial')
  const {revision,base}=await f.call('draft.read',f.scope,{path})
  rmSync(join(f.root,path))
  await f.call('draft.put',f.scope,{path,revision,base,content:'minha edição'})
  const pending=await f.call('draft.read',f.scope,{path})
  assert.equal(pending.conflict,true)
  assert.match(String(pending.missing),/ENOENT/)
  assert.equal(pending.content,'minha edição')
  const copy={path:'copia.txt',content:pending.content}
  await f.call('files.create',f.scope,copy)
  await assert.rejects(f.call('files.create',f.scope,{...copy,content:'substituição'}),{code:'EEXIST'})
  assert.equal(readFileSync(join(f.root,copy.path),'utf8'),pending.content)
  await f.call('draft.put',f.scope,{path,revision:pending.revision,base,content:'',discard:true})
  assert.deepEqual((await f.call('draft.list',f.scope)).drafts,[])
  assert.throws(()=>readFileSync(join(f.root,path)),{code:'ENOENT'})
})

import {defaultModelKey,defaultEffortKey} from '../../../packages/contracts/src/catalog'
import {sessionDefaultsFromSettings} from '../../ui/src/sessions/defaults'

test('MOD-PROFILE tipos e defaults',()=>{
 for(const provider of ['claude','codex','opencode','copilot'] as const){
  const model=defaultModelKey(provider),effort=defaultEffortKey(provider)
  assert.equal(defaults[model],'default')
  assert.equal(defaults[effort],'default')
  assert.equal(invalidSetting({[model]:'retired-model',[effort]:'high'}),undefined)
  assert.equal(invalidSetting({[model]:'  '}),model)
  assert.equal(invalidSetting({[model]:12}),model)
  assert.equal(invalidSetting({[effort]:'unsupported'}),effort)
  assert.ok(preferenceCatalog[model].title['pt-BR'])
  assert.ok(preferenceCatalog[effort].title.en)
 }
})
test('MOD-PROFILE projeção e seleção',()=>{
 const settings={'mirai.sessions.defaultAgent':'codex','mirai.sessions.defaultModel.codex':'gpt-custom',
  'mirai.sessions.defaultEffort.codex':'high','mirai.sessions.defaultModel.claude':'sonnet-custom','mirai.sessions.defaultEffort.claude':'low',
  'mirai.sessions.accessMode':'ask-for-approval'}
 assert.deepEqual(sessionDefaultsFromSettings(settings),{provider:'codex',model:'gpt-custom',effort:'high',accessMode:'ask-for-approval',archiveDays:15,toolCalls:'collapsed'})
 assert.deepEqual(sessionDefaultsFromSettings({...settings,'mirai.sessions.defaultAgent':'claude'}),{provider:'claude',model:'sonnet-custom',effort:'low',accessMode:'ask-for-approval',archiveDays:15,toolCalls:'collapsed'})
 assert.deepEqual(sessionDefaultsFromSettings({...settings,'mirai.sessions.defaultAgent':'copilot'}),{provider:'copilot',accessMode:'ask-for-approval',archiveDays:15,toolCalls:'collapsed'})
 assert.deepEqual(sessionDefaultsFromSettings({'mirai.sessions.defaultAgent':'codex','mirai.sessions.defaultModel.codex':'default','mirai.sessions.defaultEffort.codex':'default'}),{provider:'codex',accessMode:'full-access',archiveDays:15,toolCalls:'collapsed'})
})
test('MOD-02 AC-08',async t=>{
 const {p,dir}=profileFixture(t)
 await p.open('{}','[]')
 const [first,second]=await Promise.all([
  p.save('settings','{}','{"mirai.sessions.defaultModel.codex":"gpt","mirai.sessions.defaultEffort.codex":"high"}'),
  p.save('settings','{}','{"mirai.sessions.defaultModel.claude":"sonnet","mirai.sessions.defaultEffort.claude":"low"}')])
 assert.deepEqual(first.conflicts,[]);assert.deepEqual(second.conflicts,[])
 assert.deepEqual(readConfig(readFileSync(join(dir,'settings.json'),'utf8')),{'mirai.sessions.defaultModel.codex':'gpt','mirai.sessions.defaultEffort.codex':'high','mirai.sessions.defaultModel.claude':'sonnet','mirai.sessions.defaultEffort.claude':'low'})
})
test('MOD-02 AC-10',async t=>{
 const {p,dir}=profileFixture(t)
 const original='{\n  // keep formatting\n  "unknown.extension": { "enabled": true },\n  "mirai.sessions.defaultModel.codex": "old"\n}'
 await p.open(original,'[]')
 const edited=editConfig(original,['mirai.sessions.defaultModel.codex'],'new')
 const result=await p.save('settings',original,edited)
 assert.deepEqual(result.conflicts,[])
 assert.equal(readFileSync(join(dir,'settings.json'),'utf8'),original.replace('"old"','"new"'))
})

test('MOD-FIRSTUSE-STATE perfil novo',async t=>{
 const {p,dir}=profileFixture(t)
 assert.deepEqual(await p.firstUse(),{status:'pending',autoOpen:true})
 await p.open('{}','[]')
 assert.deepEqual(await p.firstUse(),{status:'pending',autoOpen:false})
 const restarted=new Preferences(dir,()=>{})
 t.after(()=>restarted.close())
 assert.deepEqual(await restarted.firstUse(),{status:'pending',autoOpen:true})
})
test('MOD-FIRSTUSE-STATE perfil existente',async t=>{
 for(const kind of ['settings','database','legacy'] as const){
  const {p,dir}=profileFixture(t)
  if(kind==='settings')await p.open('{"editor.fontSize":18}','[]')
  if(kind==='database'){mkdirSync(join(dir,'service'));writeFileSync(join(dir,'service','mirai.sqlite'),'legacy')}
  assert.deepEqual(await p.firstUse(kind==='legacy'),{status:'existing',autoOpen:false})
  assert.deepEqual(await p.firstUse(),{status:'existing',autoOpen:false})
 }
})
test('MOD-FIRSTUSE-STATE ciclo',async t=>{
 const {p,dir}=profileFixture(t)
 const claims=await Promise.all([p.firstUse(),p.firstUse()])
 assert.equal(claims.filter(value=>value.autoOpen).length,1)
 await p.open('{"mirai.sessions.defaultAgent":"codex"}','[]')
 await p.finishFirstUse('skipped')
 await p.save('settings','{"mirai.sessions.defaultAgent":"codex"}','{}')
 const restarted=new Preferences(dir,()=>{})
 t.after(()=>restarted.close())
 assert.deepEqual(await restarted.firstUse(),{status:'skipped',autoOpen:false})
 await restarted.finishFirstUse('completed')
 const again=new Preferences(dir,()=>{})
 t.after(()=>again.close())
 assert.deepEqual(await again.firstUse(),{status:'completed',autoOpen:false})
})
test('MOD-FIRSTUSE-STATE falha e retry',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'mirai-first-use-'))
 let fail=true
 const p=new Preferences(dir,()=>{},async(path,base,next)=>{
  if(path.endsWith('first-use.json')&&fail)throw Error('write failed')
  return replaceProfileFile(path,base,next)
 })
 t.after(()=>{p.close();rmSync(dir,{recursive:true,force:true})})
 await assert.rejects(p.firstUse(),/write failed/)
 fail=false
 assert.deepEqual(await p.firstUse(),{status:'pending',autoOpen:true})
 fail=true
 await assert.rejects(p.finishFirstUse('skipped'),/write failed/)
 assert.deepEqual(await p.firstUse(),{status:'pending',autoOpen:false})
 fail=false
 await p.finishFirstUse('skipped')
 assert.deepEqual(await p.firstUse(),{status:'skipped',autoOpen:false})
})

import {GuidedChord} from '../../../packages/contracts/src/chords'
const creationRules=[{key:'Ctrl+N 1',command:'session',when:'creation'},{key:'Ctrl+N 2',command:'terminal',when:'creation'},{key:'Ctrl+N 3',command:'file',when:'creation'}]
const creationKnown=new Set(['session','terminal','file','other'])
test('NAME-PREFIX resolves only applicable effective creation prefixes',()=>{
 assert.equal(resolveKeys(creationRules,[],'Ctrl+N',{creation:true,terminalFocus:true},creationKnown).pending,true)
 assert.equal(resolveKeys(creationRules,[],'Ctrl+N',{creation:false},creationKnown).pending,false)
 assert.equal(resolveKeys(creationRules,[],'Ctrl+T',{creation:true,terminalFocus:true},creationKnown).pending,false)
})
test('NAME-PREFIX retains terminal origin through menu focus without normal timeout',()=>{
 const state=new GuidedChord<string>()
 state.begin('Ctrl+N','shell',{creation:true,terminalFocus:true},creationKnown,focus=>focus==='menu',()=>true)
 assert.equal(state.resolve(creationRules,[],'ArrowDown','menu'),undefined)
 const result=state.resolve(creationRules,[],'2','menu')
 assert.equal(result?.origin,'shell')
 assert.equal(result?.rule?.command,'terminal')
 assert.equal(state.resolve(creationRules,[],'2','menu'),undefined)
})
test('NAME-PREFIX cancels on Escape, menu closure or unrelated focus',()=>{
 for(const [key,focus,open] of [['Escape','menu',true],['1','menu',false],['1','elsewhere',true]] as const){
  const state=new GuidedChord<string>()
  state.begin('Ctrl+N','shell',{creation:true},creationKnown,f=>f==='menu',()=>open)
  assert.equal(state.resolve(creationRules,[],key,focus),undefined)
  assert.equal(state.resolve(creationRules,[],'1','menu'),undefined)
 }
})
test('NAME-PREFIX resolves remapped suffixes, removed assignments and conflicts',()=>{
 const custom=[...creationRules.map(rule=>({...rule,command:'-'+rule.command})),{command:'session',key:'Ctrl+J S',when:'creation'}]
 const ctx={creation:true}
 assert.equal(resolveKeys(creationRules,custom,'Ctrl+N',ctx,creationKnown).pending,false)
 assert.equal(resolveKeys(creationRules,custom,'Ctrl+J',ctx,creationKnown).pending,true)
 const state=new GuidedChord<string>()
 state.begin('Ctrl+J','editor',ctx,creationKnown,f=>f==='menu',()=>true)
 assert.equal(state.resolve(creationRules,custom,'1','menu'),undefined)
 assert.equal(state.resolve(creationRules,custom,'S','menu')?.rule?.command,'session')
 assert.equal(resolveKeys(creationRules,[...custom,{command:'other',key:'Ctrl+J'}],'Ctrl+J',ctx,creationKnown).rule?.command,'other')
 assert.equal(resolveKeys(creationRules,[],'Ctrl+N',ctx,creationKnown).pending,true)
})

test('trechos preservam indentação, cercas e a última linha com texto selecionado',()=>{
  assert.equal(formatSnippet('src/a.ts',sourceSnippet('  a\nb\n',7)), 'src/a.ts:7-8\n```\n  a\nb\n```\n')
  assert.equal(formatSnippet('a.md',sourceSnippet('```',2)), 'a.md:2\n````\n```\n````\n')
  assert.deepEqual(markdownSnippet('a\r\nb','b'),{text:'b',first:2,last:2})
  assert.deepEqual(markdownSnippet('a\na','a'),{text:'a'})
})

test('menções usam a raiz da atividade e distinguem worktrees e arquivos externos',()=>{
  assert.equal(workspacePath('C:\\Users\\Ana\\repo\\src/a.ts','c:\\Users\\Ana\\repo\\'),'src/a.ts')
  assert.equal(workspacePath('/app/worktrees/api/src/a.ts','/app'),'worktrees/api/src/a.ts')
  assert.equal(workspacePath('/app2/a.ts','/app'),'/app2/a.ts')
})

test('o texto de um trecho não é reescrito pelas menções do rascunho',()=>{
  const mentions=new Map<string,string>()
  const snippet=formatSnippet('script.ts',sourceSnippet('@sample @scope/pkg',5))
  const full='@docs/sample\n'+snippet
  const short=shorten(full,mentions)
  assert.equal(short,'@sample\n'+snippet)
  assert.equal(expand(short,mentions),full)
  assert.equal(mentionParts(short).filter(part=>part.mention).length,1)
})
