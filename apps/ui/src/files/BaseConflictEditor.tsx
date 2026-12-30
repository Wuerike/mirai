import type {EditorHandle} from './editorTypes'
import {BaseProposals,type AdviceSessions} from '../chat/BaseProposals'
import {useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react'
import type {BaseOperation,Target} from '@mirai/contracts'
import {Button,Dialog,DialogFooter,Select,Textarea} from '../ui'
import {t} from '../settings/text'
import {DocumentEditor} from './DocumentEditor'
import {chooseChunk,chunks,nextChunk} from './conflictModel'
import {conflictController} from './conflictRecovery'
import {StashRecovery} from './StashRecovery'
import {ConflictIssue} from './ConflictIssue'
import {notifyBase} from './useOperation'
import {pendingInFolder} from './editorDrafts'

const sessions=new Map<string,ReturnType<typeof conflictController>>()
function session(target:Target,operation:BaseOperation){
 const key=JSON.stringify([target.environmentId,target.workspaceId,target.projectId,target.worktreeId,operation.id,operation.stage,
  ['merge','restoreConflict'].includes(operation.stage)?undefined:operation.version])
 let controller=sessions.get(key)
 if(!controller){
  controller=conflictController(target,operation,request=>window.mirai!.command(request),()=>{
   if(controller?.idle()&&sessions.get(key)===controller)sessions.delete(key)
   notifyBase(target)
  })
  sessions.set(key,controller)
 }
 return controller
}

export function BaseConflictEditor({target,operation,checking,stale}:{target:Target;operation:BaseOperation;checking?:boolean;stale?:boolean}){
 const [sessionsByRevision]=useState<AdviceSessions>(()=>new Map())
 const editor=useRef<EditorHandle>(null)
 const [controller]=useState(()=>session(target,operation))
 const state=useSyncExternalStore(controller.subscribe,controller.get)
 const {view,text,previous,issue}=state
 const [index,select]=useState(0)
 const [confirm,setConfirm]=useState<'finish'|'abort'|'preserve'>()
 const decision=useRef<BaseOperation>(operation)
 const heading=useRef<HTMLHeadingElement>(null)
 const top=useRef<HTMLElement>(null)
 const op=view?.op??operation
 const data=view?.data
 const restoring=op.stage==='restoreConflict'
 const blocks=chunks(text)
 const position=Math.max(0,Math.min(index,blocks.length-1))
 const block=blocks[position]
 const busy=!!state.busy||!!issue||!!state.done||!!checking||!!stale
 const edit=controller.edit
 useEffect(()=>{
  if(!controller.get().issue)void controller.read(controller.get().view?.data?.file)
  return ()=>queueMicrotask(()=>{for(const [key,item] of sessions)if(item.idle())sessions.delete(key)})
 },[controller])
 useLayoutEffect(()=>{
  if(!issue)return
  if(confirm)heading.current?.focus()
  else top.current?.scrollIntoView({block:'nearest'})
 },[issue,confirm])
 async function recover(review=false){
  const origin=document.activeElement
  if(review)await controller.review()
  else await controller.recover()
  if(!controller.get().issue||controller.get().issue?.operation==='base.read')setConfirm(undefined)
  requestAnimationFrame(()=>{
   if(document.activeElement===document.body&&origin&&!origin.isConnected)top.current?.focus()
  })
 }
 const feedback=issue&&<ConflictIssue issue={issue} busy={state.busy} running={state.running}
  recover={()=>void recover()} review={state.review?()=>void recover(true):undefined}/>
 const read=(file?:string)=>{select(0);void controller.read(file)}
 const submit=(action:'base.resolve'|'base.abort'|'base.finish'|'base.resume'|'base.preserve',choice?:string)=>{
  select(0)
  void controller.submit(action,choice,pendingInFolder(target,''),action==='base.preserve'?decision.current:operation)
 }
 const resolve=(choice:string)=>submit('base.resolve',choice)
 const close=()=>{if(!state.busy){controller.dismiss();setConfirm(undefined)}}
 const mine=t(restoring?'baseIntegrated':'baseMine')
 const incoming=restoring?t('baseStored'):op.label
 const finish=t(restoring?'baseRestoreDone':'baseFinish')
 const title=confirm==='abort'?t('baseAbort'):confirm==='preserve'?t('basePreserve'):finish
 const outdated=confirm==='preserve'&&(operation.version!==decision.current.version||!operation.stashAvailable)
 return <section className="base-editor" data-density="compact" aria-label={t('baseResolve')}>
  <header ref={top} tabIndex={-1}><strong data-recovery-protect="">{restoring?t('baseRestore'):t('baseResolve')}</strong> · {op.branch}
   {op.stage==='merge'&&<Button data-abort="" disabled={busy||!view} onClick={()=>setConfirm('abort')}>{t('baseAbort')}</Button>}
  </header>
  {!confirm&&feedback}
  {previous&&<div className="conflict-draft">
   <p role="status">{t('conflictPrevious',previous.file)}</p>
   <Textarea aria-label={t('conflictPreviousLabel')} readOnly value={previous.text} rows={3}/>
  </div>}
  {!view&&state.busy&&<p role="status">{t('loading')}</p>}
  {op.stage==='recovery'?
   <StashRecovery op={op} refresh={()=>notifyBase(target)} busy={!!state.busy||!!checking||!!issue||!!state.done}
    stale={stale} preserve={()=>{decision.current=operation;setConfirm('preserve')}}/>:
   !view&&!['merge','restoreConflict'].includes(op.stage)&&<Button data-resume="" disabled={busy} onClick={()=>submit('base.resume')}>{t('baseResume')}</Button>}
  {view&&<>
   <div className="base-row">
    <span data-recovery-protect="">{t('baseRemaining',view.files.length)}</span>
    {data&&<Select aria-label={t('baseResolve')} value={data.file} disabled={busy} onChange={e=>read(e.target.value)}>
     {view.files.map(file=><option key={file}>{file}</option>)}
    </Select>}
    <Button disabled={busy} onClick={()=>read(data?.file)}>{t('refreshDiff')}</Button>
    <Button data-finish="" variant="primary" disabled={busy||!!view.files.length} onClick={()=>setConfirm('finish')}>{finish}</Button>
   </div>
   {data&&<>
    {!data.binary&&<div inert={busy}><BaseProposals key={data.revision} target={target} op={op} data={data} controller={controller}
      sessions={sessionsByRevision} manual={()=>editor.current?.focus()}/></div>}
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
      <Button data-resolve="" disabled={busy||!!blocks.length} variant="primary" onClick={()=>resolve('text')}>{t('baseMark')}</Button>
     </div>
     <div className="base-code"><DocumentEditor handle={editor} key={data.revision} path={data.file} value={text} onChange={edit} readOnly={busy}/></div>
    </>}
   </>}
  </>}
  {confirm&&<Dialog label={title} onClose={close}>
   <h2 ref={heading} tabIndex={-1}>{title}</h2>
   <p>{confirm==='abort'?t('baseAbortWarning'):confirm==='preserve'?t('stashConfirm'):restoring?t('baseRestorePrompt'):t('baseFinishPrompt')}</p>
   {(outdated||stale)&&<p role="status">{t('stashCheckAgain')}</p>}
   {feedback}
   <DialogFooter>
    <Button disabled={state.busy} onClick={close}>{t('cancel')}</Button>
    <Button variant={confirm==='abort'?'danger':'primary'} disabled={busy||outdated} loading={state.busy}
     onClick={()=>submit(confirm==='abort'?'base.abort':confirm==='preserve'?'base.preserve':'base.finish')}>
     {title}
    </Button>
   </DialogFooter>
  </Dialog>}
 </section>
}
