import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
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
      assert.throws(() => deleteWorkspace(store, command('workspace.delete', target, { generation: 'schema' })),
        { issue: { code: 'archiveStateChanged', args: [] } })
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

function checkHistory(base: string, root = process.cwd()) {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  git('rev-parse', '--verify', `${base}^{commit}`)
  const prefix = 'apps/service/test/fixtures/'
  const names = git('ls-tree', '-r', '--name-only', base, '--', prefix).split('\n')
    .filter(name => /\/schema-v[0-9]+\.sql$/.test(name))
  for (const name of names) {
    const original = git('show', `${base}:${name}`)
    const path = join(root, name)
    if (!existsSync(path) || readFileSync(path, 'utf8').trimEnd() !== original) {
      throw new Error(`Snapshot histórico alterado: ${name}. ${guidance}`)
    }
  }
}

if (process.argv.includes('--verify-snapshot')) {
  const result = schema()
  compareSnapshot(result.version, result.dump, String(process.env.MIRAI_SCHEMA_FIXTURE))
  checkHistory(process.env.MIRAI_SCHEMA_BASE ?? 'origin/main')
} else if (process.argv.includes('--write-snapshot')) {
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
    checkHistory(process.env.MIRAI_SCHEMA_BASE ?? 'origin/main')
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

  test('Rejeita substituição commitada do snapshot na mesma versão', t => {
    const dir = mkdtempSync(join(tmpdir(), 'mirai-history-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: 'pipe' }).trim()
    git('init')
    git('config', 'user.email', 'schema@example.test')
    git('config', 'user.name', 'Schema Test')
    const fixtures = join(dir, 'apps/service/test/fixtures')
    mkdirSync(fixtures, { recursive: true })
    const path = join(fixtures, 'schema-v2.sql')
    writeFileSync(path, '-- user_version: 2\nCREATE TABLE x (id TEXT);\n')
    git('add', '.')
    git('commit', '-m', 'base')
    const base = git('rev-parse', 'HEAD')
    writeFileSync(path, '-- user_version: 2\nCREATE TABLE x (id TEXT, nova TEXT);\n')
    git('add', '.')
    git('commit', '-m', 'alter schema')
    git('commit', '--allow-empty', '-m', 'unrelated')
    assert.throws(() => checkHistory(base, dir), /Snapshot histórico alterado/)
  })

  test('Aceita a referência da próxima versão com migração', t => {
    const dir = mkdtempSync(join(tmpdir(), 'mirai-history-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: 'pipe' }).trim()
    git('init')
    git('config', 'user.email', 'schema@example.test')
    git('config', 'user.name', 'Schema Test')
    const fixtures = join(dir, 'apps/service/test/fixtures')
    mkdirSync(fixtures, { recursive: true })
    writeFileSync(join(fixtures, 'schema-v2.sql'), '-- user_version: 2\nCREATE TABLE x (id TEXT);\n')
    git('add', '.')
    git('commit', '-m', 'base')
    const base = git('rev-parse', 'HEAD')
    const database = new DatabaseSync(':memory:')
    try {
      database.exec("CREATE TABLE x (id TEXT); INSERT INTO x VALUES ('preservado'); PRAGMA user_version=2")
      database.exec('BEGIN; ALTER TABLE x ADD COLUMN nova TEXT; PRAGMA user_version=3; COMMIT')
      assert.equal(database.prepare('SELECT id FROM x').get()?.id, 'preservado')
      const version = Number(database.prepare('PRAGMA user_version').get()?.user_version)
      const sql = String(database.prepare("SELECT sql FROM sqlite_master WHERE name='x'").get()?.sql)
      const snapshot = `-- user_version: ${version}\n${sql};\n`
      writeFileSync(join(fixtures, 'schema-v3.sql'), snapshot)
      checkHistory(base, dir)
      compareSnapshot(version, snapshot, join(fixtures, 'schema-v3.sql'))
    } finally { database.close() }
  })

  test('O comando completo rejeita referência alterada e ausente', t => {
    const dir = mkdtempSync(join(tmpdir(), 'mirai-command-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const fixture = join(dir, 'snapshot.sql')
    const run = () => spawnSync(process.execPath, ['--import', './apps/service/test/fixtures/no-agent-sdks.mjs',
      'dist/schema-tests.mjs', '--verify-snapshot'], {
      encoding: 'utf8', env: { ...process.env, MIRAI_SCHEMA_FIXTURE: fixture, MIRAI_SCHEMA_BASE: 'origin/main' }
    })
    const absent = run()
    assert.notEqual(absent.status, 0)
    assert.match(absent.stderr, /Snapshot ausente/)
    writeFileSync(fixture, schema().dump.replace('CREATE TABLE environment', 'CREATE TABLE alterada'))
    const changed = run()
    assert.notEqual(changed.status, 0)
    assert.match(changed.stderr, /Schema divergente/)
    assert.match(changed.stderr, /schemaVersion/)
    writeFileSync(fixture, schema().dump)
    assert.equal(run().status, 0)
  })

  test('Inventário aponta novos módulos com DDL persistente', () => {
    const known = [
      'files/drafts.ts', 'lifecycle/archive.ts', 'lifecycle/delete.ts', 'lifecycle/memory.ts',
      'lifecycle/remove.ts', 'lifecycle/removeActivityDisk.ts', 'lifecycle/scheduler.ts',
      'projects/catalog.ts', 'sessions/attachments.ts', 'sessions/chats.ts', 'sessions/handoff.ts',
      'sessions/nativeConversations.ts', 'sessions/permissions.ts', 'sessions/queue.ts', 'sessions/restore.ts',
      'storage/database.ts', 'storage/migrateProfile.ts', 'workspaces/create.ts', 'workspaces/tabs.ts',
      'worktrees/prepare.ts',
    ]
    const root = 'apps/service/src/'
    const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', root], { encoding: 'utf8' })
      .trim().split('\n').filter(Boolean)
    const actual = [...new Set(files.filter(file =>
      /\b(?:create\s+(?:table|index|trigger)|alter\s+table)\b/i.test(readFileSync(file, 'utf8'))
    ).map(file => file.slice(root.length)))].sort()
    assert.deepEqual(actual, known, `Atualize o exercício dos módulos e o inventário. ${guidance}`)
  })

  test('CI exige as três verificações em cada entrada', () => {
    const workflow = readFileSync('.github/workflows/ci.yml', 'utf8')
    for (const value of ['pull_request:', 'workflow_call:', 'branches: [main]', 'fetch-depth: 0',
      'github.event.pull_request.base.sha', 'github.event.before', 'MIRAI_SCHEMA_BASE',
      'npm run check', 'npm run test:schema', 'npm run test:activity-sessions']) {
      assert.ok(workflow.includes(value), `CI não contém ${value}`)
    }
    assert.ok(!workflow.includes('continue-on-error: true'))
  })

  test('Reproduz o snapshot em dois perfis novos', () => {
    const first = schema()
    const second = schema()
    assert.ok(first.version >= 2)
    assert.equal(first.dump, second.dump)
    assert.equal(first.dump, readFileSync(`apps/service/test/fixtures/schema-v${first.version}.sql`, 'utf8'))
  })
}
