import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname,join,resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { command, providerNames, SERVICE_API_REVISION } from '@mirai/contracts'
import { discover, LineClient } from '../../service/src/client'
import {productEvidence,readInstaller,readJson,sourceRevision,targetId,verifyInstalledProof,verifyMeasurement,writeProof,
  type InstalledProof,type Measurement} from './pack-evidence'

// Launch the shipped desktop. Its renderer must reach the preload and start the bundled service.
const {positionals,values}=parseArgs({allowPositionals:true,options:{pack:{type:'string'},out:{type:'string'}}})
const [executable]=positionals
assert.ok(executable,'Informe o caminho do executável instalado')
assert.equal(!!values.pack,!!values.out,'Use --pack e --out para registrar a prova do pacote')
const {platform,arch}=process
const id=targetId({platform,arch})
const measurement=values.pack?await readJson<Measurement>(join(dirname(values.pack),id+'.json')):undefined
const revision=measurement?sourceRevision(process.cwd()):null
const installer=values.pack?await readInstaller(values.pack):undefined
if(measurement&&installer){
  assert.ok(revision,'Informe a revisão limpa para a prova nativa')
  verifyMeasurement(measurement,{platform,arch,file:installer.file},measurement.version,revision,installer)
}
const profile=await mkdtemp(join(tmpdir(),'Mirai smoke '))
const absent=Object.fromEntries(Object.keys(providerNames).map(provider=>[`MIRAI_${provider.toUpperCase()}_PATH`,join(profile,'absent-'+provider)]))
const app=spawn(resolve(executable),['--user-data-dir='+profile],{
  env:{...process.env,...absent,MIRAI_WORKSPACE_ROOT:join(profile,'activities')},stdio:'inherit',
})
const exit=once(app,'exit')
let servicePid:number|undefined
async function check(signal:AbortSignal) {
  for(;;){
    signal.throwIfAborted()
    const socket=await discover(join(profile,'service'))
    if(!socket){await delay(150,undefined,{signal});continue}
    const client=new LineClient(socket,socket)
    const timeout=()=>client.close()
    signal.addEventListener('abort',timeout,{once:true})
    try {
      const info=await client.request(command('system.info',{environmentId:'local'}))
      assert.equal(info.environmentId,'local')
      assert.ok(typeof info.pid==='number' && info.pid>1)
      servicePid=info.pid
      assert.equal(info.apiRevision,SERVICE_API_REVISION)
      const usage=await client.request(command('usage.read',{environmentId:'local'},{provider:'codex'}))
      assert.deepEqual(usage.subscription,{
        provider:'codex',status:'unavailable',updatedAt:null,windows:[],balances:[],summary:null,
      })
      if(measurement&&installer&&revision&&values.out){
        assert.equal(typeof info.build,'string')
        const product=await productEvidence(resolve(executable),platform,arch)
        const record:InstalledProof={schema:1,platform,arch,revision,installer,product,serviceBuild:String(info.build)}
        verifyInstalledProof(record,measurement,revision)
        await writeProof(values.out,id,record)
      }
      console.log('Desktop instalado conectado ao serviço local:',process.platform,process.arch)
    } finally {signal.removeEventListener('abort',timeout);client.close()}
    return
  }
}
const controller=new AbortController()
try {
  await Promise.race([check(AbortSignal.any([controller.signal,AbortSignal.timeout(60000)])),
    exit.then(([code])=>{throw Error('Desktop encerrou antes de conectar: '+code)})])
} finally {
  controller.abort()
  if(app.pid && app.exitCode===null && app.signalCode===null){app.kill();await exit}
  if(servicePid) process.kill(servicePid)
  await rm(profile,{recursive:true,force:true,maxRetries:15,retryDelay:150})
}
