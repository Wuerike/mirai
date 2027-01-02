import {detailCall} from '../projects/projectDetails'
import { ApplicationError, appError, isTarget } from "@mirai/contracts"
import { classify } from '../tabs/tabRecovery'
import { validDestination } from './draftCopy'
import { flushTabs } from '../tabs/useTabStrips'
import { useSyncExternalStore } from 'react'
import { command,isInside,tabKey,untitledDraftPath,untitledContentTitle,type Target,type UntitledTab,type WorkspaceTab } from '@mirai/contracts'

type FileTab = Extract<WorkspaceTab,{kind:'file'}>
export type DocumentTab = FileTab | UntitledTab
const draftPath=(file:DocumentTab)=>file.kind==='untitled' ? untitledDraftPath(file.id) : file.path
type DraftVersion = {revision:number;base:string}
export type Loaded = DraftVersion & {confirmed?:boolean;path:string;content:string;saved:string;dirty:boolean;diskBase:string;conflict:boolean;missing?:string}
const queues=new Map<string,Promise<unknown>>()
type PendingEdit=DraftVersion & {file:DocumentTab;text:string;version:DraftVersion;stored:boolean;operation?:string;before?:string}
const unsent=new Map<string,PendingEdit>()

/** Which open files hold edits not yet written to disk, so the tab strip can mark them and ask before closing. */
const unsaved=new Set<string>()
const checked=new Set<string>()
export function draftsKnown(target:Target){
  return checked.has(JSON.stringify([target.environmentId,target.workspaceId]))
}
const titles=new Map<string,string>()
const listeners=new Set<()=>void>()
let snapshot=new Set<string>()
function draftKey(target:Target,path:string) {return JSON.stringify([target.environmentId,target.workspaceId,target.worktreeId ?? '',path])}
export function markDirty(file:{target:Target;path:string},dirty:boolean,title?:string) {
  const key=draftKey(file.target,file.path)
  const changed=title!==undefined && (titles.get(key)??'')!==title
  if(changed){if(title)titles.set(key,title);else titles.delete(key)}
  if(unsaved.has(key)===dirty && !changed) return
  if(dirty) unsaved.add(key); else unsaved.delete(key)
  snapshot=new Set(unsaved)
  for(const listener of listeners) listener()
}
export function useUnsaved() {
  return useSyncExternalStore(listener=>{listeners.add(listener);return ()=>listeners.delete(listener)},()=>snapshot)
}
export function unsavedKey(file:DocumentTab) {return draftKey(file.target,draftPath(file))}
export function untitledTitle(file:UntitledTab) {return titles.get(unsavedKey(file))}
function markDocument(file:DocumentTab,dirty:boolean,content?:string) {
  markDirty({target:file.target,path:draftPath(file)},dirty,file.kind==='untitled' && content!==undefined ? untitledContentTitle(content) : undefined)
}
/** Marks the files of an activity that kept a draft from an earlier run of the app. */
export async function loadUnsaved(target:Target,signal?:AbortSignal) {
  checked.delete(JSON.stringify([target.environmentId,target.workspaceId]))
  const {drafts,untitled}=await window.mirai!.command(command('draft.list',{environmentId:target.environmentId,workspaceId:target.workspaceId})) as {drafts:{worktreeId:string;path:string}[];untitled?:{worktreeId:string;path:string;title:string}[]}
  if(signal?.aborted)return
  const valid=(item:{path:string;worktreeId:string})=>typeof item?.path==='string' && !!item.path && typeof item.worktreeId==='string'
  if(!Array.isArray(drafts)||!drafts.every(valid)||
    (untitled!==undefined&&(!Array.isArray(untitled)||!untitled.every(item=>valid(item)&&typeof item.title==='string'))))
    throw appError('invalidResponse')
  checked.add(JSON.stringify([target.environmentId,target.workspaceId]))
  for(const draft of drafts) markDirty({target:{...target,worktreeId:draft.worktreeId || undefined},path:draft.path},true)
  for(const draft of untitled??[]) markDirty({target:{...target,worktreeId:draft.worktreeId || undefined},path:draft.path},true,draft.title)
}

function enqueue<T>(file:DocumentTab,run:()=>Promise<T>) {
  const key=tabKey(file)
  const next=(queues.get(key) ?? Promise.resolve()).catch(()=>{}).then(run)
  queues.set(key,next)
  void next.finally(()=>{if(queues.get(key)===next)queues.delete(key)}).catch(()=>{})
  return next
}

