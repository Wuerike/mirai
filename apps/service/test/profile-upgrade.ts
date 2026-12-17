import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { command, tabKey, type Data, type Target } from '@mirai/contracts'
import { chatsFor, dispatch } from '../src/commands'
import { AcpxConversation } from '../src/providers/acpx'
import type { ProviderRegistry } from '../src/providers/provider'
import { Store } from '../src/storage/database'
import { projectSessions } from '../../ui/src/navigation'

test('Atualiza um perfil da v0.3/v0.4 com sessões, histórico e abas', async t => {
  const dir = mkdtempSync(join(tmpdir(),'mirai-upgrade-'))
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  const file = join(dir,'mirai.sqlite')
  const scope = {environmentId:'local',workspaceId:'activity'}
  const full = {...scope,sessionId:'main',conversationId:'first'}
  const ended = {...scope,sessionId:'ended',conversationId:'second'}
  const child = {...scope,sessionId:'child',conversationId:'third',delegationId:'job'}
  const tabs = [{kind:'session' as const,target:full},{kind:'session' as const,target:child}]
  const selected = tabKey(tabs[1])
  const legacy = new DatabaseSync(file)
  try {
    legacy.exec(`PRAGMA journal_mode=WAL;
      PRAGMA user_version=1;
      CREATE TABLE environment (id TEXT PRIMARY KEY);
      CREATE TABLE operations (id TEXT PRIMARY KEY, request TEXT NOT NULL, result TEXT NOT NULL);
      CREATE TABLE events (sequence INTEGER PRIMARY KEY AUTOINCREMENT,
        operation_id TEXT NOT NULL, target TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL);
      CREATE INDEX session_events ON events(json_extract(target,'$.sessionId'),sequence);
      CREATE TABLE workspaces (id TEXT PRIMARY KEY, title TEXT NOT NULL, root TEXT NOT NULL,
        path TEXT UNIQUE, ready INTEGER NOT NULL DEFAULT 0, operation TEXT NOT NULL);
      CREATE TABLE chat_sessions (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, conversation TEXT NOT NULL UNIQUE,
        cwd TEXT NOT NULL, title TEXT NOT NULL, role TEXT NOT NULL, parent TEXT REFERENCES chat_sessions(id),
        delegation TEXT UNIQUE, thread_id TEXT, accessMode TEXT NOT NULL, model TEXT, display_locale TEXT NOT NULL DEFAULT 'en',
        title_suggestion TEXT, access_source TEXT NOT NULL DEFAULT 'explicit' CHECK(access_source IN ('explicit','inherited')),
        access_sequence INTEGER NOT NULL DEFAULT 0, ended_at INTEGER, provider TEXT NOT NULL DEFAULT 'claude');
      CREATE INDEX chat_sessions_workspace ON chat_sessions(workspace);
      CREATE TABLE native_conversations (session_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
        conversation TEXT NOT NULL, provider TEXT NOT NULL, thread_id TEXT NOT NULL, last_sequence INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY(conversation,provider));
      CREATE TRIGGER native_thread_changed AFTER UPDATE OF thread_id ON chat_sessions WHEN NEW.thread_id IS NOT NULL BEGIN
        INSERT INTO native_conversations(session_id,conversation,provider,thread_id)
          VALUES(NEW.id,NEW.conversation,NEW.provider,NEW.thread_id)
          ON CONFLICT(conversation,provider) DO UPDATE SET thread_id=excluded.thread_id;
      END;
      CREATE TABLE assignments (id TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES chat_sessions(id));
      CREATE TABLE write_reservations (job TEXT REFERENCES assignments(id));
      CREATE TABLE tool_policy (mode TEXT NOT NULL, tool TEXT NOT NULL, PRIMARY KEY(mode,tool));
      CREATE TABLE workspace_tabs (workspace_id TEXT PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
        revision INTEGER NOT NULL, tabs TEXT NOT NULL, selected TEXT, layout TEXT);
      INSERT INTO environment VALUES('local');`)
    legacy.prepare("INSERT INTO workspaces VALUES('activity','Existing activity',?,?,1,'create')").run(dir,dir)
    const insert = legacy.prepare(`INSERT INTO chat_sessions(id,workspace,conversation,cwd,title,role,parent,delegation,accessMode,ended_at)
      VALUES(?,'activity',?,?,?,?,?,?,?,?)`)
    insert.run('main','first',dir,'Main','independent',null,null,'full-access',null)
    insert.run('ended','second',dir,'Ended','independent',null,null,'workspace-write',42)
    insert.run('child','third',dir,'Assignment','additional','main','job','full-access',null)
    legacy.exec(`UPDATE chat_sessions SET thread_id='old-thread' WHERE id='child';
      INSERT INTO assignments VALUES('job','child');
      INSERT INTO write_reservations VALUES('job');
      INSERT INTO tool_policy VALUES('workspace-write','Bash');`)
    const save = {version:1,action:'tabs.save',operationId:'old-tabs',target:scope,payload:{revision:0,tabs,selected}}
    const state = {revision:1,tabs,selected}
    legacy.prepare('INSERT INTO operations VALUES(?,?,?)').run(save.operationId,JSON.stringify(save),JSON.stringify(state))
    legacy.prepare("INSERT INTO workspace_tabs VALUES('activity',1,?,?,NULL)").run(JSON.stringify(tabs),selected)
    const event = (target:Target, kind:string, payload:Data) => legacy.prepare(`INSERT INTO events(operation_id,target,kind,payload)
      VALUES('old-event',?,?,?)`).run(JSON.stringify(target),kind,JSON.stringify(payload))
    event(scope,'workspace.created',{title:'Existing activity',path:dir,initialSession:full})
    event(full,'session.opened',{title:'Main',accessMode:'full-access'})
    event(ended,'session.opened',{title:'Ended',accessMode:'read-only'})
    event(ended,'session.ended',{})
    event(child,'session.opened',{title:'Assignment',accessMode:'full-access',role:'additional'})
    event(full,'delivery.delivered',{source:child})
    event(full,'chat.message',{role:'result',text:'Delivered before upgrade',delegationId:'job'})
    event(child,'chat.message',{role:'user',text:'Keep this message'})
    event({...child,turnId:'keep'},'turn.started',{})
    event({...child,turnId:'keep'},'turn.completed',{})
    const rewoundTurn = {...child,turnId:'rewind'}
    event(child,'chat.message',{role:'user',text:'This prompt was rewound'})
    event(rewoundTurn,'turn.started',{})
    event(rewoundTurn,'chat.item',{kind:'text',text:'This answer was rewound'})
    event(rewoundTurn,'turn.completed',{})
    event(child,'chat.rewound',{fromTurnId:'rewind'})
    event(child,'chat.message',{role:'assistant',text:'Continue here'})
    event(child,'chat.item',{kind:'tool',input:{target:{delegationId:'user-data'}}})

    // Leave the old writer open so the backup must include committed data still in the WAL.
    const store = new Store(file,scope.environmentId)
    try {
      const [main,closed,assignment] = projectSessions(store.events(0),'en')
      assert.equal(main.accessMode,'full-access')
      assert.deepEqual(main.events[0]?.payload,{role:'session',text:'Delivered before upgrade',
        sender:{sessionId:'child',title:'Assignment'}})
      assert.equal(closed.accessMode,'ask-for-approval')
      assert.equal(closed.ended,true)
      assert.equal(assignment.accessMode,'ask-for-approval')
      assert.deepEqual(assignment.events.filter(e=>e.kind==='chat.message').map(e=>e.payload.text),
        ['Keep this message','Continue here'])
      const archived = store.events(0).filter(e=>assignment.archivedHistory?.includes(e.target.conversationId ?? ''))
      assert.deepEqual(archived.flatMap(e=>typeof e.payload.text==='string' ? [e.payload.text] : []),
        ['This prompt was rewound','This answer was rewound'])
      assert.deepEqual(assignment.events.at(-1)?.payload.input,{target:{delegationId:'user-data'}})
      assert.equal('delegationId' in assignment.target,false)
      assert.equal(store.sql.prepare('SELECT thread_id FROM native_conversations WHERE session_id=?').get('child')?.thread_id,'old-thread')
      store.sql.exec("UPDATE chat_sessions SET thread_id='new-thread' WHERE id='child'")
      assert.equal(store.sql.prepare('SELECT thread_id FROM native_conversations WHERE session_id=?').get('child')?.thread_id,'new-thread')
      for (const name of ['assignments','write_reservations','tool_policy'])
        assert.equal(store.sql.prepare('SELECT 1 FROM sqlite_schema WHERE name=?').get(name),undefined)
      const read = await dispatch(store,command('tabs.read',scope))
      assert.deepEqual(read.tabs,[tabs[0],{kind:'session',target:assignment.target}])
      await dispatch(store,command('tabs.save',scope,{...save.payload,tabs:read.tabs},save.operationId))
      await dispatch(store,command('session.create',scope))
      await dispatch(store,command('session.resume',ended))
      assert.deepEqual(store.sql.prepare('PRAGMA foreign_key_check').all(),[])
    } finally { chatsFor(store).close(); store.close() }
  } finally { legacy.close() }

  const reopened = new Store(file,scope.environmentId)
  try { assert.equal(reopened.sql.prepare('PRAGMA user_version').get()?.user_version,4) }
  finally { reopened.close() }
  const backups = readdirSync(dir).filter(name=>name.endsWith('.bak'))
  assert.equal(backups.length,1)
  const backup = new DatabaseSync(join(dir,backups[0]),{readOnly:true})
  try {
    assert.equal(backup.prepare('PRAGMA user_version').get()?.user_version,1)
    assert.equal(backup.prepare('SELECT COUNT(*) AS n FROM assignments').get()?.n,1)
  } finally { backup.close() }

  const originDir=join(dir,'original-profile'),alternateDir=join(dir,'alternate-profile')
  function restoredProfile(folder:string,nativePrompt:string){
    mkdirSync(folder)
    const path=join(folder,'mirai.sqlite'), transcript=join(folder,'claude.jsonl')
    copyFileSync(join(dir,backups[0]),path)
    const source=new DatabaseSync(path)
    try{
      assert.equal(source.prepare('PRAGMA user_version').get()?.user_version,1)
      source.prepare('UPDATE chat_sessions SET cwd=?').run(folder)
      source.prepare('UPDATE workspaces SET root=?,path=?').run(folder,folder)
    }finally{source.close()}
    writeFileSync(transcript,JSON.stringify(nativePrompt)+'\n')
    const providers:ProviderRegistry={claude:(cwd,emit,permissions)=>new AcpxConversation(cwd,'claude',emit,()=>({
      cwd,argv:[process.execPath,resolve('apps/service/test/fixtures/acpx-agent.mjs')],
      env:{MIRAI_FIXTURE_ACPX_ID:'old-thread',MIRAI_FIXTURE_ACPX_LOG:join(cwd,'claude.jsonl')},
    }),permissions)}
    const store=new Store(path,scope.environmentId)
    const chats=chatsFor(store,providers)
    const nativePrompts=()=>readFileSync(transcript,'utf8').trim().split('\n').map(line=>String(JSON.parse(line)))
    return {store,chats,nativePrompts}
  }
  const original=restoredProfile(originDir,'Keep this message'),alternate=restoredProfile(alternateDir,'Other profile')
  const target={...scope,sessionId:child.sessionId,conversationId:child.conversationId}
  try{
    assert.deepEqual(original.store.events(0).filter(event=>event.kind==='chat.message'&&event.target.sessionId===target.sessionId&&
      event.target.conversationId===target.conversationId).map(event=>[event.payload.role,event.payload.text]),
      [['user','Keep this message'],['assistant','Continue here']])
    assert.equal((await dispatch(alternate.store,command('chat.reconnect',target))).connected,true)
    assert.equal((await dispatch(original.store,command('chat.reconnect',target))).connected,true)
    assert.equal(original.chats.session(target).thread_id,'old-thread')
    assert.equal(alternate.chats.session(target).thread_id,'old-thread')
    await dispatch(original.store,command('chat.send',target,{text:'After the upgrade'}))
    await t.waitFor(()=>assert.ok(original.store.events(0).some(event=>event.target.conversationId===target.conversationId&&
      event.kind==='turn.completed'&&event.payload.status==='completed')),{timeout:15000})
    assert.deepEqual(original.nativePrompts().map(text=>text.split('\n').at(-1)),['Keep this message','After the upgrade'])
    assert.deepEqual(alternate.nativePrompts(),['Other profile'])
  }finally{
    for(const {store,chats} of [original,alternate]){
      await chats.disconnectSession(target.sessionId!)
      await chats.close()
      store.close()
    }
  }

  const pickerFile = join(dir,'picker.sqlite')
  copyFileSync(join(dir,backups[0]),pickerFile)
  const picker = new DatabaseSync(pickerFile)
  picker.exec(`ALTER TABLE chat_sessions ADD COLUMN effort TEXT;
    UPDATE chat_sessions SET effort='high' WHERE id='main';
    CREATE TABLE agent_handoffs (id TEXT PRIMARY KEY,session_id TEXT NOT NULL,conversation TEXT NOT NULL,source TEXT NOT NULL,destination TEXT NOT NULL,
      start_seq INTEGER NOT NULL,end_seq INTEGER NOT NULL,requested_thread TEXT,access_mode TEXT NOT NULL,
      state TEXT NOT NULL,reviewed TEXT,thread TEXT,receipt TEXT,selected_model TEXT,selected_effort TEXT,mode TEXT,turn_id TEXT);
    INSERT INTO agent_handoffs(id,session_id,conversation,source,destination,start_seq,end_seq,access_mode,state,thread,selected_model,selected_effort,mode,turn_id)
      SELECT 'pending','child','third','claude','codex',0,MAX(sequence),'full-access','sending','codex-thread','gpt','low','history','sent'
      FROM events WHERE json_extract(target,'$.conversationId')='third';
    INSERT INTO agent_handoffs(id,session_id,conversation,source,destination,start_seq,end_seq,access_mode,state,thread,selected_model,selected_effort,mode,turn_id)
      SELECT 'stale',session_id,conversation,source,destination,0,end_seq-1,access_mode,'uncertain',thread,selected_model,selected_effort,mode,turn_id
      FROM agent_handoffs WHERE id='pending';`)
  picker.close()
  const updatedPicker = new Store(pickerFile,scope.environmentId)
  const pickerChats=chatsFor(updatedPicker,{codex(_cwd,_emit,permissions){
    assert.equal(permissions.mode,'ask-for-approval')
    return {
      running:false,async open(thread){assert.equal(thread,'codex-thread');return thread},
      async send(){assert.fail('Conferir um handoff migra o recibo sem reenviar contexto')},
      async findHandoffReceipt(thread,marker,turn){
        assert.deepEqual([thread,marker,turn],['codex-thread','Mirai handoff pending\n','sent'])
        return 'sent'
      },
      history:async()=>[],interrupt:async()=>{},close:()=>{},setAccess:()=>{},toolResult:()=>{},
      models:async()=>[],commands:async()=>[],setModel:async()=>{},
    }
  }})
  try {
    assert.equal(pickerChats.session(full).effort,'high')
    const target={...scope,sessionId:child.sessionId,conversationId:child.conversationId}
    assert.deepEqual(await dispatch(updatedPicker,command('handoff.check',target,{id:'stale'})),{id:'stale',state:'uncertain'})
    assert.deepEqual(await dispatch(updatedPicker,command('handoff.check',target,{id:'pending'})),{id:'pending',state:'delivered'})
    const session=pickerChats.session(target)
    assert.deepEqual([session.provider,session.model,session.effort],['codex','gpt','low'])
  } finally { pickerChats.close(); updatedPicker.close() }

  // A failure after rebuilding the tables must leave the original version and session rows in place.
  const invalid = join(dir,'invalid.sqlite')
  copyFileSync(join(dir,backups[0]),invalid)
  const foreignKeyError = new DatabaseSync(invalid,{enableForeignKeyConstraints:false})
  foreignKeyError.exec("CREATE TABLE orphan (session TEXT REFERENCES chat_sessions(id)); INSERT INTO orphan VALUES('missing')")
  foreignKeyError.close()
  assert.throws(()=>new Store(invalid,scope.environmentId),{issue:{code:'incompatibleDatabaseVersion',args:[]}})
  const afterFailure = new DatabaseSync(invalid,{readOnly:true})
  try {
    assert.equal(afterFailure.prepare('PRAGMA user_version').get()?.user_version,1)
    assert.equal(afterFailure.prepare('SELECT delegation FROM chat_sessions WHERE id=?').get('child')?.delegation,'job')
    assert.equal(afterFailure.prepare('SELECT COUNT(*) AS n FROM assignments').get()?.n,1)
  } finally { afterFailure.close() }
})

