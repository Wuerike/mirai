import { flushTabs } from '../tabs/useTabStrips'
import { command,tabKey,type WorkspaceTab } from '@mirai/contracts'

type FileTab = Extract<WorkspaceTab,{kind:'file'}>
type Loaded = {path:string;revision:number;base:string;content:string;saved:string;dirty:boolean}
const queues=new Map<string,Promise<unknown>>()
const unsent=new Map<string,{file:FileTab;text:string;revision:number;base:string}>()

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
    return pending ? {...result,content:pending.text,base:pending.base,revision:pending.revision,dirty:true} : result
  })
}
export function writeDraft(file:FileTab,text:string,version:{revision:number;base:string}) {
  const key=tabKey(file)
  const pending={file,text,revision:version.revision,base:version.base}
  unsent.set(key,pending)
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
    if(unsent.has(tabKey(file)))throw Error('A edição ainda não foi gravada no rascunho.')
    const result=await window.mirai!.command(command('draft.save',file.target,{path:file.path,revision:version.revision}))
    version.revision=Number(result.revision)
    version.base=String(result.base)
  })
}

declare global {interface Window { miraiFlushEdits?:()=>Promise<void> }}
window.miraiFlushEdits=async()=>{
  await flushTabs()
  while(queues.size) await Promise.allSettled([...queues.values()])
  if(unsent.size) {
    for(const pending of [...unsent.values()])await writeDraft(pending.file,pending.text,pending)
  }
}
