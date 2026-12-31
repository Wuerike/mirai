import {effortLabel} from '../chat/ModelCatalogPanel'
import {isEffortLevel,isProviderName,providerNames,type ChatModelCatalogSnapshot} from '@mirai/contracts'
import {useEffect,useRef,useState} from 'react'
import {modeLabels} from '../sessions/AccessModePicker'
import {toolCallLabels} from '../sessions/defaults'
import {notificationField,notificationMode} from '../../../../packages/contracts/src/catalog'
import {notificationLabel} from './NotificationPreference'
import {requestModelCatalog} from '../chat/useModelCatalog'
import type {ActionReport} from '../tabs/tabRecovery'
import {Details} from '../tabs/TabRecoveryNotice'
import {Button,Notice,Recovery} from '../ui'
import {accessField,agentField,canRepeatChoice,sessionChoice,toolsField} from './sessionRetry'
import {catalogFailure} from './catalogRecovery'
import type {useAgentInventory} from './useAgentInventory'
import {useProfile} from './profile'
import {t} from './text'

export function SessionIssue({field,issue,recover,dismiss,label,busy=false,blocked=false}:{
 field:string;issue:ActionReport;recover:()=>void;dismiss?:()=>void;label?:string;busy?:boolean;blocked?:boolean
}){
 const [details,show]=useState(false)
 const verify=issue.outcome==='unknown'
 const checkTools=verify&&field===toolsField
 const text=checkTools?'sessionToolsUnconfirmed':verify?'settingsSaveCheck':blocked?'sessionChoiceUnavailable':issue.outcome==='changed'?'settingsSaveChanged':
   issue.operation==='providers.models'?'defaultModelCatalogError':issue.cause==='EACCES'?'settingsSaveDenied':
   issue.cause==='ENOSPC'?'settingsSaveFull':'settingsSaveRetry'
 function run(action:()=>void){
  if(busy)return
  action()
  requestAnimationFrame(()=>{
   if(document.activeElement!==document.body)return
   const target=document.getElementById(field)??document.querySelector<HTMLElement>('.session-models .picker-search input,.session-models [data-agent-detect-retry]')
   target?.focus()
  })
 }
 return <Recovery><div className="session-issue" data-field={field}>
  <div className="save-failure settings-issue" data-place="field" data-operation={issue.operation} data-outcome={issue.outcome}>
   <Notice tone="warn" actions={<>
     <Button size="sm" aria-disabled={busy} onClick={()=>run(recover)}>{t(busy?'loading':checkTools?'sessionCheck':verify?'composerCheck':blocked?'refresh':'tryAgain')}</Button>
     <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
     {dismiss&&!verify&&<Button size="sm" disabled={busy} onClick={()=>run(dismiss)}>{t('cancel')}</Button>}
   </>}>
    <span role="alert">{label&&<strong>{label} · </strong>}{t(text)} {verify&&field===accessField&&t('sessionModeUnknown')}</span>
   </Notice>
   {details&&<Details stage="sessionDefaults" issue={{...issue,intent:'settings'}} close={()=>show(false)}/>}
  </div>
 </div></Recovery>
}

export function PendingSession({field,agents}:{field:string;agents:ReturnType<typeof useAgentInventory>}){
 const {pending,values,autosaves}=useProfile()
 const status=pending[field]
 const [probe,update]=useState<{issue?:ActionReport;blocked?:boolean;busy?:boolean}>({})
 const {target,catalogRevisions}=agents
 const choice=sessionChoice(field,values,status?.patch??{})
 const revision=choice&&catalogRevisions?.[choice.provider]
 const generation=useRef(0)
 // biome-ignore lint/correctness/useExhaustiveDependencies: A new profile or agent inventory invalidates the pending catalog probe.
 useEffect(()=>{
  update({})
  return ()=>{generation.current++}
 },[status,target,revision,values,agents.inventory])
 if(!status?.issue||!status.retry)return null
 const value=status.requested
 const provider=field===agentField&&isProviderName(value)?value:choice?.provider
 const ready=agents.inventory?.clients.some(client=>client.id===provider&&client.status==='ready')
 const label=field===accessField&&(value==='ask-for-approval'||value==='full-access')?modeLabels[value]:
  field===toolsField&&(value==='collapsed'||value==='expanded'||value==='hidden')?toolCallLabels[value]:
  field===notificationField?notificationLabel(notificationMode(value)):
  choice?providerNames[choice.provider]+' · '+(field.includes('.defaultModel.')?t('defaultModel'):
    t('defaultReasoning')+(isEffortLevel(choice.effort)?' · '+effortLabel(choice.effort):'')):
  provider?providerNames[provider]:undefined
 const busy=autosaves.sessions?.phase==='saving'||!!probe.busy||!!provider&&agents.checking
 async function recover(){
  if(status.issue?.outcome==='unknown'||!provider){status.retry?.();return}
  if(!ready||!target){await agents.detect();return}
  if(!choice){status.retry?.();return}
  const id=++generation.current
  update({...probe,busy:true})
  try{
   const reply=await requestModelCatalog(target,provider,revision,'retry',choice.effort==='default'?{}:{model:choice.model})
   if(id!==generation.current)return
   if(!canRepeatChoice(choice,reply as ChatModelCatalogSnapshot)){update({blocked:true});return}
   update({})
   if(!probe.blocked)status.retry?.()
  }catch(error){
   if(id===generation.current)update({issue:catalogFailure(provider,error,probe.issue)})
  }
 }
 return <SessionIssue field={field} issue={probe.issue??status.issue} recover={()=>void recover()} label={label}
   busy={busy} blocked={!!probe.blocked||!!provider&&!ready} dismiss={status.dismiss}/>
}
