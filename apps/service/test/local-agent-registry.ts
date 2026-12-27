import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdtemp,mkdir,readFile,realpath,rm,writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import test, { type TestContext } from 'node:test'
import { command,skillReference,type CodexSkill,type Data,type Event,type Target } from '@mirai/contracts'
import { discover,LineClient } from '../src/client'
import { chatsFor,dispatch } from '../src/commands'
import { Store } from '../src/storage/database'

const providers={codex:'@openai/codex',claude:'@anthropic-ai/claude-code',copilot:'@github/copilot',opencode:'@opencode/cli'}
type ProviderId=keyof typeof providers
const scope={environmentId:'test'}
const env=(t:TestContext,key:string,value:string)=>{
  const old=process.env[key]
  process.env[key]=value
  t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old})
}

function quote(value:string){return "'"+value.replaceAll("'","'\"'\"'")+"'"}
async function installFixture(root:string,provider:ProviderId){
  const claude=provider==='claude'
  const fixture=resolve('apps/service/test/fixtures',claude?'claude-cli.mjs':'agent-cli.mjs')
  const args=claude?['installed']:[provider,provider==='copilot'?'1.0.126':'1.19.6','installed']
  let program:string,entry:string
  if(process.platform==='win32'){
    const pkg=providers[provider],directory=join(root,'node_modules',pkg)
    await mkdir(directory,{recursive:true})
    await writeFile(join(directory,'package.json'),JSON.stringify({name:pkg,bin:{[provider]:'entry.mjs'}}))
    entry=join(directory,'entry.mjs')
    program=join(root,provider+'.cmd')
    await writeFile(program,'@exit /b 1\r\n')
  }else{
    program=join(root,provider)
    entry=join(root,provider+'-entry.mjs')
    await writeFile(program,`#!/bin/sh\nexec ${[process.execPath,entry].map(quote).join(' ')} "$@"\n`,{mode:0o700})
  }
  await writeFile(entry,`
    import {appendFileSync} from 'node:fs'
    import {fileURLToPath} from 'node:url'
    if(process.argv[2]==="auth" && process.argv[3]==="status" && ${JSON.stringify(claude)}){
      console.log(JSON.stringify({loggedIn:true}))
      process.exit(0)
    }
    if(process.argv[2]==="--help" && ${JSON.stringify(provider)}==="copilot"){
      console.log("Usage: copilot --acp --stdio")
      process.exit(0)
    }
    appendFileSync(process.env.MIRAI_TEST_AGENT_TRACE,
      JSON.stringify({provider:${JSON.stringify(provider)},kind:'launch',entry:fileURLToPath(import.meta.url),cwd:process.cwd()})+'\\n')
    process.argv.splice(2,0,...${JSON.stringify(args)})
    await import(${JSON.stringify(pathToFileURL(fixture).href)})
  `)
  return {program,entry}
}

async function localFixture(t:TestContext,provider:ProviderId){
  const root=await mkdtemp(join(tmpdir(),'mirai-registry-'))
  env(t,'MIRAI_WORKSPACE_ROOT',join(root,'activities'))
  env(t,'MIRAI_TEST_AGENT_TRACE',join(root,'protocol.jsonl'))
  env(t,'MIRAI_TEST_AGENT_STATE',root)
  env(t,'COPILOT_HOME',join(root,'copilot-home'))
  const profile=join(root,'claude-profile')
  await mkdir(profile)
  env(t,'CLAUDE_CONFIG_DIR',profile)
  const {program}=await installFixture(root,provider)
  env(t,`MIRAI_${provider.toUpperCase()}_PATH`,program)
  const store=new Store(join(root,'db.sqlite'),scope.environmentId),chats=chatsFor(store)
  t.after(async()=>{chats.close();store.close();await rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:100})})
  const call=(action:string,target:Target,payload:Data={})=>dispatch(store,command(action,target,payload))
  const activity=await call('workspace.create',scope,{title:'Clientes locais',selection:[]})
  const target=(await call('session.create',activity.target as Target,{provider,accessMode:'full-access'})).target as Target
  const records=()=>store.events(0,2048).filter(event=>event.target.sessionId===target.sessionId)
  return {root,path:String(activity.path),target,call,chats,records}
}

