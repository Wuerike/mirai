import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { command, type Data, type Target } from '@mirai/contracts'
import { languageOf } from '../../ui/src/files/languages'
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
  const activity = await call('workspace.create', env, { title: 'Editor', selection: [], accessMode: 'workspace-write' })
  return { scope: activity.target as Target, root: String(activity.path), call }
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

test('files.read recusa arquivo grande demais para o editor', async t => {
  const f = await fixture(t)
  writeFileSync(join(f.root, 'grande.csv'), Buffer.alloc(51 * 2 ** 20, 'a'))
  await assert.rejects(f.call('files.read', f.scope, { path: 'grande.csv' }), /grande demais/)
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