async function readSnapshot(file:DocumentTab,verifyOperation?:string){
  const result=await detailCall(send=>window.mirai!.command(send),command('draft.read',file.target,{
    path:draftPath(file),verifyOperation})) as Loaded & {confirmed?:boolean}
  if(!Number.isSafeInteger(result?.revision)||result.revision<0||
    typeof result.base!=='string'||typeof result.diskBase!=='string'||typeof result.path!=='string'||
    typeof result.content!=='string'||typeof result.saved!=='string'||typeof result.dirty!=='boolean'||
    typeof result.conflict!=='boolean'||result.missing!==undefined&&typeof result.missing!=='string'||
    verifyOperation&&typeof result.confirmed!=='boolean')throw appError('invalidDraft')
  return result
}

// A previous edit can commit after its reply is lost. Its receipt advances the
// base for the next edit but never acknowledges the newer local text.
function reconcilePrior(pending:PendingEdit,result:DraftVersion&{confirmed?:boolean}){
  if(result.confirmed){
    if(result.revision!==pending.revision+1)throw appError('invalidDraft')
    pending.version.revision=pending.revision=result.revision
    pending.version.base=pending.base=result.base
  }else if(result.revision!==pending.revision)throw appError('theDraftRevisionChanged')
  pending.before=undefined
}

async function readEditor(file:DocumentTab,retry=false,verifyOperation?:string):Promise<Loaded> {
  const original=unsent.get(tabKey(file))
  const operation=verifyOperation??original?.operation??original?.before
  const result=await readSnapshot(file,operation)
  const pending=unsent.get(tabKey(file))
  if (!pending) return result
  if(original===pending&&pending.before&&operation===pending.before){
    if(retry)reconcilePrior(pending,result)
  }else if(original===pending&&operation&&operation===pending.operation&&result.confirmed){
    pending.version.revision=result.revision
    pending.version.base=result.base
    unsent.delete(tabKey(file))
    return result
  }
  if(retry&&pending===original){
    if(result.revision!==pending.revision)throw appError('theDraftRevisionChanged')
    if(!result.missing&&result.diskBase===pending.base){
      await queueDraft(file,pending.text,pending.version,pending)
      return readEditor(file)
    }
  }
  return {...result,content:pending.text,base:pending.base,revision:pending.revision,dirty:true,
    conflict:!!result.missing||result.diskBase!==pending.base && result.saved!==pending.text}
}

export function loadEditor(file:DocumentTab,verifyOperation?:string) {
  return enqueue(file,async()=>{
    const loaded=await readEditor(file,false,verifyOperation)
    const local=visibleDraft(file)
    if(local?.dirty&&local.content!==loaded.content&&!loaded.confirmed)markDocument(file,true,local.content)
    else markDocument(file,loaded.dirty,loaded.content)
    return loaded
  })
}
export function writeDraft(file:DocumentTab,text:string,version:DraftVersion) {
  return queueDraft(file,text,version)
}
function queueDraft(file:DocumentTab,text:string,version:DraftVersion,verified?:PendingEdit) {
  const key=tabKey(file),previous=unsent.get(key)
  const pending:PendingEdit={file,text,revision:version.revision,base:version.base,version,stored:false}
  unsent.set(key,pending)
  return enqueue(file,async()=>{
    pending.revision=version.revision
    pending.base=version.base
    if(previous&&previous!==verified&&!previous.stored){
      pending.before=previous.operation??previous.before
      if(pending.before){
        const prior=await readSnapshot(file,pending.before)
        reconcilePrior(pending,prior)
      }
    }
    const request=command('draft.put',file.target,{path:draftPath(file),content:text,revision:version.revision,base:version.base})
    pending.operation=request.operationId
    const result=await detailCall(send=>window.mirai!.command(send),request)
    if(result.revision!==pending.revision+1||typeof result.base!=='string'||typeof result.dirty!=='boolean')
      throw appError('invalidDraft')
    version.revision=result.revision
    version.base=result.base
    pending.stored=true
    if(unsent.get(key)===pending){
      unsent.delete(key)
      if(typeof result.dirty==='boolean')markDocument(file,result.dirty,text)
    }
    return result
  })
}
export function saveDraft(file:FileTab,version:DraftVersion,operationId?:string,overwriteDiskBase?:string) {
  const key=tabKey(file), pending=unsent.get(key)
  return enqueue(file,async()=>{
    if(pending && !pending.stored)throw appError('theEditHasNotBeenSavedToThe')
    const result=await detailCall(send=>window.mirai!.command(send),command('draft.save',file.target,{path:file.path,revision:version.revision,...overwriteDiskBase!==undefined&&{overwriteDiskBase}},operationId))
    if(result.revision!==version.revision+1||typeof result.base!=='string'||result.dirty!==false)
      throw appError('invalidDraft')
    version.revision=result.revision
    version.base=result.base
    if(!unsent.has(key))markDocument(file,false,'')
  })
}

