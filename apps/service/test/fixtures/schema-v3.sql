-- user_version: 3
CREATE INDEX chat_queue_session_order ON chat_queue(session,conversation,position);

CREATE INDEX chat_sessions_workspace ON chat_sessions(workspace);

CREATE INDEX session_events ON events(json_extract(target, '$.sessionId'), sequence);

CREATE INDEX session_message_delivery ON events(operation_id,sequence) WHERE kind='chat.messageDelivery';

CREATE INDEX terminal_events ON events(kind,json_extract(target,'$.workspaceId'),sequence)
          WHERE kind='terminal.created' OR kind='terminal.renamed';

CREATE TABLE activity_memory (workspace TEXT PRIMARY KEY, state TEXT NOT NULL,
    generation TEXT NOT NULL, draft TEXT, approved TEXT, error TEXT, error_issue TEXT);

CREATE TABLE agent_handoffs(
    id TEXT PRIMARY KEY,session_id TEXT NOT NULL,conversation TEXT NOT NULL,source TEXT NOT NULL,destination TEXT NOT NULL,
    start_seq INTEGER NOT NULL,end_seq INTEGER NOT NULL,requested_thread TEXT,access_mode TEXT NOT NULL,
    state TEXT NOT NULL,reviewed TEXT,thread TEXT,receipt TEXT, baseline INTEGER, selected_model TEXT, selected_effort TEXT, selected_label TEXT, mode TEXT, turn_id TEXT);

CREATE TABLE archived_workspaces (workspace_id TEXT PRIMARY KEY, archived_at INTEGER NOT NULL, expires_at INTEGER, generation TEXT);

CREATE TABLE chat_attachments (id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES chat_sessions(id),
    name TEXT NOT NULL, media_type TEXT NOT NULL);

CREATE TABLE chat_outputs (session_id TEXT NOT NULL REFERENCES chat_sessions(id), item_id TEXT NOT NULL, output TEXT NOT NULL,
      cut INTEGER NOT NULL, PRIMARY KEY(session_id,item_id));

CREATE TABLE chat_queue (id TEXT PRIMARY KEY, session TEXT NOT NULL REFERENCES chat_sessions(id),
    conversation TEXT NOT NULL, operation TEXT NOT NULL UNIQUE, text TEXT NOT NULL, attachments TEXT NOT NULL, composed INTEGER NOT NULL,
    position INTEGER NOT NULL, paused INTEGER NOT NULL);

CREATE TABLE chat_queue_senders (id TEXT PRIMARY KEY REFERENCES chat_queue(id) ON DELETE CASCADE, sender TEXT NOT NULL);

CREATE TABLE chat_sessions (
      id TEXT PRIMARY KEY, workspace TEXT NOT NULL, conversation TEXT NOT NULL UNIQUE, cwd TEXT NOT NULL,
      title TEXT NOT NULL, thread_id TEXT,
      accessMode TEXT NOT NULL, next_access_mode TEXT
    , model TEXT, effort TEXT, display_locale TEXT NOT NULL DEFAULT 'en', title_suggestion TEXT, ended_at INTEGER, provider TEXT NOT NULL DEFAULT 'claude', title_is_default INTEGER NOT NULL DEFAULT 0);

CREATE TABLE cleanup_jobs(operation TEXT NOT NULL,tree TEXT NOT NULL,workspace TEXT NOT NULL,
    project TEXT NOT NULL,individual INTEGER NOT NULL,state TEXT NOT NULL,reason TEXT,PRIMARY KEY(operation,tree));

CREATE TABLE cleanup_policy (singleton INTEGER PRIMARY KEY CHECK(singleton=1),days INTEGER NOT NULL);

CREATE TABLE deleted_checkouts(workspace TEXT NOT NULL, tree TEXT NOT NULL, PRIMARY KEY(workspace,tree));

CREATE TABLE deleted_workspaces(workspace TEXT PRIMARY KEY,generation TEXT NOT NULL);

CREATE TABLE environment (id TEXT PRIMARY KEY);

CREATE TABLE events (
              sequence INTEGER PRIMARY KEY AUTOINCREMENT,
              operation_id TEXT NOT NULL, target TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL
            );

