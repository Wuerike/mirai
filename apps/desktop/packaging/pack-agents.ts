import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname,join,resolve} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as delay} from 'node:timers/promises'
import {parseArgs} from 'node:util'
import {command,isProviderName,providerNames,SERVICE_API_REVISION,type AgentInventoryState,type Data,type Event,type Target} from '@mirai/contracts'
import {discover,LineClient} from '../../service/src/client'
import {digestText,productEvidence,productPaths,readInstaller,readJson,sourceRevision,targetId,verifyAgentEvidence,
  verifyMeasurement,writeProof,type AgentProof,type Measurement} from './pack-evidence'

const string={type:'string'} as const
const {values}=parseArgs({options:{disposable:{type:'boolean'},agent:string,executable:string,pack:string,out:string}})
assert.ok(values.disposable,'Execute somente em um ambiente descartável com cliente e conta de teste autorizados')
const provider=values.agent
assert.ok(isProviderName(provider)&&values.executable&&values.pack&&values.out,
  'Informe --agent, --executable, --pack e --out')
const {platform,arch}=process
const executable=resolve(values.executable)
const revision=sourceRevision(process.cwd())
assert.ok(revision,'Informe a revisão limpa para a prova com o cliente')
const installer=await readInstaller(values.pack)
const measurement=await readJson<Measurement>(join(dirname(values.pack),targetId({platform,arch})+'.json'))
verifyMeasurement(measurement,{platform,arch,file:installer.file},measurement.version,revision,installer)
const product=await productEvidence(executable,platform,arch)
assert.deepEqual(product,measurement.product)
assert.deepEqual(product.forbidden,[])
const {runtime,service}=productPaths(executable,platform,arch)
const profile=await mkdtemp(join(tmpdir(),'mirai-pack-agent-'))
const env={environmentId:'local'}
const absent=Object.fromEntries(Object.keys(providerNames).filter(id=>id!==provider)
  .map(id=>[`MIRAI_${id.toUpperCase()}_PATH`,join(profile,'absent-'+id)]))
type Request=(action:string,target?:Target,payload?:Data)=>Promise<Data>

