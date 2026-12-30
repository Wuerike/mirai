import {appError,fileNameIssue,isRecord,type Target} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {checkedProjects} from '../workspaces/managedProjects'

export type Area={target:Target;name:string}
export type Entry={name:string;directory:boolean}
export type Listing={entries:Entry[];path:string;directoryIdentity:string}

export function saveAreas(root:Area,projects:unknown):Area[]{
  return [root,...checkedProjects(projects).filter(project=>project.state==='Pronta').map(({projectId,worktreeId,name})=>({
    target:{...root.target,projectId,worktreeId},name,
  }))]
}

export function saveListing(reply:unknown,root:boolean):Listing{
  if(!isRecord(reply))throw appError('invalidResponse')
  const {path,entries,directoryIdentity}=reply
  const names=new Set<string>()
  if(typeof path!=='string'||!path||typeof directoryIdentity!=='string'||!directoryIdentity||
    !Array.isArray(entries))throw appError('invalidResponse')
  for(const entry of entries){
    if(!isRecord(entry)||typeof entry.name!=='string'||typeof entry.directory!=='boolean'||
      names.has(entry.name)||entry.directory&&fileNameIssue(entry.name,root))throw appError('invalidResponse')
    names.add(entry.name)
  }
  return {entries,path,directoryIdentity}
}

export function saveProblem(operation:'workspace.projects'|'files.list'|'draft.saveUntitled',error:unknown,check?:'tabs.read'|'files.read'):ActionReport{
  const cause=classify(error)
  const attempts:ActionReport['attempts']=[{operation,result:'failed'}]
  if(check==='files.read')attempts.push({operation:'tabs.read',result:'ok'})
  if(check)attempts.push({operation:check,result:'failed'})
  const outcome=check?'unknown':operation!=='draft.saveUntitled'?'unavailable':
    ['treeItemChanged','theDraftRevisionChanged','draftDestinationCreated'].includes(cause)?'changed':'unchanged'
  return {operation,intent:'saveAs',cause,outcome,attempts}
}

export function fieldCause(cause:string){
  if(cause==='EEXIST')return 'anItemWithThatNameAlreadyExists'
  if(['invalidName','reservedFileName','invalidTabSelection','anItemWithThatNameAlreadyExists'].includes(cause))return cause
}

export function returnToDraft(cause:string){
  return ['activityArchived','unknownActivity','theDraftRevisionChanged','theEditHasNotBeenSavedToThe','invalidDraft','draftDestinationCreated'].includes(cause)
}
