import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import test,{type TestContext} from 'node:test'
import {appError,ApplicationError,command,providerNames,type AgentInstallation,type AgentInventoryState,type ProviderName} from '@mirai/contracts'
import {dispatch} from '../src/commands'
import {Store} from '../src/storage/database'
import {providerSetupFor} from '../src/providers/setup'
import {serve} from '../src/server'
import {discover,LineClient} from '../src/client'
import {downloadOfficialAgent, officialAgentSource, writeVerifiedAsset} from '../src/providers/installSources'
import {installAgent,type InstallationOptions} from '../src/providers/install'
import {probeAgentProgram,resolveAgentProgram,type AgentProgram} from '../src/providers/program'
import type {AgentEnvironment} from '../src/providers/inventory'

const issue=(code:string)=>(error:unknown)=>error instanceof ApplicationError&&error.issue.code===code

test('PACK Receitas oficiais cobrem os cinco clientes nos quatro destinos',()=>{
  const builds=[['win32','x64'],['linux','x64'],['darwin','x64'],['darwin','arm64']]
  const origins={
    antigravity:'https://storage.googleapis.com/antigravity-public/antigravity-cli/1.6.1-5833254750781440/',
    claude:'https://downloads.claude.ai/claude-code-releases/2.1.337/',
    codex:'https://github.com/openai/codex/releases/download/rust-v0.177.4/',
    copilot:'https://github.com/github/copilot-cli/releases/download/v1.0.126/',
    opencode:'https://github.com/anomalyco/opencode/releases/download/v1.19.6/',
  }
  for(const [id,origin] of Object.entries(origins)){
    const sources=builds.map(([platform,arch])=>officialAgentSource(id,platform,arch))
    assert.equal(new Set(sources.map(source=>source.url)).size,4)
    for(const [index,source] of sources.entries()){
      assert.ok(source.url.startsWith(origin))
      assert.match(source.sha256,/^[a-f0-9]{64}$/)
      assert.equal(source.entry.split('/').at(-1),(id==='antigravity'?'agy':id)+(index===0?'.exe':''))
    }
  }
})

test('PACK Origem arbitrária, destino inválido e adulteração são recusados',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'mirai-source-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const used:string[]=[]
  const signal=new AbortController().signal
  const download=(id:unknown,platform:string,arch:string)=>downloadOfficialAgent(id,platform,arch,join(dir,'asset'),signal,async input=>{
    used.push(String(input))
    return new Response(null,{status:302,headers:{Location:'https://example.test/asset'}})
  })
  await assert.rejects(download('https://example.test/run','linux','x64'),issue('agentInstallSourceUnavailable'))
  await assert.rejects(download('codex','freebsd','x64'),issue('agentInstallSourceUnavailable'))
  await assert.rejects(download('codex','win32','ia32'),issue('agentInstallSourceUnavailable'))
  assert.deepEqual(used,[])
  await assert.rejects(download('codex','linux','x64'),issue('agentInstallSourceUnavailable'))
  assert.deepEqual(used,[officialAgentSource('codex','linux','x64').url])
  const sha=createHash('sha256').update('official').digest('hex')
  await assert.rejects(writeVerifiedAsset(new Response('altered'),join(dir,'bad'),sha,signal),issue('agentInstallIntegrityFailed'))
  const verified=join(dir,'official')
  await writeVerifiedAsset(new Response('official'),verified,sha,signal)
  assert.equal(await readFile(verified,'utf8'),'official')
})

