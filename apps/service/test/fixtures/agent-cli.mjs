import {createInterface} from 'node:readline'
import {randomUUID} from 'node:crypto'
import {appendFileSync,existsSync,mkdirSync,readFileSync,unlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import assert from 'node:assert/strict'
import {answer,communication,draftsContext,namingContext,mediatedAccess,nativeAccess} from './agent-script.mjs'
const [name,agentVersion='1.19.6',behavior,trace,allowed]=process.argv.slice(2),pending=new Map(),requests=new Map()
let thread=name==='opencode'?`ses_${randomUUID().replaceAll('-','')}`:randomUUID()
let turnId,dynamicTools,config,instructions,openingSandbox,modeId,allowAll,model
let pickerModel='reasoning', pickerEffort='low'
const enhancedModel=process.env.MIRAI_FIXTURE_PICKER_CATALOG==='1'
const delegatedEffort=process.env.MIRAI_FIXTURE_ACP_DEFAULT
const pickerOptions=()=>[
  {id:'model',category:'model',type:'select',currentValue:pickerModel,
    options:[{value:'reasoning',name:'Reasoning'},{value:'plain',name:'Plain'},...enhancedModel?[{value:'enhanced',name:'Enhanced'}]:[]]},
  ...pickerModel!=='plain'?[{id:'reason',category:'thought_level',type:'select',currentValue:pickerEffort,
    options:[pickerModel==='enhanced'?{value:'medium',name:'Medium'}:{value:'low',name:'Low'},{value:'high',name:'High'},
      ...delegatedEffort?[{value:'default',name:'Default'}]:[]]}]:[],
]
let server,seq=100,activePrompt
const installed=behavior==='installed'
const composerFixture=installed&&name==='codex'&&process.env.MIRAI_FIXTURE_CODEX_COMPOSER==='1'
const fixtureMcpState=composerFixture?join(process.env.MIRAI_TEST_AGENT_STATE,'mcp-enabled'):undefined
const fixtureMcpEnabled=()=>!fixtureMcpState||!existsSync(fixtureMcpState)||readFileSync(fixtureMcpState,'utf8')==='true'
const composerSkills=()=>['repo','user'].map(scope=>({name:'design-review',scope,enabled:true,
  path:join(process.env.MIRAI_TEST_AGENT_STATE,scope,'design-review','SKILL.md'),description:'Review '+scope}))
const composerConfig=()=>{
  const source={type:'user',file:join(process.env.MIRAI_TEST_AGENT_STATE,'config.toml')}
  const config={mcp_servers:{fixture:{enabled:fixtureMcpEnabled(),url:'https://example.invalid/mcp'}}}
  return {config,layers:[{name:source,version:'fixture-1',config}],origins:{'mcp_servers.fixture.enabled':{name:source,version:'fixture-1'}}}
}
const tracePath=process.env.MIRAI_TEST_AGENT_TRACE
const statePath=installed?join(process.env.MIRAI_TEST_AGENT_STATE,name+'.json'):undefined
const previous=[]
function copilotEvent(type,data){
  if(name!=='copilot'||!process.env.COPILOT_HOME)return
  const folder=join(process.env.COPILOT_HOME,'session-state',thread)
  mkdirSync(folder,{recursive:true})
  appendFileSync(join(folder,'events.jsonl'),`${JSON.stringify({type,id:randomUUID(),timestamp:new Date().toISOString(),data})}\n`)
}
function log(data){if(installed)appendFileSync(tracePath,JSON.stringify({provider:name,cwd:process.cwd(),...data})+'\n')}
function openNative(id){
  if(!installed)return
  if(id){
    const saved=JSON.parse(readFileSync(statePath,'utf8'))
    assert.equal(saved.thread,id)
    previous.push(...saved.previous)
    if(name==='codex')dynamicTools=saved.dynamicTools
  }
  if (name==='codex') {
    const writer=join(process.env.MIRAI_TEST_AGENT_STATE,thread+'.writer')
    writeFileSync(writer,'writing',{flag:'wx'})
    process.once('exit',()=>{if(existsSync(writer))unlinkSync(writer)})
    process.once('SIGTERM',()=>setTimeout(()=>process.exit(0),35))
  }
  copilotEvent(id?'session.resume':'session.start',{sessionId:thread,context:{cwd:process.cwd()}})
  log({kind:'open',resume:Boolean(id)})
}
function remember(text){
  if(!installed)return
  previous.push(text)
  writeFileSync(statePath,JSON.stringify({thread,previous,dynamicTools}))
  copilotEvent('user.message',{content:text})
  log({kind:'prompt',text})
}
if(installed){
  const flags=process.argv.slice(5)
  if(name==='codex')assert.ok(flags.includes('app-server'))
  if(name==='opencode'){
    if(flags[0]==='export'){
      const saved=JSON.parse(readFileSync(statePath,'utf8'))
      assert.equal(flags[1],saved.thread)
      const messages=saved.previous.map((text,index)=>{
        const id=`user-${index}`
        return {info:{id,sessionID:saved.thread,role:'user',time:{created:index}},
          parts:[{sessionID:saved.thread,messageID:id,type:'text',text}]}
      })
      console.log(JSON.stringify({info:{id:saved.thread,directory:process.cwd()},messages}))
      process.exit(0)
    }
    assert.ok(flags.includes('acp'))
  }
  if(name==='copilot'){
    assert.ok(flags.includes('--acp'))
    assert.ok(flags.includes('--stdio'))
    allowAll=flags.includes('--allow-all')
    const catalog=flags.find(flag=>flag.startsWith('--available-tools='))
    if(allowAll){
      assert.equal(catalog,undefined)
      assert.ok(flags.includes('--no-sandbox'))
    }else{
      assert.ok(catalog.split('=')[1].split(',').every(tool=>tool.startsWith('mirai-mirai_')))
    }
  }
}
const send=packet=>process.stdout.write(`${JSON.stringify({jsonrpc:'2.0',...packet})}\n`)
const reply=(id,result)=>send({id,result}),notify=(method,params)=>send({method,params})
const slash=(sessionId,availableCommands)=>notify('session/update',{sessionId,update:{sessionUpdate:'available_commands_update',availableCommands}})
const slashCatalog=[{name:'review',description:'Revisar alterações',input:{hint:'arquivo ou pasta'}}]
async function file(args){
  if(name==='codex'&&!server){
    const id=++seq
    return new Promise(resolve=>{pending.set(id,resolve);send({id,method:'item/tool/call',params:{threadId:thread,turnId,tool:'mirai_file',callId:String(id),arguments:args}})})
  }
  return mcp('mirai_file',args)
}
async function mcp(tool,args){
  const child=spawn(server.command,server.args,{stdio:'pipe'}),lines=createInterface({input:child.stdout})[Symbol.asyncIterator]()
  try{child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:tool?'tools/call':'tools/list',id:1,params:tool?{name:tool,arguments:args}:{}})+'\n')
    const res=JSON.parse((await lines.next()).value).result
    if(!tool)return res.tools
    if(res.isError)throw Error(res.content[0].text)
    return res.content[0].text
  }finally{child.kill()}
}
function request(method,params){
  const id=++seq
  return new Promise(resolve=>{requests.set(id,resolve);send({id,method,params})})
}
async function scopedTool(tool,args){
  if(name==='opencode'||server)return mcp(tool,args)
  assert.ok(dynamicTools?.some(def=>def.name===tool),tool)
  const packet=await request('item/tool/call',{threadId:thread,turnId,tool,callId:String(seq),arguments:args})
  if(!packet.result?.success)throw Error(packet.error?.message??packet.result?.contentItems[0].text)
  return packet.result.contentItems[0].text
}
async function rejectNative(tool){
  if(name==='codex'){
    assert.equal(config.features?.agent_message_board??config['features.agent_message_board'],false)
    assert.equal(config.features?.agent_message_board_mcp??config['features.agent_message_board_mcp'],false)
    const packet=await request('item/tool/call',{threadId:thread,turnId,tool,callId:String(seq),arguments:{}})
    return packet.result?.success===false || !!packet.error
  }
  const packet=await request('session/request_permission',{sessionId:thread,toolCall:{kind:'other',title:tool,toolCallId:tool},
    options:[{kind:'allow_once',optionId:'yes',name:'Allow'},{kind:'reject_once',optionId:'no',name:'Deny'}]})
  return packet.result?.outcome?.optionId==='no'
}
async function requestNative() {
  if (name === 'codex') {
    const reply = await request('item/commandExecution/requestApproval', { threadId: thread, turnId, command: 'printf fixture' })
    return reply.result?.decision === 'accept'
  }
  const reply = await request('session/request_permission', { sessionId: thread, toolCall: { kind: 'execute', title: 'Fixture', toolCallId: 'fixture-shell' },
    options: [{ kind: 'allow_once', optionId: 'yes', name:'Allow' }, { kind: 'reject_once', optionId: 'no', name:'Deny' }] })
  return reply.result?.outcome?.optionId === 'yes'
}
async function handle({method,params,id,result,error}){
  if(!method && requests.has(id)){requests.get(id)({result,error});requests.delete(id);return}
  if(!method && pending.has(id)){if(!result.success)throw Error(result.contentItems[0].text);pending.get(id)(result.contentItems[0].text);pending.delete(id);return}
  if(trace&&method)appendFileSync(trace,JSON.stringify({method,params})+'\n')
  if(method==='initialize')reply(id,name==='codex'
    ?behavior?.startsWith('compact')?{userAgent:'mirai/'+(behavior==='compact-old'?'0.177.3':'0.177.4')+' (fixture)'}:
      installed?{userAgent:'codex/0.177.4 (fixture)',codexHome:process.env.MIRAI_TEST_AGENT_STATE,platformFamily:process.platform==='win32'?'windows':'unix',platformOs:process.platform}:{}
    :{protocolVersion:behavior==='protocol'?2:1,authMethods:[],
    agentInfo:{name:name==='copilot'?'Copilot':'OpenCode',version:agentVersion},
    agentCapabilities:{loadSession:behavior!=='no-resume',promptCapabilities:{image:true},
      ...delegatedEffort&&{sessionCapabilities:{delete:{}}}}})
  if(name==='codex'&&process.env.MIRAI_FIXTURE_ACCOUNT==='signed-out'&&method==='account/read')
    return reply(id,{account:null,requiresOpenaiAuth:true})
  if(name==='codex'&&process.env.MIRAI_FIXTURE_ACCOUNT==='catalog-401'&&method==='model/list')
    return send({id,error:{code:401,message:'secret'}})
  if(method==='account/read')reply(id,{account:{type:'chatgpt'}})
  if(installed&&name==='codex'){
    if(method==='config/read')reply(id,composerFixture?composerConfig():{config:{},layers:[],origins:{}})
    if(composerFixture&&method==='skills/list')return reply(id,{data:[{cwd:process.cwd(),skills:composerSkills(),errors:[]}]})
    if(composerFixture&&method==='mcpServerStatus/list'){
      assert.equal(params.threadId,thread)
      return reply(id,{data:[{name:'fixture',runtimeStatus:fixtureMcpEnabled()?'connected':'disabled',httpOrigin:'https://example.invalid',authStatus:'oAuth',
        tools:{read:{name:'read',annotations:{readOnlyHint:true},inputSchema:{type:'object'}},write:{name:'write',annotations:{destructiveHint:true}}},
        resources:[{uri:'fixture://index',name:'Index'}]}],nextCursor:null})
    }
    if(composerFixture&&method==='config/mcpServer/reload')return reply(id,{})
    if(composerFixture&&method==='config/value/write'){
      assert.equal(params.keyPath,'mcp_servers.fixture.enabled')
      writeFileSync(fixtureMcpState,String(params.value))
      return reply(id,{})
    }
    if(composerFixture&&method==='mcpServer/oauth/login'){
      assert.equal(params.threadId,thread)
      assert.equal(params.name,'fixture')
      reply(id,{authorizationUrl:'https://example.invalid/authorize'})
      notify('mcpServer/oauthLogin/completed',{name:'fixture',threadId:thread,success:true})
      return
    }
    if(composerFixture&&['mcpServer/resource/read','mcpServer/tool/call'].includes(method)){
      assert.equal(params.threadId,thread)
      assert.equal(params.server,'fixture')
      assert.equal(params.tool??params.uri,method==='mcpServer/tool/call'?'read':'fixture://index')
      return reply(id,{contents:[{text:'Fixture read'}]})
    }
    if(method==='configRequirements/read')reply(id,{requirements:null})
    if(['permissionProfile/list','skills/list','experimentalFeature/list','thread/list','thread/turns/list','thread/backgroundTerminals/list'].includes(method))
      reply(id,{data:[],nextCursor:null})
    if(method==='thread/settings/update')reply(id,{})
    if(method==='thread/goal/get')reply(id,{goal:null})
    if(method==='model/list'&&!process.env.MIRAI_FIXTURE_PICKER_CATALOG)
      reply(id,{data:[{id:'fixture/codex',model:'fixture/codex',displayName:'Fixture Codex',
        supportedReasoningEfforts:[{reasoningEffort:'medium',description:'Medium'}],defaultReasoningEffort:'medium',isDefault:true}],nextCursor:null})
  }
  if(method==='model/list'&&behavior==='effort')reply(id,{data:[
    {id:'model-alpha',model:'alpha',displayName:'Alpha',supportedReasoningEfforts:[{reasoningEffort:'low'},{reasoningEffort:'high'}],defaultReasoningEffort:'low'},
    {id:'model-beta',model:'beta',displayName:'Beta',supportedReasoningEfforts:[{reasoningEffort:'medium'}],defaultReasoningEffort:'medium'},
    {id:'hidden-model',model:'hidden',displayName:'Hidden',hidden:true},
  ]})
  if(method==='model/list'&&behavior==='catalog-incomplete')reply(id,{})
  if(method==='model/list'&&behavior!=='effort'&&process.env.MIRAI_FIXTURE_PICKER_CATALOG)
    reply(id,{data:[{id:'fixture/codex',model:'fixture/codex',displayName:'Fixture Codex'}]})
  if(name==='codex'&&installed&&process.env.MIRAI_FIXTURE_MISSING_THREAD&&params?.threadId){
    const mode=process.env.MIRAI_FIXTURE_MISSING_THREAD
    const message=method==='thread/resume'?'no rollout found for thread id '+params.threadId:
      method==='thread/read'?mode==='missing'?'thread not loaded: '+params.threadId:mode:undefined
    if(message)return send({id,error:{code:message==='Unauthorized'?401:-32600,message}})
  }
  if(method==='thread/start'||method==='thread/resume'){
    if(composerFixture&&params.ephemeral===true){
      assert.equal(method,'thread/start')
      assert.equal(params.sandbox,'read-only')
      assert.equal(params.approvalPolicy,'never')
      log({kind:'mcp-open',thread})
      return reply(id,{thread:{id:thread,ephemeral:true,cwd:process.cwd()}})
    }
    openingSandbox=params.sandbox;config=params.config;dynamicTools=params.dynamicTools
    server=Object.values(config?.mcp_servers??{}).find(item=>item.command)
    instructions=params.developerInstructions;model=params.model
    thread=params.threadId??thread;openNative(params.threadId);reply(id,{thread:{id:thread,...installed&&{
        cwd:process.cwd(),status:{type:'idle'},path:statePath,modelProvider:'openai',
      }},
      ...(behavior==='effort'||installed?{model:params.model??(installed?'fixture/codex':'beta'),reasoningEffort:'medium',
        modelProvider:'openai',sandbox:{type:openingSandbox==='read-only'?'readOnly':'dangerFullAccess'},approvalPolicy:'never'}:{})})
  }
  if(method==='session/new'||method==='session/load'){
    if(behavior==='auth'){send({id,error:{code:-32000,message:'Authentication required'}});return}
    assert.equal(params.cwd,process.cwd())
    server=params.mcpServers[0];thread=params.sessionId??thread;openNative(params.sessionId)
    if(installed&&method==='session/load')for(const text of previous)
      notify('session/update',{sessionId:thread,update:{sessionUpdate:'user_message_chunk',content:{type:'text',text}}})
    const options=behavior==='acp-effort'?{configOptions:pickerOptions()}:behavior==='config'?{configOptions:[{id:'model',category:'model',type:'select',currentValue:'default',
      options:[{value:'fixture/model',name:'Fixture Model',description:'Modelo de teste'}]}]}:
      process.env.MIRAI_FIXTURE_PICKER_CATALOG?{models:{currentModelId:'fixture/'+name,availableModels:[{modelId:'fixture/'+name,name:'Fixture '+name}]}}:{}
    if((behavior==='config'||behavior==='resume')&&method==='session/load')
      notify('session/update',{sessionId:thread,update:{sessionUpdate:'user_message_chunk',content:{type:'text',
        text:behavior==='resume'?'Histórico SDK':'Conversa anterior '+thread}}})
    if(behavior==='slash-early'){
      slash(thread,slashCatalog)
      slash('other-thread',[{name:'foreign',description:'Outra sessão'}])
    }
    if(behavior==='slash-late')slash(thread,[])
    reply(id,{...method==='session/new'?{sessionId:thread}:behavior==='wrong-id'?{sessionId:'different'}:{},...options})
  }
  if(method==='session/set_mode'){modeId=params.modeId;reply(id,{})}
  if(method==='session/delete'&&delegatedEffort){assert.equal(params.sessionId,thread);reply(id,{})}
  if(method==='session/set_model'){
    model=params.modelId
    if(behavior==='config')send({id,error:{code:-32601,message:'Use session/set_config_option'}})
    else reply(id,{})
  }
  if(method==='session/set_config_option'){
    assert.equal(params.sessionId,thread)
    if(behavior==='acp-effort'){
      if(params.configId==='model'){
        pickerModel=params.value
        if(pickerModel==='enhanced')pickerEffort='medium'
      }else {
        assert.equal(params.configId,'reason')
        assert.notEqual(pickerModel,'plain')
        if(params.value==='default'&&delegatedEffort==='reject'){send({id,error:{code:-32001,message:'Padrão recusado'}});return}
        pickerEffort=params.value
      }
      reply(id,{configOptions:pickerOptions()})
      return
    }
    assert.equal(params.configId,'model')
    assert.equal(params.value,'fixture/model')
    reply(id,{})
  }
  if(method==='thread/read'){
    const saved=statePath&&existsSync(statePath)?JSON.parse(readFileSync(statePath,'utf8')):undefined
    const matches=saved?.thread===params.threadId
    reply(id,{thread:{id:matches?saved.thread:thread,...installed&&{
      cwd:process.cwd(),status:{type:matches&&thread!==saved.thread?'notLoaded':'idle'},path:statePath,modelProvider:'openai',
    },turns:(matches?saved.previous:previous).map(text=>({
      id:randomUUID(),status:'completed',items:[{id:randomUUID(),type:'userMessage',content:[{type:'text',text}]}],
    }))}})
  }
  if(method==='thread/compact/start'){
    assert.equal(params.threadId,thread)
    if(behavior==='compact-unavailable'){send({id,error:{code:-32601,message:'Método indisponível'}});return}
    turnId=randomUUID()
    const compact=turnId
    const boundary={type:'contextCompaction',id:'fixture-compaction'}
    notify('turn/started',{threadId:thread,turn:{id:compact,status:'inProgress'}})
    notify('item/completed',{threadId:'foreign-thread',turnId:compact,item:boundary})
    reply(id,{})
    if(behavior==='compact-failure'){
      notify('turn/completed',{threadId:thread,turn:{id:compact,status:'failed',error:{message:'Compactação recusada'}}})
      return
    }
    if(behavior!=='compact-unconfirmed')notify('item/completed',{threadId:thread,turnId:compact,item:boundary})
    notify('turn/completed',{threadId:thread,turn:{id:compact,status:'completed'}})
    return
  }
  if(method==='turn/start'){
    turnId=randomUUID()
    if(behavior==='handoff-codex'){
      const prompt=params.input.filter(item=>item.type==='text').at(-1).text
      if(prompt==='recusa-rpc'){
        send({id,error:{code:-32000,message:'Provider rejected',data:{codexErrorInfo:'usageLimitExceeded'}}})
        return
      }
      notify('turn/started',{threadId:thread,turn:{id:turnId}})
      reply(id,{turn:{id:turnId}})
      if(prompt==='desconexão'){process.exit(0)}
      setTimeout(()=>notify('turn/completed',{threadId:thread,turn:prompt==='rejeição'?
        {id:turnId,status:'failed',error:{message:'Context rejected',codexErrorInfo:'contextWindowExceeded'}}:
        {id:turnId,status:'completed'}}),40)
      return
    }
    notify('turn/started',{threadId:thread,turn:{id:turnId,status:'inProgress',items:[]}})
    reply(id,{turn:{id:turnId,status:'inProgress',items:[]}})
    const prompt=params.input.filter(item=>item.type==='text').at(-1).text
    if(composerFixture)log({kind:'inputs',inputs:params.input})
    instructions??=params.input.length>1?params.input[0].text:undefined
    remember(prompt)
    let text
    if(prompt.startsWith('MIRAI CODEX ACCESS ')){
      const probe=JSON.parse(prompt.slice('MIRAI CODEX ACCESS '.length))
      const full=probe.mode==='full'
      assert.equal(openingSandbox,full?'danger-full-access':'read-only')
      assert.equal(params.approvalPolicy,'never')
      assert.equal(params.sandboxPolicy.type,full?'dangerFullAccess':'readOnly')
      if(full){
        assert.equal(params.environments,undefined)
        assert.equal(config.features?.shell_tool??config['features.shell_tool'],true)
        if(server)assert.equal(server.default_tools_approval_mode,'approve')
        await nativeAccess(probe,async()=>true)
      }else{
        assert.equal(config.features?.shell_tool??config['features.shell_tool'],false)
        assert.equal(params.sandboxPolicy.networkAccess,false)
        await mediatedAccess(probe,scopedTool)
      }
      text='Permissões conferidas'
    }else text=await namingContext(prompt,instructions,()=>dynamicTools??mcp(),scopedTool,params.model??model)??await draftsContext(prompt,[instructions,...params.input.filter(item=>item.type==='text').slice(0,-1).map(item=>item.text)].filter(Boolean).join('\n'),()=>dynamicTools??mcp(),scopedTool)??await communication(prompt,scopedTool,rejectNative,requestNative,[instructions,...params.input.filter(item=>item.type==='text').slice(0,-1).map(item=>item.text)].filter(Boolean).join('\n'))??await answer(prompt,file)
    const itemId=randomUUID()
    if(installed)notify('item/agentMessage/delta',{threadId:thread,turnId,itemId,delta:text})
    notify('item/completed',{threadId:thread,turnId,item:{id:itemId,type:'agentMessage',text}})
    notify('turn/completed',{threadId:thread,turn:{id:turnId,status:'completed',items:[]}})
  }
  if(method==='session/prompt'){
    assert.equal(params.sessionId,thread)
    const prompt=params.prompt.at(-1).text
    if(behavior==='slash-early'||behavior==='slash-late'){
      if(prompt==='Atualize catálogo')slash(thread,slashCatalog)
      if(prompt==='Catálogo alheio')slash('other-thread',[{name:'foreign',description:'Outra sessão'}])
      if(prompt==='Limpe catálogo')slash(thread,[])
      const response=await namingContext(prompt,undefined,()=>mcp(),scopedTool,model)??(prompt.startsWith('/review ')?'Revisão nativa concluída':'Texto recebido')
      notify('session/update',{sessionId:thread,update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:response}}})
      reply(id,{stopReason:'end_turn'})
      return
    }
    if(behavior==='handoff-acp'){
      if(prompt==='desconexão'){process.exit(0)}
      if(prompt==='rejeição'){send({id,error:{code:-32602,message:'Entrada recusada'}});return}
      notify('session/update',{sessionId:thread,update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'Recebi o contexto'}}})
      setTimeout(()=>reply(id,{stopReason:'end_turn'}),40)
      return
    }
    remember(prompt)
    if(installed&&prompt==='PACK FIFO primeiro'){
      while(!existsSync(join(process.env.MIRAI_TEST_AGENT_STATE,'release')))await new Promise(resolve=>setTimeout(resolve,20))
    }
    if(prompt==='aguarde'){activePrompt=id;return}
    let text
    if(prompt.startsWith('MIRAI ACP ACCESS ')){
      const probe=JSON.parse(prompt.slice('MIRAI ACP ACCESS '.length))
      const full=probe.mode==='full'
      if(name==='copilot'){
        assert.equal(allowAll,full)
        if(full)await nativeAccess(probe,async()=>true)
        else await mediatedAccess(probe,scopedTool)
      }else{
        const permission=JSON.parse(process.env.OPENCODE_PERMISSION??'{}')
        assert.equal(permission['*'],full?'allow':'ask')
        assert.equal(modeId,full?undefined:'mirai_approval')
        if(!full){
          assert.equal(permission.external_directory,'allow')
          assert.equal(permission.grep,'allow')
          assert.equal(permission.glob,'allow')
        }
        const kinds={read:'read',search:'search',edit:'edit',terminal:'execute',network:'fetch',external:'other'}
        await nativeAccess(probe,async(tool,rawInput)=>{
          const title=tool==='external'?'notes_save':tool
          const packet=await request('session/request_permission',{sessionId:thread,
            toolCall:{kind:kinds[tool],title,rawInput,toolCallId:String(seq),...(tool==='search'&&{name:'grep',toolName:'grep'})},options:[
              {kind:'allow_always',optionId:'provider-grant',name:'Allow always'},
              {kind:'allow_once',optionId:'allow',name:'Allow'},
              {kind:'reject_once',optionId:'deny',name:'Deny'},
            ]})
          const chosen=packet.result?.outcome?.optionId
          assert.ok(chosen==='allow'||chosen==='deny',title)
          return chosen==='allow'
        })
      }
      text='Permissões conferidas'
    }else if(behavior==='service'){
      assert.ok(JSON.parse(allowed).includes('mirai_file'))
      const data='nome,valor\nMirai,1\n'
      await file({operation:'write',path:'resultado.csv',content:data})
      assert.equal(JSON.parse(await file({operation:'read',path:'resultado.csv'})).content,data)
      assert.equal(await requestNative(),false)
      text='Mirai,1'
    }else text=await namingContext(prompt,params.prompt.find(block=>block.annotations?.audience?.includes('assistant'))?.text,()=>mcp(),scopedTool,model)??(behavior==='config'?'Resposta à conversa '+thread:
      await draftsContext(prompt,params.prompt.find(block=>block.annotations?.audience?.includes('assistant'))?.text,()=>mcp(),scopedTool)??
      await communication(prompt,scopedTool,rejectNative,requestNative,params.prompt.find(block=>block.annotations?.audience?.includes('assistant'))?.text)??await answer(prompt,file))
    notify('session/update',{sessionId:thread,update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text}}})
    reply(id,{stopReason:'end_turn'})
  }
  if(method==='session/cancel'){
    assert.equal(params.sessionId,thread)
    if(activePrompt!==undefined)reply(activePrompt,{stopReason:'cancelled'})
    activePrompt=undefined
  }
}
for await(const line of createInterface({input:process.stdin}))void handle(JSON.parse(line)).catch(error=>{
  console.error(error)
  process.exitCode=1
  process.stdin.destroy()
})
