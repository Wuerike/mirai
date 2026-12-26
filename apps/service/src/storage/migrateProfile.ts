import { appError } from '@mirai/contracts'
import { createHash, randomUUID } from 'node:crypto'
import { renameSync, rmSync } from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'
import { handoffContextPosition } from './handoffPosition.ts'

export function checkProfileEnvironment(sql: DatabaseSync, environmentId: string) {
  const count = sql.prepare(`SELECT COUNT(*) AS n FROM sqlite_schema
    WHERE type='table' AND name IN ('environment','operations','events')`).get()?.n
  if (count !== 3) throw appError('incompatibleDatabaseVersion')
  if (sql.prepare('SELECT id FROM environment').get()?.id !== environmentId)
    throw appError('databaseBelongsToAnotherEnvironment')
}

// Before the 0.6.0 release a development build numbered this schema 4.
// Match its DDL only. A future public version 4 must still be rejected.
export function checkDevelopmentProfile(sql: DatabaseSync) {
  const rows = sql.prepare(`SELECT sql FROM sqlite_schema
    WHERE sql IS NOT NULL AND name NOT GLOB 'sqlite_*' ORDER BY name`).all()
  const ddl = rows.map(row => row.sql).join('').replace(/\s+/g, '')
  if (createHash('sha256').update(ddl).digest('hex') !== '59425334cb1cf98588feaeb7edb2130a3f4e4a35cff75628973d489c777e71ad')
    throw appError('incompatibleDatabaseVersion')
}

export function backupProfile(sql: DatabaseSync, file: string, version = 1) {
  // SQLite's snapshot includes changes still in the WAL. A new name keeps any earlier backup intact.
  const backup = `${file}.schema-${version}-${randomUUID()}.bak`
  const pending = `${backup}.pending`
  try {
    sql.prepare('VACUUM INTO ?').run(pending)
    renameSync(pending, backup)
  } catch (error) {
    rmSync(pending, {force:true})
    throw error
  }
}

export function migrateProfile(sql: DatabaseSync) {
  const recoverable = recoverableHandoffs(sql)
  if (hasTable(sql, 'chat_sessions')) migrateSessions(sql)
  migrateEvents(sql)
  migrateHandoffContext(sql,recoverable)
  migrateReceipts(sql)
  if (hasTable(sql, 'workspace_tabs')) {
    sql.exec(`UPDATE workspace_tabs SET tabs=(${normalizeTabs('workspace_tabs.tabs')})
      WHERE EXISTS (SELECT 1 FROM json_each(tabs) WHERE json_type(value,'$.target.delegationId') IS NOT NULL)`)
  }
  if (hasTable(sql, 'chat_queue_senders')) {
    sql.exec(`UPDATE chat_queue_senders SET sender=json_remove(sender,'$.route.origin.delegationId')
      WHERE json_type(sender,'$.route.origin.delegationId') IS NOT NULL`)
  }
  if (hasTable(sql, 'agent_handoffs')) {
    // A reviewed preview was bound to the previous permission policy.
    sql.exec("UPDATE agent_handoffs SET state='cancelled' WHERE state='ready'")
  }
  if (sql.prepare('PRAGMA foreign_key_check').get()) throw appError('incompatibleDatabaseVersion')
}

function recoverableHandoffs(sql:DatabaseSync) {
  if (!hasTable(sql,'chat_sessions') ||
    !sql.prepare("SELECT 1 FROM pragma_table_info('agent_handoffs') WHERE name='selected_model'").get()) return []
  const rows=sql.prepare(`SELECT h.id,h.session_id,h.conversation,h.end_seq FROM agent_handoffs h
    JOIN chat_sessions s ON s.id=h.session_id AND s.conversation=h.conversation
    WHERE h.state IN ('sending','uncertain') AND h.selected_model IS NOT NULL
      AND h.source=s.provider AND h.access_mode=s.accessMode`).all()
  return rows.filter(row=>row.end_seq===handoffContextPosition(sql,String(row.conversation)))
}

