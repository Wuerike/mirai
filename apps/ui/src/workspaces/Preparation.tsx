import {ApplicationError,command,type Target} from '@mirai/contracts'
import {useState} from 'react'
import {detailCall} from '../projects/projectDetails'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {Button} from '../ui'
import type {WorkspaceProject} from '../worktrees/ProjectRow'

const manifestErrors=new Set(['copyFailed','manifestOutside','manifestPath','invalidMiraiJson','invalidFileListInMiraiJson'])
export function Preparation({target,project,refresh,disabled}:{
  target:Target;project:WorkspaceProject;refresh:()=>void;disabled:boolean
}){
  const [busy,setBusy]=useState(false)
  const [failure,setFailure]=useState<ActionReport>()
  const [details,show]=useState(false)
  const {state,localCommit,issue,reference,worktreeId}=project
  if(state==='Pronta'||state==='Recolhida')return null
  if(state==='Preparando'||state==='pending')return <p className="field-hint" role="status">{t('preparingProjectCheckout')}</p>
  const choices=issue?.code==='chooseBaseRemote'?issue.args:[]
  const local=state==='AguardaEscolha'&&localCommit&&/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/i.test(localCommit)?localCommit:undefined
  const manifest=issue&&manifestErrors.has(issue.code)
  const cause=manifest?issue.code:issue?classify(new ApplicationError(issue)):'unknown'
  const report:ActionReport=failure??{intent:'preparation',operation:'workspace.projects',cause,outcome:'unavailable',
    attempts:[{operation:'workspace.projects',result:'ok'}]}
  async function run(operation:'worktree.retry'|'worktree.useLocal',remote?:string){
    if(busy||disabled||failure||!worktreeId)return
    setBusy(true)
    try{
      const payload={expectedState:state,expectedReference:reference,...remote&&{remote},
        ...operation==='worktree.useLocal'&&{commit:local}}
      const result=await detailCall(req=>window.mirai!.command(req),command(operation,target,payload))
      if(result.id!==worktreeId)throw Error()
      refresh()
    }catch(error){
      setFailure({intent:'preparation',operation,cause:classify(error),outcome:'unknown',attempts:[{operation,result:'failed'}]})
      refresh()
    }finally{setBusy(false)}
  }
  return <div className="managed-preparation" data-state={state}>
    <p role="status" aria-atomic="true">{t(failure?'managementChoiceChanged':manifest?'managementCopy':
      choices.length?'baseChoose':local?'managementChooseLocal':'managementPreparingFailed')}</p>
    {local&&!failure&&<p>{t('localCommitPrefix')} <code>{local}</code></p>}
    <div className="actions">
      {failure?<Button size="sm" disabled={disabled} onClick={()=>{setFailure(undefined);refresh()}}>{t('managementPrepareRead')}</Button>:
        <>
          {choices.length?choices.map(remote=><Button size="sm" key={remote} disabled={disabled||busy}
            onClick={()=>void run('worktree.retry',remote)}>{remote}</Button>):
            <Button size="sm" data-retry-preparation disabled={disabled||busy} onClick={()=>void run('worktree.retry')}>{t('retryProjectPreparation')}</Button>}
          {local&&<Button size="sm" data-use-local disabled={disabled||busy} onClick={()=>void run('worktree.useLocal')}>{t('useLocalCommit')}</Button>}
        </>}
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </div>
    {details&&<Details issue={report} close={()=>show(false)}/>}
  </div>
}
