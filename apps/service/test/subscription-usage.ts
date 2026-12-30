import { formatsForLocale } from '../../ui/src/ui/format'
import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { openClaudeUsage, readClaudeUsage } from '../src/providers/claudeUsage'

test('Claude consulta as janelas da identidade configurada e preserva percentual zero', async () => {
  const account = { email:'alice@example.invalid', subscriptionType:'pro', apiProvider:'firstParty' }
  const read = (identity:typeof account | {}, limits:unknown) => readClaudeUsage(async () => ({
    accountInfo:async () => identity, usage:async () => limits, close() {},
  }))
  const result = await read(account, {rate_limits_available:true, rate_limits:{
    five_hour:{utilization:0, resets_at:'2030-01-01T00:00:00Z'}, seven_day:{utilization:88},
    extra_usage:{is_enabled:true,monthly_limit:1500,used_credits:500,currency:'USD'},
  }})
  assert.deepEqual(result?.windows, [{label:'5h',percent:0,resetsAt:Date.UTC(2030,0,1)},{label:'7d',percent:88}])
  assert.deepEqual(result?.balances, [{label:'Extra',value:10,unit:'USD'}])
  assert.equal(JSON.stringify(result).includes(account.email),false)
  assert.equal(await read({},{}),null)
  assert.equal(await read({email:account.email},{}),null)
  assert.equal((await read({subscriptionType:'max'},{}))?.status,'unavailable')
  assert.equal((await read(account,{rate_limits_available:false}))?.status,'unavailable')
  const failed = await readClaudeUsage(async()=>({accountInfo:async()=>account,usage:async()=>{throw Error('private')},close(){}}))
  assert.equal(failed?.status,'failed')
  assert.equal(failed?.account,result?.account)
})

import {spawn} from 'node:child_process'
import {readCodexUsage} from '../src/providers/codexUsage'

test('Codex lê a conta e as cotas pelo mesmo app-server, separando janelas, créditos e API key', async()=>{
  const lookup=(accounts:unknown[],limits:unknown)=>{
    const program=`
      const lines=require('node:readline').createInterface({input:process.stdin})
      const accounts=JSON.parse(process.argv[1]),limits=JSON.parse(process.argv[2])
      lines.on('line',line=>{
        const {method,id}=JSON.parse(line)
        if(id===undefined)return
        let result
        if(method==='initialize')result={}
        else if(method==='account/read')result={account:accounts.shift()}
        else if(method==='account/rateLimits/read')result=limits
        else process.exit(10)
        console.log(JSON.stringify({id,result}))
      })
    `
    return readCodexUsage(cwd=>({cwd,child:spawn(process.execPath,['-e',program,JSON.stringify(accounts),JSON.stringify(limits)],{stdio:'pipe'})}))
  }
  const active={type:'chatgpt',email:'one@example.invalid',planType:'plus'}
  const limits={rateLimits:{primary:{windowDurationMins:300,usedPercent:0,resetsAt:1900000000},secondary:{windowDurationMins:10080,usedPercent:71},credits:{hasCredits:true,balance:'0'}}}
  const valid=await lookup([active,active],limits)
  assert.deepEqual(valid?.windows,[{label:'5h',percent:0,resetsAt:1900000000000},{label:'7d',percent:71}])
  assert.deepEqual(valid?.balances,[{label:'Codex',unit:'credits',value:0}])
  assert.equal(await lookup([{type:'apiKey'}],{}),null)
  assert.equal(await lookup([null],{}),null)
  assert.equal((await lookup([active,active],{}))?.status,'unavailable')
  const swapped=await lookup([active,{...active,email:'two@example.invalid'}],limits)
  assert.equal(swapped?.status,'mismatch')
  assert.deepEqual(swapped?.windows,[])
})

import {readOpenCodeUsage,openCodeCredential} from '../src/providers/opencodeUsage'