function migrateHandoffContext(sql:DatabaseSync,rows:ReturnType<typeof recoverableHandoffs>) {
  if (!rows.length) return
  // Migration can append an access event. Carry forward cuts that were still current under the old policy.
  const update=sql.prepare(`UPDATE agent_handoffs SET access_mode=(SELECT accessMode FROM chat_sessions WHERE id=?),
    end_seq=? WHERE id=?`)
  for (const row of rows) update.run(row.session_id,handoffContextPosition(sql,String(row.conversation)),row.id)
}

function hasTable(sql: DatabaseSync, name: string) {
  return sql.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(name) !== undefined
}

function migrateSessions(sql: DatabaseSync) {
  // Rebuild because delegation was UNIQUE. Foreign keys retain the original table name.
  const definitions = sql.prepare(`SELECT sql FROM sqlite_schema WHERE tbl_name='chat_sessions' AND sql IS NOT NULL
    AND (type='trigger' OR (type='index' AND name='chat_sessions_workspace'))`).all()
  const effort = sql.prepare("SELECT 1 FROM pragma_table_info('chat_sessions') WHERE name='effort'").get() ? 'effort' : 'NULL'
  sql.exec(`DROP TABLE IF EXISTS edit_conflicts;
    DROP TABLE IF EXISTS write_reservations;
    DROP TABLE IF EXISTS edit_authorizations;
    DROP TABLE IF EXISTS pending_questions;
    DROP TABLE IF EXISTS assignments;
    DROP TABLE IF EXISTS chat_deliveries;
    DROP TABLE IF EXISTS tool_policy;

    CREATE TABLE migrated_chat_sessions (
      id TEXT PRIMARY KEY, workspace TEXT NOT NULL, conversation TEXT NOT NULL UNIQUE, cwd TEXT NOT NULL,
      title TEXT NOT NULL, thread_id TEXT, accessMode TEXT NOT NULL, next_access_mode TEXT,
      model TEXT, effort TEXT, display_locale TEXT NOT NULL DEFAULT 'en', title_suggestion TEXT, ended_at INTEGER,
      provider TEXT NOT NULL DEFAULT 'claude'
    );
    INSERT INTO migrated_chat_sessions(id,workspace,conversation,cwd,title,thread_id,accessMode,model,effort,display_locale,title_suggestion,ended_at,provider)
      SELECT id,workspace,conversation,cwd,title,thread_id,
        CASE WHEN accessMode='full-access' AND parent IS NULL AND delegation IS NULL THEN 'full-access'
          ELSE 'ask-for-approval' END,
        model,${effort},display_locale,title_suggestion,ended_at,provider FROM chat_sessions;

    DROP TABLE chat_sessions;
    ALTER TABLE migrated_chat_sessions RENAME TO chat_sessions;`)
  for (const definition of definitions) sql.exec(String(definition.sql))
}

function migratedMode(value: string) {
  return `CASE WHEN ${value}='full-access' THEN 'full-access' ELSE 'ask-for-approval' END`
}

function normalizeTabs(tabs: string) {
  return `SELECT json_group_array(json_remove(value,'$.target.delegationId')) FROM json_each(${tabs})`
}