function profileV2(file: string) {
  const v2 = new DatabaseSync(file)
  v2.exec(`PRAGMA journal_mode=WAL;
    PRAGMA user_version=2;
    CREATE TABLE environment (id TEXT PRIMARY KEY);
    CREATE TABLE operations (id TEXT PRIMARY KEY, request TEXT NOT NULL, result TEXT NOT NULL);
    CREATE TABLE events (sequence INTEGER PRIMARY KEY AUTOINCREMENT, operation_id TEXT NOT NULL, target TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL);
    CREATE TABLE chat_sessions (id TEXT PRIMARY KEY);
    CREATE TABLE native_conversations (session_id TEXT NOT NULL REFERENCES chat_sessions(id), thread_id TEXT NOT NULL);
    CREATE TABLE workspace_tabs (workspace_id TEXT PRIMARY KEY, tabs TEXT NOT NULL, selected TEXT);
    INSERT INTO environment VALUES('local');
    INSERT INTO chat_sessions VALUES('session');
    INSERT INTO native_conversations VALUES('session','native');
    INSERT INTO workspace_tabs VALUES('activity','[{"kind":"session","target":{"sessionId":"session"}}]','session');
    INSERT INTO events VALUES(1,'chat','{"environmentId":"local","workspaceId":"activity","sessionId":"session","conversationId":"chat"}','chat.message','{"role":"user","text":"texto do WAL"}');`)
  return v2
}

