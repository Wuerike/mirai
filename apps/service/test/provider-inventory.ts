import assert from 'node:assert/strict'
import {mkdir,mkdtemp,readFile,rm,symlink,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {ApplicationError,type ProviderName,wslPath} from '@mirai/contracts'
import {AgentInventory, inspectAgent} from '../src/providers/inventory'
import {resolveAgentProgram,runAgentProgram} from '../src/providers/program'

const here={id:'native',cwd:process.cwd()}
const guest={id:'wsl:test',cwd:process.cwd()}

test('Atividades das duas formas de caminho WSL identificam a distribuição dos agentes',()=>{
  assert.equal(wslPath('\\\\wsl$\\Ubuntu\\home\\a')?.[1],'Ubuntu')
  assert.equal(wslPath('\\\\wsl.localhost\\Ubuntu\\home\\b')?.[1],'Ubuntu')
  assert.equal(wslPath('\\\\wsl.localhost\\Debian\\home\\a')?.[1],'Debian')
  assert.equal(wslPath('\\\\server\\Ubuntu\\a'),null)
  assert.equal(wslPath('C:\\atividades\\a'),null)
})

function pendingProbe(){
  let resolve!:(value:Awaited<ReturnType<typeof inspectAgent>>)=>void
  const promise=new Promise<Awaited<ReturnType<typeof inspectAgent>>>(done=>{resolve=done})
  return {promise,resolve}
}

test('PACK-059 Verificação pendente é distinta de ausência',async()=>{
  const probe=pendingProbe()
  const inventory=new AgentInventory((id)=>id==='codex'?probe.promise:Promise.resolve({id,status:'missing'}))
  const detection=inventory.detect(here)
  assert.deepEqual(inventory.read(here.id),{environmentId:here.id,generation:1,status:'checking',clients:[]})
  await new Promise<void>(resolve=>setImmediate(resolve))
  const partial=inventory.read(here.id)
  assert.equal(partial?.status,'checking')
  assert.deepEqual(partial?.clients.map(client=>client.id),['claude','opencode','antigravity','copilot'])
  probe.resolve({id:'codex',status:'missing'})
  const result=await detection
  assert.equal(result.status,'checked')
  assert.deepEqual(result.clients.map(c=>c.status),Array(5).fill('missing'))
})

test('PACK-060 Falha permite nova tentativa sem vazar ambiente',async()=>{
  const stale=pendingProbe()
  let guestProbes=0
  const inventory=new AgentInventory(async(id,environment)=>{
    if(environment.id===here.id)return {id,status:id==='claude'?'ready':'missing'}
    if(id!=='codex')return {id,status:'missing'}
    guestProbes++
    if(guestProbes===1)return stale.promise
    if(guestProbes===2)throw Error('guest probe failed')
    return {id,status:'ready'}
  })
  await inventory.detect(here)
  const interrupted=inventory.detect(guest)
  const failure=await inventory.detect(guest)
  assert.equal(failure.status,'failed')
  assert.equal(failure.environmentId,guest.id)
  assert.equal(failure.clients.find(c=>c.id==='claude')?.status,'missing')
  assert.equal(failure.clients.find(c=>c.id==='codex')?.status,'failed')
  stale.resolve({id:'codex',status:'login'})
  assert.deepEqual(await interrupted,failure)
  assert.deepEqual(inventory.read(guest.id),failure)
  const retry=await inventory.detect(guest)
  assert.equal(retry.status,'checked')
  assert.equal(retry.generation,3)
  assert.equal(retry.clients.find(c=>c.id==='codex')?.status,'ready')
  assert.equal(inventory.read(here.id)?.clients.find(c=>c.id==='claude')?.status,'ready')
})

test('PACK-061 Cliente sem login sinaliza autenticação',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'mirai-inventory-protocol-')),trace=join(dir,'protocol.jsonl')
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const base={binary:process.execPath,command:process.execPath,cwd:here.cwd,processCwd:here.cwd,
    env:{HOME:dir,USERPROFILE:dir,MIRAI_TEST_INVENTORY_TRACE:trace},fromWindows:false}
  const script=join(here.cwd,'apps/service/test/fixtures/inventory-cli.cjs')
  const probe=(behavior:string,id:ProviderName='claude')=>inspectAgent(id,here,async()=>({...base,prefix:[script,id,behavior]}))
  assert.equal((await probe('signed-out')).status,'login')
  assert.equal((await probe('signed-in')).status,'ready')
  assert.equal((await probe('old')).status,'incompatible')
  assert.equal((await probe('broken')).status,'failed')
  assert.deepEqual(await probe('missing-cli','copilot'),{id:'copilot',status:'missing'})
  assert.deepEqual(await probe('missing-wsl-server','copilot'),{id:'copilot',status:'missing'})
  assert.equal((await probe('missing-dependency','copilot')).status,'failed')
  assert.equal((await probe('missing-cli','claude')).status,'failed')
  const missing=inspectAgent('claude',here,(id,cwd)=>resolveAgentProgram(id,cwd,{MIRAI_CLAUDE_PATH:join(cwd,'absent')}))
  assert.equal((await missing).status,'missing')
  const failed=inspectAgent('claude',here,async()=>{throw new ApplicationError({code:'invalidAccess',args:[]})})
  assert.equal((await failed).status,'failed')
  for(const [id,version] of [['codex','0.98.0'],['copilot','1.0.126'],['antigravity','1.6.1']] as const){
    assert.deepEqual(await probe('signed-out',id),{id,status:'login',version})
    assert.deepEqual(await probe('signed-in',id),{id,status:'ready',version})
  }
  const {catalogIdentity,...available}=await probe('signed-out','opencode')
  assert.deepEqual(available,{id:'opencode',status:'ready',version:'2.5.1'})
  assert.match(catalogIdentity??'',/^[0-9a-f]{64}$/)
  assert.deepEqual(await probe('old','opencode'),{id:'opencode',status:'incompatible',version:'2.5.1'})
  assert.deepEqual(await probe('prefixed','opencode'),{...available,catalogIdentity})
  assert.deepEqual(await probe('no-version','opencode'),{id:'opencode',status:'incompatible'})
  const frames=(await readFile(trace,'utf8')).trim().split('\n').map(line=>JSON.parse(line))
  const signedOut=(id:ProviderName)=>frames.filter(frame=>frame.provider===id&&frame.behavior==='signed-out')
  for(const [id,expected] of [
    ['claude',['--version','auth status --json']],
    ['codex',['--version','app-server','initialize','initialized','account/read']],
    ['copilot',['--version','--acp --stdio --no-auto-update --disable-builtin-mcps','initialize',
      '--headless --stdio --no-auto-update --disable-client-telemetry','ping','auth.getStatus']],
    ['opencode',['--version','acp','initialize']],
    ['antigravity',['--version','acp','initialize','login --status']],
  ] as const)assert.deepEqual(signedOut(id).map(frame=>frame.method??frame.args.join(' ')),expected)
  assert.deepEqual(signedOut('codex').find(frame=>frame.method==='account/read')?.params,{refreshToken:false})
})

