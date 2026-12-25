import {createPortal} from 'react-dom'
import {useState} from 'react'
import {command,type BasePreviewData,type Target} from '@mirai/contracts'
import {Button,Dialog,DialogFooter} from '../ui'
import {useAction} from '../ui/useAction'
import {t} from '../settings/text'
import {previewChoices,selectPreview} from './previewChoices'

export function BasePreview({target,integrate}:{target:Target;integrate?:(data:BasePreviewData)=>Promise<void>}){
 const [data,set]=useState<BasePreviewData>()
 const {busy,error,run}=useAction()
 const close=()=>{if(!busy)set(undefined)}
 return <>
  <Button loading={busy&&!data} onClick={()=>void run(async()=>set(await window.mirai!.command(command('base.preview',target)) as BasePreviewData))}>{t('baseUpdate')}</Button>
  {!data&&error&&<p role="alert">{error}</p>}
  {data&&createPortal(<Dialog className="base-preview" label={t('baseUpdate')} onClose={close}>
   <h2>{data.label} → {data.branch}</h2>
   <div style={{overflow:'auto',maxHeight:'45vh',overflowWrap:'anywhere'}}>
    <strong>{data.commits.length} {data.commits.length===1?'commit':'commits'}</strong>
    {data.commits.map(c=><div key={c}>{c}</div>)}
    <p>{t('baseFiles',data.files.length)}</p>
    {data.files.map(f=><div key={f}><code>{f}</code></div>)}
    <p>{data.conflicts?t('basePrediction',data.conflicts.length):t('baseUnknown')}</p>
    {data.conflicts?.map(f=><div key={f}>{f}</div>)}
   </div>
   {data.dirty&&<p>{t('baseDirty')}</p>}
   {error&&<p role="alert">{error}</p>}
   <DialogFooter>
    {previewChoices(data.dirty).map(choice=>{
     const submit=choice==='stash'||choice==='update'
     return <Button key={choice} variant={submit?'primary':undefined} loading={submit&&busy} disabled={busy||(submit&&(!integrate||!data.commits.length))}
      onClick={()=>selectPreview(choice,close,()=>requestAnimationFrame(()=>document.getElementById('commit-'+target.worktreeId)?.focus()),
       ()=>void run(async()=>{await integrate?.(data);set(undefined)}))}>
      {choice==='cancel'?t('cancel'):choice==='commit'?'Commit':choice==='stash'?t('baseStash'):t('baseUpdate')}
     </Button>
    })}
   </DialogFooter>
  </Dialog>,document.body)}
 </>
}
