import {appError,command,fileNameIssue,type Command,type Data,type Target} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {baseName,joinPath,parentPath,type Input} from './tree'

type Send=(request:Command)=>Promise<Data>
type Edit={input:Input;identity?:string;review?:boolean;name:string;busy:boolean;issue?:ActionReport;confirmed?:boolean;identities?:string[]}
const operation=(input:Input)=>input.mode==='rename'?'files.rename':input.mode==='folder'?'files.mkdir':'files.create'
export const nameParent=(input:Input)=>input.mode==='rename'?parentPath(input.path):input.parent
export function nameLocked(edit:Edit){
  return edit.busy||!!edit.confirmed||edit.issue?.outcome==='unknown'||edit.issue?.outcome==='changed'
}

export function nameController(target:Target,send:Send,hasDraft:(path:string)=>boolean){
  const listeners=new Set<()=>void>()
  let state:Edit|undefined,request:Command|undefined
  function publish(next?:Edit){
    state=next
    for(const notify of listeners)notify()
  }
  function clear(){request=undefined;publish()}
  function confirmed(edit:Edit,result?:Data){
    request=undefined
    const ids=result?.identities
    const identities=Array.isArray(ids)&&ids.length===1&&typeof ids[0]==='string'?ids:undefined
    publish({...edit,issue:undefined,busy:false,confirmed:true,identities})
  }
  function rejected(edit:Edit,cause:string,sent:boolean):ActionReport{
    const action=operation(edit.input)
    return {operation:action,intent:'treeName',cause,outcome:cause==='treeItemChanged'?'changed':'unchanged',
      attempts:sent?[...edit.issue?.attempts.slice(-7)??[],{operation:action,result:'failed'}]:[]}
  }
  async function verify(edit:Edit,original:Command,issue:ActionReport){
    const {action,operationId,payload}=original
    const operation='files.nameStatus'
    const attempts=issue.attempts.slice(-7)
    try{
      const {status,result}=await detailCall(send,command(operation,target,{action,operationId,payload}))
      if(status==='confirmed'){confirmed(edit,result as Data);return}
      if(status!=='pending'&&status!=='unchanged'&&status!=='changed'&&status!=='unknown')throw appError('invalidResponse')
      attempts.push({operation,result:'ok'})
      const outcome=status==='pending'||status==='unknown'?'unknown':status
      const cause=status==='pending'?'operationInProgress':status==='changed'?'treeItemChanged':issue.cause
      if(outcome!=='unknown')request=undefined
      publish({...edit,busy:false,review:status==='unknown',issue:{...issue,cause,outcome,attempts}})
    }catch{
      attempts.push({operation,result:'failed'})
      publish({...edit,busy:false,issue:{...issue,outcome:'unknown',attempts}})
    }
  }
  return {
    get:()=>state,
    subscribe:(listener:()=>void)=>{listeners.add(listener);return ()=>{listeners.delete(listener)}},
    begin(input:Input,identity?:string){
      if(state)return
      publish({input,identity,name:input.mode==='rename'?baseName(input.path):'',busy:false})
    },
    edit(name:string){
      if(state&&!nameLocked(state))publish({...state,name,issue:undefined})
    },
    cancel(){
      if(state&&!state.busy&&!state.confirmed&&(state.issue?.outcome!=='unknown'||state.review))clear()
    },
    take(){
      const edit=state
      if(!edit?.confirmed)return
      clear()
      return {input:edit.input,identities:edit.identities,path:joinPath(nameParent(edit.input),edit.name)}
    },
    async submit(){
      const edit=state
      if(!edit||edit.busy||edit.confirmed)return
      if(request&&edit.issue?.outcome==='unknown'){
        publish({...edit,busy:true})
        return verify(edit,request,edit.issue)
      }
      if(nameLocked(edit))return
      const {input,name,identity}=edit
      const parent=nameParent(input)
      const path=joinPath(parent,name)
      if(input.mode==='rename'&&input.path===path){clear();return}
      const error=fileNameIssue(name,!target.projectId&&!target.worktreeId&&!parent)
      const cause=error?classify(error):input.mode==='rename'&&(hasDraft(input.path)||hasDraft(path))?'treeDraftPending':undefined
      if(cause){publish({...edit,issue:rejected(edit,cause,false)});return}
      const payload=input.mode==='rename'?{treeName:true,path:input.path,name,...identity&&{expectedIdentity:identity}}:{treeName:true,path}
      const original=command(operation(input),target,payload)
      request=original
      publish({...edit,busy:true})
      try{
        const result=await detailCall(send,original)
        if(typeof result?.path!=='string'||(input.mode==='file'?!result.path.replaceAll('\\','/').endsWith('/'+path):result.path!==path))
          throw appError('invalidResponse')
        confirmed(edit,result)
      }catch(error){
        const cause=classify(error)
        const issue=rejected(edit,cause,true)
        if(['ENOSPC','EACCES','ENOENT','ENOTDIR','treeItemChanged','treeDraftPending','EEXIST','anItemWithThatNameAlreadyExists','invalidName','reservedFileName',
          'activityArchived','pathOutsideTheSelectedArea','linkOutsideTheFileTree','invalidPath'].includes(cause)){
          request=undefined
          publish({...edit,busy:false,issue})
          return
        }
        await verify(edit,original,issue)
      }
    }
  }
}
