import assert from 'node:assert/strict'
import test from 'node:test'
import { readClaudeUsage } from '../src/providers/claudeUsage'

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
