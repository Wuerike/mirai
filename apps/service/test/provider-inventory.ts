import assert from 'node:assert/strict'
import {join} from 'node:path'
import test from 'node:test'
import {ApplicationError} from '@mirai/contracts'
import {AgentInventory, inspectAgent} from '../src/providers/inventory'
import {resolveAgentProgram} from '../src/providers/program'

const here={id:'native',cwd:process.cwd()}
const guest={id:'wsl:test',cwd:process.cwd()}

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
  probe.resolve({id:'codex',status:'missing'})
  const result=await detection
  assert.equal(result.status,'checked')
  assert.deepEqual(result.clients.map(c=>c.status),Array(4).fill('missing'))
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

test('PACK-061 Cliente sem login sinaliza autenticação',async()=>{
  const base={binary:process.execPath,command:process.execPath,cwd:here.cwd,processCwd:here.cwd,env:{},fromWindows:false}
  const script=join(here.cwd,'apps/service/test/fixtures/inventory-cli.cjs')
  const probe=(behavior:string)=>inspectAgent('claude',here,async()=>({...base,prefix:[script,'claude',behavior]}))
  assert.equal((await probe('signed-out')).status,'login')
  assert.equal((await probe('signed-in')).status,'ready')
  assert.equal((await probe('old')).status,'incompatible')
  assert.equal((await probe('broken')).status,'failed')
  const missing=inspectAgent('claude',here,(id,cwd)=>resolveAgentProgram(id,cwd,{MIRAI_CLAUDE_PATH:join(cwd,'absent')}))
  assert.equal((await missing).status,'missing')
  const failed=inspectAgent('claude',here,async()=>{throw new ApplicationError({code:'invalidAccess',args:[]})})
  assert.equal((await failed).status,'failed')
})