test('CODEX-COMPOSER gerencia MCP nos dois modos e envia a origem correta da skill',async t=>{
  env(t,'MIRAI_FIXTURE_CODEX_COMPOSER','1')
  const {call,target,root,records}=await localFixture(t,'codex')
  const panel=(action:string,params:Data={})=>call('chat.codexComposer',target,{action,...params})
  const skills=(await panel('skills.list')).skills as CodexSkill[]
  assert.equal(skills.length,2)
  const personal=skills.find(skill=>skill.scope==='user')!
  const status=await panel('status.read')
  const mcp=await panel('mcp.list')
  const {connectionId,threadId}=mcp.context as Data
  assert.equal(status.threadId,threadId)
  assert.match(JSON.stringify(mcp.servers),/"editable":true/)
  const server={connectionId,name:'fixture'}
  await assert.rejects(panel('mcp.reload',{connectionId:'old'}))
  await assert.rejects(panel('mcp.tool',{...server,tool:'write',arguments:{}}))
  assert.deepEqual((await panel('mcp.tool',{...server,tool:'read',arguments:{}})).contents,[{text:'Fixture read'}])
  assert.deepEqual((await panel('mcp.resource',{...server,uri:'fixture://index'})).contents,[{text:'Fixture read'}])
  await panel('mcp.toggle',{...server,enabled:false})
  assert.match(JSON.stringify((await panel('mcp.list')).servers),/"state":"disabled"/)
  assert.equal(records().filter(event=>event.kind==='chat.message').length,0)
  await call('chat.send',target,{text:'Use a skill '+skillReference(personal.name,personal.path)+' aqui.'})
  await t.waitFor(()=>assert.equal(records().findLast(event=>event.kind==='turn.completed')?.payload.status,'completed'),{timeout:8000})
    .catch(async error=>{
      t.diagnostic(JSON.stringify({events:records().slice(-8),native:await readFile(join(root,'protocol.jsonl'),'utf8')}))
      throw error
    })
  const trace=(await readFile(join(root,'protocol.jsonl'),'utf8')).trim().split('\n').map(line=>JSON.parse(line))
  const inputs=trace.find(row=>row.kind==='inputs').inputs
  assert.deepEqual(inputs.filter((input:Data)=>input.type==='skill'),[{type:'skill',name:personal.name,path:personal.path}])
  assert.ok(inputs.some((input:Data)=>input.type==='text'&&input.text==='Use a skill /design-review aqui.'))
  await call('session.setAccessMode',target,{accessMode:'ask-for-approval'})
  const restricted=await panel('mcp.list')
  const context=restricted.context as Data
  const management={connectionId:context.connectionId,name:'fixture'}
  assert.equal(context.threadId,threadId)
  assert.notEqual(context.connectionId,connectionId)
  assert.match(JSON.stringify(restricted.servers),/"state":"disabled"/)
  await panel('mcp.toggle',{...management,enabled:true})
  await panel('mcp.reload',management)
  assert.match(JSON.stringify((await panel('mcp.list')).servers),/"state":"connected"/)
  await assert.rejects(panel('mcp.tool',{...management,tool:'write',arguments:{}}))
  assert.deepEqual((await panel('mcp.tool',{...management,tool:'read',arguments:{}})).contents,[{text:'Fixture read'}])
  assert.deepEqual((await panel('mcp.resource',{...management,uri:'fixture://index'})).contents,[{text:'Fixture read'}])
  assert.equal((await panel('mcp.login',management)).url,'https://example.invalid/authorize')
  await t.waitFor(()=>assert.ok(records().some(event=>event.kind==='chat.codexComposer.changed'&&event.payload.login==='complete')))
  const managerLaunches=(await readFile(join(root,'protocol.jsonl'),'utf8')).trim().split('\n')
    .map(line=>JSON.parse(line)).filter(row=>row.kind==='mcp-open')
  assert.equal(managerLaunches.length,1)
  assert.notEqual(managerLaunches[0].thread,threadId)
})

