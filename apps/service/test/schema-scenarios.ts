import assert from 'node:assert/strict'
import { execFileSync, spawnSync, type SpawnSyncReturns } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test, { type TestContext } from 'node:test'

const fixtures = 'apps/service/test/fixtures'
const storage = 'apps/service/src/storage/database.ts'
const binary = 'dist/schema-tests.mjs'

function git(dir: string, ...args: string[]) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: 'pipe' }).trim()
}

function commit(dir: string, message: string) {
  git(dir, 'add', '.')
  git(dir, '-c', 'user.name=Mirai Test', '-c', 'user.email=mirai@example.test', '-c', 'core.hooksPath=hooks',
    'commit', '--allow-empty', '-qm', message)
  return git(dir, 'rev-parse', 'HEAD')
}

function repository(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'mirai-schema-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  git(dir, 'init', '-q')
  git(dir, 'config', 'core.autocrlf', 'false')
  return dir
}

function schemaRepository(t: TestContext) {
  const dir = repository(t)
  for (const file of ['package.json', 'apps/service/package.json', 'apps/desktop/packaging/targets.ts', 'apps/service/src', 'apps/service/test/schema.ts',
    'apps/service/test/schema-scenarios.ts', fixtures]) {
    const path = join(dir, file)
    cpSync(file, path, { recursive: true })
  }
  writeFileSync(join(dir, '.gitignore'), 'node_modules/\ndist/\n')
  symlinkSync(resolve('node_modules'), join(dir, 'node_modules'), 'junction')

  const source = readFileSync(join(dir, storage), 'utf8')
  const version = Number(source.match(/const schemaVersion = (\d+)/)?.[1])
  assert.ok(Number.isInteger(version), 'Store declara a versão do schema')
  const snapshot = join(dir, fixtures, `schema-v${version}.sql`)
  const base = commit(dir, 'base com snapshot do perfil')
  const run = (revision = base) => {
    assert.ok(process.env.npm_execpath, 'Execute com npm run test:schema')
    const env: NodeJS.ProcessEnv = { ...process.env, MIRAI_SCHEMA_BASE: revision, MIRAI_SCHEMA_SCENARIO: '1' }
    delete env.NODE_TEST_CONTEXT
    return spawnSync(process.execPath, [process.env.npm_execpath, 'run', 'test:schema'], {
      cwd: dir, env, encoding: 'utf8', timeout: 30_000,
    })
  }
  const regenerate = () => execFileSync(process.execPath, ['--import', `./${fixtures}/no-agent-sdks.mjs`,
    binary, '--write-snapshot'], { cwd: dir, stdio: 'pipe' })
  return { dir, version, snapshot, base, source, run, regenerate }
}

function output(result: SpawnSyncReturns<string>) {
  assert.ifError(result.error)
  return result.stdout + result.stderr
}

function changeLazyColumn(dir: string) {
  const path = join(dir, 'apps/service/src/files/drafts.ts')
  const source = readFileSync(path, 'utf8')
  const changed = source.replace('content TEXT, operation TEXT', 'content TEXT, migration_probe TEXT, operation TEXT')
  assert.notEqual(changed, source)
  writeFileSync(path, changed)
}

