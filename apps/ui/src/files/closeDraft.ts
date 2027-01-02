import { appError,tabKey,type TextKey } from '@mirai/contracts'
import { classify,type ActionReport,type RecoveryOperation } from '../tabs/tabRecovery'
import { discardDraft,loadEditor,pendingDraft,visibleDraft,saveDraft,writeDraft,type DocumentTab,type Loaded } from './editorDrafts'

export type CloseState={draft?:Loaded;issue?:ActionReport;done?:boolean;operationId?:string}
type Choice='saveDraft'|'discardDraft'|'checkDraft'

export function draftHint(cause:string):TextKey{
  switch(cause){
    case 'activityArchived':return 'closeDraftArchived'
    case 'unknownActivity':case 'activityUnavailable':case 'activityFolderUnavailable':return 'closeDraftFolder'
    case 'worktreeUnavailableInThisActivity':case 'checkoutUnavailable':case 'checkoutUnavailableInThisActivity':return 'closeDraftCheckout'
    case 'invalidContent':return 'closeDraftContent'
    case 'invalidDraft':return 'closeDraftInvalid'
    case 'invalidFile':case 'ENOENT':return 'closeDraftFile'
    case 'invalidPath':return 'closeDraftPath'
    case 'invalidWrite':return 'closeDraftWrite'
    case 'noDraftToSave':return 'closeDraftAbsent'
    case 'fileOutsideTheActivity':case 'linkOutsideTheFileTree':case 'pathOutsideTheSelectedArea':return 'closeDraftOutside'
    case 'theDraftRevisionChanged':return 'closeDraftNewer'
    case 'theEditHasNotBeenSavedToThe':return 'closeDraftPending'
    case 'theFileChangedOnDiskYourDraftWas':return 'closeDraftConflict'
    case 'EACCES':return 'closeDraftAccess'
    case 'ENOSPC':return 'tabDiskFull'
    default:return 'closeDraftRetry'
  }
}

// Returning to the editor must not turn an unknown result into another write.
const unresolved=new Map<string,CloseState>()
export function pendingClose(file:DocumentTab){return unresolved.get(tabKey(file))}

function compare(draft:Loaded,expected:Loaded,issue:ActionReport,operationId?:string):CloseState{
  if(operationId&&draft.confirmed&&!draft.dirty&&draft.revision===expected.revision+1&&
    (issue.intent==='discardDraft'||issue.intent==='saveDraft'&&draft.saved===expected.content))return {done:true}
  const changed=issue.cause==='theDraftRevisionChanged'||draft.revision!==expected.revision||
    draft.content!==expected.content||draft.dirty!==expected.dirty
  return {draft,issue:{...issue,outcome:changed?'changed':'unchanged',cause:changed?'theDraftRevisionChanged':issue.cause}}
}

export async function resolveClose(file:DocumentTab,choice:Choice,previous:CloseState={},overwriteDiskBase?:string):Promise<CloseState>{
  const key=tabKey(file)
  const pending=unresolved.get(key)
  if(pending&&choice!=='checkDraft')return pending
  const result=await resolve(file,choice,pending??previous,overwriteDiskBase)
  if(result.issue?.outcome==='unknown'&&result.issue.intent!=='checkDraft')unresolved.set(key,result)
  else if(pending)unresolved.delete(key)
  return result
}

async function resolve(file:DocumentTab,choice:Choice,previous:CloseState,overwriteDiskBase?:string):Promise<CloseState>{
  const {draft:expected,issue:last}=previous
  const checking=choice==='checkDraft'
  const verification=checking&&last?.outcome==='unknown'&&last.intent!=='checkDraft'
  const attempts:ActionReport['attempts']=last?.attempts.slice(-8)??[]
  let operation:RecoveryOperation='draft.read'
  async function run<T>(name:RecoveryOperation,action:()=>Promise<T>){
    operation=name
    try{
      const result=await action()
      attempts.push({operation:name,result:'ok'})
      return result
    }catch(error){
      attempts.push({operation:name,result:'failed'})
      throw error
    }
  }
  const read=(id?:string)=>run('draft.read',()=>loadEditor(file,id))
  const issue=(cause:string,outcome:ActionReport['outcome']):ActionReport=>({intent:choice,operation,cause,attempts,outcome})
  let current:Loaded
  try{current=await read(verification?previous.operationId:undefined)}
  catch(error){
    if(verification)return {...previous,issue:{...last,attempts}}
    return {draft:expected,issue:{intent:'checkDraft',operation,cause:classify(error),attempts,outcome:'unknown'}}
  }
  const local=visibleDraft(file)
  if(local?.dirty&&local.content!==(verification?expected?.content:current.content))
    return {draft:current,issue:issue('theDraftRevisionChanged','changed')}
  if(verification&&expected)return compare(current,expected,{...last,attempts},previous.operationId)
  if(expected&&(current.content!==expected.content||current.revision!==expected.revision||current.dirty!==expected.dirty))
    return {draft:current,issue:issue('theDraftRevisionChanged','changed')}
  if(checking)return {draft:current}
  if(!expected||last?.outcome==='changed'||last?.outcome==='unknown')
    return {draft:current,issue:issue('theDraftRevisionChanged','changed')}
  if(!current.dirty)return {done:true}
  const overwrite=choice==='saveDraft'&&expected.conflict&&!expected.missing&&overwriteDiskBase===expected.diskBase
  const diskChanged=current.diskBase!==expected.diskBase||current.missing!==expected.missing
  const needsDecision=current.conflict&&choice==='saveDraft'&&!overwrite
  if(needsDecision||diskChanged&&(current.conflict||overwrite))
    return {draft:current,issue:issue('theFileChangedOnDiskYourDraftWas','unchanged')}
  let operationId:string|undefined
  try{
    if(choice==='discardDraft'){
      operationId=crypto.randomUUID()
      await run('draft.put',()=>discardDraft(file,current,operationId))
    }else if(file.kind==='file'){
      const pending=pendingDraft(file)
      const version={revision:current.revision,base:current.base}
      if(pending){
        if(pending.text!==current.content)throw appError('theDraftRevisionChanged')
        const stored=await run('draft.put',()=>writeDraft(file,pending.text,version))
        if(pendingDraft(file))throw appError('theDraftRevisionChanged')
        if(stored.dirty===false)return {done:true}
        current={...current,...version}
      }
      operationId=crypto.randomUUID()
      await run('draft.save',()=>saveDraft(file,version,operationId,overwrite?expected.diskBase:undefined))
    }else throw appError('invalidFile')
    if(pendingDraft(file))throw appError('theDraftRevisionChanged')
    return {done:true}
  }catch(error){
    const failure=issue(classify(error),'unknown')
    let actual:Loaded
    try{actual=await read(operationId)}catch{return {draft:current,issue:failure,operationId}}
    return compare(actual,current,failure,operationId)
  }
}