test('PACK-056 Cada sessão inicia o executável do ambiente',async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'mirai-session-environments-')))
  const cleanups:Array<()=>Promise<void>>=[]
  t.after(async()=>{
    await Promise.all(cleanups.map(stop=>stop()))
    await rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:100})
  })
  const fixtures=Object.keys(providers) as ProviderId[]
  const environments=await Promise.all(['test-a','test-b'].map(async environmentId=>{
    const dir=join(root,environmentId),bin=join(dir,'bin'),trace=join(dir,'protocol.jsonl')
    await mkdir(bin,{recursive:true})
    const paths=await Promise.all(fixtures.map(async provider=>({provider,...await installFixture(bin,provider)})))
    const child=spawn(process.execPath,['--import',pathToFileURL(resolve('apps/service/test/fixtures/no-agent-sdks.mjs')).href,
      resolve('dist/service/main.cjs'),'--serve',environmentId,join(dir,'profile')],{
      env:{...process.env,HOME:dir,USERPROFILE:dir,CLAUDE_CONFIG_DIR:join(dir,'claude'),COPILOT_HOME:join(dir,'copilot'),
        MIRAI_WORKSPACE_ROOT:join(dir,'activities'),MIRAI_TEST_AGENT_STATE:dir,MIRAI_TEST_AGENT_TRACE:trace,
        ...Object.fromEntries(paths.map(({provider,program})=>[`MIRAI_${provider.toUpperCase()}_PATH`,program]))},
      stdio:['ignore','ignore','inherit'],
    })
    const exited=once(child,'exit')
    let client:LineClient|undefined
    cleanups.push(async()=>{client?.close();child.kill();await exited})
    await t.waitFor(async()=>{
      assert.equal(child.exitCode,null)
      const socket=await discover(join(dir,'profile'),true)
      assert.ok(socket)
      client=new LineClient(socket,socket)
    },{timeout:5000,interval:25})
    const call=(action:string,target:Target,payload:Data={})=>client!.request(command(action,target,payload))
    const workspace=await call('workspace.create',{environmentId},{title:'Clientes de '+environmentId,selection:[]})
    assert.equal((workspace.target as Target).environmentId,environmentId)
    return {call,scope:workspace.target as Target,trace,paths,path:String(workspace.path)}
  }))
  for(const {call,scope,trace,paths,path} of environments){
    for(const {provider} of paths){
      const {target}=await call('session.create',scope,{provider,accessMode:'full-access'})
      const session=target as Target
      assert.equal(session.environmentId,scope.environmentId)
      await call('chat.send',session,{text:'PACK REGISTRY primeiro'})
      await t.waitFor(async()=>{
        const {events}=await call('events.read',{environmentId:scope.environmentId},{after:0})
        const records=(events as Event[]).filter(event=>event.target.sessionId===session.sessionId)
        assert.equal(records.findLast(event=>event.kind==='turn.completed')?.payload.status,'completed')
        assert.ok(records.some(event=>event.kind==='chat.item'&&event.payload.provider===provider&&
          event.payload.text==='Gravação autorizada'&&event.payload.streaming===false))
      },{timeout:5000,interval:25})
      assert.equal(await readFile(join(path,'retomada.txt'),'utf8'),'primeiro')
      await rm(join(path,'retomada.txt'))
    }
    const frames=(await readFile(trace,'utf8')).trim().split('\n').map(line=>JSON.parse(line) as Data)
    assert.deepEqual(frames.filter(frame=>frame.kind==='launch').map(frame=>[frame.provider,frame.entry,frame.cwd]),
      paths.map(({provider,entry})=>[provider,entry,path]))
    assert.deepEqual(frames.filter(frame=>frame.kind==='open').map(frame=>[frame.provider,frame.cwd,frame.resume]),
      paths.map(({provider})=>[provider,path,false]))
  }
})

async function until(condition:()=>boolean){
  for(let i=0;i<150;i++){
    if(condition())return
    await new Promise(r=>setTimeout(r,20))
  }
  assert.fail('O cliente não retornou pelo registro padrão')
}