type EditorState = {conflictBase?:string;operation?:'draft.read'|'draft.put'|'draft.save';draft?:Loaded;error?:unknown;saving:boolean}

// A separate window can replace the persisted draft while the local buffer is still visible.
const mounted=new Map<string,()=>Loaded|undefined>()
export function visibleDraft(file:DocumentTab){
  return mounted.get(tabKey(file))?.()
}

/** The buffer of one open document. Reads can overlap while draft mutations are ordered. */
export class FileDraftEditor<T extends DocumentTab=DocumentTab> {
  private state:EditorState={saving:false}
  private version:DraftVersion={revision:0,base:''}
  private listeners=new Set<()=>void>()
  private reading=0
  private editing=0
  private readAfterSave=false
  private reviewAfterRead=false
  constructor(readonly file:T) {}

  snapshot=()=>this.state
  private buffer=()=>this.state.draft
  subscribe=(receive:()=>void)=>{
    const key=tabKey(this.file)
    this.listeners.add(receive)
    mounted.set(key,this.buffer)
    return ()=>{
      this.listeners.delete(receive)
      if(!this.listeners.size&&mounted.get(key)===this.buffer)mounted.delete(key)
    }
  }

  cancelReads() {
    ++this.reading
    this.readAfterSave=false
  }

  async retry(){
    await this.refresh(true)
  }

  async refresh(retry=false) {
    if(this.state.saving){this.readAfterSave=true;return}
    const read=++this.reading, edit=this.editing
    try {
      // A newly mounted tab first waits for edits queued by its previous view.
      if(!this.state.draft||retry)await queues.get(tabKey(this.file))?.catch(()=>{})
      if(read!==this.reading)return
      const disk=await readEditor(this.file,retry&&edit===this.editing)
      if(read!==this.reading)return
      const local=this.state.draft
      let draft=disk
      const pending=unsent.has(tabKey(this.file))
      const confirmed=!pending&&!disk.dirty&&!disk.missing&&local?.content===disk.saved&&edit===this.editing
      if(local && !confirmed && (local.dirty || edit!==this.editing || unsent.has(tabKey(this.file)))) {
        draft={...disk,...this.version,content:local.content,dirty:pending || local.dirty || local.content!==disk.saved,
          conflict:!!disk.missing||disk.diskBase!==this.version.base && disk.saved!==local.content}
      } else {
        this.version.revision=disk.revision
        this.version.base=disk.base
      }
      if(pending&&edit===this.editing){
        this.publish({draft,saving:false,operation:'draft.put',error:this.state.error??appError('theEditHasNotBeenSavedToThe')})
      }else if(!retry&&!confirmed&&this.state.operation==='draft.save'&&!draft.conflict&&!draft.missing){
        // A watcher notification does not establish that our save reached disk.
        this.publish({...this.state,draft})
      }else {
        const review=this.reviewAfterRead?draft.diskBase:this.state.conflictBase
        this.reviewAfterRead=false
        this.publish({draft,saving:false,conflictBase:draft.conflict&&!draft.missing?review:undefined})
      }
    } catch(error) {
      if(read===this.reading)this.publish({...this.state,error,operation:this.state.operation??'draft.read'})
    }
  }

  async edit(text:string) {
    const local=this.state.draft
    if(!local || local.content===text)return
    this.reviewAfterRead=false
    const edit=++this.editing
    this.publish({...this.state,conflictBase:undefined,error:undefined,operation:undefined,draft:{...local,content:text,dirty:!!local.missing||text!==local.saved,
      conflict:!!local.missing||text!==local.saved && local.diskBase!==this.version.base}})
    try {
      const result=await writeDraft(this.file,text,this.version)
      const draft=this.state.draft
      if(draft && edit===this.editing)this.publish({...this.state,draft:{...draft,...this.version,
        ...typeof result.missing==='string'&&{missing:result.missing,conflict:true},
        dirty:typeof result.dirty==='boolean' ? result.dirty : draft.dirty}})
    } catch(error) {
      if(edit===this.editing)this.publish({...this.state,error,operation:'draft.put',draft:{...this.state.draft!,dirty:true}})
    }
  }