async function installFixture(t:TestContext,behavior:'signed-in'|'broken'|'missing'='signed-in'){
  const root=await mkdtemp(join(tmpdir(),'mirai-install-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const env:AgentEnvironment={id:'install-fixture',cwd:root,env:{HOME:root,USERPROFILE:root}}
  const attempts:string[]=[]
  const options:InstallationOptions={
    target:async()=>({platform:process.platform,arch:process.arch,root:join(root,'.local','share','mirai','agents')}),
    async stage(source,_target,directory){
      attempts.push(source.url)
      if(behavior==='missing')return
      const program=join(directory,source.entry)
      await mkdir(dirname(program),{recursive:true})
      await writeFile(program,behavior,{mode:0o700})
    },
    async inspect(id,selected){
      assert.equal(selected,env)
      const resolved=await resolveAgentProgram(id,env.cwd,env.env).catch(()=>undefined)
      if(!resolved)return {id,status:'missing'}
      const marker=await readFile(resolved.binary,'utf8')
      const fixture=join(process.cwd(),'apps/service/test/fixtures/inventory-cli.cjs')
      const version=await probeAgentProgram({...resolved,command:process.execPath,prefix:[fixture,id,marker]}).catch(()=>undefined)
      return {id,status:version?'ready':'failed'}
    },
  }
  const signal=new AbortController().signal
  return {root,env,options,attempts,install:(id:ProviderName,confirmed:boolean)=>installAgent(id,env,confirmed,signal,options)}
}

test('PACK-068 Cada cliente usa apenas sua receita confirmada',async t=>{
  const {install,attempts}=await installFixture(t)
  const clients=Object.keys(providerNames) as ProviderName[]
  await assert.rejects(install('codex',false),issue('agentInstallConfirmationRequired'))
  assert.deepEqual(attempts,[])
  for(const [i,id] of clients.entries()){
    assert.deepEqual(await install(id,true),{client:{id,status:'ready'},reused:false})
    assert.deepEqual(attempts,clients.slice(0,i+1).map(id=>officialAgentSource(id,process.platform,process.arch).url))
  }
})

test('PACK-069 Detecção antes da instalação evita reinstalar',async t=>{
  const {env,root,install,attempts}=await installFixture(t)
  const bin=join(root,'.local','bin')
  await mkdir(bin,{recursive:true})
  const client=join(bin,process.platform==='win32'?'claude.exe':'claude')
  await writeFile(client,'signed-in',{mode:0o700})
  assert.equal((await resolveAgentProgram('claude',env.cwd,env.env)).binary,client)
  assert.deepEqual(await install('claude',true),{client:{id:'claude',status:'ready'},reused:true})
  assert.deepEqual(attempts,[])
  assert.equal(await readFile(client,'utf8'),'signed-in')
})

test('PACK-071 Instalador sem executável válido não conclui',async t=>{
  for(const behavior of ['missing','broken'] as const){
    const {root,install,attempts,env}=await installFixture(t,behavior)
    await assert.rejects(install('claude',true),issue('agentInstallUnusable'))
    assert.equal(attempts.length,1)
    assert.deepEqual(await readdir(join(root,'.local','share','mirai','agents')),[])
    await assert.rejects(resolveAgentProgram('claude',env.cwd,env.env),issue('agentUnavailableDetail'))
  }
})

test('PACK Instalação concorrente compartilha a reserva e posterga a detecção',async t=>{
  const root=await mkdtemp(join(tmpdir(),'mirai-install-lock-'))
  const scope={environmentId:'test'}
  const store=new Store(join(root,'db'),scope.environmentId),owner={}
  let finish!:()=>void
  const installed=new Promise<void>(done=>{finish=done})
  const launches:ProviderName[]=[]
  let ready=false
  const setup=providerSetupFor(store,{
    async install(id){
      launches.push(id)
      await installed
      ready=true
      return {client:{id,status:'ready'},reused:false}
    },
    async inspect(id){return {id,status:ready&&id==='claude'?'ready':'missing'}},
  })
  t.after(async()=>{finish();await setup.close();store.close();await rm(root,{recursive:true,force:true})})
  const start=command('providers.install',scope,{provider:'claude',confirmed:true})
  const duplicate=command('providers.install',scope,{provider:'claude',confirmed:true})
  const request=async(action:string)=>dispatch(store,command(action,scope),owner,true)
  const first=await dispatch(store,start,owner,true)
  const second=await dispatch(store,duplicate,{},true)
  assert.deepEqual(first,second)
  assert.equal((first.installation as AgentInstallation).status,'installing')
  const detection=request('providers.detect')
  assert.equal((await request('providers.status')).inventory,null)
  assert.deepEqual(launches,['claude'])
  finish()
  const {inventory}=await detection
  assert.equal((inventory as AgentInventoryState).clients.find(row=>row.id==='claude')?.status,'ready')
  const replay=await dispatch(store,start,owner,true)
  assert.equal((replay.installation as AgentInstallation).status,'installed')
  assert.deepEqual(launches,['claude'])
})

test('PACK Cancelamento e falha liberam somente a instalação esperada',async t=>{
  const root=await mkdtemp(join(tmpdir(),'mirai-install-cancel-'))
  const scope={environmentId:'test'},store=new Store(join(root,'db'),scope.environmentId),owner={}
  let attempts=0
  const setup=providerSetupFor(store,{
    async install(id,_environment,_confirmed,signal){
      attempts++
      if(attempts===1){
        if(!signal.aborted)await new Promise<void>(done=>signal.addEventListener('abort',()=>done(),{once:true}))
        throw appError('agentInstallInterrupted')
      }
      if(attempts===2)throw appError('agentInstallIntegrityFailed')
      return {client:{id,status:'ready'},reused:false}
    },
    async inspect(id){return {id,status:'missing'}},
  })
  t.after(async()=>{await setup.close();store.close();await rm(root,{recursive:true,force:true})})
  const call=(action:string,payload={})=>dispatch(store,command(action,scope,payload),owner,true)
  await assert.rejects(call('providers.install',{provider:'claude',confirmed:true,command:'do something'}),issue('invalidAccess'))
  assert.equal(attempts,0)
  const payload={provider:'claude',confirmed:true}
  const active=await call('providers.install',payload)
  const operationId=(active.installation as AgentInstallation).operationId
  await assert.rejects(call('providers.cancelInstall',{provider:'claude',operationId:'wrong'}),issue('invalidAccess'))
  await call('providers.cancelInstall',{provider:'claude',operationId})
  const wait=(status:string,reason?:string)=>t.waitFor(async()=>{
    const [last]=(await call('providers.status')).installations as AgentInstallation[]
    assert.equal(last.status,status)
    assert.equal(last.issue?.code,reason)
  })
  await wait('failed','agentInstallInterrupted')
  await call('providers.install',payload)
  await wait('failed','agentInstallIntegrityFailed')
  await call('providers.install',payload)
  await wait('installed')
  assert.equal(attempts,3)
})

test('PACK A conexão sem credencial do desktop não pode configurar agentes',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'mirai-install-desktop-'))
  const scope={environmentId:'test'}
  const old=process.env.MIRAI_WORKSPACE_ROOT
  process.env.MIRAI_WORKSPACE_ROOT=join(dir,'workspaces')
  const stop=await serve(scope.environmentId,dir,undefined,undefined,{
    async inspect(id){return {id,status:'missing'}},
  })
  assert.ok(stop)
  t.after(async()=>{
    await stop()
    if(old===undefined)delete process.env.MIRAI_WORKSPACE_ROOT
    else process.env.MIRAI_WORKSPACE_ROOT=old
    await rm(dir,{recursive:true,force:true})
  })
  const plain=await discover(dir),desktop=await discover(dir,true)
  assert.ok(plain&&desktop)
  const unauthorized=new LineClient(plain,plain),authorized=new LineClient(desktop,desktop)
  await assert.rejects(unauthorized.request(command('providers.install',scope,{provider:'claude',confirmed:true})),issue('invalidAccess'))
  await assert.rejects(unauthorized.request(command('providers.status',scope)),issue('invalidAccess'))
  assert.deepEqual((await authorized.request(command('providers.detect',scope))).inventory,{
    environmentId:scope.environmentId,generation:1,status:'checked',
    clients:Object.keys(providerNames).map(id=>({id,status:'missing'})),
  })
})

