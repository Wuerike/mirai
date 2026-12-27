import { v1AgentApp } from '@agentclientprotocol/claude-agent-acp/dist/acp-agent.js'
import { applyManagedPolicyEnv } from '@agentclientprotocol/claude-agent-acp/dist/managed-policy.js'
import { ndJsonStream } from '@agentclientprotocol/sdk/unstable'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { Readable,Writable } from 'node:stream'
import { mapAcpLines } from '../apps/service/src/providers/acpxInput.ts'

const hookNames=['PreToolUse','PreSkillShellCommand']
const scopeTools=new Set(['listagents','sendmessage'])
const questions=new Map()
const taskStates=new Map()
const summary=process.env.MIRAI_CLAUDE_SUMMARY==='1'
const [command,...prefix]=JSON.parse(process.env.MIRAI_CLAUDE_LAUNCHER??'[]')
let agent

function guardProcess(options){
  const child=spawn(command??options.command,[...prefix,...options.args],{cwd:options.cwd,env:options.env,signal:options.signal,stdio:'pipe',windowsHide:true})
  if(summary)return child
  let initialization
  const modes=new Map()
  const input=mapAcpLines(frame=>{
    if(frame?.type==='control_request'&&frame.request?.subtype==='set_permission_mode')
      modes.set(frame.request_id,frame.request.mode)
    if(frame?.type==='control_request'&&frame.request?.subtype==='initialize'){
      initialization=frame.request_id
      for(const name of hookNames){
        const handlers=frame.request.hooks?.[name]
        if(!handlers?.length){
          child.kill()
          throw Error('Claude did not register the Mirai permission hooks')
        }
        for(const handler of handlers)handler.onFailure='block'
      }
    }
    return frame
  })
  const output=mapAcpLines(frame=>{
    const response=frame?.type==='control_response'?frame.response:undefined
    if(initialization&&response?.request_id===initialization){
      const result=response.response
      if(response.subtype!=='success'||result?.hooks_applied!==true||result.hook_on_failure_supported!==true){
        child.kill()
        throw Error('Claude did not confirm the Mirai permission hooks')
      }
    }
    const mode=response&&modes.get(response.request_id)
    if(mode){
      modes.delete(response.request_id)
      const effective=response.response?.mode
      if(response.subtype==='success'&&effective!==mode&&!(mode==='default'&&effective==='manual'))
        return {...frame,response:{...response,subtype:'error',error:'Claude did not confirm the permission mode'}}
    }
    publishTask(frame)
    return frame
  })
  input.on('error',()=>child.kill())
  output.on('error',()=>child.kill())
  child.stdin.on('error',error=>input.destroy(error))
  child.stdout.on('error',error=>output.destroy(error))
  input.pipe(child.stdin)
  child.stdout.pipe(output)
  child.stdin=input
  child.stdout=output
  return child
}

function publishTask(frame){
  if(frame?.type!=='system'||typeof frame.task_id!=='string'||typeof frame.session_id!=='string')return
  const {task_id:taskId,session_id:sessionId}=frame
  const previous=taskStates.get(taskId)
  let task
  if(frame.subtype==='task_started'&&!frame.ambient&&!frame.skip_transcript&&
    (!frame.task_type||frame.task_type==='local_agent')){
    task={taskId,toolUseId:frame.tool_use_id,description:frame.description,subagentType:frame.subagent_type,
      background:frame.is_backgrounded===true,state:'running'}
  }else if(previous&&frame.subtype==='task_notification'){
    task={...previous,state:frame.status,summary:frame.summary}
  }else if(previous&&frame.subtype==='task_progress'){
    task=previous
  }else if(previous&&frame.subtype==='task_updated'&&frame.patch){
    const {status,description,is_backgrounded:background}=frame.patch
    task={...previous,state:status==='killed'?'stopped':(['running','completed','failed'].includes(status)?status:previous.state),
      description:description??previous.description,background:background??previous.background}
  }
  if(!task)return
  if(task.state==='running')taskStates.set(taskId,task)
  else taskStates.delete(taskId)
  void agent.client.sessionUpdate({sessionId,update:{sessionUpdate:'session_info_update',_meta:{miraiTask:task}}}).catch(()=>{})
}

const hookKind={Bash:'execute',PowerShell:'execute',Read:'read',Glob:'read',Grep:'read',Edit:'edit',Write:'edit'}
async function permission(input,id,{signal}){
  const hook=input.hook_event_name,tool=input.tool_name,args=input.tool_input??{}
  let decision='deny'
  if(typeof tool!=='string'||typeof input.session_id!=='string'||
    hook==='PreSkillShellCommand'&&(!['Bash','PowerShell'].includes(tool)||typeof args.command!=='string'))
    return {hookSpecificOutput:{hookEventName:hook,permissionDecision:'deny'}}
  if(tool==='AskUserQuestion'&&hook==='PreToolUse')decision='ask'
  else if(tool==='ToolSearch')decision='allow'
  else if(!scopeTools.has(tool.toLowerCase().replace(/[\s_-]/g,''))){
    const outcome=await agent.client.requestPermission({
      sessionId:input.session_id,
      toolCall:{toolCallId:id??randomUUID(),name:tool,title:tool,kind:hookKind[tool]??'other',rawInput:args,
        ...(input.agent_id?{_meta:{miraiAgentId:input.agent_id}}:{})},
      options:[{kind:'allow_once',optionId:'allow',name:'Allow'},{kind:'reject_once',optionId:'deny',name:'Deny'}],
    },signal)
    if(outcome.outcome?.optionId==='allow')decision='allow'
  }
  return {hookSpecificOutput:{hookEventName:hook,permissionDecision:decision}}
}

