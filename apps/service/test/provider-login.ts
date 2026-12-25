import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test,{type TestContext} from 'node:test'
import {ApplicationError,command,providerNames,type AgentInventoryState} from '@mirai/contracts'
import {dispatch} from '../src/commands'
import {Store} from '../src/storage/database'
import {providerSetupFor} from '../src/providers/setup'
import {serve} from '../src/server'
import {discover,LineClient} from '../src/client'
import type {AgentProgram} from '../src/providers/program'

const issue=(code:string)=>(error:unknown)=>error instanceof ApplicationError&&error.issue.code===code

test('PACK A conexão sem credencial do desktop não pode configurar agentes',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'mirai-setup-desktop-'))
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
  t.after(()=>{unauthorized.close();authorized.close()})
  await assert.rejects(unauthorized.request(command('providers.login',scope,{provider:'claude'})),issue('invalidAccess'))
  await assert.rejects(unauthorized.request(command('providers.status',scope)),issue('invalidAccess'))
  for(const action of ['providers.installPreview','providers.install','providers.cancelInstall']){
    await assert.rejects(authorized.request(command(action,scope,{provider:'claude'})),issue('unknownCommand'))
  }
  assert.deepEqual((await authorized.request(command('providers.detect',scope))).inventory,{
    environmentId:scope.environmentId,generation:1,status:'checked',
    clients:Object.keys(providerNames).map(id=>({id,status:'missing'})),
  })
})

async function loginFixture(t:TestContext){
  const root=await mkdtemp(join(tmpdir(),'mirai-login-'))
  const scope={environmentId:'test'},store=new Store(join(root,'db'),scope.environmentId),owner={}
  const script=join(process.cwd(),'apps/service/test/fixtures/inventory-cli.cjs')
  const trace=join(root,'login-trace')
  const program:AgentProgram={
    binary:process.execPath, command:process.execPath, prefix:[], processCwd:root,cwd:root,
    env:{...process.env,HOME:root,USERPROFILE:root},fromWindows:false,
  }
  const setup=providerSetupFor(store,{
    resolveLogin:async id=>({...program,prefix:[script,id,'login-fixture',trace]}),
    async inspect(id){
      const entries=await readFile(trace,'utf8').catch(()=>'')
      return {id,status:entries.trim().split('\n').some(row=>row.startsWith(id+' '))?'ready':'login'}
    },
  })
  t.after(async()=>{await setup.close();store.close();await rm(root,{recursive:true,force:true})})
  const call=(action:string,payload={},caller=owner)=>dispatch(store,command(action,scope,payload),caller,true)
  return {call,trace,store}
}

test('PACK-072 Login oficial dispensa digitação de comandos',async t=>{
  const {call,trace}=await loginFixture(t)
  assert.ok(((await call('providers.detect')).inventory as AgentInventoryState).clients.every(client=>client.status==='login'))
  const flows={antigravity:'acp --login',claude:'auth login',codex:'login',copilot:'login',opencode:'auth login'}
  for(const [provider,args] of Object.entries(flows)){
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
  await t.waitFor(async()=>{
    const result=await call('providers.loginRead',{operationId,after:0})
    assert.equal(result.status,'complete')
    assert.match(String(result.output),/fixture-only-auth-secret/)
  },process.platform==='win32'?{timeout:12000}:undefined)
  assert.ok(!JSON.stringify(store.events(0)).includes('fixture-only-auth-secret'))
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS n FROM operations').get()?.n,0)
  await call('providers.loginClose',{operationId})
  await assert.rejects(call('providers.loginRead',{operationId,after:0}),issue('invalidAccess'))
})
