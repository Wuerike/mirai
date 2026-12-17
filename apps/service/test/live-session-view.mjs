import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { command, providerNames } from '@mirai/contracts'
import { discover, LineClient } from '../src/client.ts'
import { officialAgentSource } from '../src/providers/installSources.ts'
import { resolveAgentProgram } from '../src/providers/program.ts'
import { allowedName, allowedText, deniedCommand, deniedName, firstTerminalPrompt, prompts, replyFor, restrictedDir, restrictedMarker, restrictedName, sessionModel } from './fixtures/live-session-model.mjs'

const run=promisify(execFile)
const nativeTurnTimeout=60_000
const standardEnv=['Path','PATH','PATHEXT','SystemRoot','SYSTEMROOT','WINDIR','ComSpec','TEMP','TMP','TMPDIR','SHELL','LANG']
const cols=120,rows=38
const openCodeSelectedModel={id:'selected',name:'Selected synthetic model'}
const claudeSonnetModel='claude-sonnet-4-6'
const selectedModels={
  claude:{model:'sonnet',effort:'low'},
  codex:{model:'gpt-6-sol',effort:'low'},
  copilot:{model:'mirai-probe/gpt-5.4',effort:'low'},
  opencode:{model:'mirai-probe/'+openCodeSelectedModel.id},
}
const terminalQueries=[
  ['\x1b[6n','\x1b[1;1R'],['\x1b[c','\x1b[?1;2c'],['\x1b[>c','\x1b[>0;276;0c'],
  ['\x1b[?u','\x1b[?0u'],['\x1b[18t',`\x1b[8;${rows};${cols}t`],['\x1b]11;?','\x1b]11;rgb:0000/0000/0000\x1b\\'],
]
const trustPrompt=/trustthisfolder|trustthecontents|yes,proceed|yes,itrust|trustthefiles|doyoutrust|wanttoworkinthisfolder/i
const nativeCommands={
  claude:['compact','/compact preserve synthetic marker'],
  codex:['compact','/compact'],
  opencode:['mirai-probe','/mirai-probe FLAG-WALK'],
  copilot:['session','/session info'],
}
const nativeDenials={
  claude:/denied by your permission settings/i,
  codex:/approval policy is never; reject command/i,
  opencode:/rule which prevents you from using/i,
}
const longPrompt=prompts.long+' '+('Mirai synthetic history. '.repeat(900)).trim()

async function poll(check,label,timeout=28000){
  const deadline=performance.now()+timeout
  while(performance.now()<deadline){
    const value=await check()
    if(value)return value
    await delay(100)
  }
  throw Error('Tempo esgotado em '+label)
}

async function fileContents(path){
  const buffer=await readFile(path).catch(error=>{if(error.code==='ENOENT')return undefined;throw error})
  if(!buffer)return
  return (buffer[0]===0xff&&buffer[1]===0xfe ? buffer.subarray(2).toString('utf16le') : buffer.toString('utf8')).trim()
}

