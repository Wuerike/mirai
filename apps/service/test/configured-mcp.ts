import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { loginOutcome } from '../../ui/src/chat/panels/mcpState'
import { isMcpCatalog } from '@mirai/contracts'
import { openCodeMcp, parseMcpList } from '../src/providers/configuredMcp'
import { fixture, fixtureProviders } from './fixtures/sessions'

test('MCP expõe somente nome, transporte e estado de configuração da CLI',()=>{
  const copilot=parseMcpList('copilot',JSON.stringify({mcpServers:{
    docs:{enabled:false,command:'secret',env:{TOKEN:'secret'},args:['secret']},
  }}))
  const agy=parseMcpList('antigravity','NAME  TYPE   STATUS    COMMAND/URL\r\ndocs  http   enabled   https://secret')
  assert.deepEqual([...copilot,...agy].map(s=>[s.name,s.origin,s.state]),[
    ['docs','stdio','disabled'],['docs','http','configured'],
  ])
  assert.doesNotMatch(JSON.stringify([copilot,agy]),/secret/)
  assert.deepEqual(parseMcpList('antigravity','No MCP servers configured.'),[])
  assert.throws(()=>parseMcpList('antigravity','Unexpected format'))
})

test('MCP do OpenCode respeita o modo de acesso e lê JSONC sem iniciar servidores',async t=>{
  const cwd=mkdtempSync(join(tmpdir(),'mirai-mcp-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  mkdirSync(join(cwd,'.git'))
  mkdirSync(join(cwd,'opencode'))
  const program={cwd,processCwd:cwd,binary:'',command:'',prefix:[],env:{XDG_CONFIG_HOME:cwd},fromWindows:false}
  writeFileSync(join(cwd,'opencode','opencode.jsonc'),'{"mcp":{"docs":{"type":"local","command":["secret"]},},}')
  writeFileSync(join(cwd,'opencode.json'),'{"mcp":{"docs":{"enabled":false},"wiki":{"type":"remote","url":"secret"}}}')
  const restricted=await openCodeMcp(program,'ask-for-approval')
  const full=await openCodeMcp(program,'full-access')
  assert.deepEqual(restricted.map(s=>s.name),['docs'])
  assert.equal(restricted[0].state,'configured')
  assert.deepEqual(full.map(s=>[s.name,s.origin,s.state]),[['docs','stdio','disabled'],['wiki','HTTP','configured']])
  assert.doesNotMatch(JSON.stringify([restricted,full]),/secret/)
})

test('MCP do Copilot oferece ações somente quando a conexão anuncia mcp',async t=>{
  const providers=fixtureProviders()
  const base=providers.claude!
  let advertised=false
  providers.copilot=(...args)=>Object.assign(base(...args),{
    nativeCommands:{
      list:async()=>advertised?[{name:'mcp',description:'',argumentHint:''}]:[],
      supportsImages:false,execute:async()=>randomUUID(),
    },
  })
  providers.offline={copilot:{offersMcpCommand:true,mcp:async()=>({servers:[{name:'docs',state:'configured',tools:[]}],profileOnly:false})}}
  const {call,create,chats}=await fixture(t,{providers})
  const target=await create({provider:'copilot'})
  const read=()=>call('chat.agentMcp',target,{provider:'copilot'})
  const offline=await read()
  assert.ok(isMcpCatalog(offline))
  assert.equal(offline.mode,'configured')
  assert.equal(offline.mcpCommand,false)
  assert.equal(chats.session(target).thread_id,null)
  await call('chat.reconnect',target)
  assert.equal((await read()).mcpCommand,false)
  await assert.rejects(call('chat.send',target,{text:'/mcp list'}),{issue:{code:'agentNativeCommandUnavailable',args:[]}})
  advertised=true
  assert.equal((await read()).mcpCommand,true)
  assert.deepEqual((await call('chat.commands',target)).commands,[])
})

test('MCP do Claude expõe apenas consulta e descarta resposta após desconexão',async t=>{
  const providers=fixtureProviders()
  const base=providers.claude!
  let hold=false
  let started!:()=>void,finish!:()=>void
  const pending=new Promise<void>(resolve=>{started=resolve})
  const done=new Promise<void>(resolve=>{finish=resolve})
  providers.claude=(...args)=>Object.assign(base(...args),{
    mcpServers:async()=>{
      if(hold){started();await done}
      return [{name:'docs',tools:[]}]
    },
  })
  const {call,first,chats}=await fixture(t,{providers})
  const read=()=>call('chat.agentMcp',first,{provider:'claude'})
  const catalog=await read()
  assert.ok(isMcpCatalog(catalog))
  assert.equal(catalog.mode,'inspect')
  assert.equal(isMcpCatalog({...catalog,mode:'manage'}),false)
  hold=true
  const stale=assert.rejects(read(),{issue:{code:'agentNativeCommandContextChanged',args:[]}})
  await pending
  await chats.disconnectSession(first.sessionId!)
  finish()
  await stale
})

test('MCP valida os campos usados nas três variantes do painel',()=>{
  const resource={uri:'fixture://docs',name:'docs'}
  const server={name:'docs',editable:true,enabled:true,version:'v1',tools:[{name:'read',readOnly:true}],resources:[resource],templates:[]}
  const context={provider:'codex',threadId:'thread',connectionId:'connection'}
  const catalog={mode:'manage',context,servers:[server]}
  assert.ok(isMcpCatalog(catalog))
  for(const invalid of [null,{}, {...resource,uri:1}, {...resource,description:[]}]) {
    for(const key of ['templates','resources'])
      assert.equal(isMcpCatalog({...catalog,servers:[{...server,[key]:[invalid]}]}),false)
  }
  for(const mode of ['configured','inspect','manage']){
    const valid:Record<string,unknown>={...catalog,mode,profileOnly:false,mcpCommand:false}
    assert.ok(isMcpCatalog(valid))
    for(const fields of [{origin:{}},{error:1},{tools:[{name:'read',readOnly:true,description:{}}]}])
      assert.equal(isMcpCatalog({...valid,servers:[{...server,...fields}]}),false)
  }
})

test('MCP ignora conclusão de login de outra conexão ou conversa após reconectar',()=>{
  const context={provider:'codex' as const,threadId:'thread',connectionId:'current'}
  const event=(sequence:number,source=context)=>({
    sequence,operationId:randomUUID(),target:{environmentId:'test'},kind:'chat.codexComposer.changed',
    payload:{context:source,panel:'mcp',login:'complete',serverName:'first'},
  })
  const stale=[event(1),event(2,{...context,connectionId:'old'}),event(3,{...context,threadId:'old'})]
  assert.equal(loginOutcome(stale,context,1,{name:'first'}),undefined)
  assert.equal(loginOutcome([event(4)],context,1,{name:'other'}),undefined)
  assert.equal(loginOutcome([event(4)],context,1,{name:'first',environmentId:'other'}),undefined)
  assert.equal(loginOutcome([...stale,event(4)],context,1,{name:'first'}),'complete')
})
