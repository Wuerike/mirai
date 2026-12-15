import assert from 'node:assert/strict'

const [mode,...args]=process.argv.slice(2)
assert.ok(args.includes('--headless'))
assert.ok(args.includes('--stdio'))
assert.ok(args.includes('--no-auto-update'))
let pending=Buffer.alloc(0)
let switched=false
const host='https://github.com'
const account={isAuthenticated:true,authType:'oauth',login:'Fixture',host}
const live={quotaSnapshots:{premium_interactions:{entitlementRequests:10,usedRequests:10,
  remainingPercentage:0,tokenBasedBilling:true,resetDate:'2031-02-01'}}}
function handle({jsonrpc,id,method}){
  assert.equal(jsonrpc,'2.0')
  let result,error
  if(method==='ping')result={protocolVersion:mode==='unsupported'?99:4,message:'pong'}
  else if(method==='auth.getStatus')result=switched?{...account,host:'https://enterprise.example.invalid'}:account
  else if(method==='account.getQuota'){
    switched=mode==='host-swap'
    if(mode.includes('cache'))error={code:-32603,message:'Cota indisponível no momento'}
    else result=live
  }else if(method==='account.getCurrentAuth'){
    const quota_reset_date_utc=mode==='expired-cache'?'2020-02-01T00:00:00Z':'2031-02-01T00:00:00Z'
    result={authInfo:{type:'oauth',host,copilotUser:{login:'fixture',quota_reset_date_utc,
      quota_snapshots:{premium_interactions:{quota_remaining:2,token_based_billing:true}}}}}
  }else assert.fail(method)
  const body=Buffer.from(JSON.stringify({jsonrpc:'2.0',id,...error?{error}:{result}}))
  const header='Content-Length: '+body.length+'\r\n\r\n'
  process.stdout.write(header.slice(0,9))
  process.stdout.write(header.slice(9))
  process.stdout.write(body.subarray(0,body.length-2))
  process.stdout.write(body.subarray(body.length-2))
}
for await(const chunk of process.stdin){
  pending=Buffer.concat([pending,chunk])
  let split=pending.indexOf('\r\n\r\n')
  while(split>=0){
    const match=/^Content-Length: (\d+)$/i.exec(pending.subarray(0,split).toString())
    assert.ok(match)
    const start=split+4,end=start+Number(match[1])
    if(pending.length<end)break
    handle(JSON.parse(pending.subarray(start,end).toString()))
    pending=pending.subarray(end)
    split=pending.indexOf('\r\n\r\n')
  }
}
