import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { command, SERVICE_API_REVISION } from '@mirai/contracts'
import { discover, LineClient } from '../../service/src/client'

// Launch the shipped desktop. Its renderer must reach the preload and start the bundled service.
const executable=process.argv[2]
assert.ok(executable,'Informe o caminho do executável instalado')
const profile=await mkdtemp(join(tmpdir(),'Mirai smoke '))
const app=spawn(resolve(executable),['--user-data-dir='+profile],{
  env:{...process.env,MIRAI_WORKSPACE_ROOT:join(profile,'activities'),MIRAI_CODEX_PATH:join(profile,'absent-codex')},stdio:'inherit',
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
      assert.equal(usage.subscription,null)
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