function managed(params){
  const meta=params._meta??{}
  const holder=meta.claudeCode??{}
  const options={
    spawnClaudeCodeProcess:guardProcess,
    extraArgs:{'await-initialize':''},
    ...(summary?{tools:[],strictMcpConfig:true,settingSources:[],persistSession:false,settings:{disableAllHooks:true},
        extraArgs:{'await-initialize':'','disable-slash-commands':'','permission-prompts':'none'}}:
      {forwardSubagentText:true,hooks:Object.fromEntries(
        hookNames.map(hook=>[hook,[{hooks:[permission],timeout:600}]]))}),
    disallowedTools:['ListAgents','SendMessage','list_agents','send_message'],
    allowDangerouslySkipPermissions:!summary,
  }
  return {...params,_meta:{...meta,claudeCode:{...holder,options}}}
}

async function ask(root,_scope,input,_toolUse,signal,agentId){
  if(!Array.isArray(input.questions)||!input.questions.length)
    return {behavior:'deny',message:'No questions to present'}
  const id=randomUUID()
  const pending=new Promise(resolve=>questions.set(id,resolve))
  const cancel=()=>{
    questions.get(id)?.(undefined)
    void agent.client.sessionUpdate({sessionId:root,update:{sessionUpdate:'session_info_update',_meta:{miraiQuestionCancel:id}}}).catch(()=>{})
  }
  signal.addEventListener('abort',cancel,{once:true})
  try{
    if(signal.aborted)return {behavior:'deny',message:'Question expired'}
    await agent.client.sessionUpdate({sessionId:root,update:{sessionUpdate:'session_info_update',
      _meta:{miraiQuestion:{id,questions:input.questions,agentId}}}})
    const answers=await pending
    return answers?{behavior:'allow',updatedInput:{...input,answers}}:{behavior:'deny',message:'Question expired'}
  }finally{
    signal.removeEventListener('abort',cancel)
    questions.delete(id)
  }
}

await applyManagedPolicyEnv()
const logger={log(){},error(){}}
const app=v1AgentApp(logger,created=>{
  agent=created
  const create=agent.createSession.bind(agent)
  agent.createSession=(params,options={})=>create(params,{...options,permissionMode:options.permissionMode??'default'})
  const initialize=agent.initialize.bind(agent)
  agent.initialize=params=>initialize({...params,clientCapabilities:{...params.clientCapabilities,subagents:{}}})
  for(const method of ['newSession','loadSession','resumeSession']){
    const original=agent[method].bind(agent)
    agent[method]=async params=>{
      const options=managed(params)
      if(params.sessionId&&params.sessionId===process.env.MIRAI_CLAUDE_EMPTY_SESSION){
        const result=await agent.createSession(options,{reuseSessionId:params.sessionId})
        agent.afterSetupResponse(result.sessionId,options.mcpServers??[])
        return result
      }
      const result=await original(options)
      // ACP exposes the effort selector for the current model only. Carry the
      // other advertised levels with their own options in this same response.
      if(summary&&method==='newSession'){
        const infos=agent.sessions[result.sessionId]?.modelInfos??[]
        const levels=new Map(infos.map(model=>[model.value,model.supportsEffort===false?[]:model.supportedEffortLevels]))
        const models=result.configOptions?.find(option=>option.category==='model')
        for(const option of models?.options??[]){
          const efforts=levels.get(option.value)
          if(Array.isArray(efforts))option._meta={...option._meta,miraiEfforts:efforts}
        }
      }
      return result
    }
  }
  if(!summary)agent.handleAskUserQuestion=ask
})
app.onRequest('_mirai/answer',{parse:value=>value},ctx=>{
  const {id,answers}=ctx.params
  const finish=questions.get(id)
  if(finish&&(answers===undefined||answers&&typeof answers==='object'&&!Array.isArray(answers)&&
    Object.values(answers).every(answer=>typeof answer==='string')))finish(answers)
  return {}
})
app.onRequest('_mirai/skill_files',{parse:value=>value},async ctx=>{
  const sessionId=ctx.params?.sessionId
  if(typeof sessionId!=='string'||!Object.hasOwn(agent.sessions,sessionId))throw Error('Unknown Claude session')
  const usage=await agent.sessions[sessionId].query.getContextUsage()
  // Claude also reports legacy .claude/commands/*.md here.
  return {skills:(usage.skills?.skillFrontmatter??[]).filter(skill=>!skill.path||/(^|[\\/])SKILL\.md$/i.test(skill.path))
    .map(({name,path})=>({name,path}))}
})
app.onRequest('_mirai/mcp_servers',{parse:value=>value},async ctx=>{
  const sessionId=ctx.params?.sessionId
  if(typeof sessionId!=='string'||!Object.hasOwn(agent.sessions,sessionId))throw Error('Unknown Claude session')
  const servers=await agent.sessions[sessionId].query.mcpServerStatus()
  // Keep connection settings, headers, environment and credentials inside Claude.
  return {servers:servers.map(({name,status,tools})=>({
    name,state:status==='needs-auth'?'authenticationRequired':status==='pending'?'starting':status,
    tools:tools?.map(({name,description})=>({name,description})),
  }))}
})
app.onRequest('_mirai/reload_commands',{parse:value=>value},async ctx=>{
  const sessionId=ctx.params?.sessionId
  if(typeof sessionId!=='string'||!Object.hasOwn(agent.sessions,sessionId))throw Error('Unknown Claude session')
  await agent.sessions[sessionId].query.reloadSkills()
  await agent.sendAvailableCommandsUpdate(sessionId)
  return {}
})
app.connect(ndJsonStream(Writable.toWeb(process.stdout),Readable.toWeb(process.stdin)))
