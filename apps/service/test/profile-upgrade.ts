import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test, {type TestContext} from 'node:test'
import { command, tabKey, type Data, type Target } from '@mirai/contracts'
import { chatsFor, dispatch } from '../src/commands'
import { AcpxConversation } from '../src/providers/acpx'
import type { ProviderRegistry } from '../src/providers/provider'
import { Store } from '../src/storage/database'
import { migrateProfile } from '../src/storage/migrateProfile'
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
  try { assert.equal(reopened.sql.prepare('PRAGMA user_version').get()?.user_version,5) }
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
    CREATE TABLE chat_sessions (id TEXT PRIMARY KEY, title TEXT NOT NULL, title_suggestion TEXT);
    CREATE TABLE native_conversations (session_id TEXT NOT NULL REFERENCES chat_sessions(id), thread_id TEXT NOT NULL);
    CREATE TABLE archived_workspaces (workspace_id TEXT PRIMARY KEY, archived_at INTEGER NOT NULL);
    INSERT INTO archived_workspaces VALUES('activity',123);
    CREATE TABLE workspace_tabs (workspace_id TEXT PRIMARY KEY, tabs TEXT NOT NULL, selected TEXT);
    INSERT INTO environment VALUES('local');
    INSERT INTO chat_sessions VALUES('session','Sessão 1',NULL);
    INSERT INTO native_conversations VALUES('session','native');
    INSERT INTO workspace_tabs VALUES('activity','[{"kind":"session","target":{"sessionId":"session"}}]','session');
    INSERT INTO events VALUES(1,'chat','{"environmentId":"local","workspaceId":"activity","sessionId":"session","conversationId":"chat"}','chat.message','{"role":"user","text":"texto do WAL"}');`)
  return v2
}

test('Abre perfil novo com o esquema atual', t => {
  const dir = mkdtempSync(join(tmpdir(),'mirai-profile-new-'))
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  const store = new Store(join(dir,'mirai.sqlite'),'local')
  try {
    assert.equal(store.sql.prepare('PRAGMA user_version').get()?.user_version,5)
    assert.equal(store.sql.prepare('PRAGMA quick_check').get()?.quick_check,'ok')
  } finally { store.close() }
  assert.equal(readdirSync(dir).some(name=>name.endsWith('.bak')),false)
})

test('Migra o perfil da v0.5.1 com histórico no WAL e reabre sem outro backup', t => {
  const dir = mkdtempSync(join(tmpdir(),'mirai-profile-v2-'))
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  const file = join(dir,'mirai.sqlite')
  const v2 = profileV2(file)
  let generation:unknown
  try {
    for (let i=0; i<2; i++) {
      const store = new Store(file,'local')
      try {
        assert.equal(store.sql.prepare('PRAGMA user_version').get()?.user_version,5)
        assert.equal(store.events(0)[0].payload.text,'texto do WAL')
        assert.equal(store.sql.prepare('SELECT thread_id FROM native_conversations').get()?.thread_id,'native')
        const archived=store.sql.prepare('SELECT archived_at,expires_at,generation FROM archived_workspaces').get()!
        assert.equal(archived.archived_at,123)
        assert.equal(archived.expires_at,null)
        assert.match(String(archived.generation),/^[a-f0-9]{32}$/)
        if (i===0) generation=archived.generation
        else assert.equal(archived.generation,generation)
        assert.equal(store.sql.prepare('SELECT layout FROM workspace_tabs').get()?.layout,null)
        assert.equal(store.sql.prepare('SELECT selected FROM workspace_tabs').get()?.selected,'session')
        assert.deepEqual(store.sql.prepare('PRAGMA foreign_key_check').all(),[])
      } finally { store.close() }
    }
  } finally { v2.close() }
  const backups = readdirSync(dir).filter(name=>name.endsWith('.bak') || name.endsWith('.pending'))
  assert.equal(backups.length,1)
  assert.match(backups[0],/schema-2-.*\.bak$/)
  const backup = new DatabaseSync(join(dir,backups[0]),{readOnly:true})
  try {
    assert.equal(backup.prepare('PRAGMA user_version').get()?.user_version,2)
    assert.equal(backup.prepare("SELECT json_extract(payload,'$.text') AS text FROM events").get()?.text,'texto do WAL')
    assert.equal(backup.prepare('SELECT thread_id FROM native_conversations').get()?.thread_id,'native')
    assert.equal(backup.prepare('SELECT selected FROM workspace_tabs').get()?.selected,'session')
  } finally { backup.close() }
})

test('Reconhece apenas o perfil 4 de desenvolvimento e preserva o backup', t => {
  const dir = mkdtempSync(join(tmpdir(), 'mirai-dev4-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'mirai.sqlite')
  const db = new DatabaseSync(file)
  const ddl = readFileSync('apps/service/test/fixtures/schema-v2.sql', 'utf8')
    .replace(/CREATE TABLE (deleted_workspaces|retired_operations).*;/g, '')
    .replace('CREATE TABLE chat_sessions', 'CREATE TABLE "chat_sessions"')
    .replace('error TEXT, error_issue TEXT, path TEXT, branch TEXT,', 'error TEXT, path TEXT, branch TEXT, error_issue TEXT,')
  const tables = ddl.indexOf('CREATE TABLE')
  db.exec(ddl.slice(tables) + ddl.slice(0, tables))
  db.exec("INSERT INTO environment VALUES ('local'); PRAGMA user_version=4; CREATE TABLE future(id TEXT)")
  db.close()
  assert.throws(() => new Store(file,'local'), {issue:{code:'incompatibleDatabaseVersion',args:[]}})
  const known = new DatabaseSync(file)
  known.exec('DROP TABLE future')
  known.close()
  const store = new Store(file,'local')
  try { assert.equal(store.sql.prepare('PRAGMA user_version').get()?.user_version, 5) }
  finally { store.close() }
  const backups = readdirSync(dir).filter(name => name.includes('.schema-4-'))
  assert.equal(backups.length, 1)
  const backup = new DatabaseSync(join(dir, backups[0]), {readOnly:true})
  try { assert.equal(backup.prepare('PRAGMA user_version').get()?.user_version, 4) }
  finally { backup.close() }
})

/** Build a v2 profile with the historical DDL and operation/event shapes. */
function namingProfile(t: TestContext) {
  const dir=mkdtempSync(join(tmpdir(),'mirai-naming-upgrade-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'mirai.sqlite'), legacy=new DatabaseSync(file)
  const ddl=readFileSync('apps/service/test/fixtures/schema-v2.sql','utf8'), tables=ddl.indexOf('CREATE TABLE')
  legacy.exec(ddl.slice(tables)+ddl.slice(0,tables))
  legacy.exec("PRAGMA user_version=2; PRAGMA journal_mode=WAL; INSERT INTO environment VALUES('local')")
  t.after(()=>{if(legacy.isOpen)legacy.close()})
  function add(id:string,title:string,suggestion:string|null,decision?:string,explicit=false,renamed?:string){
    const target={environmentId:'local',workspaceId:'activity',sessionId:id,conversationId:id+'-chat'}
    const request=command(explicit?'session.createFromSession':'workspace.create',{environmentId:'local',workspaceId:'activity'},
      {title},'create-'+id)
    legacy.prepare('INSERT INTO operations VALUES(?,?,?)').run(request.operationId,JSON.stringify(request),JSON.stringify({target}))
    legacy.prepare('INSERT INTO chat_sessions(id,workspace,conversation,cwd,title,accessMode,title_suggestion) VALUES(?,?,?,?,?,?,?)')
      .run(id,'activity',target.conversationId,dir,renamed??title,'full-access',suggestion)
    const event=(kind:string,payload:Data)=>legacy.prepare('INSERT INTO events(operation_id,target,kind,payload) VALUES(?,?,?,?)')
      .run(request.operationId,JSON.stringify(target),kind,JSON.stringify(payload))
    event('session.opened',{title,cwd:dir,accessMode:'full-access'})
    event('chat.message',{role:'user',text:'Histórico de '+id})
    if(suggestion)event('session.titleSuggested',{title:suggestion})
    if(decision)event('session.titleDecided',{decision})
    if(renamed)event('session.renamed',{title:renamed})
    return target
  }
  return {dir,file,legacy,add}
}

// The numbered session, assignment and terminal adoption paths recorded by v0.3/v0.4.
function legacyNamedSessions(t:TestContext,sourceVersion:1|2) {
  const dir=mkdtempSync(join(tmpdir(),'mirai-v1-naming-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'mirai.sqlite'),sql=new DatabaseSync(file)
  const scope={environmentId:'local',workspaceId:'activity'}
  const parent={...scope,sessionId:'parent',conversationId:'main'}
  const child={...scope,sessionId:'assignment',conversationId:'assigned',delegationId:'job'}
  const adopted={...scope,sessionId:'adopted',conversationId:'adopted-chat'}
  try{
    sql.exec(`PRAGMA user_version=1;
      CREATE TABLE environment (id TEXT PRIMARY KEY);
      INSERT INTO environment VALUES ('local');
      CREATE TABLE operations (id TEXT PRIMARY KEY,request TEXT NOT NULL,result TEXT NOT NULL);
      CREATE TABLE events (sequence INTEGER PRIMARY KEY AUTOINCREMENT, operation_id TEXT NOT NULL,target TEXT NOT NULL,kind TEXT NOT NULL,payload TEXT NOT NULL);
      CREATE TABLE chat_sessions (id TEXT PRIMARY KEY,workspace TEXT NOT NULL,conversation TEXT NOT NULL UNIQUE,
        cwd TEXT NOT NULL,title TEXT NOT NULL,role TEXT NOT NULL,parent TEXT REFERENCES chat_sessions(id),delegation TEXT UNIQUE,
        thread_id TEXT,accessMode TEXT NOT NULL,model TEXT,display_locale TEXT NOT NULL DEFAULT 'en',
        title_suggestion TEXT,access_source TEXT NOT NULL DEFAULT 'explicit',access_sequence INTEGER NOT NULL DEFAULT 0,
        ended_at INTEGER,provider TEXT NOT NULL DEFAULT 'claude');
      CREATE TABLE assignments (id TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES chat_sessions(id));
      INSERT INTO chat_sessions(id,workspace,conversation,cwd,title,role,parent,delegation,accessMode)
        VALUES('parent','activity','main','.','Sessão 1','independent',NULL,NULL,'full-access'),
        ('assignment','activity','assigned','.','Sessão 17','additional','parent','job','full-access'),
        ('adopted','activity','adopted-chat','.','Sessão 23','branch',NULL,NULL,'full-access');
      INSERT INTO assignments VALUES('job','assignment')`)
    const operations=[
      [command('workspace.create',scope,{title:'Sessão 1'},'create'),parent,'Sessão 1','independent'],
      [command('assignment.start',parent,{title:'Sessão 17',instruction:'Investigar a busca'},'job'),child,'Sessão 17','additional'],
      [command('chat.adopt',scope,{terminalId:'terminal'},'adopt'),adopted,'Sessão 23','branch'],
    ] as const
    for(const [request,target,title,role] of operations){
      sql.prepare('INSERT INTO operations VALUES(?,?,?)').run(request.operationId,JSON.stringify(request),JSON.stringify({target}))
      const add=sql.prepare('INSERT INTO events(operation_id,target,kind,payload) VALUES(?,?,?,?)')
      add.run(request.operationId,JSON.stringify(target),'session.opened',JSON.stringify({title,role,cwd:'.',accessMode:'full-access'}))
      add.run(request.operationId,JSON.stringify(target),'chat.message',JSON.stringify({role:'user',text:'Histórico '+target.sessionId}))
    }
    if(sourceVersion===2) {
      // Simulate the historical v1→v2 upgrade so the role and delegation metadata are already gone.
      sql.exec('PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE')
      migrateProfile(sql)
      sql.exec('PRAGMA user_version=2; COMMIT')
    }
  }finally{sql.close()}
  return {file,dir,parent,child,adopted}
}

test('NAME-07 AC-07 migração preserva nomes explícitos, decisões, identidade e histórico',t=>{
  const {file,add}=namingProfile(t)
  const explicit=add('explicit','Sessão 1',null,undefined,true)
  const accepted=add('accepted','Sessão 2','','accept',false,'Busca de chats')
  const dismissed=add('dismissed','Sessão 3','','dismiss')
  const edited=add('edited','Sessão 4','','edit',false,'Sessão 4')
  const manual=add('manual','Sessão 5','',undefined,false,'Sessão 5')
  const store=new Store(file,'local')
  try {
    const sessions=projectSessions(store.events(0),'en')
    for(const [target,title,origin] of [[explicit,'Sessão 1',0],[accepted,'Busca de chats',0],[dismissed,'Session 3',1],
      [edited,'Sessão 4',0],[manual,'Sessão 5',0]] as const){
      const row=store.sql.prepare('SELECT title_is_default,title_suggestion FROM chat_sessions WHERE id=?').get(target.sessionId)
      assert.deepEqual({...row},{title_is_default:origin,title_suggestion:''})
      const session=sessions.find(s=>s.target.sessionId===target.sessionId)!
      assert.deepEqual(session.target,target)
      assert.equal(session.title,title)
      assert.equal(session.events[0].payload.text,'Histórico de '+target.sessionId)
      assert.equal(session.titleOffer,undefined)
    }
  }finally{store.close()}
  for(const version of [1,2] as const){
    const {file,dir,parent,child,adopted}=legacyNamedSessions(t,version)
    const migrated=new Store(file,'local')
    try{
      assert.equal(migrated.sql.prepare('PRAGMA user_version').get()?.user_version,5)
      const events=migrated.events(0,2048)
      const sessions=projectSessions(events,'en')
      for(const [target,storedTitle,projectedTitle,origin,suggestion] of [
        [parent,'Sessão 1','Session 1',1,null],
        [child,'Sessão 17','Sessão 17',0,''],
        [adopted,'Sessão 23','Sessão 23',0,''],
      ] as const){
        const row=migrated.sql.prepare('SELECT title,title_is_default,title_suggestion FROM chat_sessions WHERE id=?').get(target.sessionId)
        assert.deepEqual({...row},{title:storedTitle,title_is_default:origin,title_suggestion:suggestion})
        const session=sessions.find(s=>s.target.sessionId===target.sessionId)!
        assert.equal(session.target.conversationId,target.conversationId)
        assert.equal(session.title,projectedTitle)
        assert.equal(session.titleOffer,undefined)
        assert.equal(session.events[0].payload.text,'Histórico '+target.sessionId)
        const opening=events.find(e=>e.kind==='session.opened'&&e.target.sessionId===target.sessionId)!
        assert.equal(opening.payload.titleIsDefault,origin===1)
        assert.equal(opening.payload.defaultTitleNumber,origin===1?1:undefined)
      }
      assert.deepEqual(migrated.sql.prepare('PRAGMA foreign_key_check').all(),[])
    }finally{migrated.close()}
    assert.equal(readdirSync(dir).filter(name=>name.includes(`.schema-${version}-`)&&name.endsWith('.bak')).length,1)
  }
})

test('NAME-07 AC-08 migração retira sugestão mecânica pendente e preserva evento',t=>{
  const {file,add}=namingProfile(t)
  const target=add('pending','Sessão 1','Palavras antigas')
  const store=new Store(file,'local')
  try{
    const row=store.sql.prepare('SELECT title,title_is_default,title_suggestion FROM chat_sessions').get()
    assert.deepEqual({...row},{title:'Sessão 1',title_is_default:1,title_suggestion:null})
    assert.equal(store.events(0).find(e=>e.kind==='session.titleSuggested')?.payload.title,'Palavras antigas')
    assert.equal(projectSessions(store.events(0),'en').find(s=>s.target.sessionId===target.sessionId)?.titleOffer,undefined)
  }finally{store.close()}
})

test('NAME-07 AC-09 migração deixa sessões padrão sem decisão elegíveis mesmo após uso anterior',t=>{
  const {file,add}=namingProfile(t)
  add('unused','Sessão 1',null)
  add('used','Sessão 2','')
  const store=new Store(file,'local')
  try{
    assert.deepEqual(store.sql.prepare('SELECT title_is_default,title_suggestion FROM chat_sessions ORDER BY id').all().map(row=>({...row})),
      [{title_is_default:1,title_suggestion:null},{title_is_default:1,title_suggestion:null}])
  }finally{store.close()}
})

test('NAME-07 AC-10 reabertura mantém decisões gravadas depois da atualização',t=>{
  const {file,dir,add}=namingProfile(t)
  add('pending','Sessão 1','Sugestão antiga')
  const store=new Store(file,'local')
  const offer=JSON.stringify({id:'new-offer',turnId:'turn',conversationId:'pending-chat',names:['Busca de chats']})
  try{store.sql.prepare('UPDATE chat_sessions SET title_suggestion=?').run(offer)}finally{store.close()}
  const reopen=new Store(file,'local')
  try{
    assert.equal(reopen.sql.prepare('SELECT title_suggestion FROM chat_sessions').get()?.title_suggestion,offer)
    reopen.sql.exec("UPDATE chat_sessions SET title='Escolhido',title_is_default=0,title_suggestion=''")
  }finally{reopen.close()}
  const final=new Store(file,'local')
  try{
    assert.deepEqual({...final.sql.prepare('SELECT title,title_is_default,title_suggestion FROM chat_sessions').get()},
      {title:'Escolhido',title_is_default:0,title_suggestion:''})
  }finally{final.close()}
  assert.equal(readdirSync(dir).filter(name=>name.endsWith('.bak')).length,1)
})

test('NAME-EDGE-07 falha de migração restaura esquema 2 e dados no WAL da origem',t=>{
  const {file,dir,legacy,add}=namingProfile(t)
  add('pending','Sessão 1','Sugestão antiga')
  legacy.exec(`CREATE TRIGGER prevent_title_migration BEFORE UPDATE OF payload ON events BEGIN
    SELECT RAISE(ABORT,'migration failure'); END`)
  assert.throws(()=>new Store(file,'local'),/migration failure/)
  assert.equal(legacy.prepare('PRAGMA user_version').get()?.user_version,2)
  assert.equal(legacy.prepare("SELECT 1 FROM pragma_table_info('chat_sessions') WHERE name='title_is_default'").get(),undefined)
  assert.equal(legacy.prepare('SELECT title_suggestion FROM chat_sessions').get()?.title_suggestion,'Sugestão antiga')
  const backupName=readdirSync(dir).find(name=>name.endsWith('.bak'))!
  assert.match(backupName,/schema-2-.*\.bak$/)
  const backup=new DatabaseSync(join(dir,backupName),{readOnly:true})
  try{
    assert.equal(backup.prepare('PRAGMA user_version').get()?.user_version,2)
    assert.equal(backup.prepare("SELECT json_extract(payload,'$.text') AS text FROM events WHERE kind='chat.message'").get()?.text,
      'Histórico de pending')
    assert.equal(backup.prepare('SELECT title_suggestion FROM chat_sessions').get()?.title_suggestion,'Sugestão antiga')
  }finally{backup.close()}
})

test('Perfil 3 preserva a seleção por evento e descarta a projeção apenas após backup',t=>{
  const dir=mkdtempSync(join(tmpdir(),'mirai-navigation-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'mirai.sqlite')
  const source=new DatabaseSync(file)
  const ddl=readFileSync('apps/service/test/fixtures/schema-v3.sql','utf8')
  const tables=ddl.indexOf('CREATE TABLE')
  source.exec(ddl.slice(tables)+ddl.slice(0,tables))
  source.exec("PRAGMA user_version=3; PRAGMA journal_mode=WAL; INSERT INTO environment VALUES('local'); INSERT INTO navigation VALUES(1,'a')")
  const target={environmentId:'local',workspaceId:'a'}
  source.prepare("INSERT INTO events(operation_id,target,kind,payload) VALUES('op',?,'navigation.selected','{}')").run(JSON.stringify(target))
  try {
    for(let i=0;i<2;i++){
      const store=new Store(file,'local')
      try {
        assert.equal(store.sql.prepare('PRAGMA user_version').get()?.user_version,5)
        assert.equal(store.sql.prepare("SELECT 1 FROM sqlite_schema WHERE name='navigation'").get(),undefined)
        assert.deepEqual(store.events(0)[0].target,target)
        assert.equal(store.sql.prepare('PRAGMA foreign_key_check').get(),undefined)
      } finally { store.close() }
    }
  } finally {source.close()}
  const backups=readdirSync(dir).filter(name=>name.includes('.schema-3-'))
  assert.equal(backups.length,1)
  const backup=new DatabaseSync(join(dir,backups[0]),{readOnly:true})
  try {
    assert.equal(backup.prepare('SELECT workspace_id FROM navigation').get()?.workspace_id,'a')
    assert.equal(backup.prepare('SELECT count(*) AS n FROM events').get()?.n,1)
  } finally {backup.close()}
})

test('A migração preserva saídas de ferramentas e separa itens homônimos por sessão', t=>{
  const dir=mkdtempSync(join(tmpdir(),'mirai-outputs-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'mirai.sqlite')
  const source=new DatabaseSync(file)
  source.exec(`PRAGMA user_version=3;
    CREATE TABLE environment(id TEXT PRIMARY KEY);
    INSERT INTO environment VALUES('local');
    CREATE TABLE events(sequence INTEGER PRIMARY KEY,operation_id TEXT,kind TEXT,target TEXT,payload TEXT);
    CREATE TABLE operations(id TEXT PRIMARY KEY,request TEXT,result TEXT);
    CREATE TABLE chat_sessions(id TEXT PRIMARY KEY);
    INSERT INTO chat_sessions VALUES('a'),('b');
    CREATE TABLE chat_outputs (item_id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES chat_sessions(id), output TEXT NOT NULL, cut INTEGER NOT NULL);
    INSERT INTO chat_outputs VALUES('same','a','first',1);
    ALTER TABLE chat_outputs ADD COLUMN unknown TEXT DEFAULT 'preserve'`)
  source.close()
  const store=new Store(file,'local')
  try {
    assert.equal(store.sql.prepare('SELECT unknown FROM chat_outputs_legacy').get()?.unknown,'preserve')
    store.sql.exec("INSERT INTO chat_outputs VALUES('b','same','second',0)")
    assert.deepEqual(store.sql.prepare('SELECT * FROM chat_outputs ORDER BY session_id').all().map(row=>({...row})),[
      {session_id:'a',item_id:'same',output:'first',cut:1},
      {session_id:'b',item_id:'same',output:'second',cut:0},
    ])
  } finally {store.close()}
  const reopened=new Store(file,'local')
  try {
    assert.equal(reopened.sql.prepare('SELECT count(*) AS n FROM chat_outputs').get()?.n,2)
    assert.equal(reopened.sql.prepare('SELECT unknown FROM chat_outputs_legacy').get()?.unknown,'preserve')
  } finally {reopened.close()}
})

test('Perfil 3 parcial completa sessões, passagens e catálogo na atualização', t=>{
  const dir=mkdtempSync(join(tmpdir(),'mirai-columns-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'mirai.sqlite')
  const source=new DatabaseSync(file)
  source.exec(`PRAGMA user_version=3;
    CREATE TABLE environment(id TEXT PRIMARY KEY);
    INSERT INTO environment VALUES('local');
    CREATE TABLE events(sequence INTEGER PRIMARY KEY,operation_id TEXT,kind TEXT,target TEXT,payload TEXT);
    CREATE TABLE operations(id TEXT PRIMARY KEY,request TEXT,result TEXT);
    CREATE TABLE chat_sessions(id TEXT PRIMARY KEY,model TEXT);
    INSERT INTO chat_sessions VALUES('a','custom');
    CREATE TABLE agent_handoffs(id TEXT PRIMARY KEY,mode TEXT);
    INSERT INTO agent_handoffs VALUES('b','history');
    CREATE TABLE native_session_tool_catalogs(conversation TEXT);
    INSERT INTO native_session_tool_catalogs VALUES('c')`)
  source.close()
  const store=new Store(file,'local')
  try {
    const session=store.sql.prepare('SELECT model,effort,display_locale,title_suggestion,title_is_default FROM chat_sessions').get()
    assert.deepEqual({...session},{model:'custom',effort:null,display_locale:'en',title_suggestion:null,title_is_default:0})
    const handoff=store.sql.prepare('SELECT mode,baseline,selected_model,selected_effort,selected_label,turn_id FROM agent_handoffs').get()
    assert.deepEqual({...handoff},{mode:'history',baseline:null,selected_model:null,selected_effort:null,selected_label:null,turn_id:null})
    assert.equal(store.sql.prepare('SELECT version FROM native_session_tool_catalogs').get()?.version,1)
  } finally {store.close()}
})