async function runService<T>(run:(request:Request,pid:number)=>Promise<T>){
  const child=spawn(runtime,[service,'--serve',env.environmentId,profile],{
    env:{...process.env,...absent,MIRAI_WORKSPACE_ROOT:join(profile,'activities')},
    stdio:'ignore',windowsHide:true,
  })
  const exit=once(child,'exit')
  void exit.catch(()=>{})
  const timeout=AbortSignal.timeout(180_000)
  let client:LineClient|undefined
  const abort=()=>client?.close()
  timeout.addEventListener('abort',abort,{once:true})
  try{
    const startup=AbortSignal.any([timeout,AbortSignal.timeout(15_000)])
    while(!client){
      startup.throwIfAborted()
      assert.ok(child.pid&&child.exitCode===null&&child.signalCode===null,'O serviço encerrou antes de expor o socket')
      const socket=await discover(profile,true)
      if(socket)client=new LineClient(socket,socket)
      else await delay(100,undefined,{signal:startup})
    }
    const local=client
    const request:Request=(action,target=env,payload={})=>local.request(command(action,target,payload))
    const info=await request('system.info')
    assert.ok(typeof info.pid==='number'&&info.pid===child.pid)
    assert.equal(info.apiRevision,SERVICE_API_REVISION)
    assert.equal(info.build,product.service.slice(0,16))
    const result=await run(request,info.pid)
    const {reservation}=await request('updates.reserve')
    await request('updates.commit',env,{reservation})
    let timer:ReturnType<typeof setTimeout>|undefined
    try{
      const [code]=await Promise.race([exit,new Promise<never>((_,reject)=>{
        timer=setTimeout(()=>reject(Error('O serviço não encerrou após o ensaio')),10000)
      })])
      assert.equal(code,0)
    }finally{clearTimeout(timer)}
    return result
  }finally{
    timeout.removeEventListener('abort',abort)
    client?.close()
    if(child.pid&&child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL')
    await exit.catch(()=>{})
  }
}

function nativeThread(target:Target){
  const db=new DatabaseSync(join(profile,'mirai.sqlite'),{readOnly:true})
  try{
    const row=db.prepare('SELECT provider,conversation,thread_id FROM chat_sessions WHERE id=?').get(target.sessionId!)
    assert.equal(row?.provider,provider)
    assert.equal(row?.conversation,target.conversationId)
    assert.ok(typeof row?.thread_id==='string'&&row.thread_id)
    return digestText(row.thread_id)
  }finally{db.close()}
}

async function turn(request:Request,target:Target,text:string,expected:string){
  const existing=(await request('events.read',env,{after:0})).events as Event[]
  let cursor=existing.at(-1)?.sequence??0
  await request('chat.send',target,{text})
  const answer=new Map<string,{turn?:string;text:string}>()
  const timeout=AbortSignal.timeout(135_000)
  while(!timeout.aborted){
    const {events}=await request('events.read',env,{after:cursor})
    for(const event of events as Event[]){
      cursor=event.sequence
      if(event.target.sessionId!==target.sessionId||event.target.conversationId!==target.conversationId)continue
      const payload=event.payload
      if(['chat.failed','provider.intervention','provider.disconnected'].includes(event.kind)||
          event.kind==='chat.request'&&payload.state==='pending')throw Error('O cliente não concluiu o turno de ensaio')
      if(event.kind==='chat.item'&&payload.kind==='text'&&payload.provider===provider&&typeof payload.text==='string')
        answer.set(String(payload.itemId),{turn:event.target.turnId,text:payload.text})
      if(event.kind==='turn.completed'){
        assert.equal(payload.status,'completed')
        const id=event.target.turnId
        assert.ok(id)
        const response=[...answer.values()].filter(item=>item.turn===id).map(item=>item.text).join('\n')
        assert.ok(response.includes(expected),'A resposta atribuída ao cliente não confirmou o desafio')
        return {thread:nativeThread(target),turn:digestText(id),answer:digestText(response)}
      }
    }
    await delay(200,undefined,{signal:timeout})
  }
  throw Error('Tempo esgotado aguardando uma resposta do cliente')
}

try {
  const token='MIRAI-'+randomUUID()
  const first=await runService(async(request,pid)=>{
    const activity=await request('workspace.create',env,{title:'Prova de retomada',selection:[],provider,accessMode:'read-only'})
    const scope=activity.target as Target
    const {inventory}=await request('providers.detect',scope) as {inventory:AgentInventoryState}
    const ready=inventory.clients.filter(client=>client.status==='ready')
    assert.deepEqual(ready.map(client=>client.id),[provider],'Prepare apenas o cliente real escolhido e conclua o login')
    assert.ok(ready[0].version)
    const {target}=await request('session.create',scope,{provider,accessMode:'read-only'})
    const session=target as Target
    return {session,version:ready[0].version,turn:{
      ...await turn(request,session,`Remember this test token for my next message: ${token}. Reply only with SAVED.`,'SAVED'),pid,
    }}
  })
  const resumed=await runService(async(request,pid)=>{
    assert.equal(nativeThread(first.session),first.turn.thread)
    return {...await turn(request,first.session,'Reply only with the exact test token that I asked you to remember.',token),pid}
  })
  const record:AgentProof={schema:1,provider,clientVersion:first.version,revision,platform,arch,installer,
    service:product.service,first:first.turn,resumed,recalled:true}
  verifyAgentEvidence(record,provider,[measurement],revision)
  await writeProof(values.out,provider,record)
  console.log(providerNames[provider],'iniciou e retomou o mesmo ID nativo')
} catch {
  console.error(providerNames[provider],'não concluiu a prova de abertura e retomada')
  process.exitCode=1
} finally{
  await rm(profile,{recursive:true,force:true,maxRetries:15,retryDelay:150})
}
