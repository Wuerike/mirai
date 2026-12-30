import {appError,command,type Command,type Data,type Target} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify} from '../tabs/tabRecovery'

type SearchState={files:string[];truncated:boolean;inaccessible?:number;cause?:string;stale?:boolean;busy:boolean}

export function checkedSearch({files,truncated,partial,inaccessible}:Data):SearchState{
  if(!Array.isArray(files)||files.length>5000||new Set(files).size!==files.length||
    files.some(path=>typeof path!=='string'||path.includes('\0')||path.includes('\\')||/^[a-z]:/i.test(path)||path.split('/').some(segment=>!segment||segment==='.'||segment==='..'))||
    typeof truncated!=='boolean'||partial!==undefined&&typeof partial!=='boolean'||
    (partial?typeof inaccessible!=='number'||!Number.isSafeInteger(inaccessible)||inaccessible<1:inaccessible!==undefined&&inaccessible!==0))
    throw appError('invalidResponse')
  return {files,truncated,busy:false,...partial&&{inaccessible:inaccessible as number,cause:'treeSearchUnavailable'}}
}

// One list per open search and root. Typing only filters the current list.
export function searchReader(target:Target,send:(request:Command)=>Promise<Data>){
  const listeners=new Set<()=>void>()
  let state:SearchState|undefined,sequence=0
  function publish(next?:SearchState){
    state=next
    for(const listen of listeners)listen()
  }
  async function read(){
    if(state?.busy)return
    const id=++sequence
    publish({files:[],truncated:false,...state,busy:true})
    try{
      const result=checkedSearch(await detailCall(send,command('files.list',target,{path:'',recursive:true})))
      if(id===sequence)publish(result)
    }catch(error){
      if(id!==sequence)return
      const cause=classify(error)
      if(state?.inaccessible&&['serviceDisconnected','ETIMEDOUT','ECONNRESET','treeSearchUnavailable'].includes(cause))
        publish({...state,cause,stale:true,busy:false})
      else publish({files:[],truncated:false,cause,busy:false})
    }
  }
  return {read,clear(){sequence++;publish()},snapshot:()=>state,
    subscribe(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener)}}}
}
