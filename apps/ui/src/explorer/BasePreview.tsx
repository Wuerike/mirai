import {createPortal} from 'react-dom'
import {useLayoutEffect,useRef,useSyncExternalStore} from 'react'
import type {Target} from '@mirai/contracts'
import {Button,Dialog,DialogFooter} from '../ui'
import {pendingInFolder} from '../files/editorDrafts'
import {t} from '../settings/text'
import {previewChoices,selectPreview} from './previewChoices'
import type {baseController} from './baseRecovery'
import {BaseIssue} from './BaseIssue'

export function BasePreview({target,controller,available,blocked,review}:{
 target:Target;controller:ReturnType<typeof baseController>;available:boolean;blocked:boolean;review:()=>void
}){
 const {data,issue,busy,running,review:canReview}=useSyncExternalStore(controller.subscribe,controller.get)
 const heading=useRef<HTMLHeadingElement>(null)
 const cancel=useRef<HTMLButtonElement>(null)
 useLayoutEffect(()=>{
  if(data){
   if(busy)heading.current?.focus()
   else cancel.current?.focus()
  }
 },[data,busy])
 const feedback=issue&&<BaseIssue issue={issue} busy={busy} running={running} recover={controller.recover}
  review={canReview?()=>{controller.review();review()}:undefined}/>
 const close=()=>{if(!busy)controller.close()}
 return <>
  {(available||data||issue)&&<Button data-base-preview="" loading={busy&&!data} disabled={!!issue||blocked||!available}
   onClick={()=>void controller.preview()}>{t('baseUpdate')}</Button>}
  {!data&&feedback}
  {data&&createPortal(<Dialog className="base-preview" label={t('baseUpdate')} onClose={close}>
   <h2 ref={heading} tabIndex={-1}>{data.label} → {data.branch}</h2>
   <div style={{overflow:'auto',maxHeight:'45vh',overflowWrap:'anywhere'}}>
    <strong>{data.commits.length} {data.commits.length===1?'commit':'commits'}</strong>
    {data.commits.map(c=><div key={c}>{c}</div>)}
    <p>{t('baseFiles',data.files.length)}</p>
    {data.files.map(f=><div key={f}><code>{f}</code></div>)}
    <p>{data.conflicts?t('basePrediction',data.conflicts.length):t('baseUnknown')}</p>
    {data.conflicts?.map(f=><div key={f}>{f}</div>)}
   </div>
   {data.dirty&&<p>{t('baseDirty')}</p>}
   {feedback}
   <DialogFooter>
    {previewChoices(data.dirty).map(choice=>{
     const submit=choice==='stash'||choice==='update'
     return <Button key={choice} ref={choice==='cancel'?cancel:undefined} variant={submit?'primary':undefined}
      disabled={busy||(choice!=='cancel'&&(blocked||!!issue))||(submit&&!data.commits.length)}
      onClick={()=>selectPreview(choice,close,()=>requestAnimationFrame(()=>document.getElementById('commit-'+target.worktreeId)?.focus()),
       ()=>void controller.submit(pendingInFolder(target,'')))}>
      {choice==='cancel'?t('cancel'):choice==='commit'?'Commit':busy?t('loading'):choice==='stash'?t('baseStash'):t('baseUpdate')}
     </Button>
    })}
   </DialogFooter>
  </Dialog>,document.body)}
 </>
}
