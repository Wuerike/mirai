import {appError,command,type Target,type Command,type Data,type ProviderName} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'

type State={report:ActionReport;busy?:boolean;confirmed?:boolean;pending?:boolean}
const operation='chat.reconnect'
const status='chat.connectionStatus'
const safe=(code?:string)=>classify(Object.assign(Error(),{code}))
const obsolete=(code:string)=>['sessionUnavailable','sessionEnded','activityArchived','invalidConversationTarget','unknownActivity'].includes(code)
export function connectionHint(cause:string){
  switch(cause){
    case 'activityFolderUnavailable':return 'connectionFolder'
    case 'codexRequiresSignInRunCodexLoginIn':case 'githubCopilotRequiresSignInAuthenticateTheCopilot':return 'connectionAuth'
    case 'agentAcpIncompatible':case 'incompatibleOpencodeAcpVersion':case 'codexAdapterStartup':return 'connectionVersion'
    case 'claudeTranscriptRejected':case 'claudeConversationUnavailableForResume':case 'agentAcpResumeUnsupported':
    case 'nativeHistoryUnverified':case 'codexHistoryUnavailable':return 'connectionHistory'
    case 'incorrectCodexConversation':case 'incorrectCopilotConversation':case 'incorrectOpencodeSession':case 'invalidClaudeConversation':
    case 'invalidCodexConversation':case 'invalidCodexConversationReference':case 'nativeConversationUnverified':
    case 'agentAcpInvalidConversation':return 'connectionMismatch'
    case 'providerUnavailable':case 'ENOENT':return 'connectionSetup'
    case 'agentAcpSessionUnavailable':case 'opencodeSessionUnavailableOrBusy':case 'copilotSessionUnavailable':
    case 'claudeSessionUnavailable':case 'codexSessionUnavailable':case 'operationInProgress':return 'connectionBusy'
    case 'EACCES':return 'connectionDenied'
    case 'ENOSPC':return 'tabDiskFull'
    case 'invalidResponse':case 'agentInvalidReply':return 'connectionReply'
    default:return obsolete(cause)?'connectionGone':'connectionRetry'
  }
}

export function connectionController(target:Target,provider:ProviderName,send:(command:Command)=>Promise<Data>,code?:string,revision=0){
  let state:State={report:{intent:'agentReconnect',operation,provider,cause:safe(code),outcome:'unavailable',attempts:[]}}
  const listeners=new Set<()=>void>()
  let pending:Command|undefined
  function publish(update:State){
    state=update
    for(const notify of listeners)notify()
  }
  function intervene(next:string|undefined,sequence:number){
    if(sequence<=revision)return
    revision=sequence
    publish({...state,confirmed:false,report:{...state.report,cause:safe(next)}})
  }
  function confirm(){
    pending=undefined
    publish({confirmed:true,report:state.report})
  }
  async function inspect(request:Command,report:ActionReport){
    const attempts=report.attempts.slice(-8)
    const before=revision
    try{
      const result=await detailCall(send,command(status,target,{provider,operationId:request.operationId}))
      if(request!==pending)return
      if(result.status==='connected'&&before===revision)return confirm()
      if(result.status!=='pending'&&result.status!=='disconnected')throw appError('invalidResponse')
      attempts.push({operation:status,result:'ok'})
      const waiting=result.status==='pending'
      if(!waiting)pending=undefined
      const cause=revision===before?report.cause:state.report.cause
      publish({pending:waiting,report:{...report,cause,attempts,outcome:waiting?'unknown':obsolete(cause)?'unavailable':'unchanged'}})
    }catch(error){
      if(request!==pending)return
      attempts.push({operation:status,result:'failed'})
      const gone=obsolete(classify(error))
      if(gone)pending=undefined
      publish({report:{...report,attempts,cause:gone?classify(error):revision===before?report.cause:state.report.cause,
        outcome:gone?'unavailable':'unknown'}})
    }
  }
  async function recover(){
    if(state.busy||state.confirmed)return
    const {report}=state
    publish({...state,busy:true})
    if(pending)return inspect(pending,report)
    const request=command(operation,target,{provider})
    pending=request
    const before=revision
    try{
      const result=await detailCall(send,request)
      if(request!==pending)return
      if(result.connected!==true||before!==revision)throw appError('invalidResponse')
      confirm()
    }catch(error){
      if(request!==pending)return
      const cause=revision===before?classify(error):state.report.cause
      await inspect(request,{...report,cause,attempts:[...report.attempts.slice(-7),{operation,result:'failed'}]})
    }
  }
  return {recover,intervene,confirm,get:()=>state,subscribe:(notify:()=>void)=>{listeners.add(notify);return ()=>{listeners.delete(notify)}}}
}