function migrateEvents(sql: DatabaseSync) {
  // Only protocol fields are rewritten. Tool inputs and messages may contain arbitrary user data.
  sql.exec(`UPDATE events SET target=json_remove(target,'$.delegationId')
      WHERE json_type(target,'$.delegationId') IS NOT NULL;
    UPDATE events SET payload=json_remove(payload,'$.initialSession.delegationId','$.target.delegationId',
      '$.source.delegationId','$.destination.delegationId')
      WHERE json_type(payload,'$.initialSession.delegationId') IS NOT NULL OR json_type(payload,'$.target.delegationId') IS NOT NULL
        OR json_type(payload,'$.source.delegationId') IS NOT NULL OR json_type(payload,'$.destination.delegationId') IS NOT NULL;
    UPDATE events SET kind='session.accessMode' WHERE kind='session.scope';
    UPDATE events SET payload=json_set(json_remove(payload,'$.role','$.assignmentSession'),'$.accessMode',
      ${migratedMode("json_extract(payload,'$.accessMode')")})
      WHERE kind IN ('session.opened','session.accessMode');`)
  if (hasTable(sql, 'chat_sessions')) {
    // Historical access changes can describe an assignment's mode. End playback with the effective migrated mode.
    sql.exec(`INSERT INTO events(operation_id,target,kind,payload)
      SELECT 'schema-2-'||s.id,json_object('environmentId',env.id,'workspaceId',s.workspace,'sessionId',s.id,'conversationId',s.conversation),
        'session.accessMode',json_object('accessMode',s.accessMode)
      FROM chat_sessions s CROSS JOIN environment env
      WHERE s.accessMode IS NOT (
        SELECT json_extract(e.payload,'$.accessMode') FROM events e
        WHERE json_extract(e.target,'$.sessionId')=s.id AND e.kind IN ('session.opened','session.accessMode')
        ORDER BY e.sequence DESC LIMIT 1
      );`)
    // Delivered assignment results are messages from another session in the new timeline.
    sql.exec(`WITH senders AS (
      SELECT e.operation_id,s.id,s.title FROM events e
      JOIN chat_sessions s ON s.id=json_extract(e.payload,'$.source.sessionId')
      WHERE e.kind='delivery.delivered'
    ) UPDATE events AS message
      SET payload=json_set(json_remove(payload,'$.delegationId'),'$.sender',json_object('sessionId',senders.id,'title',senders.title))
      FROM senders WHERE message.operation_id=senders.operation_id AND message.kind='chat.message'
        AND json_extract(message.payload,'$.role')='result';`)
  }
  sql.exec(`UPDATE events SET payload=json_set(json_remove(payload,'$.delegationId'),'$.role','session')
    WHERE kind='chat.message' AND json_extract(payload,'$.role')='result'`)
  archiveHistoricalRewinds(sql)
}

function migrateReceipts(sql: DatabaseSync) {
  sql.exec(`UPDATE operations SET request=json_remove(request,'$.target.delegationId')
      WHERE json_type(request,'$.target.delegationId') IS NOT NULL;
    UPDATE operations SET result=json_remove(result,'$.target.delegationId','$.initialSession.delegationId')
      WHERE json_type(result,'$.target.delegationId') IS NOT NULL OR json_type(result,'$.initialSession.delegationId') IS NOT NULL;
    UPDATE operations SET request=json_set(request,'$.payload.accessMode',
      ${migratedMode("json_extract(request,'$.payload.accessMode')")})
      WHERE json_extract(request,'$.payload.accessMode') IN ('read-only','workspace-write')
        OR (json_extract(request,'$.action')='workspace.create' AND json_extract(request,'$.payload.accessMode') IS NULL);
    UPDATE operations SET result=json_set(result,'$.accessMode',${migratedMode("json_extract(result,'$.accessMode')")})
      WHERE json_extract(result,'$.accessMode') IN ('read-only','workspace-write');
    UPDATE operations SET request=json_set(request,'$.payload.tabs',json((${normalizeTabs("json_extract(request,'$.payload.tabs')")}))),
      result=json_set(result,'$.tabs',json((${normalizeTabs("json_extract(result,'$.tabs')")})))
      WHERE json_extract(request,'$.action')='tabs.save';`)
}