async function loginFixture(t:TestContext,requiresInstall=false){
  const root=await mkdtemp(join(tmpdir(),'mirai-login-'))
  const scope={environmentId:'test'},store=new Store(join(root,'db'),scope.environmentId),owner={}
  const script=join(process.cwd(),'apps/service/test/fixtures/inventory-cli.cjs')
  const trace=join(root,'login-trace')
  const program:AgentProgram={
    binary:process.execPath, command:process.execPath, prefix:[], processCwd:root,cwd:root,
    env:{...process.env,HOME:root,USERPROFILE:root},fromWindows:false,
  }
  const setup=providerSetupFor(store,{
    async install(id,_environment,approved){
      assert.equal(approved,true)
      installed.add(id)
      return {client:{id,status:'login'},reused:false}
    },
    resolveLogin:async id=>({...program,prefix:[script,id,'login-fixture',trace]}),
    async inspect(id){
      if(requiresInstall&&!installed.has(id))return {id,status:'missing'}
      const entries=await readFile(trace,'utf8').catch(()=>'')
      return {id,status:entries.trim().split('\n').some(row=>row.startsWith(id+' '))?'ready':'login'}
    },
  })
  const installed=new Set<ProviderName>()
  t.after(async()=>{await setup.close();store.close();await rm(root,{recursive:true,force:true})})
  const call=(action:string,payload={},caller=owner)=>dispatch(store,command(action,scope,payload),caller,true)
  return {call,trace,store}
}