for(const provider of Object.keys(providers) as ProviderId[])test(`PACK Registro externo inicia e retoma ${provider} sem SDK`,async t=>{
  const {root,path,target,call,chats,records}=await localFixture(t,provider)
  const file=join(path,'retomada.txt')
  const first='PACK REGISTRY primeiro',second='PACK REGISTRY segundo'
  await call('chat.send',target,{text:first})
  await until(()=>records().some(e=>e.kind==='turn.completed'))
  assert.equal(records().findLast(e=>e.kind==='turn.completed')?.payload.status,'completed')
  assert.equal(await readFile(file,'utf8'),'primeiro')
  const thread=chats.session(target).thread_id
  assert.ok(thread)
  chats.disconnectSession(target.sessionId!)
  const resumed=await chats.connect(chats.session(target))
  assert.equal(chats.session(target).thread_id,thread)
  assert.ok((await resumed.history(thread)).some(turn=>JSON.stringify(turn).includes(first)))
  await call('session.setAccessMode',target,{accessMode:'ask-for-approval'})
  await call('chat.send',target,{text:second})
  await until(()=>records().some(e=>e.kind==='chat.request'&&e.payload.state==='pending'))
  assert.equal(await readFile(file,'utf8'),'primeiro')
  const requestId=records().findLast(e=>e.kind==='chat.request')?.payload.requestId
  await call('chat.respond',target,{requestId,decision:'deny'})
  await until(()=>records().filter(e=>e.kind==='turn.completed').length===2)
  assert.equal(records().findLast(e=>e.kind==='turn.completed')?.payload.status,'completed')
  assert.deepEqual(records().filter(e=>e.kind==='chat.item'&&e.payload.kind==='text'&&e.payload.streaming===false)
    .map(e=>[e.payload.provider,e.payload.text]),[[provider,'Gravação autorizada'],[provider,'Gravação recusada']])
  assert.equal(await readFile(file,'utf8'),'primeiro')
  const frames=(await readFile(join(root,'protocol.jsonl'),'utf8')).trim().split('\n').map(line=>JSON.parse(line) as Data)
  assert.deepEqual(frames.filter(entry=>entry.kind==='open').map(entry=>[entry.provider,entry.cwd,entry.resume]),[
    [provider,path,false],[provider,path,true],...(resumed.reopenOnAccessChange?[[provider,path,true]]:[]),
  ])
})

test('PACK Copilot preserva o texto e a fila FIFO quando Enviar agora está indisponível',async t=>{
  const {root,target,call,records}=await localFixture(t,'copilot')
  const messages=['PACK FIFO primeiro','PACK FIFO segundo','PACK FIFO terceiro']
  await call('chat.send',target,{text:messages[0]})
  await until(()=>records().some(e=>e.kind==='turn.started'))
  await call('chat.send',target,{text:messages[1]})
  await call('chat.send',target,{text:messages[2]})
  const queued=()=>records().findLast(e=>e.kind==='queue.updated')?.payload.items as Data[]
  assert.deepEqual(queued().map(e=>e.text),messages.slice(1))
  const id=queued()[0].id
  await assert.rejects(call('chat.queue.sendNow',target,{id}),/Copilot.*fila/)
  assert.deepEqual(queued().map(e=>e.text),messages.slice(1))
  assert.deepEqual(records().filter(e=>e.kind==='chat.message').map(e=>e.payload.text),messages.slice(0,1))
  await writeFile(join(root,'release'),'')
  await t.waitFor(()=>assert.equal(records().filter(e=>e.kind==='turn.completed').length,3),{timeout:10000,interval:20})
  assert.deepEqual(records().filter(e=>e.kind==='chat.message').map(e=>e.payload.text),messages)
  const frames=(await readFile(join(root,'protocol.jsonl'),'utf8')).trim().split('\n').map(line=>JSON.parse(line) as Data)
  assert.deepEqual(frames.filter(entry=>entry.kind==='prompt').map(entry=>entry.text),messages)
})

const accessProtocols: Record<ProviderId,{prompt:string; restrictedTools:string[]}> = {
  claude:{prompt:'MIRAI AUTH ',restrictedTools:['Write','Bash','WebFetch','mcp__notes__save']},
  codex:{prompt:'MIRAI CODEX ACCESS ',restrictedTools:['mirai_file','mirai_exec','mirai_exec','mirai_exec']},
  opencode:{prompt:'MIRAI ACP ACCESS ',restrictedTools:['Edit','Bash','WebFetch','notes_save']},
  copilot:{prompt:'MIRAI ACP ACCESS ',restrictedTools:['mirai_file','mirai_exec','mirai_exec','mirai_exec']},
}

