import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdtemp,readFile,rm } from 'node:fs/promises'
import { createConnection,createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { build } from 'esbuild'
import { command } from '@mirai/contracts'

async function lineClient(){
  const result=await build({entryPoints:['apps/service/src/client.ts'],bundle:true,platform:'node',format:'esm',write:false})
  return (await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'))).LineClient
}

test('reset TCP rejeita as requisições pendentes do cliente sem erro não tratado no leitor de linhas',{timeout:10000},async t=>{
  const LineClient=await lineClient()
  const server=createServer(peer=>peer.once('data',()=>peer.resetAndDestroy()))
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
  const socket=createConnection(server.address().port,'127.0.0.1')
  t.after(()=>{socket.destroy();return new Promise(resolve=>server.close(resolve))})
  await once(socket,'connect',{signal:AbortSignal.timeout(3000)})
  const client=new LineClient(socket,socket)
  t.after(()=>client.close())
  const calls=[1,2].map(()=>client.request(command('workspace.list',{environmentId:'test'})))
  const outcomes=await Promise.allSettled(calls)
  assert.ok(outcomes.every(result=>result.status==='rejected' && result.reason.code==='ECONNRESET'))
  assert.equal(client.disconnected,true)
})

test('encerramento da fixture libera o SQLite com cliente de socket ainda conectado',{timeout:20000},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'mirai-service-stop-'))
  const child=fork('dist/desktop-test-service.mjs',[dir],{stdio:['ignore','ignore','inherit','ipc'],execArgv:[],env:{...process.env,MIRAI_DESKTOP_TEST_AGENTS:'scripted'}})
  const exit=once(child,'exit',{signal:AbortSignal.timeout(15000)})
  void exit.catch(()=>{})
  t.after(async()=>{
    try{
      if(child.pid!==undefined && child.exitCode===null&&child.signalCode===null){
        const stopped=once(child,'exit',{signal:AbortSignal.timeout(5000)})
        child.kill('SIGKILL')
        await stopped
      }
    }finally{await rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:100})}
  })
  await Promise.race([once(child,'message'),exit.then(([code])=>{throw Error('Fixture exited during startup: '+code)})])
  const endpoint=JSON.parse(await readFile(join(dir,'endpoint.json'),'utf8'))
  const socket=createConnection(endpoint.path)
  t.after(()=>socket.destroy())
  await once(socket,'connect')
  socket.write(JSON.stringify({token:endpoint.token,version:endpoint.version})+'\n'+JSON.stringify(command('workspace.list',{environmentId:'test'}))+'\n')
  await once(socket,'data',{signal:AbortSignal.timeout(3000)})
  assert.equal(existsSync(join(dir,'mirai.sqlite-shm')),true)
  child.send({action:'quit'})
  assert.deepEqual(await exit,[0,null])
  assert.equal(existsSync(join(dir,'mirai.sqlite-shm')),false)
  assert.equal(existsSync(join(dir,'mirai.sqlite-wal')),false)
})
