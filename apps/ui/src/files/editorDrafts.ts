import { ApplicationError, appError } from "@mirai/contracts"
import { flushTabs } from '../tabs/useTabStrips'
import { useSyncExternalStore } from 'react'
import { command,tabKey,untitledDraftPath,untitledContentTitle,type Target,type UntitledTab,type WorkspaceTab } from '@mirai/contracts'

type FileTab = Extract<WorkspaceTab,{kind:'file'}>
export type DocumentTab = FileTab | UntitledTab
const draftPath=(file:DocumentTab)=>file.kind==='untitled' ? untitledDraftPath(file.id) : file.path
type DraftVersion = {revision:number;base:string}
type Loaded = DraftVersion & {path:string;content:string;saved:string;dirty:boolean;diskBase:string;conflict:boolean;missing?:string}
const queues=new Map<string,Promise<unknown>>()
const unsent=new Map<string,DraftVersion & {file:DocumentTab;text:string;stored:boolean}>()

/** Which open files hold edits not yet written to disk, so the tab strip can mark them and ask before closing. */
const unsaved=new Set<string>()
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
export async function loadUnsaved(target:Target) {
  const {drafts,untitled}=await window.mirai!.command(command('draft.list',{environmentId:target.environmentId,workspaceId:target.workspaceId})) as {drafts:{worktreeId:string;path:string}[];untitled?:{worktreeId:string;path:string;title:string}[]}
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

async function readEditor(file:DocumentTab):Promise<Loaded> {
  const result=await window.mirai!.command(command('draft.read',file.target,{path:draftPath(file)})) as Loaded
  const pending=unsent.get(tabKey(file))
  if (!pending) return result
  return {...result,content:pending.text,base:pending.base,revision:pending.revision,dirty:true,
    conflict:!!result.missing||result.diskBase!==pending.base && result.saved!==pending.text}
}

export function loadEditor(file:DocumentTab) {
  return enqueue(file,async()=>{
    const loaded=await readEditor(file)
    markDocument(file,loaded.dirty,loaded.content)
    return loaded
  })
}
export function writeDraft(file:DocumentTab,text:string,version:DraftVersion,saved?:string,discard=false) {
  const key=tabKey(file)
  const pending={file,text,...version,stored:false}
  unsent.set(key,pending)
  if(saved!==undefined) markDocument(file,text!==saved,text)
  return enqueue(file,async()=>{
    pending.revision=version.revision
    pending.base=version.base
    const result=await window.mirai!.command(command('draft.put',file.target,{path:draftPath(file),content:text,...discard&&{discard},revision:version.revision,base:version.base}))
    version.revision=Number(result.revision)
    version.base=String(result.base)
    pending.stored=true
    if(unsent.get(key)===pending){
      unsent.delete(key)
      if(typeof result.dirty==='boolean')markDocument(file,result.dirty,text)
    }
    return result
  })
}
export function saveDraft(file:FileTab,version:DraftVersion) {
  const key=tabKey(file), pending=unsent.get(key)
  return enqueue(file,async()=>{
    if(pending && !pending.stored)throw appError('theEditHasNotBeenSavedToThe')
    const result=await window.mirai!.command(command('draft.save',file.target,{path:file.path,revision:version.revision}))
    version.revision=Number(result.revision)
    version.base=String(result.base)
    if(!unsent.has(key))markDocument(file,false,'')
  })
}

type EditorState = {draft?:Loaded;error?:unknown;saving:boolean}

/** The buffer of one visible editor. Reads can overlap while draft mutations are ordered. */
export class FileDraftEditor<T extends DocumentTab=DocumentTab> {
  private state:EditorState={saving:false}
  private version:DraftVersion={revision:0,base:''}
  private listeners=new Set<()=>void>()
  private reading=0
  private editing=0
  private readAfterSave=false
  constructor(readonly file:T) {}

  snapshot=()=>this.state
  subscribe=(receive:()=>void)=>{
    this.listeners.add(receive)
    return ()=>{this.listeners.delete(receive)}
  }

  cancelReads() {
    ++this.reading
    this.readAfterSave=false
  }

  async refresh() {
    if(this.state.saving){this.readAfterSave=true;return}
    const read=++this.reading, edit=this.editing
    try {
      // A newly mounted tab first waits for edits queued by its previous view.
      if(!this.state.draft) await queues.get(tabKey(this.file))?.catch(()=>{})
      const disk=await readEditor(this.file)
      if(read!==this.reading)return
      const local=this.state.draft
      let draft=disk
      if(local && (local.dirty || edit!==this.editing || unsent.has(tabKey(this.file)))) {
        draft={...disk,...this.version,content:local.content,dirty:local.dirty || local.content!==disk.saved,
          conflict:!!disk.missing||disk.diskBase!==this.version.base && disk.saved!==local.content}
      } else {
        this.version.revision=disk.revision
        this.version.base=disk.base
      }
      this.publish({draft,saving:false})
    } catch(error) {
      if(read===this.reading)this.publish({...this.state,error})
    }
  }

  async edit(text:string) {
    const local=this.state.draft
    if(!local || local.content===text)return
    const edit=++this.editing
    this.publish({...this.state,error:undefined,draft:{...local,content:text,dirty:!!local.missing||text!==local.saved,
      conflict:!!local.missing||text!==local.saved && local.diskBase!==this.version.base}})
    try {
      const result=await writeDraft(this.file,text,this.version)
      const draft=this.state.draft
      if(draft && edit===this.editing)this.publish({...this.state,draft:{...draft,...this.version,
        ...typeof result.missing==='string'&&{missing:result.missing,conflict:true},
        dirty:typeof result.dirty==='boolean' ? result.dirty : draft.dirty}})
    } catch(error) {
      if(edit===this.editing)this.publish({...this.state,error})
    }
  }

  async save() {
    const local=this.state.draft
    if(this.file.kind!=='file' || this.state.saving || !local?.dirty || local.conflict)return
    ++this.reading
    this.publish({...this.state,saving:true,error:undefined})
    try {
      await saveDraft(this.file,this.version)
      const draft=this.state.draft ?? local
      this.publish({saving:false,draft:{...draft,...this.version,diskBase:this.version.base,saved:local.content,
        dirty:draft.content!==local.content,conflict:false}})
    } catch(error) {
      this.publish({...this.state,saving:false,error})
      if(error instanceof ApplicationError && error.issue.code==='theFileChangedOnDiskYourDraftWas')this.readAfterSave=true
    }
    if(this.readAfterSave) {
      this.readAfterSave=false
      await this.refresh()
    }
  }

  private publish(state:EditorState) {
    this.state=state
    if(state.draft)markDocument(this.file,state.draft.dirty,state.draft.content)
    for(const receive of this.listeners)receive()
  }
}
/** Writes a closed or background file's draft to disk. */
export async function saveFile(file:FileTab) {
  const loaded=await loadEditor(file)
  if(loaded.dirty) await saveDraft(file,{revision:loaded.revision,base:loaded.base})
}
/** Drops a file's draft, leaving the file on disk as it was. */
export async function discardFile(file:DocumentTab) {
  const loaded=await loadEditor(file)
  if(loaded.dirty) await writeDraft(file,loaded.saved,{revision:loaded.revision,base:loaded.base},loaded.saved,true)
}

/** First save consumes a persisted buffer only after the service creates and retargets its tab. */
export async function saveUntitledFile(file:UntitledTab,destination:Target,path:string):Promise<FileTab> {
  await flushTabs()
  const pending=unsent.get(tabKey(file))
  if(pending)await writeDraft(file,pending.text,pending)
  const loaded=await loadEditor(file)
  return enqueue(file,async()=>{
    if(unsent.has(tabKey(file)))throw appError('theEditHasNotBeenSavedToThe')
    const result=await window.mirai!.command(command('draft.saveUntitled',file.target,{
      path:draftPath(file),revision:loaded.revision,destination,filePath:path}))
    markDocument(file,false,'')
    return result.file as FileTab
  })
}

declare global {interface Window { miraiFlushEdits?:(strict?:boolean)=>Promise<void> }}
// Absent when node tests import the tab strip.
if(typeof window!=='undefined') window.miraiFlushEdits=async strict=>{
  await flushTabs(strict)
  while(queues.size) await Promise.allSettled([...queues.values()])
  if(unsent.size) {
    for(const pending of [...unsent.values()])await writeDraft(pending.file,pending.text,pending)
  }
}
