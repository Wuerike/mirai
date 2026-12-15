import assert from 'node:assert/strict'
import { mkdtemp,mkdir,readFile,rm,writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import test, { type TestContext } from 'node:test'
import { command,type Data,type Target } from '@mirai/contracts'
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
async function installFixture(t:TestContext,root:string,provider:ProviderId){
  const claude=provider==='claude'
  const fixture=resolve('apps/service/test/fixtures',claude?'claude-cli.mjs':'agent-cli.mjs')
  const args=claude?['installed']:[provider,provider==='copilot'?'1.0.126':'1.19.6','installed']
  let program:string
  if(process.platform==='win32'){
    const pkg=providers[provider],directory=join(root,'node_modules',pkg)
    await mkdir(directory,{recursive:true})
    await writeFile(join(directory,'package.json'),JSON.stringify({name:pkg,bin:{[provider]:'entry.mjs'}}))
    await writeFile(join(directory,'entry.mjs'),
      `process.argv.splice(2,0,...${JSON.stringify(args)});await import(${JSON.stringify(pathToFileURL(fixture).href)})\n`)
    program=join(root,provider+'.cmd')
    await writeFile(program,'@exit /b 1\r\n')
  }else{
    program=join(root,provider)
    await writeFile(program,`#!/bin/sh\nexec ${[process.execPath,fixture,...args].map(quote).join(' ')} "$@"\n`,{mode:0o700})
  }
  env(t,`MIRAI_${provider.toUpperCase()}_PATH`,program)
}

async function localFixture(t:TestContext,provider:ProviderId){
  const root=await mkdtemp(join(tmpdir(),'mirai-registry-'))
  env(t,'MIRAI_WORKSPACE_ROOT',join(root,'activities'))
  env(t,'MIRAI_TEST_AGENT_TRACE',join(root,'protocol.jsonl'))
  env(t,'MIRAI_TEST_AGENT_STATE',root)
  const profile=join(root,'claude-profile')
  await mkdir(profile)
  env(t,'CLAUDE_CONFIG_DIR',profile)
  await installFixture(t,root,provider)
  const store=new Store(join(root,'db.sqlite'),scope.environmentId),chats=chatsFor(store)
  t.after(async()=>{chats.close();store.close();await rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:100})})
  const call=(action:string,target:Target,payload:Data={})=>dispatch(store,command(action,target,payload))
  const activity=await call('workspace.create',scope,{title:'Clientes locais',selection:[]})
  const target=(await call('session.create',activity.target as Target,{provider,accessMode:'workspace-write'})).target as Target
  const records=()=>store.events(0,2048).filter(event=>event.target.sessionId===target.sessionId)
  return {root,path:String(activity.path),target,call,chats,records}
}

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
  await call('session.setAccessMode',target,{accessMode:'read-only'})
  await call('chat.send',target,{text:second})
  await until(()=>records().filter(e=>e.kind==='turn.completed').length===2)
  assert.equal(records().findLast(e=>e.kind==='turn.completed')?.payload.status,'completed')
  assert.deepEqual(records().filter(e=>e.kind==='chat.item'&&e.payload.kind==='text'&&e.payload.streaming===false)
    .map(e=>[e.payload.provider,e.payload.text]),[[provider,'Gravação autorizada'],[provider,'Gravação recusada']])
  assert.equal(await readFile(file,'utf8'),'primeiro')
  const frames=(await readFile(join(root,'protocol.jsonl'),'utf8')).trim().split('\n').map(line=>JSON.parse(line) as Data)
  assert.deepEqual(frames.filter(entry=>entry.kind==='open').map(entry=>[entry.provider,entry.cwd,entry.resume]),[
    [provider,path,false],[provider,path,true],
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