function archiveHistoricalRewinds(sql: DatabaseSync) {
  const rewinds = sql.prepare(`SELECT sequence,json_extract(target,'$.sessionId') AS session,
    json_extract(target,'$.conversationId') AS conversation,json_extract(payload,'$.fromTurnId') AS turn
    FROM events WHERE kind='chat.rewound' ORDER BY sequence`).all()
  if (!rewinds.length) return
  const timeline = sql.prepare(`SELECT sequence,kind,json_extract(target,'$.turnId') AS turn,
    json_extract(payload,'$.role') AS role,json_extract(payload,'$.steer') AS steer
    FROM events WHERE json_extract(target,'$.sessionId')=? AND json_extract(target,'$.conversationId')=?
      AND sequence<? AND kind IN ('chat.message','turn.started') ORDER BY sequence`)
  const archive = sql.prepare(`UPDATE events SET target=json_set(target,'$.conversationId',?)
    WHERE json_extract(target,'$.sessionId')=? AND json_extract(target,'$.conversationId')=? AND sequence>=? AND sequence<?
    AND kind IN ('chat.message','chat.item','chat.request','chat.task','turn.started','turn.completed')`)
  const marker = sql.prepare(`UPDATE events SET kind='session.historyArchived',payload=json_object('conversationId',?) WHERE sequence=?`)
  for (const rewind of rewinds) {
    const starts = new Map<string, number>()
    let anchor: number | undefined
    for (const row of timeline.iterate(rewind.session,rewind.conversation,rewind.sequence)) {
      const turn = typeof row.turn === 'string' ? row.turn : undefined
      if (row.kind === 'chat.message' && ['user','session'].includes(String(row.role)) &&
        row.steer !== 1 && !(turn && starts.has(turn))) anchor ??= Number(row.sequence)
      if (row.kind === 'turn.started' && turn) {
        starts.set(turn,anchor ?? Number(row.sequence))
        anchor = undefined
      }
    }
    const start = starts.get(String(rewind.turn))
    if (start === undefined) continue
    const conversation = randomUUID()
    archive.run(conversation,rewind.session,rewind.conversation,start,rewind.sequence)
    marker.run(conversation,rewind.sequence)
  }
}

/** Version 2 inferred titles from their text, except for an explicit name in the creation receipt. */
export function migrateSessionTitles(sql: DatabaseSync) {
  if (!hasTable(sql, 'chat_sessions')) return
  sql.exec('ALTER TABLE chat_sessions ADD COLUMN title_is_default INTEGER NOT NULL DEFAULT 0')
  const openings = sql.prepare(`SELECT e.sequence, json_extract(e.target,'$.sessionId') AS id, e.payload,
    json_extract(o.request,'$.action') AS action, json_extract(o.request,'$.payload.title') AS requested_title
    FROM events e LEFT JOIN operations o ON o.id=e.operation_id WHERE e.kind='session.opened' ORDER BY e.sequence`).all()
  const origins = new Map<string, boolean>()
  const updateOpening = sql.prepare('UPDATE events SET payload=? WHERE sequence=?')
  for (const row of openings) {
    const payload = JSON.parse(String(row.payload))
    // Assignment titles and imported/forked conversations were named independently of the session counter.
    const explicit = ['assignment.start','chat.adopt','chat.fork'].includes(String(row.action)) ||
      row.action === 'session.createFromSession' && typeof row.requested_title === 'string'
    const counter = !explicit && /^Sessão (\d+)$/.exec(String(payload.title))
    payload.titleIsDefault = Boolean(counter)
    if (counter) payload.defaultTitleNumber = Number(counter[1])
    origins.set(String(row.id), payload.titleIsDefault)
    updateOpening.run(JSON.stringify(payload), row.sequence)
  }
  const history = sql.prepare(`SELECT kind,json_extract(payload,'$.decision') AS decision FROM events
    WHERE json_extract(target,'$.sessionId')=? AND kind IN ('session.renamed','session.titleDecided')`)
  const update = sql.prepare('UPDATE chat_sessions SET title_is_default=?, title_suggestion=? WHERE id=?')
  for (const row of sql.prepare('SELECT id,title FROM chat_sessions').all()) {
    const decisions = history.all(row.id)
    const named = decisions.some(e => e.kind === 'session.renamed' || e.decision === 'accept' || e.decision === 'edit')
    const isDefault = !named && (origins.get(String(row.id)) ?? /^Sessão \d+$/.test(String(row.title)))
    update.run(Number(isDefault), isDefault && !decisions.length ? null : '', row.id)
  }
}

