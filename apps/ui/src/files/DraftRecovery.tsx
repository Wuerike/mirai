import {DraftComparison} from './DraftComparison'
import {Recovery,Button,Notice} from '../ui'
import {useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react'
import type {WorkspaceTab} from '@mirai/contracts'
import {Details} from '../tabs/TabRecoveryNotice'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {t} from '../settings/text'
import {readComparison,releaseCopy,sharedCopy} from './draftCopy'

type FileTab=Extract<WorkspaceTab,{kind:'file'}>

function guidance({operation,cause,outcome}:ActionReport){
  if(operation==='files.read')return cause==='ENOENT'?'copyCompareMissing':'copyCompareFailed'
  if(outcome==='changed')return 'copyDestinationChanged'
  if(outcome==='unknown')return cause==='operationInProgress'?'copyInProgress':'copyUnconfirmed'
  switch(cause){
    case 'activityArchived':return 'copyArchived'
    case 'ENOENT':case 'ENOTDIR':case 'activityFolderUnavailable':case 'worktreeUnavailableInThisActivity':
    case 'checkoutUnavailableInThisActivity':return 'copyFolder'
    case 'anItemWithThatNameAlreadyExists':return 'copyTaken'
    case 'invalidName':case 'reservedFileName':return 'copyNameInvalid'
    case 'pathOutsideTheSelectedArea':case 'linkOutsideTheFileTree':case 'invalidPath':case 'fileOutsideTheActivity':return 'nameOutside'
    case 'ENOSPC':return 'nameStorageFull'
    case 'EACCES':return 'copyDenied'
    default:return 'copyNotSaved'
  }
}

export function DraftCopyIssue({issue,recovery,busy=false}:{issue:ActionReport;recovery?:()=>void;busy?:boolean}){
  const [details,show]=useState(false)
  return <Recovery><div className="draft-copy-issue" data-operation={issue.operation} data-outcome={issue.outcome} data-density="compact">
    <Notice tone="warn" actions={<>
      {recovery&&<Button size="sm" disabled={busy} onClick={recovery}>{t(issue.outcome==='unknown'?'checkDraftCopy':'tryAgain')}</Button>}
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="alert">{t(guidance(issue))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div></Recovery>
}

export function DraftRecovery({file,text,canCompare,onBusy,onPending,onCopied,active=true,conflict}:{
  conflict?:{disk:string;changed:boolean;saving:boolean;overwrite:()=>void}
  file:FileTab;text:string;canCompare:boolean;onBusy?:(busy:boolean)=>void;onPending?:(pending:boolean)=>void
  onCopied?:(path:string)=>void;active?:boolean
}){
  const controller=sharedCopy(file)
  const state=useSyncExternalStore(controller.subscribe,controller.get)
  const [compare,setCompare]=useState<{text:string;disk:string}>()
  const [readError,setReadError]=useState<ActionReport>()
  const [reading,setReading]=useState(false)
  const [retained,setRetained]=useState(false)
  const locked=useRef(false)
  const {saved,issue}=state
  const check=issue?.outcome==='unknown'
  const busy=state.busy||reading||!!conflict?.saving
  const copied=saved?.text===text
  useLayoutEffect(()=>{if(copied)onCopied?.(saved.path)},[copied,onCopied,saved])
  // A watcher can resolve the original conflict while the copy is being checked.
  useLayoutEffect(()=>{
    if(active)setRetained(false)
    else if(state.busy||check)setRetained(true)
  },[active,state.busy,check])
  useLayoutEffect(()=>{onBusy?.(busy);return ()=>onBusy?.(false)},[onBusy,busy])
  useLayoutEffect(()=>{onPending?.(check);return ()=>onPending?.(false)},[onPending,check])
  useEffect(()=>()=>releaseCopy(file),[file])
  async function copy(){
    if(busy||copied)return
    await controller.save(text,t('copySuffix'))
    releaseCopy(file)
  }
  async function compareDisk(){
    if(busy||locked.current)return
    locked.current=true
    setReading(true)
    try{
      const current=await readComparison(file,request=>window.mirai!.command(request))
      setCompare({text,disk:current})
      setReadError(undefined)
    }catch(error){
      const operation='files.read'
      setReadError({intent:'compareDraft',operation,cause:classify(error),outcome:'unavailable',attempts:[{operation,result:'failed'}]})
    }finally{locked.current=false;setReading(false)}
  }
  if(!active&&!retained&&!check&&!busy&&!compare)return null
  const overwrite=conflict&&!busy&&!check&&!conflict.changed?conflict.overwrite:undefined
  const actions=<div className="draft-recovery">
    <Button aria-disabled={busy||copied} aria-busy={state.busy} onClick={()=>void copy()}>
      {t(state.busy?'loading':check?'checkDraftCopy':issue?.outcome==='changed'||saved&&!copied?'copyAnother':'saveCopy')}
    </Button>
    {canCompare&&<Button aria-disabled={busy} aria-busy={reading} onClick={()=>void compareDisk()}>{t(reading?'loading':conflict?'compareDraftVersions':'compareDisk')}</Button>}
    {conflict&&!conflict.changed&&<Button variant="danger" disabled={!overwrite} onClick={overwrite}>{t('overwriteDisk')}</Button>}
    {saved&&!onCopied&&<span role="status">{t(copied?'copySaved':'copyPrevious',saved.path)}</span>}
    {issue&&<DraftCopyIssue issue={issue} busy={busy} recovery={check?()=>void copy():undefined}/>}
    {canCompare&&readError&&<DraftCopyIssue issue={readError} busy={busy} recovery={()=>void compareDisk()}/>}
    {retained&&!active&&!busy&&!check&&<Button size="sm" variant="ghost" onClick={()=>setRetained(false)}>{t('close')}</Button>}
  </div>
  return <>
    {conflict?<Recovery><div className="file-issue" data-state="conflict" data-operation="draft.save">
      <Notice tone="warn" actions={actions}><p role="status">{t(conflict.changed?'saveDiskChangedAgain':'saveDiskConflict')}</p></Notice>
    </div></Recovery>:actions}
    {compare&&<DraftComparison path={file.path} {...compare} close={()=>setCompare(undefined)} overwrite={overwrite}
      changed={conflict&&(conflict.changed||compare.disk!==conflict.disk||compare.text!==text)}/>}
  </>
}
