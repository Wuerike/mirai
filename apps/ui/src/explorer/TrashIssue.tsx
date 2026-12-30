import {useLayoutEffect,useRef,useState} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Dialog,DialogFooter,Notice,Recovery} from '../ui'
import {baseName} from './tree'
import type {trashController,TrashState} from './trashRecovery'

function guidance({cause,outcome,operation}:ActionReport){
  if(outcome==='unknown')return 'trashUncertain'
  if(cause==='treeItemChanged')return 'trashChanged'
  if(cause==='treeDraftPending')return 'trashDraft'
  if(cause==='systemTrashIsUnavailableGio')return 'trashSystem'
  if(cause==='activityArchived')return 'trashArchived'
  if(cause==='linkOutsideTheFileTree'||cause==='pathOutsideTheSelectedArea'||cause==='invalidPath')return 'trashOutside'
  if(operation==='files.trashPreview')return 'trashCheckFailed'
  return 'trashNotMoved'
}

export function TrashIssue({operation,cause,outcome,issue,busy,recover,done,total,review}:Pick<ActionReport,'operation'|'cause'|'outcome'>&{
  issue?:ActionReport;busy?:boolean;recover:()=>void;done?:number;total?:number;review?:()=>void
}){
  const [details,show]=useState(false)
  const report:ActionReport=issue??{operation,cause,outcome,intent:'treeTrash',attempts:[{operation,result:'failed'}]}
  const label=outcome==='unknown'?'creationCheck':cause==='treeItemChanged'?'nameReview':'trashReview'
  return <Recovery><div className="trash-issue" data-operation={operation} data-outcome={outcome} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-busy={busy} aria-disabled={busy} onClick={()=>{if(!busy)recover()}}>{t(busy?'loading':label)}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      {review&&<Button size="sm" variant="ghost" disabled={busy} onClick={review}>{t('nameReview')}</Button>}
    </>}>
      <p role="status" aria-atomic="true">{!!done&&!!total&&<>{t('trashProgress',done,total)} </>}{t(done&&guidance(report)==='trashNotMoved'?'trashRemaining':guidance(report))}</p>
    </Notice>
    {details&&<Details issue={report} close={()=>show(false)}/>}
  </div></Recovery>
}

export function TrashDialog({manager,state}:{manager:ReturnType<typeof trashController>;state:TrashState}){
  const heading=useRef<HTMLHeadingElement>(null)
  const cancel=useRef<HTMLButtonElement>(null)
  const {busy,visible,issue,paths,total}=state
  useLayoutEffect(()=>{
    if(!visible)return
    if(busy)heading.current?.focus()
    else cancel.current?.focus()
  },[busy,visible])
  const done=total-paths.length
  const warning=issue&&<TrashIssue {...issue} issue={issue} busy={busy} recover={manager.recover}
    done={done} total={total} review={state.review?manager.review:undefined}/>
  if(!visible)return warning
  const title=paths.length===1?t('confirmTrashItem',baseName(paths[0])):t('confirmTrashItems',paths.length)
  return <Dialog label={title} onClose={manager.close}>
    <h2 ref={heading} tabIndex={-1}>{title}</h2>
    <div className="trash-confirm stack">
      {!issue&&<p>{t('trashRecoveryHint')}</p>}
      {!issue&&done>0&&<p>{t('trashProgress',done,total)}</p>}
      <ul className="item-list trash-paths">{paths.map(path=><li key={path}><code>{path}</code></li>)}</ul>
      {warning}
      {busy&&!issue&&<p role="status">{t('loading')}</p>}
    </div>
    <DialogFooter>
      <Button ref={cancel} disabled={busy} onClick={manager.close}>{t(issue?.outcome==='unknown'?'trashHide':'cancel')}</Button>
      {!issue&&state.identities&&<Button variant="danger" disabled={busy} onClick={()=>void manager.confirm()}>{t('moveToTrash')}</Button>}
    </DialogFooter>
  </Dialog>
}