// Early builds keyed tool outputs by item alone.
export function migrateChatOutputs(sql: DatabaseSync) {
  const columns = sql.prepare('PRAGMA table_xinfo(chat_outputs)').all()
  const key = columns.filter(c => c.pk)
  if (key.length !== 1 || key[0].name !== 'item_id') return
  const required = ['session_id', 'item_id', 'output', 'cut']
  if (!required.every(name => columns.some(c => c.name === name))) throw appError('incompatibleDatabaseVersion')

  // Preserve additional values without carrying old constraints into new writes.
  if (columns.length > required.length) sql.exec('CREATE TABLE chat_outputs_legacy AS SELECT * FROM chat_outputs')
  sql.exec(`CREATE TABLE migrated_outputs (
    session_id TEXT NOT NULL REFERENCES chat_sessions(id), item_id TEXT NOT NULL,
    output TEXT NOT NULL, cut INTEGER NOT NULL, PRIMARY KEY(session_id,item_id));
    INSERT INTO migrated_outputs SELECT session_id,item_id,output,cut FROM chat_outputs;
    DROP TABLE chat_outputs;
    ALTER TABLE migrated_outputs RENAME TO chat_outputs`)
}

// Partial older profiles may predate individual fields.
export function migrateProfileColumns(sql: DatabaseSync) {
  function complete(table: string, fields: Record<string, string>) {
    const columns = sql.prepare('SELECT name FROM pragma_table_info(?)').all(table)
    if (!columns.length) return
    for (const [name, type] of Object.entries(fields)) {
      if (!columns.some(c => c.name === name)) sql.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`)
    }
  }
  complete('chat_sessions', {
    model: 'TEXT', effort: 'TEXT', display_locale: "TEXT NOT NULL DEFAULT 'en'",
    title_suggestion: 'TEXT', title_is_default: 'INTEGER NOT NULL DEFAULT 0',
  })
  complete('worktrees', {commit_id: 'TEXT', local_commit: 'TEXT', error: 'TEXT', error_issue: 'TEXT', path: 'TEXT', branch: 'TEXT'})
  if (hasTable(sql, 'archived_workspaces')) {
    complete('archived_workspaces', {expires_at: 'INTEGER', generation: 'TEXT'})
    sql.exec('UPDATE archived_workspaces SET generation=lower(hex(randomblob(16))) WHERE generation IS NULL')
  }
  complete('activity_memory', {error_issue: 'TEXT'})
  complete('workspace_tabs', {layout: 'TEXT'})
  complete('native_session_tool_catalogs', {version: 'INTEGER NOT NULL DEFAULT 1'})
  complete('agent_handoffs', {
    baseline: 'INTEGER', selected_model: 'TEXT', selected_effort: 'TEXT',
    selected_label: 'TEXT', mode: 'TEXT', turn_id: 'TEXT',
  })
}

export function migrateResetCommands(sql: DatabaseSync) {
  // Older reset events kept the slash command only in the operation receipt.
  const resets=sql.prepare(`SELECT e.sequence,json_extract(o.request,'$.payload.text') AS text
    FROM events e JOIN operations o ON o.id=e.operation_id
    WHERE e.kind='session.reset' AND json_extract(e.payload,'$.command') IS NULL`).all()
  const setCommand=sql.prepare("UPDATE events SET payload=json_set(payload,'$.command',?) WHERE sequence=?")
  for (const reset of resets) setCommand.run(String(reset.text).trim(),reset.sequence)
}