test('OpenCode consulta Go com a credencial configurada e separa saldo Zen, zero, falha e ausência', async()=>{
  const key='only-for-this-fixture'
  const source=async()=>({key,org:'org-fixture'})
  const read=(goStatus:number,go:unknown,billing:unknown)=>readOpenCodeUsage(source,async(url,options)=>{
    assert.equal(new Headers(options?.headers).get('authorization'),'Bearer '+key)
    const path=new URL(String(url)).pathname
    if(path==='/console/api/billing/status') {
      assert.equal(new Headers(options?.headers).get('x-org-id'),'org-fixture')
      return Response.json(billing)
    }
    assert.equal(path,'/zen/go/v1/usage')
    return Response.json(go,{status:goStatus})
  })
  const go=await read(200,{usage:{rolling:{percent:25},weekly:{percent:0,resetsAt:'2031-01-02T00:00:00Z'},monthly:{percent:88}}},null)
  assert.deepEqual(go?.windows,[{label:'5h',percent:25},{label:'7d',percent:0,resetsAt:Date.UTC(2031,0,2)},{label:'1mo',percent:88}])
  const balance=await read(403,{error:{type:'EntitlementError'}},{billingMode:'prepaid',mode:'pay-as-you-go',balanceMicroCents:'0'})
  assert.deepEqual(balance?.balances,[{label:'Zen',unit:'USD',value:0}])
  assert.deepEqual(balance?.windows,[])
  assert.equal(await read(403,{error:{type:'EntitlementError'}},{}),null)
  assert.equal((await read(200,{usage:{}},{}))?.status,'unavailable')
  assert.equal((await read(503,{},{}))?.status,'failed')
  assert.equal(JSON.stringify(go).includes(key),false)
  assert.equal(await readOpenCodeUsage(async()=>null,async()=>{throw Error('must not connect')}),null)
  assert.deepEqual(openCodeCredential({'opencode-go':{type:'api',key}},'different'),{key})
  assert.equal(openCodeCredential({other:{type:'api',key}},undefined),null)
})

import {openCopilotUsage,readCopilotUsage} from '../src/providers/copilotUsage'

test('Copilot confere login e host das cotas e aceita cache somente da conta ativa',async()=>{
  const active={isAuthenticated:true,login:'Fixture',host:'https://github.com'}
  const live={quotaSnapshots:{premium_interactions:{entitlementRequests:10,usedRequests:10,remainingPercentage:0,tokenBasedBilling:true,resetDate:'2031-02-01'}}}
  const cached={login:'fixture',quota_snapshots:{premium_interactions:{quota_remaining:2,token_based_billing:true}}}
  const run=(current:typeof active,payload:unknown,cache:unknown=null,cacheHost=active.host)=>readCopilotUsage(async()=>({
    start:async()=>{},active:async()=>active,live:async()=>({identity:current,data:payload}),cached:async()=>({host:cacheHost,user:cache}),close:async()=>{},
  }))
  const result=await run(active,live)
  assert.deepEqual(result?.windows,[{label:'Premium',percent:100,resetsAt:Date.UTC(2031,1,1)}])
  assert.deepEqual(result?.balances,[{label:'Premium',unit:'credits',value:0,resetsAt:Date.UTC(2031,1,1)}])
  assert.equal((await run(active,{}))?.status,'unavailable')
  const other={...active,login:'Other'}
  const rejected=await run(other,live)
  assert.equal(rejected?.status,'mismatch')
  assert.deepEqual(rejected?.balances,[])
  assert.equal((await run(other,live,cached,'other.example'))?.status,'mismatch')
  const same=await run(other,live,cached)
  const wrongCache=await readCopilotUsage(async()=>({start:async()=>{},active:async()=>active,live:async()=>{throw Error('offline')},
    cached:async()=>({host:active.host,user:{...cached,login:'other'}}),close:async()=>{}}))
  assert.equal(wrongCache?.status,'mismatch')
  assert.deepEqual(wrongCache?.balances,[])
  assert.equal(same?.cached,true)
  assert.deepEqual(same?.balances,[{label:'Premium',unit:'credits',value:2}])
})

import {command,type SubscriptionUsage} from '@mirai/contracts'
import {dispatch,subscriptionsFor} from '../src/commands'
import {Store} from '../src/storage/database'
import {failed,reading,type UsageReader} from '../src/providers/usage'
import {windowsProfileCommand} from '../src/providers/opencodeUsage'
import {Subscriptions} from '../src/providers/subscriptions'