test('Abre perfil novo com o esquema atual', t => {
  const dir = mkdtempSync(join(tmpdir(),'mirai-view-new-'))
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  const store = new Store(join(dir,'mirai.sqlite'),'local')
  try {
    assert.equal(store.sql.prepare('PRAGMA user_version').get()?.user_version,4)
    assert.equal(store.sql.prepare("SELECT name FROM sqlite_schema WHERE name='session_view_transitions'").get(),undefined)
    assert.equal(store.sql.prepare("SELECT name FROM sqlite_schema WHERE name='native_history_receipts'").get(),undefined)
    assert.equal(store.sql.prepare('PRAGMA quick_check').get()?.quick_check,'ok')
  } finally { store.close() }
  assert.equal(readdirSync(dir).some(name=>name.endsWith('.bak')),false)
})

test('Migra v2 com histórico no WAL sem repetir backup', t => {
  const dir = mkdtempSync(join(tmpdir(),'mirai-view-v2-'))
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  const file = join(dir,'mirai.sqlite')
  const v2 = profileV2(file)
  try {
    for (let i=0; i<2; i++) {
      const store = new Store(file,'local')
      try {
        assert.equal(store.sql.prepare('PRAGMA user_version').get()?.user_version,4)
        assert.equal(store.events(0)[0].payload.text,'texto do WAL')
        assert.equal(store.sql.prepare('SELECT thread_id FROM native_conversations').get()?.thread_id,'native')
        assert.equal(store.sql.prepare('SELECT selected FROM workspace_tabs').get()?.selected,'session')
        assert.deepEqual(store.sql.prepare('PRAGMA foreign_key_check').all(),[])
      } finally { store.close() }
    }
  } finally { v2.close() }
  const backups = readdirSync(dir).filter(name=>name.endsWith('.bak'))
  assert.equal(backups.length,1)
  assert.match(backups[0],/^mirai\.sqlite\.schema-2-/)
  const backup = new DatabaseSync(join(dir,backups[0]),{readOnly:true})
  try {
    assert.equal(backup.prepare('PRAGMA user_version').get()?.user_version,2)
    assert.equal(backup.prepare("SELECT json_extract(payload,'$.text') AS text FROM events").get()?.text,'texto do WAL')
  } finally { backup.close() }
})