async function scopedAccess(t:TestContext,provider:ProviderId) {
  const fixture=await localFixture(t,provider)
  const {root,path,target,call,records}=fixture
  const source=join(root,'externo.txt'), destination=join(path,'autorizado.txt')
  await writeFile(source,'cabeçalho\nconteúdo externo\nfim')
  const calls: { method?:string; path?:string; body:string }[]=[]
  const server=createServer(async(request,response)=>{
    let body=''
    for await(const chunk of request) body+=String(chunk)
    calls.push({method:request.method,path:request.url,body})
    response.writeHead(200,{'content-type':'application/json'}).end('{}')
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close()})
  const address=server.address()
  assert.ok(address && typeof address==='object')
  const endpoint=`http://127.0.0.1:${address.port}`
  const {prompt,restrictedTools}=accessProtocols[provider]
  const send=(mode:'read'|'ask'|'full',release?:string)=>call('chat.send',target,{text:prompt+JSON.stringify({mode,source,destination,endpoint,release})})
  const approvals=()=>records().filter(e=>e.kind==='chat.request'&&e.payload.state==='pending')
  const card=()=>records().findLast(e=>e.kind==='chat.request')?.payload
  const finished=async(count:number)=>{
    await until(()=>records().filter(e=>e.kind==='turn.completed').length===count)
    assert.equal(records().findLast(e=>e.kind==='turn.completed')?.payload.status,'completed')
  }
  async function untouched(){
    await assert.rejects(readFile(destination),{code:'ENOENT'})
    await assert.rejects(readFile(destination+'.shell'),{code:'ENOENT'})
    assert.deepEqual(calls,[])
  }
  async function denyTools(onFirst?:()=>Promise<void>){
    for(const [index,tool] of restrictedTools.entries()){
      await until(()=>card()?.state==='pending'&&card()?.tool===tool)
      await untouched()
      if(index===0)await onFirst?.()
      await call('chat.respond',target,{requestId:card()?.requestId,decision:'deny'})
    }
  }
  return {...fixture,send,finished,denyTools,approvals,destination,restrictedTools,untouched,calls}
}

test('PERM-04 Os quatro agentes executam ferramentas nativas em Acesso total sem cartão do Mirai',async t=>{
  for(const provider of Object.keys(accessProtocols) as ProviderId[]) await t.test(provider,async t=>{
    const {send,finished,destination,approvals,calls}=await scopedAccess(t,provider)
    await send('full')
    await finished(1)
    assert.equal(await readFile(destination,'utf8'),'full')
    assert.equal(await readFile(destination+'.shell','utf8'),'executado')
    assert.deepEqual(calls.map(({method,path})=>[method,path]),[['GET','/rede'],['POST','/externa']])
    assert.equal(JSON.parse(calls[1].body).params.name,'notes_save')
    assert.deepEqual(approvals(),[])
  })
})

