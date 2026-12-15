import assert from 'node:assert/strict'
import { existsSync,writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const [state,mode,...args]=process.argv.slice(2)
const account={email:'fixture@example.invalid',subscriptionType:'pro',apiProvider:'firstParty'}
if(args[0]==='auth'){
  assert.deepEqual(args,['auth','status','--json'])
  const changed=existsSync(state)
  process.stdout.write(JSON.stringify({...account,loggedIn:true,authMethod:mode==='api-key'?'api_key':'claude.ai',
    orgId:changed?'organization-2':'organization-1',orgName:changed?'Equipe nova':'Equipe de teste'}))
}else{
  assert.ok(args.includes('--no-session-persistence'))
  assert.ok(args.includes('--strict-mcp-config'))
  assert.equal(args[args.indexOf('--tools')+1],'')
  for await(const line of createInterface({input:process.stdin})){
    const {type,request_id,request}=JSON.parse(line)
    assert.equal(type,'control_request')
    let response
    if(request.subtype==='initialize')response={account:{...account,organization:'Equipe de teste'}}
    else{
      assert.equal(request.subtype,'get_usage')
      assert.equal(request.skip_behaviors,true)
      if(mode==='swap')writeFileSync(state,'new')
      response=mode==='unavailable'?{rate_limits_available:false}:{rate_limits_available:true,rate_limits:{
        five_hour:{utilization:0,resets_at:'2031-02-01T00:00:00Z'},seven_day:{utilization:52},
      }}
    }
    process.stdout.write(JSON.stringify({type:'control_response',response:{subtype:'success',request_id,response}})+'\n')
  }
}