CREATE TABLE file_drafts(
    workspace_id TEXT NOT NULL REFERENCES workspaces ON DELETE CASCADE, worktree_id TEXT NOT NULL, path TEXT NOT NULL,
    revision INTEGER NOT NULL, base TEXT NOT NULL, content TEXT, operation TEXT NOT NULL, PRIMARY KEY(workspace_id,worktree_id,path));

CREATE TABLE history_consent (conversation TEXT PRIMARY KEY, operation TEXT NOT NULL);

CREATE TABLE inclusions (workspace_id TEXT NOT NULL REFERENCES workspaces,project_id TEXT NOT NULL REFERENCES projects,
      reference TEXT NOT NULL,state TEXT NOT NULL DEFAULT 'pending',PRIMARY KEY(workspace_id,project_id));

CREATE TABLE native_conversations (
      session_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
      conversation TEXT NOT NULL, provider TEXT NOT NULL, thread_id TEXT NOT NULL, last_sequence INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(conversation,provider)
    );

CREATE TABLE native_session_tool_catalogs (
      conversation TEXT NOT NULL, provider TEXT NOT NULL, thread TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY(conversation,provider,thread),
      FOREIGN KEY(conversation,provider) REFERENCES native_conversations(conversation,provider) ON DELETE CASCADE);

CREATE TABLE navigation (singleton INTEGER PRIMARY KEY CHECK(singleton=1),workspace_id TEXT NOT NULL);

CREATE TABLE operations (id TEXT PRIMARY KEY, request TEXT NOT NULL, result TEXT NOT NULL);

CREATE TABLE previous_conversations (conversation TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES chat_sessions(id),thread_id TEXT);

CREATE TABLE project_positions (
      workspace_id TEXT NOT NULL,project_id TEXT NOT NULL,position INTEGER NOT NULL,
      PRIMARY KEY(workspace_id,project_id), FOREIGN KEY(workspace_id,project_id) REFERENCES inclusions ON DELETE CASCADE
    );

CREATE TABLE projects (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL UNIQUE, reference TEXT NOT NULL
  );

CREATE TABLE retired_operations(id TEXT PRIMARY KEY);

CREATE TABLE session_tool_grants (
    session_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    permission TEXT NOT NULL, PRIMARY KEY(session_id,permission)
  );

CREATE TABLE workspace_deletions(workspace TEXT PRIMARY KEY, generation TEXT NOT NULL, step TEXT NOT NULL);

CREATE TABLE workspace_ownership(workspace TEXT PRIMARY KEY, identity TEXT NOT NULL);

CREATE TABLE workspace_tabs (
    workspace_id TEXT PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
    revision INTEGER NOT NULL, tabs TEXT NOT NULL, selected TEXT, layout TEXT);

CREATE TABLE workspaces (id TEXT PRIMARY KEY, title TEXT NOT NULL, root TEXT NOT NULL,
    path TEXT UNIQUE, ready INTEGER NOT NULL DEFAULT 0, operation TEXT NOT NULL);

CREATE TABLE worktree_copies (
      worktree_id TEXT NOT NULL REFERENCES worktrees(id),entry TEXT NOT NULL, PRIMARY KEY(worktree_id,entry)
    );

CREATE TABLE worktrees (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, project_id TEXT NOT NULL, commit_id TEXT, local_commit TEXT, error TEXT, error_issue TEXT, path TEXT, branch TEXT,
    UNIQUE(workspace_id,project_id), FOREIGN KEY(workspace_id,project_id) REFERENCES inclusions
  );

CREATE TRIGGER native_thread_changed AFTER UPDATE OF thread_id ON chat_sessions WHEN NEW.thread_id IS NOT NULL BEGIN
      INSERT INTO native_conversations(session_id,conversation,provider,thread_id)
        VALUES(NEW.id,NEW.conversation,NEW.provider,NEW.thread_id)
        ON CONFLICT(conversation,provider) DO UPDATE SET thread_id=excluded.thread_id;
    END;

CREATE TRIGGER native_thread_created AFTER INSERT ON chat_sessions WHEN NEW.thread_id IS NOT NULL BEGIN
      INSERT INTO native_conversations(session_id,conversation,provider,thread_id)
        VALUES(NEW.id,NEW.conversation,NEW.provider,NEW.thread_id);
    END;

CREATE TRIGGER remove_session_handoffs AFTER DELETE ON chat_sessions BEGIN DELETE FROM agent_handoffs WHERE session_id=OLD.id; END;