test('PERM-07 O primeiro turno após a troca usa o novo modo e preserva a conversa',async t=>{
  for(const provider of Object.keys(accessProtocols) as ProviderId[]) await t.test(provider,async t=>{
    const {root,call,target,send,finished,denyTools,chats,records,destination,restrictedTools,approvals,calls,untouched}=await scopedAccess(t,provider)
    await call('session.setAccessMode',target,{accessMode:'ask-for-approval'})
    await send('ask')
    const thread=chats.session(target).thread_id
    await denyTools(async()=>{
      await call('session.setAccessMode',target,{accessMode:'full-access'})
      assert.equal(chats.session(target).accessMode,'ask-for-approval')
    })
    await finished(1)
    await send('full')
    await finished(2)
    assert.equal(chats.session(target).thread_id,thread)
    assert.equal(chats.session(target).accessMode,'full-access')
    assert.ok(thread)
    const resumed=await chats.connect(chats.session(target))
    const earlier=records().find(event=>event.kind==='chat.message'&&event.payload.role==='user')?.payload.text
    assert.equal(typeof earlier,'string')
    assert.ok((await resumed.history(thread)).some(turn=>JSON.stringify(turn).includes(JSON.stringify(earlier))))
    assert.equal(await readFile(destination,'utf8'),'full')
    assert.equal(approvals().length,restrictedTools.length)

    const release=join(root,'liberar-turno')
    await send('full',release)
    await until(()=>records().filter(e=>e.kind==='turn.started').length===3)
    await call('session.setAccessMode',target,{accessMode:'ask-for-approval'})
    assert.equal(chats.session(target).accessMode,'full-access')
    await rm(destination)
    await rm(destination+'.shell')
    calls.length=0
    await writeFile(release,'')
    await finished(3)
    assert.equal(await readFile(destination,'utf8'),'full')
    assert.equal(await readFile(destination+'.shell','utf8'),'executado')
    assert.equal(approvals().length,restrictedTools.length)

    await rm(destination)
    await rm(destination+'.shell')
    calls.length=0
    await send('ask')
    await denyTools()
    await finished(4)
    assert.equal(chats.session(target).accessMode,'ask-for-approval')
    assert.equal(chats.session(target).thread_id,thread)
    assert.equal(approvals().length,restrictedTools.length*2)
    await untouched()
  })
})

test('APROV-01 Leitura e busca local inclusive fora da atividade não pedem aprovação',async t=>{
  for(const provider of Object.keys(accessProtocols) as ProviderId[]) await t.test(provider,async t=>{
    const {target,call,send,finished,approvals}=await scopedAccess(t,provider)
    await call('session.setAccessMode',target,{accessMode:'ask-for-approval'})
    await send('read')
    await finished(1)
    assert.deepEqual(approvals(),[])
  })
})

test('APROV-02 APROV-04 Operações restritas aguardam aprovação e a negativa impede o efeito',async t=>{
  for(const provider of Object.keys(accessProtocols) as ProviderId[]) await t.test(provider,async t=>{
    const {target,call,send,finished,denyTools,approvals,restrictedTools,untouched}=await scopedAccess(t,provider)
    await call('session.setAccessMode',target,{accessMode:'ask-for-approval'})
    await send('ask')
    await denyTools()
    await finished(1)
    assert.deepEqual(approvals().map(e=>e.payload.tool),restrictedTools)
    await untouched()
  })
})

test('Codex recupera vínculo vazio após abrir cards e preserva o primeiro envio',async t=>{
  env(t,'MIRAI_FIXTURE_CODEX_COMPOSER','1')
  const {target,call,chats,records}=await localFixture(t,'codex')
  const panel=(action:string)=>call('chat.codexComposer',target,{action})
  await panel('skills.list')
  assert.equal(chats.session(target).thread_id,null)
  await panel('status.read')
  const before=chats.session(target).thread_id
  assert.ok(before)
  await panel('status.read')
  assert.equal(chats.session(target).thread_id,before)
  await chats.disconnectSession(target.sessionId!)
  env(t,'MIRAI_FIXTURE_MISSING_THREAD','missing')
  await Promise.all([call('chat.reconnect',target),call('chat.reconnect',target)])
  const recovered=chats.session(target).thread_id
  assert.ok(recovered&&recovered!==before)
  assert.equal(records().filter(e=>e.kind==='provider.restored').length,1)
  assert.equal(records().filter(e=>e.kind==='chat.message').length,0)
  delete process.env.MIRAI_FIXTURE_MISSING_THREAD
  await call('chat.send',target,{text:'primeiro envio'})
  await t.waitFor(()=>assert.equal(records().findLast(e=>e.kind==='turn.completed')?.payload.status,'completed'),{timeout:8000})
  await chats.disconnectSession(target.sessionId!)
  await call('chat.reconnect',target)
  assert.equal(chats.session(target).thread_id,recovered)
  assert.equal(records().filter(e=>e.kind==='chat.message').length,1)
})

for(const provider of ['claude','codex'] as const)
  test('Handshake ACP do adaptador compilado de '+provider,async t=>{
    const {target,call,chats}=await localFixture(t,provider)
    await call('chat.reconnect',target)
    assert.ok(chats.session(target).thread_id)
  })
