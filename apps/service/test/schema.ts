import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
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
import { testSchemaScenarios } from './schema-scenarios'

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
      assert.throws(() => deleteWorkspace(store, command('workspace.delete', target, { generation: 'schema' })),
        { issue: { code: 'archiveStateChanged', args: [] } })
      const version = Number(store.sql.prepare('PRAGMA user_version').get()?.user_version)
      const rows = store.sql.prepare(`SELECT type, name, sql FROM sqlite_master
        WHERE sql IS NOT NULL AND name NOT GLOB 'sqlite_*' ORDER BY type, name`).all()
      const columns = (table: string) => store.sql.prepare('SELECT name FROM pragma_table_info(?)').all(table).map(row => row.name)
      return { version, rows, columns: { sessions: columns('chat_sessions'), handoffs: columns('agent_handoffs'),
        archive: columns('archived_workspaces'), tabs: columns('workspace_tabs') }, dump: `-- user_version: ${version}\n` + rows.map(row => `${row.sql};\n`).join('\n') }
    } finally { chats.close() }
  } finally {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

const guidance = 'Suba schemaVersion, escreva a migração N → N+1, estenda profile-upgrade.ts e regenere o snapshot.'

function compareSnapshot(version: number, dump: string, path: string) {
  if (!existsSync(path)) throw new Error(`Snapshot ausente: ${path}. ${guidance}`)
  const expected = readSnapshot(path)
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

function readSnapshot(path: string) {
  return readFileSync(path, 'utf8').replaceAll('\r\n', '\n')
}

function checkHistory(base: string, version: number) {
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  let commit: string
  try {
    commit = git('rev-parse', '--verify', '--end-of-options', `${base}^{commit}`).trim()
  } catch {
    throw new Error(`Revisão base do schema indisponível: ${base}`)
  }
  const names = git('ls-tree', '-r', '--name-only', commit, '--', 'apps/service/test/fixtures/')
    .trim().split('\n')
  for (const name of names) {
    const previous = name.match(/\/schema-v([0-9]+)\.sql$/)
    if (!previous) continue
    const original = git('show', `${commit}:${name}`).replaceAll('\r\n', '\n')
    if (!existsSync(name) || readSnapshot(name) !== original) {
      throw new Error(`Snapshot histórico alterado: ${name}. ${guidance}`)
    }
    if (version < Number(previous[1])) {
      throw new Error(`Versão do perfil anterior a ${name}. ${guidance}`)
    }
  }
}

function snapshotPath(version: number) {
  return `apps/service/test/fixtures/schema-v${version}.sql`
}

if (process.argv.includes('--write-snapshot')) {
  const result = schema()
  writeFileSync(snapshotPath(result.version), result.dump)
} else {
  test('Materializa o esquema completo do perfil novo', () => {
    const result = schema()
    const names = result.rows.map(row => row.name)
    for (const name of ['environment', 'operations', 'events', 'projects', 'workspaces', 'inclusions',
      'worktrees', 'project_positions', 'worktree_copies', 'chat_sessions', 'chat_outputs', 'native_conversations',
      'native_session_tool_catalogs', 'navigation', 'previous_conversations', 'history_consent', 'chat_queue',
      'chat_queue_senders', 'chat_attachments', 'session_tool_grants', 'workspace_tabs', 'file_drafts',
      'activity_memory', 'agent_handoffs', 'archived_workspaces', 'workspace_ownership', 'workspace_deletions',
      'deleted_checkouts', 'deleted_workspaces', 'retired_operations', 'cleanup_jobs', 'cleanup_policy',
      'chat_sessions_workspace', 'chat_queue_session_order', 'session_events', 'session_message_delivery',
      'terminal_events', 'remove_session_handoffs', 'native_thread_changed', 'native_thread_created']) {
      assert.ok(names.includes(name), `Objeto ausente: ${name}`)
    }
    for (const [group, expected] of Object.entries({
      sessions: ['model', 'effort', 'display_locale', 'title_suggestion', 'title_is_default', 'provider', 'ended_at'],
      handoffs: ['baseline', 'selected_model', 'selected_effort', 'selected_label', 'mode', 'turn_id'],
      archive: ['expires_at', 'generation'],
      tabs: ['layout'],
    })) {
      for (const name of expected) {
        assert.ok(result.columns[group as keyof typeof result.columns].includes(name), `Coluna ausente: ${group}.${name}`)
      }
    }
    compareSnapshot(result.version, result.dump, snapshotPath(result.version))
    checkHistory(process.env.MIRAI_SCHEMA_BASE ?? 'origin/main', result.version)
  })

  test('Reproduz o snapshot em dois perfis novos', () => {
    const first = schema()
    const second = schema()
    assert.equal(first.dump, second.dump)
    compareSnapshot(first.version, first.dump, snapshotPath(first.version))
  })

  if (process.env.MIRAI_SCHEMA_SCENARIO !== '1') testSchemaScenarios()
}
