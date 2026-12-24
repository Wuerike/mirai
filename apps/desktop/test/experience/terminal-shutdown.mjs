import assert from 'node:assert/strict'
import test from 'node:test'
import { desktop } from '../harness.mjs'
import { packCommand, projectEnvironment } from './shared.mjs'

test('Encerrar o serviço finaliza os terminais de todas as atividades',async t=>{
  const page=await desktop(t)
  const other=(await packCommand(page,'workspace.create',projectEnvironment(page),{title:'Outra',selection:[]})).target
  const pids=[]
  for(const scope of [page.scope,other]){
    await packCommand(page,'terminal.create',scope)
    // ConPTY can assign the shell PID after terminal.create returns.
    await t.waitFor(async()=>{
      const {terminals:[{pid}]}=await packCommand(page,'terminal.list',scope)
      assert.ok(pid>0)
      process.kill(pid,0)
      pids.push(pid)
    })
  }
  assert.equal(new Set(pids).size,2,'Cada atividade precisa ter um processo de terminal distinto')
  await page.stopService()
  for(const pid of pids)assert.throws(()=>process.kill(pid,0),{code:'ESRCH'})
})
