const {appendFileSync,writeFileSync}=require('node:fs')
const {createInterface}=require('node:readline')
const [provider, behavior, ...args] = process.argv.slice(2)
const versions={antigravity:'1.6.1',claude:'2.1.337 (Claude Code)',codex:'0.98.0',copilot:'1.0.126',opencode:'2.5.1'}
const signedIn=behavior==='signed-in'
function log(data){
  if(process.env.MIRAI_TEST_INVENTORY_TRACE)
    appendFileSync(process.env.MIRAI_TEST_INVENTORY_TRACE,JSON.stringify({provider,behavior,...data})+'\n')
}
log({args})

function rpc(results,framed=false){
  function reply({id,method,params}){
    log({method,params})
    if(id===undefined)return
    const result=results[method]
    const body=JSON.stringify({jsonrpc:'2.0',id,...result===undefined?
      {error:{code:-32601,message:'Unexpected method '+method}}:{result}})
    process.stdout.write(framed?`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`:body+'\n')
  }
  if(!framed){
    createInterface({input:process.stdin}).on('line',line=>reply(JSON.parse(line)))
    return
  }
  let buffer=Buffer.alloc(0)
  process.stdin.on('data',chunk=>{
    buffer=Buffer.concat([buffer,chunk])
    for(let boundary=buffer.indexOf('\r\n\r\n');boundary>=0;boundary=buffer.indexOf('\r\n\r\n')){
      const length=Number(/^Content-Length: (\d+)$/i.exec(buffer.subarray(0,boundary).toString())?.[1])
      if(!length)throw Error('Invalid fixture frame length')
      const start=boundary+4,end=start+length
      if(buffer.length<end)return
      reply(JSON.parse(buffer.subarray(start,end).toString()))
      buffer=buffer.subarray(end)
    }
  })
}

if (behavior === 'login-fixture') {
  appendFileSync(args[0], provider + ' ' + args.slice(1).join(' ') + '\n')
  console.log('fixture-only-auth-secret')
} else if(behavior==='desktop-login'){
  const [trace,status,...command]=args
  if(provider!=='codex'||command.join(' ')!=='login')process.exit(2)
  appendFileSync(trace,provider+' '+command.join(' ')+'\n')
  writeFileSync(status,'ready')
  console.log('Autenticação do cliente de teste')
} else if (args.join(' ') === '--version') {
  if (behavior === 'broken') process.exit(2)
  if (behavior === 'missing-wsl-server') {
    console.error("The copilot command runs GitHub Copilot CLI through the VS Code Server, which isn't installed in this WSL distribution yet.")
    process.exit(127)
  }
  if (behavior === 'missing-cli' || behavior === 'missing-dependency') {
    console.error(behavior === 'missing-cli' ? 'GitHub Copilot CLI was not found. Run copilot in a terminal to install it.' : 'Dependency not found')
    process.exit(127)
  }
  console.log(behavior==='prefixed' ? 'opencode v2.5.1' : behavior==='no-version' ? 'opencode (development build)' : versions[provider])
} else if(provider==='antigravity'&&args.join(' ')==='login --status'){
  if(!signedIn){console.error('not signed in');process.exitCode=1}
} else if (provider === 'claude' && args.join(' ') === 'auth status --json') {
  if (behavior === 'old') process.exit(2)
  console.log(JSON.stringify({loggedIn:signedIn}))
  process.exitCode=signedIn?0:1
} else if(provider==='codex'&&args.join(' ')==='app-server'){
  rpc({initialize:{},'account/read':{requiresOpenaiAuth:true,account:signedIn?{type:'chatgpt'}:null}})
} else if(provider==='copilot'&&args.join(' ')==='--headless --stdio --no-auto-update --disable-client-telemetry'){
  rpc({ping:{protocolVersion:4},'auth.getStatus':{isAuthenticated:signedIn},...behavior==='catalog'&&{'models.list':{models:[
    {id:'reasoning',name:'Reasoning',supportedReasoningEfforts:['medium','high'],defaultReasoningEffort:'medium'},
    {id:'plain',name:'Plain',capabilities:{supports:{reasoningEffort:false}}},
    {id:'disabled',name:'Disabled',policy:{state:'disabled'}},
  ]}}},true)
} else if(provider==='copilot'&&args.join(' ')==='--acp --stdio --no-auto-update --disable-builtin-mcps'||
  (provider==='antigravity'||provider==='opencode')&&args.join(' ')==='acp'){
  rpc({initialize:{protocolVersion:1,agentInfo:{name:provider==='antigravity'?'Antigravity ACP Server':provider==='opencode'?'OpenCode':provider},agentCapabilities:{loadSession:behavior!=='old'}}})
} else {
  process.exitCode = 2
}