test('PACK-072 Login oficial dispensa digitação de comandos',async t=>{
  const {call,trace}=await loginFixture(t,true)
  assert.ok(((await call('providers.detect')).inventory as AgentInventoryState).clients.every(client=>client.status==='missing'))
  const flows={antigravity:'acp --login',claude:'auth login',codex:'login',copilot:'login',opencode:'auth login'}
  for(const [provider,args] of Object.entries(flows)){
    const {installation}=await call('providers.install',{provider,confirmed:true})
    const operation=installation as AgentInstallation
    assert.equal(operation.status,'installing')
    await t.waitFor(async()=>{
      const {inventory,installations}=await call('providers.status')
      const result=(installations as AgentInstallation[]).find(row=>row.operationId===operation.operationId)
      assert.equal(result?.status,'installed')
      assert.deepEqual(result?.client,{id:provider,status:'login'})
      assert.equal((inventory as AgentInventoryState).clients.find(row=>row.id===provider)?.status,'login')
    },process.platform==='win32'?{timeout:12000}:undefined)
    const {operationId}=await call('providers.login',{provider})
    await t.waitFor(async()=>{
      const result=await call('providers.loginRead',{operationId,after:0})
      assert.equal(result.status,'complete')
      assert.match(String(result.output),/fixture-only-auth-secret/)
    },process.platform==='win32'?{timeout:12000}:undefined)
    const {inventory}=await call('providers.status')
    assert.equal((inventory as AgentInventoryState).clients.find(row=>row.id===provider)?.status,'ready')
    await call('providers.loginClose',{operationId})
    assert.ok((await readFile(trace,'utf8')).trim().split('\n').includes(provider+' '+args))
  }
})

test('PACK Login mantém a interação na conexão que o iniciou e fora do histórico',async t=>{
  const {call,store}=await loginFixture(t)
  await assert.rejects(call('providers.login',{provider:'codex',args:['--with-api-key']}),issue('invalidAccess'))
  const {operationId}=await call('providers.login',{provider:'codex'})
  await assert.rejects(call('providers.loginRead',{operationId,after:0},{}),issue('invalidAccess'))
  await t.waitFor(async()=>assert.match(String((await call('providers.loginRead',{operationId,after:0})).output),/fixture-only-auth-secret/),process.platform==='win32'?{timeout:12000}:undefined)
  assert.ok(!JSON.stringify(store.events(0)).includes('fixture-only-auth-secret'))
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS n FROM operations').get()?.n,0)
  await call('providers.loginClose',{operationId})
  await assert.rejects(call('providers.loginRead',{operationId,after:0}),issue('invalidAccess'))
})
