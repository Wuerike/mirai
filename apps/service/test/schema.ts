import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { command } from '@mirai/contracts'
import { Store } from '../src/storage/database'
import { Chats } from '../src/sessions/chats'
import { initWorkspaces } from '../src/workspaces/create'
import { workspaceTabs } from '../src/workspaces/tabs'
import { listDrafts } from '../src/files/drafts'
import { initDeletion } from '../src/lifecycle/removeActivityDisk'
import { deleteWorkspace } from '../src/lifecycle/delete'
import { initCleanup } from '../src/lifecycle/remove'
import { cleanupPolicy } from '../src/lifecycle/scheduler'

function schema() {
  const dir = mkdtempSync(join(tmpdir(), 'mirai-schema-'))
  const store = new Store(join(dir, 'mirai.sqlite'), 'schema-test')
  try {
    initWorkspaces(store)
    const chats = new Chats(store, {})
    try {
      initDeletion(store)
      initCleanup(store)
      cleanupPolicy(store)
      const target = { environmentId: 'schema-test', workspaceId: 'schema-workspace' }
      store.sql.prepare('INSERT INTO workspaces (id,title,root,ready,operation) VALUES (?,?,?,?,?)')
        .run(target.workspaceId, 'schema', dir, 1, 'schema')
      workspaceTabs(store, command('tabs.read', target))
      listDrafts(store, command('drafts.list', target))
      try { deleteWorkspace(store, command('workspace.delete', target, { generation: 'schema' })) } catch {}
      const version = Number(store.sql.prepare('PRAGMA user_version').get()?.user_version)
      const rows = store.sql.prepare(`SELECT type, name, sql FROM sqlite_master
        WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type, name`).all()
      return { version, rows, dump: `-- user_version: ${version}\n` + rows.map(row => `${row.sql};\n`).join('\n') }
    } finally { chats.close() }
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

const guidance = 'Suba schemaVersion, escreva a migração N → N+1, estenda profile-upgrade.ts e regenere o snapshot.'

function compareSnapshot(version: number, dump: string, path: string) {
  if (!existsSync(path)) throw new Error(`Snapshot ausente: ${path}. ${guidance}`)
  const expected = readFileSync(path, 'utf8')
  if (!expected.startsWith(`-- user_version: ${version}\n`)) {
    throw new Error(`Cabeçalho incompatível em ${path}. ${guidance}`)
  }
  if (expected !== dump) {
    const expectedLines = expected.split('\n')
    const actualLines = dump.split('\n')
    const index = actualLines.findIndex((line, i) => line !== expectedLines[i])
    const line = index < 0 ? actualLines.length : index
    throw new Error(`Schema divergente na linha ${line + 1}: esperado ${expectedLines[line] ?? '<fim>'}; atual ${actualLines[line] ?? '<fim>'}. ${guidance}`)
  }
}

if (process.argv.includes('--write-snapshot')) {
  const result = schema()
  writeFileSync(`apps/service/test/fixtures/schema-v${result.version}.sql`, result.dump)
} else {
  test('Materializa o esquema completo do perfil novo', () => {
    const result = schema()
    const names = result.rows.map(row => row.name)
    for (const name of ['environment', 'operations', 'events', 'workspaces', 'worktrees', 'chat_sessions',
      'native_conversations', 'navigation', 'chat_queue', 'chat_attachments', 'workspace_tabs', 'file_drafts',
      'workspace_deletions', 'deleted_workspaces', 'retired_operations', 'cleanup_jobs', 'cleanup_policy']) {
      assert.ok(names.includes(name), `Tabela ausente: ${name}`)
    }
    compareSnapshot(result.version, result.dump, `apps/service/test/fixtures/schema-v${result.version}.sql`)
  })

  test('Rejeita referência ausente e cabeçalho incompatível', t => {
    const dir = mkdtempSync(join(tmpdir(), 'mirai-snapshot-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const path = join(dir, 'schema.sql')
    assert.throws(() => compareSnapshot(2, '-- user_version: 2\n', path), /Snapshot ausente/)
    writeFileSync(path, '-- user_version: 1\n')
    assert.throws(() => compareSnapshot(2, '-- user_version: 2\n', path), /Cabeçalho incompatível/)
  })

  test('Identifica a coluna divergente no dump', t => {
    const dir = mkdtempSync(join(tmpdir(), 'mirai-snapshot-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const path = join(dir, 'schema.sql')
    writeFileSync(path, '-- user_version: 2\nCREATE TABLE exemplo (id TEXT);\n')
    assert.throws(() => compareSnapshot(2, '-- user_version: 2\nCREATE TABLE exemplo (id TEXT, nova TEXT);\n', path), /nova TEXT/)
  })

  test('Exibe as quatro ações para corrigir a divergência', t => {
    const dir = mkdtempSync(join(tmpdir(), 'mirai-snapshot-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const path = join(dir, 'schema.sql')
    writeFileSync(path, '-- user_version: 2\n')
    assert.throws(() => compareSnapshot(2, '-- user_version: 2\nALTER TABLE exemplo ADD nova;\n', path), error => {
      const message = String(error)
      for (const word of ['schemaVersion', 'N → N+1', 'profile-upgrade.ts', 'regenere']) assert.ok(message.includes(word))
      return true
    })
  })

  test('Reproduz o snapshot em dois perfis novos', () => {
    const first = schema()
    const second = schema()
    assert.ok(first.version >= 2)
    assert.equal(first.dump, second.dump)
    assert.equal(first.dump, readFileSync(`apps/service/test/fixtures/schema-v${first.version}.sql`, 'utf8'))
  })
}