  async save(overwriteDiskBase?:string) {
    const local=this.state.draft
    if(this.file.kind!=='file' || this.state.saving || !local?.dirty || local.missing)return
    if(overwriteDiskBase!==undefined){
      if(!local.conflict || local.diskBase!==overwriteDiskBase || this.state.conflictBase!==overwriteDiskBase || this.state.error)return
    }else if(local.conflict&&!this.state.error){
      this.publish({...this.state,conflictBase:local.diskBase})
      return
    }
    const edit=this.editing
    ++this.reading
    this.publish({...this.state,saving:true,error:undefined,operation:undefined})
    try {
      await saveDraft(this.file,this.version,undefined,overwriteDiskBase)
      const draft=this.state.draft ?? local
      this.publish({saving:false,draft:{...draft,...this.version,diskBase:this.version.base,saved:local.content,
        dirty:draft.content!==local.content,conflict:false}})
    } catch(error) {
      if(error instanceof ApplicationError && error.issue.code==='theFileChangedOnDiskYourDraftWas'){
        // A watcher may supersede this read. Let the latest read present the decision.
        this.reviewAfterRead=edit===this.editing&&overwriteDiskBase===undefined
        this.publish({...this.state,saving:false})
        this.readAfterSave=true
      }else this.publish({...this.state,saving:false,error,operation:unsent.has(tabKey(this.file))?'draft.put':'draft.save'})
    }
    if(this.readAfterSave) {
      this.readAfterSave=false
      await this.refresh()
    }
  }

  private publish(state:EditorState) {
    const previous=this.state.draft?.dirty
    const before=snapshot
    this.state=state
    if(state.draft)markDocument(this.file,state.draft.dirty,state.draft.content)
    // A save receipt may clear the persisted marker before the visible buffer
    // becomes clean. Tab headers depend on both sources.
    if(previous!==state.draft?.dirty&&before===snapshot&&mounted.get(tabKey(this.file))===this.buffer){
      snapshot=new Set(unsaved)
      for(const listener of listeners)listener()
    }
    for(const receive of this.listeners)receive()
  }
}
// Never register a discard as unsent text. A rejected discard must leave
// the original edit available to the editor and to the shutdown barrier.
export function discardDraft(file:DocumentTab,expected:Loaded,operationId?:string){
  const key=tabKey(file),pending=unsent.get(key)
  return enqueue(file,async()=>{
    if(unsent.get(key)!==pending)throw appError('theDraftRevisionChanged')
    const request=command('draft.put',file.target,{path:draftPath(file),content:expected.saved,
      discard:true,revision:expected.revision,base:expected.base},operationId)
    if(pending)pending.operation=request.operationId
    const result=await detailCall(send=>window.mirai!.command(send),request)
    if(result.revision!==expected.revision+1||typeof result.base!=='string'||result.dirty!==false)
      throw appError('invalidDraft')
    if(unsent.get(key)===pending){
      unsent.delete(key)
      markDocument(file,false,'')
    }
  })
}

export function pendingInFolder(target:Target,path:string){
  for(const {file} of unsent.values()){
    if(file.kind==='file'&&target.environmentId===file.target.environmentId&&target.workspaceId===file.target.workspaceId&&
      target.worktreeId===file.target.worktreeId&&isInside(file.path,path))return true
  }
  return false
}

export function pendingDraft(file:DocumentTab){
  return unsent.get(tabKey(file))
}

// A lost acknowledgement can leave the untitled tab already replaced.
// A check may only read. The original tab still present permits a new choice.
export class SaveConfirmation extends Error {
  operation:'tabs.read'|'files.read'='tabs.read'
  constructor(readonly source:UntitledTab,readonly destination:FileTab,readonly content:string,readonly cause:unknown,readonly diverged=false){
    super('draft.saveUntitled')
    if(diverged)this.operation='files.read'
  }
  async check(){
    this.operation='tabs.read'
    const {tabs}=await detailCall(send=>window.mirai!.command(send),command('tabs.read',this.source.target)) as {tabs:WorkspaceTab[]}
    if(!Array.isArray(tabs)||!tabs.every(tab=>tab&&isTarget(tab.target)))throw this
    const original=tabs.some(tab=>tabKey(tab)===tabKey(this.source))
    if(!original&&!tabs.some(tab=>tabKey(tab)===tabKey(this.destination)))throw this
    this.operation='files.read'
    const {target,path}=this.destination
    const disk=await detailCall(send=>window.mirai!.command(send),command('files.read',target,{path,confirmSave:true})).catch(error=>{
      if(original&&classify(error)==='ENOENT')return undefined
      throw error
    })
    if(disk===undefined)return
    if(!validDestination(disk,path)||typeof disk.content!=='string')throw this
    if(original){
      if(disk.content===this.content)throw appError('draftDestinationCreated')
      throw appError('anItemWithThatNameAlreadyExists')
    }
    // Publish a new snapshot so the read-only editor also reflects the decision.
    if(disk.content!==this.content)throw new SaveConfirmation(this.source,this.destination,this.content,this.cause,true)
    return this.acceptDestination()
  }
  acceptDestination(){
    markDocument(this.source,false,'')
    return this.destination
  }
}