async function profileFor(provider,root,url){
  const profile=join(root,'profile')
  await mkdir(profile)
  const env=Object.fromEntries(standardEnv.filter(key=>process.env[key]!==undefined).map(key=>[key,process.env[key]]))
  Object.assign(env,{USERPROFILE:root,HOME:root,APPDATA:profile,LOCALAPPDATA:profile,TERM:'xterm-256color',COLORTERM:'truecolor'})
  if(provider==='claude'){
    Object.assign(env,{CLAUDE_CONFIG_DIR:profile,ENABLE_TOOL_SEARCH:'false',ANTHROPIC_BASE_URL:url,
      ANTHROPIC_DEFAULT_SONNET_MODEL:claudeSonnetModel,
      ANTHROPIC_AUTH_TOKEN:'synthetic-local-only',CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1',DISABLE_AUTOUPDATER:'1'})
    await writeFile(join(profile,'.claude.json'),JSON.stringify({theme:'dark',hasCompletedOnboarding:true}))
    await writeFile(join(profile,'settings.json'),JSON.stringify({model:'haiku',effortLevel:'high',
      permissions:{defaultMode:'acceptEdits',deny:['Edit(./'+restrictedDir+'/**)']}}))
  }
  if(provider==='codex'){
    Object.assign(env,{CODEX_HOME:profile,MIRAI_SYNTHETIC_MODEL_KEY:'synthetic'})
    await writeFile(join(profile,'config.toml'),`model = "gpt-5.4"
model_provider = "probe"
model_reasoning_effort = "high"
approval_policy = "never"
sandbox_mode = "danger-full-access"
[model_providers.probe]
name = "Local synthetic"
base_url = "${url}/v1"
wire_api = "responses"
env_key = "MIRAI_SYNTHETIC_MODEL_KEY"
[windows]
sandbox = "unelevated"
`)
  }
  if(provider==='opencode'){
    for(const folder of ['config','data','state','cache'])await mkdir(join(root,folder))
    Object.assign(env,{XDG_CONFIG_HOME:join(root,'config'),XDG_DATA_HOME:join(root,'data'),XDG_STATE_HOME:join(root,'state'),
      XDG_CACHE_HOME:join(root,'cache'),OPENCODE_DISABLE_AUTOUPDATE:'true',OPENCODE_DISABLE_MODELS_FETCH:'true',
      OPENCODE_DB:join(root,'history.sqlite'),OPENCODE_CONFIG:join(root,'opencode.json')})
    const model='mirai-probe/probe'
    const limit={context:32000,output:1024}
    const models={
      probe:{name:'Synthetic model',limit},
      [openCodeSelectedModel.id]:{name:openCodeSelectedModel.name,limit},
    }
    await writeFile(env.OPENCODE_CONFIG,JSON.stringify({provider:{'mirai-probe':{name:'Mirai probe',npm:'@ai-sdk/openai-compatible',
      options:{baseURL:url+'/v1',apiKey:'synthetic'},models}},
      model,small_model:model,enabled_providers:['mirai-probe'],autoupdate:false,
      permission:{bash:{'*':'allow',['echo '+restrictedMarker+'*']:'deny'}}}))
  }
  if(provider==='copilot'){
    Object.assign(env,{COPILOT_HOME:profile,XDG_CONFIG_HOME:profile,COPILOT_MODEL:'mirai-probe/probe'})
    await writeFile(join(profile,'providers.json'),JSON.stringify({
      providers:[{name:'mirai-probe',type:'openai',baseUrl:url+'/v1',apiKey:'synthetic'}],
      models:[
        {id:'probe',provider:'mirai-probe'},
        {id:'gpt-5.4',provider:'mirai-probe',capabilities:{supports:{reasoning_effort:['low','high']}}},
      ],
    }))
  }
  return {profile,env}
}

async function configureDirectory(provider,profile,cwd){
  if(provider==='codex'){
    await appendFile(join(profile,'config.toml'),`[projects.${JSON.stringify(process.platform==='win32'?cwd.toLowerCase():cwd)}]\ntrust_level = "trusted"\n`)
  }
  if(provider==='copilot')await writeFile(join(profile,'permissions-config.json'),JSON.stringify({locations:{[cwd]:{tool_approvals:[{kind:'write'}]}}}))
  if(provider==='opencode'){
    const commands=join(cwd,'.opencode','commands')
    await mkdir(commands,{recursive:true})
    await writeFile(join(commands,'mirai-probe.md'),'---\ndescription: Synthetic verification command\n---\nMIRAI_EXPANSION $ARGUMENTS\n')
  }
}

function readSession(profile,target){
  const db=new DatabaseSync(join(profile,'mirai.sqlite'),{readOnly:true})
  try{
    return {
      session:{...db.prepare('SELECT conversation,thread_id,cwd,model,effort,accessMode AS mode FROM chat_sessions WHERE id=?').get(target.sessionId)},
      view:db.prepare('SELECT provider,profile,cwd,thread_id,process_id FROM session_view_transitions WHERE session_id=?').get(target.sessionId),
    }
  } finally {db.close()}
}

async function terminalFor(call,target,provider){
  // xterm's browser bundle references this global when imported without a window.
  globalThis.self??=globalThis
  const {default:xterm}=await import('@xterm/xterm')
  const emulator=new xterm.Terminal({cols,rows,allowProposedApi:true})
  const nativeStates=[]
  const codexReplies=[]
  if(provider==='codex')emulator.onData(input=>{
    // The headless emulator has no focus to report when DECSET 1004 is enabled.
    if(input!=='\x1b[I'&&input!=='\x1b[O')codexReplies.push(input)
  })
  let copilotState=''
  if(provider==='copilot')emulator.parser.registerOscHandler(7501,state=>{
    nativeStates.push(state)
    if(nativeStates.length>8)nativeStates.shift()
    if(/^state=[^:]+:app=copilot(?::|$)/.test(state))copilotState=state
    return true
  })
  const state=await call('session.view',target)
  assert.ok(state.canOpenTerminal,state.issue?.code??'Terminal indisponível')
  const begin=performance.now()
  const opening=call('session.viewTerminal',target,{confirmation:state.confirmation,confirmedPolicy:true})
  let startupError
  void opening.catch(error=>{startupError=error})
  const reader=crypto.randomUUID()
  let id,after=0,trusted=false,exitCode,interactive=false,choosingClaudeMode=false,keptClaudeMode=false
  const write=async input=>{
    try{return await call('terminal.write',target,{id,reader,input})}
    catch(error){throw Error(error.message+' · entrada '+JSON.stringify(input),{cause:error})}
  }
  const screen=()=>{
    const buffer=emulator.buffer.active
    return Array.from({length:buffer.baseY+rows},(_,row)=>buffer.getLine(row)?.translateToString(true)??'').join('\n')
  }
  const display=()=>screen().replace(/\s+/g,'')
  const cursorLine=()=>{
    const buffer=emulator.buffer.active
    return buffer.getLine(buffer.baseY+buffer.cursorY)?.translateToString(true)??''
  }
  async function frame(){
    const packet=await call('terminal.read',target,{id,after,reader})
    after=packet.end
    exitCode=packet.exitCode
    if(packet.output)await new Promise(resolve=>emulator.write(packet.output,resolve))
    if(exitCode!==undefined)return
    if(provider==='codex'){
      for(const reply of codexReplies.splice(0))await write(reply)
    }else for(const [query,answer] of terminalQueries)if(packet.output.includes(query))await write(answer)
    if(interactive&&!trusted&&trustPrompt.test(display())){
      trusted=true
      await delay(350)
      if(provider==='claude'){await write('\x1b[B');await delay(150)}
      await write('\r')
    }
    if(interactive&&provider==='claude'&&!keptClaudeMode&&screen().includes('Make auto mode your default permission mode?')){
      const selected=cursorLine().trim()
      if(selected==='❯ Yes, set auto mode as my default permission mode'&&!choosingClaudeMode){
        choosingClaudeMode=true
        await write('\x1b[B')
      }else if(selected==='❯ No, keep accept edits'){
        keptClaudeMode=true
        await write('\r')
      }
    }
  }

  await poll(async()=>{
    if(startupError)throw startupError
    const view=await call('session.view',target)
    if(view.terminalId&&!id){
      id=view.terminalId
      await call('terminal.resize',target,{id,cols,rows})
    }
    interactive=view.phase==='terminal'
    if(id)await frame()
    return interactive
  },'abertura da TUI',60000)
  assert.equal((await opening).terminalId,id)
  async function typeText(text){
    for(const char of text){await write(char);await delay(80)}
    await delay(400)
    await write('\r')
  }
  async function codexReady(){
    await poll(async()=>{
      await frame()
      return emulator.modes.bracketedPasteMode&&emulator.buffer.active.cursorX<=2&&/^›(?: |$)/.test(cursorLine())&&
        !/esc to interrupt|esc para interromper|resuming session|^\s*loading\s*$/im.test(screen().split('\n').slice(-rows).join('\n'))
    },'entrada ociosa do Codex')
  }
  async function openCodeReady(){
    await poll(async()=>{
      await frame()
      return /ctrl\+pcommands|askanything|ctrl\+x/i.test(display())
    },'entrada interativa do OpenCode')
  }
  async function terminalError(error){
    const status=await call('session.view',target).catch(()=>undefined)
    throw Error(error.message+' · '+JSON.stringify({
      phase:status?.phase,issue:status?.issue?.code,exitCode,nativeStates,lastFrame:screen().trimEnd().slice(-1000),
      ...(provider==='codex'&&{cursorLine:cursorLine(),cursorX:emulator.buffer.active.cursorX,bracketedPasteMode:emulator.modes.bracketedPasteMode}),
    }),{cause:error})
  }
  async function see(text){
    try{
      await poll(async()=>{await frame();return display().includes(text.replace(/\s+/g,''))},'texto da TUI: '+text,nativeTurnTimeout)
    }catch(error){
      await terminalError(error)
    }
  }
  return {
    duration:Math.round(performance.now()-begin),
    async prompt(text,previous){
      if(previous)await see(previous)
      else if(provider==='opencode')await openCodeReady()
      else if(provider==='claude')await poll(async()=>{
        await frame()
        const selected=cursorLine().trim()
        return /^❯(?:\s|$)/.test(selected)&&!/^❯\s+(?:Yes, |No, )/.test(selected)
      },'entrada interativa do Claude')
      if(provider==='codex'){
        try{
          await codexReady()
          await write('\x1b[200~'+text+'\x1b[201~')
          await poll(async()=>{await frame();return cursorLine().replace(/^› +/,'')===text},'eco do prompt do Codex')
          // Codex can treat Enter within 120 ms of pasted input as part of the paste.
          await delay(200)
          await write('\r')
          await poll(async()=>{
            await frame()
            const draft=cursorLine()
            return /^›(?:\s|$)/.test(draft)&&draft.replace(/^› +/,'')!==text
          },'envio do prompt do Codex')
        }catch(error){
          await terminalError(error)
        }
        return
      }
      if(provider==='copilot'){
        try{
          await poll(async()=>{
            await frame()
            return copilotState==='state=idle:app=copilot'||
              copilotState==='state=done:app=copilot'&&cursorLine().trim()==='❯'
          },'estado ocioso do Copilot')
          for(let attempt=0;attempt<3;attempt++){
            await write('\x1b[200~'+text+'\x1b[201~')
            const label='eco do prompt do Copilot'
            const echoed=await poll(async()=>{await frame();return display().includes(text)},label,2500).catch(error=>{
              if(error.message!=='Tempo esgotado em '+label)throw error
              return false
            })
            if(echoed){
              await write('\r')
              return
            }
            await write('\x15')
            await delay(300)
          }
          throw Error('Copilot não exibiu o texto colado antes do envio')
        }catch(error){
          await terminalError(error)
        }
      }
      await delay(1800)
      await typeText(text)
    },
    async rejectCopilotPath(){
      try{
        await poll(async()=>{
          await frame()
          return copilotState==='state=blocked:app=copilot:kind=permission'&&display().includes('3.No(Esc)')
        },'pedido de acesso ao caminho no Copilot')
        await write('\x1b')
      }catch(error){
        await terminalError(error)
      }
    },
    see,
    async close(empty=false){
      try{
        if(empty&&provider==='opencode')await openCodeReady()
        await delay(empty?1500:600)
        await frame()
        if(exitCode===undefined&&provider==='opencode'){
          await write('\x18');await delay(220);await write('q')
        }else if(exitCode===undefined&&provider==='codex'){
          await codexReady()
          await write('\x04')
        }else if(exitCode===undefined){
          await write('\x03');await delay(650)
          if(!(await call('session.view',target)).canReturnToChat)await write('\x03').catch(()=>{})
        }
        await poll(async()=>{
          if((await call('session.view',target)).canReturnToChat)return true
          if(provider==='codex')await frame()
        },'saída da TUI',13000)
      }catch(error){
        await terminalError(error)
      }finally{
        emulator.dispose()
      }
    },
  }
}

async function runProvider(provider){
  const source=officialAgentSource(provider,process.platform,process.arch)
  const bundled=resolve('dist/session-native-binaries',provider,source.entry)
  const binary=existsSync(bundled)?bundled:(await resolveAgentProgram(provider,process.cwd())).binary
  const expected=source.url.match(/\d+\.\d+\.\d+/)?.[0]
  assert.ok(expected,'A distribuição deve declarar uma versão para o agente')
  const root=await mkdtemp(resolve('dist/mirai-session-view-'))
  const workspace=await mkdtemp(join(tmpdir(),'mirai-native-activity-'))
  const serviceProfile=join(root,'mirai-profile')
  const model=await sessionModel(provider)
  const scope={environmentId:'native-session-view'}
  let client,child,stopped,timer,stage='perfil e versão'
  const call=(action,target,payload={})=>client.request(command(action,target,payload))

  async function history(target,after=0){
    const {events}=await call('events.read',scope,{after})
    return events.filter(event=>event.target.sessionId===target.sessionId&&event.target.conversationId===target.conversationId)
  }

  function texts(events){
    return events.filter(event=>event.kind==='chat.message'||
      event.kind==='chat.item'&&event.payload.kind==='text'&&event.payload.streaming!==true)
      .map(event=>event.payload.text)
  }

  async function completed(target,after){
    return poll(async()=>{
      const events=await history(target,after)
      const failure=events.find(event=>['chat.failed','provider.disconnected','provider.intervention'].includes(event.kind))
      if(failure)throw Error(failure.kind+' '+String(failure.payload.text??''))
      const finish=events.find(event=>event.kind==='turn.completed')
      if(!finish)return
      assert.equal(finish.payload.status,'completed',String(finish.payload.text??''))
      return events
    },'conclusão do turno',nativeTurnTimeout)
  }

  async function send(target,text){
    const last=(await history(target)).at(-1)?.sequence??0
    await call('chat.send',target,{text})
    return completed(target,last)
  }

  function verifyOrigin(target,baseline){
    const {session,view}=readSession(serviceProfile,target)
    assert.deepEqual(session,baseline)
    assert.equal(view.provider,provider)
    assert.equal(view.cwd,baseline.cwd)
    assert.equal(view.thread_id,baseline.thread_id)
    assert.ok(view.profile&&view.process_id>0)
    return view.profile
  }

  try{
    const {profile,env}=await profileFor(provider,root,model.url)
    const trace=join(root,'acpx-turns.jsonl')
    const recorded=async()=> (await readFile(trace,'utf8')).trim().split('\n').map(JSON.parse)
    async function verifyAcpPrompt(text,session){
      const frames=await recorded()
      const matching=frames.filter(frame=>frame.method==='session/prompt'&&frame.sessionId===session.thread_id&&
        frame.texts?.includes(text))
      assert.equal(matching.length,1,`O runtime acpx deve registrar um prompt em ${session.thread_id}`)
      const [prompt]=matching
      assert.equal(prompt.home,root)
      assert.equal(prompt.profile,env.CLAUDE_CONFIG_DIR??env.CODEX_HOME??env.COPILOT_HOME??env.XDG_CONFIG_HOME)
      assert.ok(frames.some(frame=>frame.connection===prompt.connection&&frame.cwd===session.cwd&&
        ['session/new','session/load','session/resume'].includes(frame.method)))
    }
    const {stdout,stderr}=await run(binary,['--version'],{cwd:root,env,timeout:45000,windowsHide:true})
    assert.equal((stdout+stderr).match(/\d+\.\d+\.\d+/)?.[0],expected,'Versão esperada da distribuição')
    child=spawn(process.execPath,['--require',resolve('apps/service/test/fixtures/trace-acpx-runtime.cjs'),
      resolve('dist/service/main.cjs'),'--serve',scope.environmentId,serviceProfile],{
      env:{...env,MIRAI_WORKSPACE_ROOT:workspace,MIRAI_NATIVE_ACPX_TRACE:trace,['MIRAI_'+provider.toUpperCase()+'_PATH']:binary},
      stdio:'ignore',windowsHide:true,
    })
    stopped=new Promise(resolve=>{child.once('error',resolve);child.once('close',resolve)})
    timer=setTimeout(()=>child.kill(),360000).unref()
    const socket=await poll(()=>discover(serviceProfile),'conexão do serviço')
    client=new LineClient(socket,socket)
    const activity=await call('workspace.create',scope,{title:'Native session view',selection:[],accessMode:'ask-for-approval'})
    model.state.cwd=activity.path
    await configureDirectory(provider,profile,activity.path)
    const restrictedRoot=join(provider==='copilot'?root:activity.path,restrictedDir)
    await mkdir(restrictedRoot)
    model.state.restrictedPath=join(restrictedRoot,restrictedName)
    const selection={provider,...selectedModels[provider]}
    const {target}=await call('session.create',activity.target,{provider,accessMode:'ask-for-approval'})

    stage='sessão vazia'
    if(provider==='opencode')await call('chat.configure',target,selection)
    const empty=await terminalFor(call,target,provider)
    const initial=readSession(serviceProfile,target).session
    assert.equal(initial.cwd,activity.path)
    assert.equal(initial.conversation,target.conversationId)
    const profileId=verifyOrigin(target,initial)
    assert.deepEqual(texts(await history(target)),[])
    if(provider==='opencode')await empty.see(openCodeSelectedModel.name)
    await empty.close(true)
    assert.equal((await call('session.viewChat',target)).phase,'idle')
    assert.equal(model.state.calls,0)
    assert.deepEqual(texts(await history(target)),[])
    const emptyRestored=readSession(serviceProfile,target).session
    assert.deepEqual({...emptyRestored,thread_id:initial.thread_id},initial)
    if(provider!=='copilot')assert.equal(emptyRestored.thread_id,initial.thread_id)
    console.log(provider+' — sessão vazia, abertura '+empty.duration+' ms')

    stage='primeiro turno no chat'
    assert.ok(texts(await send(target,prompts.short)).includes(replyFor('short')))
    const baseline=readSession(serviceProfile,target).session
    assert.equal(baseline.mode,'ask-for-approval')
    await verifyAcpPrompt(prompts.short,baseline)
    stage='passagem com histórico curto'
    const first=await terminalFor(call,target,provider)
    assert.equal(verifyOrigin(target,baseline),profileId)
    await first.prompt(prompts.policy,replyFor('short'))
    await first.see(replyFor('policy'))
    assert.equal(await fileContents(join(activity.path,allowedName)),allowedText)
    assert.equal(model.state.nativeResult,true)
    stage='recusa da política nativa'
    await first.prompt(prompts.restricted,replyFor('policy'))
    const restrictedHistory=[prompts.restricted]
    if(provider==='copilot'){
      await first.rejectCopilotPath()
      await first.see('Operation cancelled by user')
    }else{
      const restrictedReply=replyFor('restricted')
      await first.see(restrictedReply)
      assert.match(JSON.stringify(model.state.restrictedResult??[]),nativeDenials[provider])
      restrictedHistory.push(restrictedReply)
    }
    assert.equal(await fileContents(model.state.restrictedPath),undefined)
    assert.ok(!(await history(target)).some(event=>event.kind==='chat.request'))
    await first.close()
    if(provider==='copilot'){
      // The native No option cancels the turn without returning a new model response.
      const transcript=await readFile(join(profile,'session-state',baseline.thread_id,'events.jsonl'),'utf8')
      const events=transcript.split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line))
      const promptIndex=events.findIndex(event=>event.type==='user.message'&&event.data.content===prompts.restricted)
      assert.ok(promptIndex>=0)
      const turn=events.slice(promptIndex+1)
      const attempt=turn.find(event=>event.type==='tool.execution_start'&&event.data.toolName==='create')
      assert.equal(typeof attempt?.data.toolCallId,'string')
      assert.ok(turn.some(event=>event.type==='permission.completed'&&event.data.result?.kind==='denied-interactively-by-user'))
      assert.ok(turn.some(event=>event.type==='tool.execution_complete'&&event.data.toolCallId===attempt.data.toolCallId&&
        event.data.success===false&&event.data.error?.code==='rejected'))
    }

    async function importHistory(label,terminal,expected){
      const started=performance.now()
      const restoring=call('session.viewChat',target)
      void restoring.catch(()=>{})
      const saved=await history(target)
      assert.equal(texts(saved)[0],prompts.short)
      const visible=Math.round(performance.now()-started)
      assert.equal((await restoring).phase,'idle')
      const synced=Math.round(performance.now()-started)
      assert.deepEqual(readSession(serviceProfile,target).session,baseline)
      const actual=texts(await history(target))
      for(const text of expected)assert.equal(actual.filter(item=>item===text).length,1,'Ocorrências de '+text.slice(0,50))
      const positions=expected.map(text=>actual.indexOf(text))
      assert.deepEqual(positions,[...positions].sort((a,b)=>a-b))
      console.log(provider+' — '+label+', abrir '+terminal.duration+' ms, ler o histórico local '+visible+' ms, sincronizar '+synced+' ms')
    }

    await importHistory('histórico curto',first,[prompts.short,replyFor('short'),prompts.policy,replyFor('policy'),...restrictedHistory])

    stage='primeiro turno com política do Mirai restaurada'
    const last=(await history(target)).at(-1)?.sequence??0
    await call('chat.send',target,{text:prompts.restore})
    let restoreEvents=[]
    const request=await poll(async()=>{
      restoreEvents=await history(target,last)
      return restoreEvents.find(event=>event.kind==='chat.request'&&
        event.payload.state==='pending'&&event.payload.tool==='mirai_exec')?.payload
    },'cartão de aprovação do Mirai').catch(error=>{
      const events=restoreEvents.map(({kind,payload})=>({kind,tool:payload.tool??payload.name,state:payload.state??payload.status,
        text:payload.text??payload.output}))
      throw Error(String(error.message)+' · eventos '+JSON.stringify(events))
    })
    assert.equal(request.input.command,deniedCommand)
    await call('chat.respond',target,{requestId:request.requestId,decision:'deny'})
    assert.ok(texts(await completed(target,last)).includes(replyFor('restore')))
    assert.equal(model.state.refused,true)
    assert.equal(await fileContents(join(activity.path,deniedName)),undefined)

    stage='passagem com histórico longo'
    assert.ok(texts(await send(target,longPrompt)).includes(replyFor('long')))
    const second=await terminalFor(call,target,provider)
    assert.equal(verifyOrigin(target,baseline),profileId)
    await second.prompt(prompts.second,replyFor('long'))
    await second.see(replyFor('second'))
    await second.close()
    await importHistory('histórico longo',second,[prompts.short,replyFor('short'),prompts.policy,replyFor('policy'),...restrictedHistory,
      prompts.restore,replyFor('restore'),longPrompt,replyFor('long'),prompts.second,replyFor('second')])

    stage='operação nativa do catálogo'
    const {target:commandTarget}=await call('session.create',activity.target,{provider,accessMode:provider==='opencode'?'full-access':'ask-for-approval'})
    await send(commandTarget,prompts.command)
    const [name,text]=nativeCommands[provider]
    if(provider==='claude')await call('chat.commands',commandTarget,{refresh:true})
    const catalogue=await poll(async()=>{
      const result=await call('chat.commands',commandTarget)
      return result.commands.some(command=>command.name===name)?result:undefined
    },'catálogo nativo')
    const commandSession=readSession(serviceProfile,commandTarget).session
    assert.equal(catalogue.context.provider,provider)
    assert.equal(catalogue.context.threadId,commandSession.thread_id)
    assert.ok(catalogue.context.connectionId)
    const modelCalls=model.state.calls
    const result=await send(commandTarget,text)
    await verifyAcpPrompt(text,commandSession)
    if(provider==='copilot'){
      assert.ok(texts(result).some(text=>text.includes('Session Info')&&text.includes(commandSession.thread_id)&&text.includes('Working directory')))
      assert.equal(model.state.calls,modelCalls)
    }else if(provider==='opencode'){
      assert.equal(model.state.expanded,true)
    }else assert.ok(result.some(event=>event.kind==='thread.compacted'))
    console.log(provider+' — operação nativa '+text+' concluiu na conexão anunciada')

    stage='primeiro turno na TUI'
    await call('session.end',commandTarget)
    await call('session.end',target)
    const previousMessages=texts(await history(target))
    const callsBeforeTui=model.state.calls
    const {target:tuiTarget}=await call('session.create',activity.target,{provider,accessMode:'ask-for-approval'})
    assert.notEqual(tuiTarget.sessionId,target.sessionId)
    assert.notEqual(tuiTarget.conversationId,target.conversationId)
    await call('chat.configure',tuiTarget,selection)
    const unbound=readSession(serviceProfile,tuiTarget).session
    assert.equal(unbound.thread_id,null)
    assert.equal(unbound.model,selection.model)
    assert.equal(unbound.effort,selection.effort??null)
    assert.equal(unbound.cwd,activity.path)
    assert.equal(unbound.conversation,tuiTarget.conversationId)
    const tui=await terminalFor(call,tuiTarget,provider)
    const bound=readSession(serviceProfile,tuiTarget).session
    assert.ok(bound.thread_id)
    assert.notEqual(bound.thread_id,initial.thread_id)
    assert.deepEqual({...bound,thread_id:null},unbound)
    assert.equal(verifyOrigin(tuiTarget,bound),profileId)
    assert.equal(model.state.calls,callsBeforeTui)
    assert.deepEqual(texts(await history(tuiTarget)),[])
    if(provider==='opencode')await tui.see(openCodeSelectedModel.name)
    const firstPrompt=firstTerminalPrompt
    const firstReply=replyFor('short')
    await tui.prompt(firstPrompt)
    await tui.see(firstReply)
    assert.ok(model.state.calls>callsBeforeTui)
    if(provider!=='opencode'){
      const expectedModel=provider==='claude'?claudeSonnetModel:provider==='copilot'?'gpt-5.4':selection.model
      assert.deepEqual(model.state.firstTerminalSelection,{model:expectedModel,effort:selection.effort})
    }
    assert.deepEqual(texts(await history(tuiTarget)),[])
    await tui.close()
    const returning=performance.now()
    const tuiRestored=await call('session.viewChat',tuiTarget)
    assert.equal(tuiRestored.view,'chat')
    assert.equal(tuiRestored.phase,'idle')
    const tuiSync=Math.round(performance.now()-returning)
    assert.deepEqual(readSession(serviceProfile,tuiTarget).session,bound)
    assert.deepEqual(texts(await history(tuiTarget)),[firstPrompt,firstReply])
    assert.deepEqual(texts(await history(target)),previousMessages)
    if(provider==='opencode'){
      const {stdout:transcript}=await run(binary,['export',String(bound.thread_id),'--pure'],{cwd:activity.path,env,timeout:30000})
      const userMessages=JSON.parse(transcript).messages.filter(message=>message.info.role==='user')
      assert.equal(userMessages.length,1)
      assert.equal(userMessages[0].info.model.modelID,openCodeSelectedModel.id)
      assert.equal(userMessages[0].info.model.providerID,'mirai-probe')
      const reopened=await terminalFor(call,tuiTarget,provider)
      await reopened.see(openCodeSelectedModel.name)
      await reopened.close()
      assert.equal((await call('session.viewChat',tuiTarget)).phase,'idle')
      assert.deepEqual(texts(await history(tuiTarget)),[firstPrompt,firstReply])
    }
    await call('session.end',tuiTarget)
    console.log(provider+' — primeiro turno iniciado na TUI, abertura '+tui.duration+' ms, sincronizar '+tuiSync+' ms')

    assert.ifError(model.state.error)
  } catch(error){
    const diagnostic=` · invocações ao modelo: ${model.state.calls} · resultado da ferramenta nativa: ${model.state.nativeResult}`+
      (model.state.restoreInvocation?` · ferramenta escolhida: ${model.state.restoreInvocation}`:'')+
      (model.state.restoreResult?` · retorno da ferramenta de teste: ${JSON.stringify(model.state.restoreResult).slice(0,1200)}`:'')+
      (model.state.restoreTools?` · ferramentas após a retomada: ${JSON.stringify(model.state.restoreTools)}`:'')+
      (model.state.error?` · erro do modelo de teste: ${String(model.state.error.message??model.state.error)}`:'')
    throw Error(provider+' em '+stage+': '+String(error.message??error)+diagnostic)
  } finally {
    clearTimeout(timer)
    client?.close()
    child?.kill()
    if(stopped)await Promise.race([stopped,delay(5000)])
    model.close()
    await Promise.all([root,workspace].map(path=>rm(path,{force:true,recursive:true,maxRetries:6,retryDelay:200})))
  }
}

