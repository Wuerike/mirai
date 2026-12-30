import {classify,type ActionReport} from '../tabs/tabRecovery'
import {validShortcut,type Rule} from '../../../../packages/contracts/src/bindings'

type Pair={settings:string;keys:string}
export type ShortcutChange={base:Pair;next:Pair;label:string;catalog?:object;undo?:boolean;editor?:{command:string;draft:Rule}}
type ShortState={change:ShortcutChange;busy:boolean;issue?:ActionReport}
export function shortcutProblem(key:string,condition:boolean,duplicate:boolean){
 if(!key)return 'empty'
 if(!validShortcut(key))return 'invalid'
 if(!condition)return 'condition'
 if(duplicate)return 'duplicate'
}
export function shortcutRecovery(write:(change:ShortcutChange,verifyOnly:boolean)=>Promise<ActionReport|boolean>){
 let state:ShortState|undefined
 const listeners=new Set<()=>void>()
 function publish(next?:ShortState){
  state=next
  for(const listener of listeners)listener()
 }
 async function run(change:ShortcutChange){
  if(state&&(state.change!==change||state.busy||state.issue?.outcome==='changed'))return false
  const previous=state?.issue
  publish({busy:true,change,issue:previous})
  let issue:ActionReport
  try{
   const result=await write(change,previous?.outcome==='unknown')
   if(typeof result==='boolean'){
    publish()
    return result
   }
   issue=result
  }catch(error){
   issue={intent:'settings',operation:'preferences:pair',cause:classify(error),outcome:'unknown',attempts:[{operation:'preferences:pair',result:'failed'}]}
  }
  publish({change,busy:false,issue:{...issue,attempts:[...previous?.attempts.slice(-7)??[],...issue.attempts]}})
  return false
 }
 return {run,get:()=>state,subscribe:(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn)}},
  dismiss:()=>{if(!state?.busy&&state?.issue?.outcome!=='unknown')publish()}}
}


export function restoreOutcome(base:Pair,current:Pair,sameAssignments:boolean,issue?:ActionReport){
 if(issue?.outcome==='unknown')return 'unknown'
 if(!sameAssignments||base.keys!==current.keys||base.settings!==current.settings||issue?.outcome==='changed')return 'changed'
 return issue?'unchanged':'ready'
}

export function pendingOutcome(base:Pair,current:Pair,sameAssignments:boolean,valid:boolean,conflicting:boolean,issue?:ActionReport){
 const result=restoreOutcome(base,current,sameAssignments,issue)
 if(result==='unknown'||result==='changed')return result
 if(!valid)return 'invalid'
 if(conflicting)return 'conflict'
 return result
}
