import type {Target} from '@mirai/contracts'
import {useState,useSyncExternalStore} from 'react'
import {Icon} from '../Icon'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {creationMessage,useTabCreation} from '../tabs/useTabCreation'
import {Button,MenuButton,MenuItem,Notice,Recovery} from '../ui'
import type {TreeHost} from './FileTree'
import {openRootTool,type RootTool} from './rootRecovery'

function guidance(issue:ActionReport,partial?:boolean,stale?:boolean){
  const {cause,outcome,operation}=issue
  if(operation==='terminal.create')return creationMessage(issue)
  if(operation==='editor.open')return t(outcome==='unknown'?'projectEditorUnknown':
    cause==='vsCodeWasNotFoundInTheActivity'?'projectEditorMissing':'rootEditorFailed')
  if(operation==='files.reveal')return t(outcome==='unknown'?'rootRevealUnknown':'rootRevealFailed')
  if(!partial)return t(stale?'rootListStale':'rootListMissing')
  if(cause==='theWorktreeBranchChanged')return t('rootBranchChanged')
  if(cause==='checkoutDoesNotBelongToTheProject'||cause==='checkoutOutsideTheActivity')return t('rootFolderChanged')
  return t('rootUnavailable')
}

export function RootIssue({operation,cause,outcome,issue,busy,recover,partial,stale}:Pick<ActionReport,'operation'|'cause'|'outcome'>&{
  issue?:ActionReport;busy?:boolean;recover:()=>void;partial?:boolean;stale?:boolean
}){
  const [details,show]=useState(false)
  const report:ActionReport=issue??{intent:'explorerRoot',operation,cause,outcome,attempts:[{operation,result:partial?'ok':'failed'}]}
  const label=outcome==='unknown'?operation==='terminal.create'?'creationCheck':'projectEditorChecked':'tryAgain'
  return <Recovery><div className="root-issue" data-operation={operation} data-outcome={outcome} data-partial={!!partial} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-busy={busy} aria-disabled={busy} onClick={()=>{if(!busy)recover()}}>{t(busy?'loading':label)}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{guidance(report,partial,stale)}</p>
    </Notice>
    {details&&<Details issue={report} close={()=>show(false)}/>}
  </div></Recovery>
}

const toolState=new Map<string,{busy:boolean;issue?:ActionReport}>()
const listeners=new Set<()=>void>()
function subscribe(listener:()=>void){
  listeners.add(listener)
  return ()=>{listeners.delete(listener)}
}
function publish(){for(const listen of listeners)listen()}
export function useRootTools(target:Target,title:string,host:TreeHost,focus:()=>void){
  const {environmentId,workspaceId,projectId,worktreeId}=target
  const key=JSON.stringify([environmentId,workspaceId,projectId,worktreeId])
  const terminal=useTabCreation({environmentId,workspaceId},target,host.open,'explorer')
  const tool=useSyncExternalStore(subscribe,()=>toolState.get(key),()=>undefined)
  async function launch(operation:RootTool,recover=false){
    const trigger=document.activeElement
    const prior=toolState.get(key)
    if(prior?.busy||prior?.issue&&!recover)return
    toolState.set(key,{busy:true,issue:prior?.issue})
    publish()
    const issue=await openRootTool(request=>window.mirai!.command(request),target,operation,prior?.issue)
    if(issue)toolState.set(key,{busy:false,issue})
    else toolState.delete(key)
    publish()
    if(recover&&!issue&&(document.activeElement===trigger||!trigger?.isConnected&&document.activeElement===document.body))focus()
  }
  const busy=tool?.busy||terminal.busy
  const menu=(!host.archived||projectId)&&<MenuButton label={t('moreActionsForItem',title)} className="icon-button"
    buttonLabel={t('moreActionsForItem',title)} title={t('moreActions')} role="menu" button={<Icon name="more"/>}>
    {close=><>
      {!host.archived&&<MenuItem disabled={busy||!!terminal.issue} onClick={()=>{close();void terminal.create('terminal')}}>
        <span>{t('openTerminalHere')}</span><Icon name="terminal"/></MenuItem>}
      {projectId&&<MenuItem disabled={busy||!!tool?.issue} onClick={()=>{close();void launch('editor.open')}}>
        <span>{t('openInVsCode')}</span><Icon name="code"/></MenuItem>}
    </>}
  </MenuButton>
  const notice=<>
    {tool?.issue&&<RootIssue {...tool.issue} issue={tool.issue} busy={busy}
      recover={()=>void launch(tool.issue?.operation==='files.reveal'?'files.reveal':'editor.open',true)}/>}
    {terminal.issue&&<RootIssue {...terminal.issue} issue={terminal.issue} busy={busy} recover={()=>void terminal.verify()}/>}
  </>
  return {menu,notice,reveal:()=>void launch('files.reveal'),blocked:busy||!!tool?.issue}
}