test('PACK Leituras tardias de uso preservam a conta de cada ambiente',async()=>{
  let finish=()=>{}
  const wait=new Promise<void>(resolve=>{finish=resolve})
  const none=async()=>null
  const usage=new Subscriptions({antigravity:none,claude:none,copilot:none,opencode:none,codex:async(_hold,environment)=>{
    if(environment?.id==='test')await wait
    return reading(environment?.id??'indefinido',[],[{label:'Créditos',unit:'credits',value:environment?.id==='test'?1:2}])
  }})
  const local={id:'test',cwd:'local'}, guest={id:'test:wsl:ubuntu',cwd:'guest'}
  const old=usage.read('codex',local)
  const current=usage.read('codex',guest)
  try{
    assert.notEqual(current,old)
    assert.deepEqual((await current)?.summary,{label:'Créditos',unit:'credits',value:2})
  }finally{finish()}
  assert.deepEqual((await old)?.summary,{label:'Créditos',unit:'credits',value:1})
  assert.deepEqual((await usage.read('codex',guest))?.summary,{label:'Créditos',unit:'credits',value:2})
})

test('leituras concorrentes preservam um retrato por conta e respeitam Retry-After mesmo ao trocar a identidade',async t=>{
  const store=new Store(':memory:','usage')
  t.after(()=>store.close())
  let account='private-account',attempt=0,next:()=>void=()=>{}
  const blocked=new Promise<void>(resolve=>{next=resolve})
  const source:UsageReader=async hold=>{
    const held=hold?.(account)
    if(held)return held
    attempt++
    if(attempt===1){await blocked;return reading(account,[{label:'5h',percent:12},{label:'7d',percent:91}],[{label:'Premium',unit:'credits',value:3}])}
    if(attempt===2)return {...failed(account),retryAt:Date.now()+120000}
    return reading(account)
  }
  subscriptionsFor(store,{antigravity:async()=>null,codex:source,claude:async()=>null,copilot:async()=>{throw Error('private-error')},opencode:async()=>reading('go',[],[{label:'Zen',unit:'USD',value:0}])})
  const read=(provider:string)=>dispatch(store,command('usage.read',{environmentId:'usage'},{provider}))
  const first=read('codex'),also=read('codex')
  assert.deepEqual((await read('copilot')).subscription,{provider:'copilot',status:'unavailable',updatedAt:null,windows:[],balances:[],summary:null})
  assert.deepEqual(((await read('opencode')).subscription as SubscriptionUsage).summary,{label:'Zen',unit:'USD',value:0})
  next()
  const a=(await first).subscription as SubscriptionUsage
  assert.deepEqual(await also,{subscription:a})
  assert.deepEqual(a.summary,{label:'7d',percent:91})
  assert.equal(attempt,1)
  const stale=(await read('codex')).subscription as SubscriptionUsage
  assert.equal(stale.status,'stale')
  assert.equal(stale.updatedAt,a.updatedAt)
  assert.deepEqual(stale.windows,a.windows)
  assert.deepEqual((await read('codex')).subscription,stale)
  assert.equal(attempt,2)
  account='another-private-account'
  const switched=(await read('codex')).subscription as SubscriptionUsage
  assert.equal(switched.status,'unavailable')
  assert.equal(switched.summary,null)
  assert.equal(attempt,3)
  assert.equal(JSON.stringify([switched,a,stale,store.events(0)]).includes('private-'),false)
})

test('a sonda OpenCode chama o perfil Windows via init mesmo sem registro binfmt',async()=>{
  const calls:string[]=[]
  const result=await windowsProfileCommand(['/first','/windows'],async path=>{
    calls.push(path)
    return path==='/windows/powershell.exe'
  })
  assert.deepEqual(result,{program:'/init',prefix:['/windows/powershell.exe','powershell.exe']})
  assert.deepEqual(calls,['/first/powershell.exe','/windows/powershell.exe'])
})

test('a inicialização normal registra os leitores do ambiente sem injeção',async t=>{
  const store=new Store(':memory:','native')
  t.after(()=>store.close())
  const configuration={MIRAI_OPENCODE_PATH:process.execPath,OPENCODE_AUTH_CONTENT:'{}',OPENCODE_API_KEY:''}
  for(const [key,value] of Object.entries(configuration)){
    const saved=process.env[key]
    process.env[key]=value
    t.after(()=>{if(saved===undefined)delete process.env[key];else process.env[key]=saved})
  }
  const reply=await dispatch(store,command('usage.read',{environmentId:'native'},{provider:'opencode'}))
  assert.deepEqual(reply,{subscription:null})
})