function profileV3(file:string){
  const sql=profileV2(file)
  const target={environmentId:'local',workspaceId:'activity',sessionId:'session',conversationId:'chat'}
  const open=command('session.viewTerminal',target,{},'open-terminal')
  const send=command('chat.send',target,{text:'Mensagem registrada'},'send-chat')
  const redirect=command('chat.send',target,{text:'/terminal-setup'},'redirect-chat')
  const sendQueued=command('chat.queue.sendNow',target,{id:'queued'},'redirect-queue')
  sql.exec(`PRAGMA user_version=3;
    CREATE TABLE session_view_transitions (session_id TEXT REFERENCES chat_sessions(id), phase TEXT NOT NULL);
    CREATE TABLE native_history_receipts (sequence INTEGER REFERENCES events(sequence));
    INSERT INTO session_view_transitions VALUES('session','terminal');`)
  const event=sql.prepare('INSERT INTO events(operation_id,target,kind,payload) VALUES(?,?,?,?)')
  event.run(open.operationId,JSON.stringify(target),'session.view.changed',JSON.stringify({view:'terminal'}))
  const imported=event.run('import-terminal',JSON.stringify(target),'chat.message',
    JSON.stringify({role:'user',text:'Mensagem já importada',source:'terminal'})).lastInsertRowid
  sql.prepare('INSERT INTO native_history_receipts VALUES(?)').run(imported)
  const receipt=sql.prepare('INSERT INTO operations VALUES(?,?,?)')
  receipt.run(open.operationId,JSON.stringify(open),JSON.stringify({view:'terminal'}))
  receipt.run(send.operationId,JSON.stringify(send),JSON.stringify({accepted:true}))
  receipt.run(redirect.operationId,JSON.stringify(redirect),JSON.stringify({route:'terminal'}))
  receipt.run(sendQueued.operationId,JSON.stringify(sendQueued),JSON.stringify({route:'terminal'}))
  return {sql,target,send,redirect,sendQueued}
}

