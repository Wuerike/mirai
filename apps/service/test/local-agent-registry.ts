import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp,mkdir,readFile,realpath,rm,writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import test, { type TestContext } from 'node:test'
import { command,type Data,type Event,type Target } from '@mirai/contracts'
import { discover,LineClient } from '../src/client'
import { chatsFor,dispatch } from '../src/commands'
import type { ProviderId } from '../src/providers/provider'
import { Store } from '../src/storage/database'

const providers={codex:'@openai/codex',claude:'@anthropic-ai/claude-code',copilot:'@github/copilot',opencode:'@opencode/cli'}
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
    const child=spawn(process.execPath,['--import',resolve('apps/service/test/fixtures/no-agent-sdks.mjs'),
      resolve('dist/service/main.cjs'),'--serve',environmentId,join(dir,'profile')],{
      env:{...process.env,HOME:dir,USERPROFILE:dir,CLAUDE_CONFIG_DIR:join(dir,'claude'),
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
  await until(()=>records().filter(e=>e.kind==='turn.completed').length===3)
  assert.deepEqual(records().filter(e=>e.kind==='chat.message').map(e=>e.payload.text),messages)
  const frames=(await readFile(join(root,'protocol.jsonl'),'utf8')).trim().split('\n').map(line=>JSON.parse(line) as Data)
  assert.deepEqual(frames.filter(entry=>entry.kind==='prompt').map(entry=>entry.text),messages)
})

test('Claude aplica o modo no hook antes de ler, editar, executar, acessar a rede ou chamar MCP',async t=>{
  const {root,path,target,call,chats,records}=await localFixture(t,'claude')
  const source=join(root,'externo.txt'), destination=join(path,'autorizado.txt')
  await writeFile(source,'conteúdo externo')
  await call('session.setAccessMode',target,{accessMode:'ask-for-approval'})
  const prompt=(mode:string)=>'MIRAI AUTH '+JSON.stringify({mode,source,destination})
  await call('chat.send',target,{text:prompt('ask')})
  const thread=chats.session(target).thread_id
  const card=()=>records().findLast(e=>e.kind==='chat.request')?.payload
  for(const tool of ['Write','Bash','WebFetch','mcp__notes__save']){
    await until(()=>card()?.state==='pending'&&card()?.tool===tool)
    if(tool==='Write'){
      await call('session.setAccessMode',target,{accessMode:'full-access'})
      assert.equal(chats.session(target).accessMode,'ask-for-approval')
      await assert.rejects(readFile(destination),{code:'ENOENT'})
    }
    await call('chat.respond',target,{requestId:card()?.requestId,decision:'deny'})
  }
  await until(()=>records().some(e=>e.kind==='turn.completed'))
  assert.equal(records().findLast(e=>e.kind==='turn.completed')?.payload.status,'completed')
  assert.equal(records().filter(e=>e.kind==='chat.request'&&e.payload.state==='pending').length,4)
  await assert.rejects(readFile(destination),{code:'ENOENT'})
  await call('chat.send',target,{text:prompt('full')})
  await until(()=>records().filter(e=>e.kind==='turn.completed').length===2)
  assert.equal(records().findLast(e=>e.kind==='turn.completed')?.payload.status,'completed')
  assert.equal(chats.session(target).thread_id,thread)
  assert.equal(chats.session(target).accessMode,'full-access')
  assert.equal(await readFile(destination,'utf8'),'full')
  assert.equal(records().filter(e=>e.kind==='chat.request'&&e.payload.state==='pending').length,4)
})

test('Codex reabre a conversa com o sandbox do próximo turno e medeia operações restritas',async t=>{
  const {root,path,target,call,chats,records}=await localFixture(t,'codex')
  const source=join(root,'externo.txt'), destination=join(path,'autorizado.txt')
  await writeFile(source,'conteúdo externo')
  await call('session.setAccessMode',target,{accessMode:'ask-for-approval'})
  const prompt=(mode:string)=>'MIRAI CODEX ACCESS '+JSON.stringify({mode,source,destination})
  await call('chat.send',target,{text:prompt('ask')})
  const thread=chats.session(target).thread_id
  const card=()=>records().findLast(e=>e.kind==='chat.request')?.payload
  for(const tool of ['mirai_file','mirai_exec']){
    await until(()=>card()?.state==='pending'&&card()?.tool===tool)
    if(tool==='mirai_file')await call('session.setAccessMode',target,{accessMode:'full-access'})
    await assert.rejects(readFile(destination),{code:'ENOENT'})
    await call('chat.respond',target,{requestId:card()?.requestId,decision:'deny'})
  }
  await until(()=>records().some(e=>e.kind==='turn.completed'))
  assert.equal(records().findLast(e=>e.kind==='turn.completed')?.payload.status,'completed')
  assert.equal(chats.session(target).accessMode,'ask-for-approval')
  await call('chat.send',target,{text:prompt('full')})
  await until(()=>records().filter(e=>e.kind==='turn.completed').length===2)
  assert.equal(records().findLast(e=>e.kind==='turn.completed')?.payload.status,'completed')
  assert.equal(chats.session(target).thread_id,thread)
  assert.equal(await readFile(destination,'utf8'),'full')
  assert.equal(records().filter(e=>e.kind==='chat.request'&&e.payload.state==='pending').length,2)
})

test('OpenCode aplica as decisões ACP uma vez e carrega o mesmo histórico na troca de modo',async t=>{
  const {root,path,target,call,chats,records}=await localFixture(t,'opencode')
  const source=join(root,'externo.txt'), destination=join(path,'autorizado.txt')
  await writeFile(source,'conteúdo externo')
  await call('session.setAccessMode',target,{accessMode:'ask-for-approval'})
  const prompt=(mode:string)=>'MIRAI ACP ACCESS '+JSON.stringify({mode,source,destination})
  await call('chat.send',target,{text:prompt('ask')})
  const thread=chats.session(target).thread_id
  const card=()=>records().findLast(e=>e.kind==='chat.request')?.payload
  for(const tool of ['Edit','Bash','WebFetch','notes_save']){
    await until(()=>card()?.state==='pending'&&card()?.tool===tool)
    if(tool==='Edit')await call('session.setAccessMode',target,{accessMode:'full-access'})
    await assert.rejects(readFile(destination),{code:'ENOENT'})
    await call('chat.respond',target,{requestId:card()?.requestId,decision:'deny'})
  }
  await until(()=>records().some(e=>e.kind==='turn.completed'))
  assert.equal(records().findLast(e=>e.kind==='turn.completed')?.payload.status,'completed')
  assert.equal(chats.session(target).accessMode,'ask-for-approval')
  await call('chat.send',target,{text:prompt('full')})
  await until(()=>records().filter(e=>e.kind==='turn.completed').length===2)
  assert.equal(records().findLast(e=>e.kind==='turn.completed')?.payload.status,'completed')
  assert.equal(chats.session(target).thread_id,thread)
  assert.equal(await readFile(destination,'utf8'),'full')
  assert.equal(records().filter(e=>e.kind==='chat.request'&&e.payload.state==='pending').length,4)
})