test('uma credencial ainda sem assinatura identificada respeita a espera da fonte',async t=>{
  const store=new Store(':memory:','limited')
  t.after(()=>store.close())
  let attempts=0
  const empty=async()=>null
  subscriptionsFor(store,{antigravity:empty,claude:empty,codex:empty,copilot:empty,opencode:async hold=>{
    const existing=hold?.('fixture')
    if(existing)return existing
    attempts++
    return {...failed('fixture'),retryAt:Date.now()+60000}
  }})
  const call=()=>dispatch(store,command('usage.read',{environmentId:'limited'},{provider:'opencode'}))
  const result=await call()
  assert.equal((result.subscription as SubscriptionUsage).status,'unavailable')
  assert.deepEqual(await call(),result)
  assert.equal(attempts,1)
})

test('o contrato público associa o login Copilot à mesma conta em leituras atuais e em cache',async t=>{
  const store=new Store(':memory:','names')
  t.after(()=>store.close())
  let login='first-person',cachedLogin=login,offline=false
  const identity=()=>({isAuthenticated:true,login,host:'https://github.com'})
  const empty=async()=>null
  subscriptionsFor(store,{antigravity:empty,claude:empty,codex:empty,opencode:empty,copilot:()=>readCopilotUsage(async()=>({
    start:async()=>{},active:async()=>identity(),close:async()=>{},
    live:async()=>{
      if(offline)throw Error('offline')
      return {identity:identity(),data:{quotaSnapshots:{chat:{remaining:17}}}}
    },
    cached:async()=>({host:identity().host,user:{login:cachedLogin,quota_snapshots:{chat:{remaining:9}}}}),
  }))})
  const read=async()=>(await dispatch(store,command('usage.read',{environmentId:'names'},{provider:'copilot'}))).subscription as SubscriptionUsage
  const first=await read()
  assert.equal(first.publicName,'first-person')
  assert.deepEqual(first.summary,{label:'Chat',unit:'requests',value:17})
  offline=true
  const cached=await read()
  assert.deepEqual([cached.publicName,cached.status,cached.summary],['first-person','stale',{label:'Chat',unit:'requests',value:9}])
  login='second-person'
  const switched=await read()
  assert.deepEqual([switched.publicName,switched.status,switched.summary],[undefined,'unavailable',null])
  cachedLogin=login
  const second=await read()
  assert.deepEqual([second.publicName,second.status],['second-person','stale'])
  login='private@example.invalid';offline=false
  const unnamed=await read()
  assert.deepEqual([unnamed.publicName,unnamed.status,unnamed.summary],[undefined,'available',first.summary])
  assert.doesNotMatch(JSON.stringify(unnamed),/example.invalid|github.com|[0-9a-f]{64}/)
})

test('PACK Claude consulta janelas no executável local e conserva zero sem expor a conta',async t=>{
  const source=await localClaudeUsage(t,'stable')
  const result=await readClaudeUsage(source)
  assert.equal(result?.status,'available')
  assert.deepEqual(result?.windows,[{label:'5h',percent:0,resetsAt:Date.UTC(2031,1,1)},{label:'7d',percent:52}])
  assert.equal(JSON.stringify(result).includes('fixture@example.invalid'),false)
})

test('Claude associa o plano Enterprise do login ao nome de exibição do stream de cotas',async t=>{
  const enterprise=await readClaudeUsage(await localClaudeUsage(t,'enterprise'))
  assert.equal(enterprise?.status,'available')
  assert.deepEqual(enterprise?.windows,[{label:'Extra',percent:65.71}])
  assert.deepEqual(enterprise?.balances,[{label:'Extra',value:171.45,unit:'USD'}])
  const mismatch=await readClaudeUsage(await localClaudeUsage(t,'other-plan'))
  assert.equal(mismatch?.status,'unavailable')
  assert.deepEqual(mismatch?.balances,[])
})

test('PACK Claude recusa cotas de outra organização e informa ausência de janelas',async t=>{
  const changed=await readClaudeUsage(await localClaudeUsage(t,'swap'))
  assert.equal(changed?.status,'mismatch')
  assert.deepEqual(changed?.windows,[])
  const absent=await readClaudeUsage(await localClaudeUsage(t,'unavailable'))
  assert.equal(absent?.status,'unavailable')
  assert.deepEqual(absent?.windows,[])
  assert.equal(await readClaudeUsage(await localClaudeUsage(t,'api-key')),null)
})

