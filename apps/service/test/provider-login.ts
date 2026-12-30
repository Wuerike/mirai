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
  await assert.rejects(unauthorized.request(command('providers.loginStatus',scope,{provider:'codex',operationId:'check'})),issue('invalidAccess'))
  for(const action of ['providers.installPreview','providers.install','providers.cancelInstall']){
    await assert.rejects(authorized.request(command(action,scope,{provider:'claude'})),issue('unknownCommand'))
  }
  assert.deepEqual((await authorized.request(command('providers.detect',scope))).inventory,{
    environmentId:scope.environmentId,generation:1,status:'checked',
    clients:Object.keys(providerNames).map(id=>({id,status:'missing'})),
  })
})

async function loginFixture(t:TestContext,interactive=false){
  const root=await mkdtemp(join(tmpdir(),'mirai-login-'))
  const scope={environmentId:'test'},store=new Store(join(root,'db'),scope.environmentId),owner={}
  const script=join(process.cwd(),'apps/service/test/fixtures/inventory-cli.cjs')
  const trace=join(root,'login-trace')
  const program:AgentProgram={
    binary:process.execPath, command:process.execPath, prefix:[], processCwd:root,cwd:root,
    env:{...process.env,HOME:root,USERPROFILE:root},fromWindows:false,
  }
  const setup=providerSetupFor(store,{
    resolveLogin:async id=>({...program,prefix:interactive?
      [join(process.cwd(),'apps/desktop/review/login-cli.cjs'),join(root,'state'),trace,'pt-BR']:[script,id,'login-fixture',trace]}),
    async inspect(id){
      const entries=await readFile(trace,'utf8').catch(()=>'')
      return {id,status:entries.trim().split('\n').some(row=>row.startsWith(id+' '))?'ready':'login'}
    },
  })
  t.after(async()=>{await setup.close();store.close();await rm(root,{recursive:true,force:true})})
  const call=(action:string,payload={},caller=owner)=>dispatch(store,command(action,scope,payload),caller,true)
  return {call,trace,store,owner,scope}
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

test('Configuração de agentes · consulta de abertura não inicia login nem revela dados de outra conexão',async t=>{
  const {call,store}=await loginFixture(t)
  const provider='codex'
  const lookup=(operationId:unknown,caller?:object)=>call('providers.loginStatus',{provider,operationId},caller)
  await assert.rejects(lookup(null),issue('invalidAccess'))
  assert.deepEqual(await lookup('missing'),{state:'none'})
  const {operationId}=await call('providers.login',{provider})
  assert.deepEqual(await lookup('other'),{state:'owned',operationId})
  assert.deepEqual(await lookup(operationId,{}),{state:'busy'})
  await t.waitFor(async()=>assert.equal((await call('providers.loginRead',{operationId,after:0})).status,'complete'),{timeout:12000})
  assert.deepEqual(await lookup(operationId),{state:'owned',operationId})
  assert.deepEqual(await lookup(operationId,{}),{state:'none'})
  assert.deepEqual(await lookup('other'),{state:'none'})
  await call('providers.loginClose',{operationId})
  assert.deepEqual(await lookup(operationId),{state:'none'})
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS n FROM operations').get()?.n,0)
})

test('Terminal de login · consulta confirma entrada sem repeti-la nem enviá-la ao histórico',async t=>{
  const {call,trace,store,owner,scope}=await loginFixture(t,true)
  const {operationId}=await call('providers.login',{provider:'codex'})
  const read=()=>call('providers.loginRead',{operationId,after:0})
  await t.waitFor(async()=>{
    const reply=await read()
    assert.equal(reply.inputReady,true)
    assert.match(String(reply.output),/Pressione/)
  },{timeout:10000})
  const write=command('providers.loginWrite',scope,{operationId,input:'h'})
  await assert.rejects(dispatch(store,write,{},true),issue('invalidAccess'))
  await assert.rejects(call('providers.loginWrite',{operationId,input:''}),issue('invalidAccess'))
  for(let i=0;i<2;i++)assert.deepEqual(await dispatch(store,write,owner,true),{accepted:true})
  await t.waitFor(async()=>assert.match(String((await read()).output),/Entrada recebida/))
  const receipt=await read()
  assert.equal(receipt.lastInputId,write.operationId)
  assert.equal((await call('providers.loginRead',{operationId,after:receipt.cursor})).output,'')
  await assert.rejects(call('providers.loginRead',{operationId,after:-1}),issue('invalidCursor'))
  await assert.rejects(call('providers.loginClose',{operationId},{}),issue('invalidAccess'))
  await call('providers.loginWrite',{operationId,input:'f'})
  await t.waitFor(async()=>assert.equal((await read()).status,'failed'))
  assert.equal((await read()).inputReady,false)
  assert.equal(await readFile(trace,'utf8'),'started\ninput\n')
  assert.equal(store.sql.prepare('SELECT COUNT(*) AS n FROM operations').get()?.n,0)
  assert.deepEqual(await call('providers.loginClose',{operationId}),{closed:true})
})