test('Migra perfil v3 e mantém as mensagens já importadas', async t=>{
  const dir=mkdtempSync(join(tmpdir(),'mirai-profile-v3-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'mirai.sqlite')
  const {sql,target,send,redirect,sendQueued}=profileV3(file)
  sql.close()
  for(let i=0;i<2;i++){
    const store=new Store(file,'local')
    try{
      assert.equal(store.sql.prepare('PRAGMA user_version').get()?.user_version,4)
      assert.deepEqual(store.sql.prepare(`SELECT name FROM sqlite_schema
        WHERE name IN ('session_view_transitions','native_history_receipts')`).all(),[])
      assert.deepEqual(store.events(0).map(event=>[event.sequence,event.kind,event.payload.text]),[
        [1,'chat.message','texto do WAL'],[3,'chat.message','Mensagem já importada'],
      ])
      assert.equal(store.sql.prepare('SELECT thread_id FROM native_conversations').get()?.thread_id,'native')
      assert.equal(store.sql.prepare('SELECT selected FROM workspace_tabs').get()?.selected,'session')
      assert.deepEqual(store.receipt(send),{accepted:true})
      assert.equal(store.receipt(redirect),undefined)
      assert.equal(store.receipt(sendQueued),undefined)
      for(const action of ['session.view','session.viewTerminal','session.viewChat'])
        await assert.rejects(dispatch(store,command(action,target)),{issue:{code:'unknownCommand',args:[action]}})
      assert.deepEqual(store.sql.prepare('PRAGMA foreign_key_check').all(),[])
    }finally{store.close()}
  }
  const backups=readdirSync(dir).filter(name=>name.endsWith('.bak'))
  assert.equal(backups.length,1)
  assert.match(backups[0],/^mirai\.sqlite\.schema-3-/)
  const backup=new DatabaseSync(join(dir,backups[0]),{readOnly:true})
  try{
    assert.equal(backup.prepare('PRAGMA user_version').get()?.user_version,3)
    assert.equal(backup.prepare('SELECT phase FROM session_view_transitions').get()?.phase,'terminal')
  }finally{backup.close()}
})

test('Reverte a migração v3 quando a remoção dos eventos falha', t=>{
  const dir=mkdtempSync(join(tmpdir(),'mirai-profile-v3-failure-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'mirai.sqlite')
  const {sql}=profileV3(file)
  try{
    sql.exec(`CREATE TRIGGER block_event_delete BEFORE DELETE ON events
      BEGIN SELECT RAISE(ABORT,'falha simulada'); END;`)
  }finally{sql.close()}
  assert.throws(()=>new Store(file,'local'),/falha simulada/)
  const after=new DatabaseSync(file,{readOnly:true})
  try{
    assert.equal(after.prepare('PRAGMA user_version').get()?.user_version,3)
    assert.equal(after.prepare('SELECT phase FROM session_view_transitions').get()?.phase,'terminal')
    assert.equal(after.prepare('SELECT sequence FROM native_history_receipts').get()?.sequence,3)
    assert.equal(after.prepare("SELECT sequence FROM events WHERE kind='session.view.changed'").get()?.sequence,2)
  }finally{after.close()}
  assert.equal(readdirSync(dir).filter(name=>name.endsWith('.bak')).length,1)
})
