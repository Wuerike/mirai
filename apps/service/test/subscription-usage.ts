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
