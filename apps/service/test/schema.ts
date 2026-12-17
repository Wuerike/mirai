import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
    assert.equal(result.dump, readFileSync(`apps/service/test/fixtures/schema-v${result.version}.sql`, 'utf8'))
  })

  test('Reproduz o snapshot em dois perfis novos', () => {
    const first = schema()
    const second = schema()
    assert.ok(first.version >= 2)
    assert.equal(first.dump, second.dump)
    assert.equal(first.dump, readFileSync(`apps/service/test/fixtures/schema-v${first.version}.sql`, 'utf8'))
  })
}