/** First save consumes a persisted buffer only after the service creates and retargets its tab. */
export async function saveUntitledFile(file:UntitledTab,destination:Target,path:string,expected?:Loaded,directoryIdentity?:string):Promise<FileTab> {
  await flushTabs()
  const pending=unsent.get(tabKey(file))
  if(pending && expected && pending.text!==expected.content)throw appError('theDraftRevisionChanged')
  if(pending)await writeDraft(file,pending.text,pending)
  const loaded=await loadEditor(file)
  if(expected && (loaded.content!==expected.content || !pending && loaded.revision!==expected.revision))
    throw appError('theDraftRevisionChanged')
  return enqueue(file,async()=>{
    if(unsent.has(tabKey(file)))throw appError('theEditHasNotBeenSavedToThe')
    let saved:FileTab
    try{
      const result=await detailCall(send=>window.mirai!.command(send),command('draft.saveUntitled',file.target,{
        path:draftPath(file),revision:loaded.revision,destination,filePath:path,...directoryIdentity&&{directoryIdentity}}))
      saved=result.file as FileTab
      if(saved?.kind!=='file'||!isTarget(saved.target)||tabKey(saved)!==tabKey({kind:'file',target:destination,path}))
        throw appError('invalidResponse')
    }catch(error){
      if(error instanceof ApplicationError&&['draftDestinationCreated','anItemWithThatNameAlreadyExists','treeItemChanged',
        'treeFolderMissing','invalidTabSelection','theDraftRevisionChanged','activityArchived','invalidFile'].includes(error.issue.code))throw error
      const confirmation=new SaveConfirmation(file,{kind:'file',target:destination,path},loaded.content,error)
      const result=await confirmation.check().catch(problem=>{
        if(problem instanceof SaveConfirmation)throw problem
        if(problem instanceof ApplicationError&&['draftDestinationCreated','anItemWithThatNameAlreadyExists'].includes(problem.issue.code))throw problem
        throw confirmation
      })
      if(!result)throw error
      return result
    }
    markDocument(file,false,'')
    return saved
  })
}

type CloseOperation='tabs.save'|'draft.read'|'draft.put'
type CloseFailure={operation:CloseOperation;cause:string}
declare global {interface Window {
  miraiFlushEdits?:(strict?:boolean)=>Promise<void>
  miraiPrepareClose?:()=>Promise<CloseFailure|null>
}}

async function flushEdits(strict:boolean,report?:(operation:CloseOperation)=>void){
  await flushTabs(strict,!!report)
  while(queues.size)await Promise.allSettled([...queues.values()])
  for(const [key,pending] of [...unsent]){
    if(unsent.get(key)!==pending)continue
    // A lost reply can leave a draft committed. Verify its receipt before
    // writing again, and never replace a newer edit or another revision.
    report?.('draft.read')
    const {file}=pending
    const result=await detailCall(send=>window.mirai!.command(send),command('draft.read',file.target,{
      path:draftPath(file),verifyOperation:pending.operation??pending.before}))
    if(unsent.get(key)!==pending)continue
    if(!Number.isSafeInteger(result.revision)||typeof result.base!=='string'||typeof result.confirmed!=='boolean')
      throw appError('invalidDraft')
    if(pending.before){
      reconcilePrior(pending,{confirmed:result.confirmed,revision:Number(result.revision),base:result.base})
    }else if(result.confirmed){
      pending.version.revision=Number(result.revision)
      pending.version.base=result.base
      unsent.delete(key)
      markDocument(file,result.dirty===true,String(result.content??''))
      continue
    }
    if(result.revision!==pending.revision)throw appError('theDraftRevisionChanged')
    report?.('draft.put')
    await queueDraft(file,pending.text,pending.version,pending)
  }
  if(unsent.size||queues.size)throw appError('theEditHasNotBeenSavedToThe')
  report?.('tabs.save')
  await flushTabs(strict)
}

if(typeof window!=='undefined'){
  window.miraiFlushEdits=strict=>flushEdits(!!strict)
  window.miraiPrepareClose=async()=>{
    let operation:CloseOperation='tabs.save'
    try{
      await flushEdits(true,value=>{operation=value})
      return null
    }catch(error){return {operation,cause:classify(error)}}
  }
}
