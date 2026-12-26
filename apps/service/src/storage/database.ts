import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { type Command, type Data, type Event, appError, parseEvent } from '@mirai/contracts'
import { backupProfile, checkDevelopmentProfile, checkProfileEnvironment, migrateProfile, migrateSessionTitles, migrateChatOutputs, migrateProfileColumns, migrateResetCommands } from './migrateProfile.ts'

// Version 4 is reserved for a historical development build.
const schemaVersion = 5

export class Store {
  readonly sql: DatabaseSync
  readonly environmentId: string
  /** The service's data directory, beside the database. */
  readonly dir: string

  constructor(file: string, environmentId: string) {
    this.environmentId = environmentId
    this.dir = dirname(file)
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    this.sql = new DatabaseSync(file)
    try {
      this.sql.exec('PRAGMA busy_timeout=5000')
      const existing = this.sql.prepare('PRAGMA user_version').get()?.user_version
      if (existing !== 0 && existing !== 1 && existing !== 2 && existing !== 3 && existing !== 4 && existing !== schemaVersion) throw appError('incompatibleDatabaseVersion')
      if (existing !== schemaVersion && existing !== 0) {
        if (existing === 4) checkDevelopmentProfile(this.sql)
        checkProfileEnvironment(this.sql, environmentId)
        backupProfile(this.sql, file, existing)
      }
      this.sql.exec('PRAGMA journal_mode=WAL')
      // Rebuilding the parent table must not cascade into native threads, queues and attachments.
      if (existing === 1) this.sql.exec('PRAGMA foreign_keys=OFF')
      this.transaction(() => {
        const version = this.sql.prepare('PRAGMA user_version').get()?.user_version
        if (version === 0) {
          this.sql.exec(`
            CREATE TABLE environment (id TEXT PRIMARY KEY);
            CREATE TABLE operations (id TEXT PRIMARY KEY, request TEXT NOT NULL, result TEXT NOT NULL);
            CREATE TABLE events (
              sequence INTEGER PRIMARY KEY AUTOINCREMENT,
              operation_id TEXT NOT NULL, target TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL
            );
            CREATE INDEX session_events ON events(json_extract(target, '$.sessionId'), sequence);
            PRAGMA user_version=${schemaVersion};
          `)
          this.sql.prepare('INSERT INTO environment(id) VALUES (?)').run(environmentId)
        } else if (version !== schemaVersion && (version === 1 || version === 2 || version === 3 || version === 4 && existing === 4)) {
          checkProfileEnvironment(this.sql, environmentId)
          if (version === 1) migrateProfile(this.sql)
          if (version === 4) checkDevelopmentProfile(this.sql)
          if (version !== 3) migrateSessionTitles(this.sql)
          migrateProfileColumns(this.sql)
          migrateResetCommands(this.sql)
          migrateChatOutputs(this.sql)
          // Selection is restored from navigation.selected events.
          this.sql.exec('DROP TABLE IF EXISTS navigation')
          if (this.sql.prepare('PRAGMA foreign_key_check').get()) throw appError('incompatibleDatabaseVersion')
          this.sql.exec(`PRAGMA user_version=${schemaVersion}`)
        } else if (version !== schemaVersion) throw appError('incompatibleDatabaseVersion')
        if (this.sql.prepare('SELECT id FROM environment').get()?.id !== environmentId) throw appError('databaseBelongsToAnotherEnvironment')
        this.sql.exec(`CREATE INDEX IF NOT EXISTS terminal_events ON events(kind,json_extract(target,'$.workspaceId'),sequence)
          WHERE kind='terminal.created' OR kind='terminal.renamed'`)
      })
      this.sql.exec('PRAGMA foreign_keys=ON')
    } catch (error) { this.sql.close(); throw error }
  }

  transaction<T>(apply: () => T): T {
    this.sql.exec('BEGIN IMMEDIATE')
    try {
      const result = apply()
      this.sql.exec('COMMIT')
      return result
    } catch (error) { this.sql.exec('ROLLBACK'); throw error }
  }

  checkTarget(request: Pick<Command, 'target'>) {
    if (request.target.environmentId !== this.environmentId) throw appError('targetBelongsToAnotherEnvironment')
  }

  receipt(request: Command): Data | undefined {
    this.checkTarget(request)
    if(this.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='retired_operations'").get() &&
       this.sql.prepare('SELECT 1 FROM retired_operations WHERE id=?').get(request.operationId))throw appError('theActivityForThisOperationWasDeleted')
    const row = this.sql.prepare('SELECT request, result FROM operations WHERE id = ?').get(request.operationId)
    if (!row) return undefined
    if (!isDeepStrictEqual(JSON.parse(String(row.request)), request)) throw appError('operationKeyAlreadyUsedForADifferentRequest')
    return JSON.parse(String(row.result))
  }

  once(request: Command, apply: () => Data): Data {
    return this.transaction(() => {
      const previous = this.receipt(request)
      if (previous) return previous
      const result = apply()
      this.sql.prepare('INSERT INTO operations VALUES (?, ?, ?)').run(request.operationId, JSON.stringify(request), JSON.stringify(result))
      return result
    })
  }

  append(request: Pick<Command, 'operationId' | 'target'>, kind: string, payload: Data): Event {
    this.checkTarget(request)
    const event = parseEvent({ sequence: 1, operationId: request.operationId, target: request.target, kind, payload })
    if(kind!=='workspace.deleted' && request.target.workspaceId &&
       this.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='deleted_workspaces'").get() &&
       this.sql.prepare('SELECT 1 FROM deleted_workspaces WHERE workspace=?').get(request.target.workspaceId))return event
    const result = this.sql.prepare('INSERT INTO events(operation_id, target, kind, payload) VALUES (?, ?, ?, ?)')
      .run(event.operationId, JSON.stringify(event.target), kind, JSON.stringify(payload))
    return { ...event, sequence: Number(result.lastInsertRowid) }
  }

  events(after: number, limit = 256): Event[] {
    if (!Number.isSafeInteger(after) || after < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 2048) throw appError('invalidCursor')
    return this.sql.prepare('SELECT * FROM events WHERE sequence > ? ORDER BY sequence LIMIT ?').all(after, limit)
      .map(row => parseEvent({ sequence: row.sequence, operationId: row.operation_id, kind: row.kind,
        target: JSON.parse(String(row.target)), payload: JSON.parse(String(row.payload)) }))
  }

  close() { this.sql.close() }
}