async function localClaudeUsage(t:TestContext,mode:string){
  const root=await mkdtemp(join(tmpdir(),'mirai-claude-usage-'))
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:5}))
  const state=join(root,'identity')
  return ()=>openClaudeUsage(async ()=>({
    cwd:root,processCwd:root,binary:process.execPath,command:process.execPath,fromWindows:false,env:{...process.env},
    prefix:[resolve('apps/service/test/fixtures/claude-usage.mjs'),state,mode],
  }))
}

test('PACK Copilot consulta cotas no executável local e separa contas por host',async t=>{
  const data=await readCopilotUsage(await localCopilotUsage(t,'live'))
  assert.equal(data?.publicName,'Fixture')
  assert.deepEqual(data?.balances,[{label:'Premium',unit:'credits',value:0,resetsAt:Date.UTC(2031,1,1)}])
  const changed=await readCopilotUsage(await localCopilotUsage(t,'host-swap'))
  assert.equal(changed?.status,'mismatch')
  assert.deepEqual(changed?.balances,[])
  assert.notEqual(data?.account,changed?.account)
})

test('PACK Copilot só usa cache associado e recusa janela de cota vencida',async t=>{
  const data=await readCopilotUsage(await localCopilotUsage(t,'valid-cache'))
  assert.equal(data?.cached,true)
  assert.deepEqual(data?.balances,[{label:'Premium',unit:'credits',value:2,resetsAt:Date.UTC(2031,1,1)}])
  const expired=await readCopilotUsage(await localCopilotUsage(t,'expired-cache'))
  assert.equal(expired?.status,'unavailable')
  assert.deepEqual(expired?.balances,[])
  const unverified=await readCopilotUsage(await localCopilotUsage(t,'unsupported'))
  assert.deepEqual(unverified,failed(null))
})

async function localCopilotUsage(t:TestContext,mode:string){
  const root=await mkdtemp(join(tmpdir(),'mirai-copilot-usage-'))
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:5}))
  return ()=>openCopilotUsage(async ()=>({
    cwd:root,processCwd:root,binary:process.execPath,command:process.execPath,fromWindows:false,env:{...process.env},
    prefix:[resolve('apps/service/test/fixtures/copilot-usage.mjs'),mode],
  }))
}


test('Cotas limitam percentuais e créditos a duas casas e fixam duas em moeda',()=>{
  for(const [language,decimal] of [['pt-BR',','],['en','.']]){
    const {numbers,money}=formatsForLocale(language)
    assert.deepEqual([0.6000000000000005,6.299999999999997,61.08,99.996,0.004].map(value=>numbers.format(value)),
      ['0'+decimal+'6','6'+decimal+'3','61'+decimal+'08','100','0'])
    assert.deepEqual([194.6,1.23456789,0].map(value=>money.format(value)),['194'+decimal+'60','1'+decimal+'23','0'+decimal+'00'])
  }
})

test('uma leitura pendente expira sem expor dados da conta anterior nem substituir a leitura seguinte',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const empty=async()=>null
  let count=0
  let release!:(value:ReturnType<typeof reading>)=>void
  const late=new Promise<ReturnType<typeof reading>>(resolve=>{release=resolve})
  const usage=new Subscriptions({claude:empty,antigravity:empty,copilot:empty,opencode:empty,codex:async()=>{
    if(++count===2)return late
    if(count===4)return failed('account-3')
    return reading('account-'+count,[{label:'5h',percent:count}])
  }})
  assert.equal((await usage.read('codex'))?.windows[0].percent,1)
  const second=usage.read('codex')
  t.mock.timers.tick(15001)
  assert.deepEqual(await second,{provider:'codex',status:'unavailable',updatedAt:null,windows:[],balances:[],summary:null})
  assert.equal((await usage.read('codex'))?.windows[0].percent,3)
  release(reading('old',[{label:'5h',percent:99}]))
  await late
  const stale=await usage.read('codex')
  assert.equal(stale?.status,'stale')
  assert.equal(stale?.windows[0].percent,3)
})