test('A detecção e a execução encontram OpenCode no PATH do perfil de login',{
  skip:process.platform!=='linux'&&process.platform!=='darwin',
},async t=>{
  const home=await mkdtemp(join(tmpdir(),'mirai-agent-profile-'))
  t.after(()=>rm(home,{recursive:true,force:true}))
  const shell=join(home,'login-shell'),bin=join(home,'nvm','bin'),agent=join(bin,'opencode')
  await mkdir(bin,{recursive:true})
  await symlink(process.execPath,join(bin,'node'))
  await writeFile(agent,`#!/usr/bin/env node
process.argv.splice(1,1,${JSON.stringify(join(here.cwd,'apps/service/test/fixtures/inventory-cli.cjs'))},'opencode','signed-out')
require(process.argv[1])\n`,{mode:0o700})
  await writeFile(shell,'#!/bin/sh\nprintf "/banner/not/on/PATH\\n"\nexport PATH="$HOME/nvm/bin:$PATH"\nexec /bin/sh -c "$2"\n',{mode:0o700})
  const env={HOME:home,PATH:'/usr/bin:/bin',SHELL:shell}
  const environment={...here,env}
  const program=await resolveAgentProgram('opencode',here.cwd,env)
  assert.equal(program.binary,agent)
  assert.equal(await runAgentProgram(program,['--version']),'2.5.1')
  const {catalogIdentity,...available}=await inspectAgent('opencode',environment)
  assert.deepEqual(available,{id:'opencode',status:'ready',version:'2.5.1'})
  assert.match(catalogIdentity??'',/^[0-9a-f]{64}$/)
  const configuration=join(home,'.config','opencode')
  await mkdir(configuration,{recursive:true})
  await writeFile(join(configuration,'opencode.json'),JSON.stringify({model:'fixture/model'}))
  const changed=await inspectAgent('opencode',environment)
  assert.match(changed.catalogIdentity??'',/^[0-9a-f]{64}$/)
  assert.notEqual(changed.catalogIdentity,catalogIdentity)
  assert.deepEqual(await inspectAgent('opencode',{...here,env:{...env,MIRAI_OPENCODE_PATH:join(home,'absent')}}),
    {id:'opencode',status:'missing'})
})

test('Configuração de agentes · cliente travado não impede a detecção seguinte',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const late=pendingProbe()
  let slow=true
  const inventory=new AgentInventory(async id=>{
    if(id==='codex'&&slow)return late.promise
    return {id,status:'ready'}
  })
  const first=inventory.detect(here)
  await new Promise<void>(resolve=>setImmediate(resolve))
  t.mock.timers.tick(25000)
  const result=await first
  assert.equal(result.status,'failed')
  assert.deepEqual(result.clients.filter(client=>client.status!=='ready'),[{id:'codex',status:'failed'}])
  slow=false
  const current=await inventory.detect(here)
  assert.equal(current.status,'checked')
  late.resolve({id:'codex',status:'missing'})
  await new Promise<void>(resolve=>setImmediate(resolve))
  assert.deepEqual(inventory.read(here.id),current)
})
