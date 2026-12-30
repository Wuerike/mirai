import {classify} from '../tabs/tabRecovery'

export type FileOperation='editor.load'|'editor.language'|'files.hold'|'files.release'|'files.watch'|'files.reveal'|'draft.read'|'draft.put'|'draft.save'
export type FileProblem={operation:FileOperation;cause:string;state:'missing'|'conflict'|'failed'|'unknown'}

export function documentProblem({error,operation='draft.read',missing,dirty,conflict}:{
  error?:unknown;operation?:FileOperation;missing?:string;dirty?:boolean;conflict?:boolean
}):FileProblem|undefined{
  const cause=classify(error)
  if(missing||cause==='ENOENT'||cause==='noLongerExists')
    return {operation,cause:'ENOENT',state:'missing'}
  if(cause==='binaryFile'&&!dirty)return
  if(cause==='theDraftRevisionChanged'||cause==='binaryFile'||cause==='theFileChangedOnDiskYourDraftWas'||!error&&conflict)
    return {operation,cause:error?cause:'theFileChangedOnDiskYourDraftWas',state:'conflict'}
  if(error)return {operation,cause,state:['draft.put','draft.save'].includes(operation)?'unknown':'failed'}
}

export function revealProblem(error:unknown):FileProblem{
  const cause=classify(error)
  return {operation:'files.reveal',cause,state:['unknown','invalidResponse','serviceDisconnected','ECONNRESET','ETIMEDOUT'].includes(cause)?'unknown':'failed'}
}