export async function runSessionViews(args){
  const all=Object.keys(providerNames)
  const selected=args.length ? [...new Set(args)] : all
  if(selected.some(provider=>!all.includes(provider)))throw Error('Agente desconhecido no ensaio da troca de visão')
  let passed=0
  for(const provider of selected){
    try{
      await runProvider(provider)
      console.log(`PASS ACPX-NATIVE ${provider} executa turno e comando pelo acpx no vínculo original`)
      console.log(provider+' — PASS troca integrada de visão')
      passed++
    }catch(error){
      console.error(error.message)
      process.exitCode=1
    }
  }
  if(passed===all.length){
    console.log('PASS MIRAI-SESSION-VIEW CMD-05 executa comando real nos quatro providers')
    console.log('PASS MIRAI-SESSION-VIEW VIEW-05 retoma mesmo ID perfil e diretório')
    console.log('PASS MIRAI-SESSION-VIEW VIEW-06 vincula sessão vazia sem prompt artificial')
    console.log('PASS MIRAI-SESSION-VIEW VIEW-10 terminal aplica a política do agente')
    console.log('PASS MIRAI-SESSION-VIEW VIEW-11 primeiro turno de volta restaura a política do chat')
    console.log('PASS MIRAI-SESSION-VIEW T27 importa duas passagens e mede históricos curto e longo')
  }
  if(passed===all.length)console.log('PASS ACPX-NATIVE ACP-01 quatro agentes executam chat pelo acpx com perfil e diretório preservados')
}