export function testSchemaScenarios() {
  test('Rejeita referência ausente e cabeçalho incompatível', t => {
    const { snapshot, run } = schemaRepository(t)
    const original = readFileSync(snapshot, 'utf8')
    rmSync(snapshot)
    const absent = run()
    assert.equal(absent.status, 1, output(absent))
    assert.match(output(absent), /Snapshot ausente/)
    writeFileSync(snapshot, original.replace(/^-- user_version: \d+/, '-- user_version: 0'))
    const wrong = run()
    assert.equal(wrong.status, 1, output(wrong))
    assert.match(output(wrong), /Cabeçalho incompatível/)
  })

  test('Identifica a coluna divergente no dump', t => {
    const { dir, run } = schemaRepository(t)
    changeLazyColumn(dir)
    const result = run()
    assert.equal(result.status, 1, output(result))
    assert.match(output(result), /Schema divergente.*migration_probe TEXT/)
  })

  test('Exibe as quatro ações para corrigir a divergência', t => {
    const { dir, run } = schemaRepository(t)
    changeLazyColumn(dir)
    const result = run()
    assert.equal(result.status, 1, output(result))
    assert.match(output(result), /Suba schemaVersion, escreva a migração N → N\+1, estenda profile-upgrade\.ts e regenere o snapshot/)
  })

  test('Rejeita substituição commitada do snapshot na mesma versão', t => {
    const { dir, snapshot, base, run, regenerate } = schemaRepository(t)
    assert.equal(run().status, 0)
    changeLazyColumn(dir)
    const stale = run()
    assert.match(output(stale), /Schema divergente.*migration_probe TEXT/)
    regenerate()
    assert.match(readFileSync(snapshot, 'utf8'), /migration_probe TEXT/)
    const rewritten = commit(dir, 'altera DDL e regrava snapshot na mesma versão')
    commit(dir, 'commit posterior sem mudança de esquema')
    const result = run(base)
    assert.equal(result.status, 1, output(result))
    assert.match(output(result), /Snapshot histórico alterado.*schema-v\d+\.sql/)
    const withChangedBase = run(rewritten)
    assert.equal(withChangedBase.status, 0, output(withChangedBase))
  })

  test('Aceita a referência da próxima versão com migração', t => {
    const { dir, version, snapshot, source, run, regenerate } = schemaRepository(t)
    const old = readFileSync(snapshot, 'utf8')
    assert.equal(run().status, 0)
    const database = new DatabaseSync(join(dir, 'legacy.sqlite'))
    database.exec(`CREATE TABLE environment (id TEXT PRIMARY KEY); INSERT INTO environment VALUES ('schema-test');
      CREATE TABLE events (sequence INTEGER PRIMARY KEY, operation_id TEXT, target TEXT, kind TEXT, payload TEXT);
      PRAGMA user_version=${version}`)
    database.close()
    // In this disposable checkout, emulate a future Store migration on both new and existing profiles.
    const marker = "      const existing = this.sql.prepare('PRAGMA user_version').get()?.user_version"
    assert.ok(source.includes(marker))
    const updated = source.replace(`const schemaVersion = ${version}`, `const schemaVersion = ${version + 1}`)
      .replace('CREATE TABLE environment (id TEXT PRIMARY KEY);', 'CREATE TABLE environment (id TEXT PRIMARY KEY, migration_probe TEXT);')
      .replace(marker, `      if (this.sql.prepare('PRAGMA user_version').get()?.user_version === ${version}) {
        this.transaction(() => this.sql.exec('ALTER TABLE environment ADD COLUMN migration_probe TEXT; PRAGMA user_version=${version + 1}'))
      }
${marker}`)
    writeFileSync(join(dir, storage), updated)
    const missing = run()
    assert.equal(missing.status, 1, output(missing))
    assert.match(output(missing), new RegExp(`Snapshot ausente: .*schema-v${version + 1}\\.sql`))
    regenerate()
    assert.equal(readFileSync(snapshot, 'utf8'), old)
    const next = readFileSync(join(dir, fixtures, `schema-v${version + 1}.sql`), 'utf8')
    assert.ok(next.startsWith(`-- user_version: ${version + 1}\n`))
    assert.match(next, /CREATE TABLE environment .*migration_probe TEXT/)
    // Run the new Store against the earlier profile in the same command that checks the fresh snapshot.
    const entry = join(dir, 'apps/service/test/schema.ts')
    writeFileSync(entry, readFileSync(entry, 'utf8') + `
test('preserva os dados durante o upgrade', () => {
  const store = new Store('legacy.sqlite', 'schema-test')
  try {
    const row = store.sql.prepare('SELECT id, migration_probe FROM environment').get()
    assert.equal(row?.id, 'schema-test')
    assert.equal(row?.migration_probe, null)
    assert.equal(store.sql.prepare('PRAGMA user_version').get()?.user_version, ${version + 1})
  } finally { store.close() }
})
`)
    const result = run()
    assert.equal(result.status, 0, output(result))
    assert.match(output(result), /preserva os dados durante o upgrade/)
  })

  test('Distingue primeira inclusão de revisão base indisponível', t => {
    const { dir, snapshot, run } = schemaRepository(t)
    const original = readFileSync(snapshot, 'utf8')
    rmSync(snapshot)
    const before = commit(dir, 'revisão sem referência')
    writeFileSync(snapshot, original)
    const first = run(before)
    assert.equal(first.status, 0, output(first))
    const unavailable = run('base-inexistente')
    assert.equal(unavailable.status, 1, output(unavailable))
    assert.match(output(unavailable), /Revisão base do schema indisponível/)
  })

  test('CI exige as três verificações em cada entrada', t => {
    const workflow = readFileSync('.github/workflows/ci.yml', 'utf8').replaceAll('\r\n', '\n')
    const releaseWorkflow = readFileSync('.github/workflows/release.yml', 'utf8').replaceAll('\r\n', '\n')
    assert.equal(workflow.match(/^on:\n((?: +[^\n]*\n)+)/m)?.[1], '  workflow_call:\n')
    assert.match(releaseWorkflow, /^  check:\n    uses: \.\/\.github\/workflows\/ci\.yml$/m)
    assert.match(releaseWorkflow, /^  verify:\n    needs: \[version, check, transition\]$/m)
    assert.match(workflow, /uses: actions\/checkout@[^\n]+\n        with:\n          fetch-depth: 0/)
    assert.match(workflow, /PUSH_BEFORE: \$\{\{ github\.event\.before \}\}/)
    assert.doesNotMatch(workflow, /continue-on-error:|\n\s+if:/)
    const selector = workflow.match(/^        run: node (scripts\/[^\s]+)$/m)?.[1]
    const checks = workflow.match(/^      - run: (npm run check[^\n]+)$/m)?.[1]
    assert.ok(selector)
    assert.ok(checks)

    const dir = repository(t)
    const release = commit(dir, 'release anterior')
    git(dir, 'tag', 'v0.6.0')
    const pushBefore = commit(dir, 'estado anterior ao push')
    const prBase = commit(dir, 'base do PR')
    commit(dir, 'revisão em teste')
    git(dir, 'tag', 'v0.7.0')
    const envFile = join(dir, 'github-env')
    for (const [pr, before, expected] of [
      [prBase, '', prBase],
      ['', pushBefore, pushBefore],
      ['', '0'.repeat(40), release],
      ['', '', release],
    ]) {
      writeFileSync(envFile, '')
      execFileSync(process.execPath, [resolve(selector)], {
        cwd: dir, env: { ...process.env, PR_BASE: pr, PUSH_BEFORE: before, GITHUB_ENV: envFile },
      })
      assert.equal(readFileSync(envFile, 'utf8'), `MIRAI_SCHEMA_BASE=${expected}\n`)
    }
    const unavailable = spawnSync(process.execPath, [resolve(selector)], {
      cwd: dir, env: { ...process.env, PR_BASE: 'base-errada', GITHUB_ENV: envFile }, encoding: 'utf8',
    })
    assert.equal(unavailable.status, 1, output(unavailable))

    const commands = ['check', 'test:schema', 'test:activity-sessions']
    writeFileSync(join(dir, 'probe.cjs'), `
      const name = process.argv[2]
      require('node:fs').appendFileSync('calls', name + '\\n')
      if (process.env.FAIL_CHECK === name) process.exitCode = 17
    `)
    writeFileSync(join(dir, 'package.json'), JSON.stringify({
      scripts: Object.fromEntries(commands.map(name => [name, `node probe.cjs ${name}`])),
    }))
    for (const failed of ['', ...commands]) {
      writeFileSync(join(dir, 'calls'), '')
      const result: SpawnSyncReturns<string> = spawnSync(checks, { cwd: dir, shell: true, env: { ...process.env, FAIL_CHECK: failed }, encoding: 'utf8' })
      assert.equal(result.status, failed ? 17 : 0, output(result))
      const expected = failed ? commands.slice(0, commands.indexOf(failed) + 1) : commands
      assert.deepEqual(readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n'), expected)
    }
  })

  test('Inventário aponta novos módulos com DDL persistente', () => {
    const known = [
      'files/drafts.ts', 'files/query.ts', // query.ts cria uma view temporária no DuckDB.
      'lifecycle/archive.ts', 'lifecycle/delete.ts', 'lifecycle/memory.ts',
      'lifecycle/remove.ts', 'lifecycle/removeActivityDisk.ts', 'lifecycle/scheduler.ts',
      'projects/catalog.ts', 'sessions/attachments.ts', 'sessions/chats.ts', 'sessions/handoff.ts',
      'sessions/nativeConversations.ts', 'sessions/permissions.ts', 'sessions/queue.ts', 'sessions/restore.ts',
      'storage/database.ts', 'storage/migrateProfile.ts', 'workspaces/create.ts', 'workspaces/tabs.ts',
      'worktrees/prepare.ts',
    ]
    const root = 'apps/service/src'
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(file => file.endsWith('.ts'))
    const ddl = /\b(?:(?:create\s+(?:unique\s+|virtual\s+)?|drop\s+)(?:table|index|trigger|view)|alter\s+table)\b/i
    const actual = files.filter(file => ddl.test(readFileSync(join(root, file), 'utf8')))
      .map(file => file.replaceAll('\\', '/')).sort()
    assert.deepEqual(actual, known, 'Atualize a preparação do perfil e o inventário de módulos com DDL persistente.')
  })
}
