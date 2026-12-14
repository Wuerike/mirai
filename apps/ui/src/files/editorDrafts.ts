import { appError } from "@mirai/contracts"
import { flushTabs } from '../tabs/useTabStrips'
import { useSyncExternalStore } from 'react'
import { command,tabKey,type Target,type WorkspaceTab } from '@mirai/contracts'

type FileTab = Extract<WorkspaceTab,{kind:'file'}>
type Loaded = {path:string;revision:number;base:string;content:string;saved:string;dirty:boolean}
const queues=new Map<string,Promise<unknown>>()
const unsent=new Map<string,{file:FileTab;text:string;revision:number;base:string}>()

/** Which open files hold edits not yet written to disk, so the tab strip can mark them and ask before closing. */
const unsaved=new Set<string>()
const listeners=new Set<()=>void>()
let snapshot=new Set<string>()
function draftKey(target:Target,path:string) {return JSON.stringify([target.environmentId,target.workspaceId,target.worktreeId ?? '',path])}
export function markDirty(file:{target:Target;path:string},dirty:boolean) {
  const key=draftKey(file.target,file.path)
  if(unsaved.has(key)===dirty) return
  if(dirty) unsaved.add(key); else unsaved.delete(key)
  snapshot=new Set(unsaved)
  for(const listener of listeners) listener()
}
export function useUnsaved() {
  return useSyncExternalStore(listener=>{listeners.add(listener);return ()=>listeners.delete(listener)},()=>snapshot)
}
export function unsavedKey(file:{target:Target;path:string}) {return draftKey(file.target,file.path)}
/** Marks the files of an activity that kept a draft from an earlier run of the app. */
export async function loadUnsaved(target:Target) {
  const {drafts}=await window.mirai!.command(command('draft.list',{environmentId:target.environmentId,workspaceId:target.workspaceId})) as {drafts:{worktreeId:string;path:string}[]}
  for(const draft of drafts) markDirty({target:{...target,worktreeId:draft.worktreeId || undefined},path:draft.path},true)
}

function enqueue<T>(file:FileTab,run:()=>Promise<T>) {
  const key=tabKey(file)
  const next=(queues.get(key) ?? Promise.resolve()).catch(()=>{}).then(run)
  queues.set(key,next)
  void next.finally(()=>{if(queues.get(key)===next)queues.delete(key)}).catch(()=>{})
  return next
}

export function loadEditor(file:FileTab) {
  return enqueue(file,async()=>{
    const result=await window.mirai!.command(command('draft.read',file.target,{path:file.path})) as Loaded
    const pending=unsent.get(tabKey(file))
    const loaded=pending ? {...result,content:pending.text,base:pending.base,revision:pending.revision,dirty:true} : result
    markDirty(file,loaded.dirty)
    return loaded
  })
}
export function writeDraft(file:FileTab,text:string,version:{revision:number;base:string},saved?:string) {
  const key=tabKey(file)
  const pending={file,text,revision:version.revision,base:version.base}
  unsent.set(key,pending)
  if(saved!==undefined) markDirty(file,text!==saved)
  return enqueue(file,async()=>{
    pending.revision=version.revision
    const result=await window.mirai!.command(command('draft.put',file.target,{path:file.path,content:text,...version}))
    version.revision=Number(result.revision)
    version.base=String(result.base)
    if(unsent.get(key)===pending)unsent.delete(key)
  })
}
export function saveDraft(file:FileTab,version:{revision:number;base:string}) {
  return enqueue(file,async()=>{
    if(unsent.has(tabKey(file)))throw appError('theEditHasNotBeenSavedToThe')
    const result=await window.mirai!.command(command('draft.save',file.target,{path:file.path,revision:version.revision}))
    version.revision=Number(result.revision)
    version.base=String(result.base)
    markDirty(file,false)
  })
}
/** Writes a closed or background file's draft to disk. */
export async function saveFile(file:FileTab) {
  const loaded=await loadEditor(file)
  if(loaded.dirty) await saveDraft(file,{revision:loaded.revision,base:loaded.base})
}
/** Drops a file's draft, leaving the file on disk as it was. */
export async function discardFile(file:FileTab) {
  const loaded=await loadEditor(file)
  if(loaded.dirty) await writeDraft(file,loaded.saved,{revision:loaded.revision,base:loaded.base},loaded.saved)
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
