import {BaseProposals} from '../chat/BaseProposals'
import {useCallback,useEffect,useRef,useState} from 'react'
import {command,type BaseOperation,type ConflictFile,type Target} from '@mirai/contracts'
import {Button,ConfirmDialog,Select} from '../ui'
import {useAction} from '../ui/useAction'
import {t} from '../settings/text'
import CodeEditor from './CodeEditor'
import {chooseChunk,chunks,nextChunk} from './conflictModel'

type Snapshot={files:string[];data:ConflictFile|null;op:BaseOperation}
export function notifyBase(target:Target){
 window.dispatchEvent(new CustomEvent('mirai-base',{detail:target.worktreeId}))
}
export function useOperation(target:Target,enabled=true){
 const [op,set]=useState<BaseOperation|null>()
 const {environmentId,workspaceId,worktreeId,projectId}=target
 useEffect(()=>{
  if(!enabled)return
  let sequence=0
  function read(event?:Event){
   if(event&&(event as CustomEvent).detail!==worktreeId)return
   const id=++sequence
   void window.mirai!.command(command('base.pending',{environmentId,workspaceId,worktreeId,projectId})).then(r=>{
    if(sequence===id)set(r.op as BaseOperation|null)
   }).catch(()=>{if(sequence===id)set(null)})
  }
  read()
  window.addEventListener('mirai-base',read)
  return ()=>{sequence++;window.removeEventListener('mirai-base',read)}
 },[enabled,environmentId,workspaceId,worktreeId,projectId])
 return op
}

export function BaseConflictEditor({target,operation}:{target:Target;operation:BaseOperation}){
 const [view,setView]=useState<Snapshot>()
 const [index,select]=useState(0)
 const [confirm,setConfirm]=useState<'finish'|'abort'>()
 const {busy,error,run}=useAction()
 const drafts=useRef(new Map<string,string>())
 const [text,set]=useState('')
 const id=operation.id
 const op=view?.op??operation
 const data=view?.data
 const restoring=op.stage==='restoreConflict'
 const blocks=chunks(text)
 const position=Math.max(0,Math.min(index,blocks.length-1))
 const block=blocks[position]
 const {environmentId,workspaceId,worktreeId,projectId}=target
 const read=useCallback(async(file?:string)=>{
  const result=await window.mirai!.command(command('base.read',{environmentId,workspaceId,worktreeId,projectId},{id,file})) as Snapshot
  setView(result)
  select(0)
  set(result.data?(drafts.current.get(result.data.revision)??result.data.result??''):'')
 },[environmentId,workspaceId,worktreeId,projectId,id])
 useEffect(()=>{if(['merge','restoreConflict'].includes(operation.stage))void run(()=>read())},[operation.stage,read,run])
 function edit(value:string){
  if(data)drafts.current.set(data.revision,value)
  set(value)
 }
 function resolve(choice:string){
  if(!data)return
  void run(async()=>{
   await window.mirai!.command(command('base.resolve',target,{id,file:data.file,revision:data.revision,choice,result:text}))
   drafts.current.delete(data.revision)
   await read()
  })
 }
 function advance(action:string){
  void run(async()=>{
   await window.mirai!.command(command('base.'+action,target,{id}))
   setConfirm(undefined)
   notifyBase(target)
  })
 }
 const mine=t(restoring?'baseIntegrated':'baseMine')
 const incoming=restoring?t('baseStored'):op.label
 const finish=t(restoring?'baseRestoreDone':'baseFinish')
 return <section className="base-editor" data-density="compact" aria-label={t('baseResolve')}>
  <header><strong>{restoring?t('baseRestore'):t('baseResolve')}</strong> · {op.branch}
   {op.stage==='merge'&&<Button disabled={busy} onClick={()=>setConfirm('abort')}>{t('baseAbort')}</Button>}
  </header>
  {error&&<p role="alert">{error}</p>}
  {!view&&busy&&<p role="status">{t('loading')}</p>}
  {op.stage==='recovery'?<>
   <p role="alert">{t('baseRecovery')}</p>
   <code>{op.stash}</code>
   {op.collisions?.map(file=><p key={file}>{file}</p>)}
   <Button disabled={busy} onClick={()=>advance('preserve')}>{t('basePreserve')}</Button>
  </>:!view&&!busy&&<Button onClick={()=>advance('resume')}>{t('baseResume')}</Button>}
  {view&&<>
   <div className="base-row">
    <span>{t('baseRemaining',view.files.length)}</span>
    {data&&<Select aria-label={t('baseResolve')} value={data.file} disabled={busy} onChange={e=>void run(()=>read(e.target.value))}>
     {view.files.map(file=><option key={file}>{file}</option>)}
    </Select>}
    <Button disabled={busy} onClick={()=>void run(()=>read(data?.file))}>{t('refreshDiff')}</Button>
    <Button variant="primary" disabled={busy||!!view.files.length} onClick={()=>setConfirm('finish')}>{finish}</Button>
   </div>
   {data&&<>
    {!data.binary&&<BaseProposals key={data.revision} target={target} id={id} data={data} text={text} edit={edit}/>}
    {data.ancestor!==null&&!data.binary&&<details><summary>{t('baseAncestor')}</summary><pre>{block?.ancestor??data.ancestor}</pre></details>}
    {block&&<div className="base-row">
     <Button onClick={()=>select(nextChunk(position,-1,blocks.length))}>{t('basePrev')}</Button>
     <span>{position+1} / {blocks.length}</span>
     <Button onClick={()=>select(nextChunk(position,1,blocks.length))}>{t('baseNext')}</Button>
     <Button disabled={busy} onClick={()=>edit(chooseChunk(text,position,'both'))}>{t('baseBoth')}</Button>
    </div>}
    <div className="base-sides">
     {(['mine','incoming'] as const).map(side=><section key={side}>
      <strong>{side==='mine'?mine:incoming}</strong>
      <pre>{data[side]===null?t('baseDeleted'):data.binary?t('baseBinary'):block?.[side]??data[side]}</pre>
      <Button disabled={busy} onClick={()=>block?edit(chooseChunk(text,position,side)):resolve(side)}>
       {data[side]===null?t('baseDelete'):block?t('baseAccept'):t('baseWhole')}
      </Button>
     </section>)}
    </div>
    {!data.binary&&<>
     <div className="base-row"><strong>{t('baseResult')}</strong>
      <Button disabled={busy||!!blocks.length} variant="primary" onClick={()=>resolve('text')}>{t('baseMark')}</Button>
     </div>
     <div className="base-code"><CodeEditor key={data.revision} path={data.file} value={text} onChange={edit} readOnly={busy}/></div>
    </>}
   </>}
  </>}
  {confirm&&<ConfirmDialog title={confirm==='abort'?t('baseAbort'):finish} tone={confirm==='abort'?'danger':'primary'}
    busy={busy} error={error} confirm={confirm==='abort'?t('baseAbort'):finish} onClose={()=>setConfirm(undefined)} onConfirm={()=>advance(confirm)}>
    {confirm==='abort'?t('baseAbortWarning'):restoring?t('baseRestorePrompt'):t('baseFinishPrompt')}
  </ConfirmDialog>}
 </section>
}
