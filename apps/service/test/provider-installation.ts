import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import test,{type TestContext} from 'node:test'
import {ApplicationError,providerNames,type ProviderName} from '@mirai/contracts'
import {downloadOfficialAgent, officialAgentSource, writeVerifiedAsset} from '../src/providers/installSources'
import {installAgent,type InstallationOptions} from '../src/providers/install'
import {probeAgentProgram,resolveAgentProgram} from '../src/providers/program'
import type {AgentEnvironment} from '../src/providers/inventory'

const issue=(code:string)=>(error:unknown)=>error instanceof ApplicationError&&error.issue.code===code

test('PACK Receitas oficiais cobrem os quatro clientes nos quatro destinos',()=>{
  const builds=[['win32','x64'],['linux','x64'],['darwin','x64'],['darwin','arm64']]
  const origins={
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
      assert.equal(source.entry.split('/').at(-1),id+(index===0?'.exe':''))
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
