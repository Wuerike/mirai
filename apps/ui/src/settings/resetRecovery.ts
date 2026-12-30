import type {ActionReport} from '../tabs/tabRecovery'
import type {PreferenceScope} from './profile'

type Documents={settings:string;keys:string}
export type ResetRequest={
  page:PreferenceScope;scope:'item'|'page'|'global';shortcuts:boolean;key?:string;title:string
  change:{base:Documents;next:Documents;count:number;expands:boolean}
}
type Pending={request:ResetRequest;busy:boolean;issue?:ActionReport}
export function requiresResetReview(request:ResetRequest){
  return request.scope!=='item'||request.change.expands
}
export function resetController(
  snapshot:()=>Documents,
  write:(request:ResetRequest,verifyOnly:boolean)=>Promise<ActionReport|undefined>
){
  let state:Partial<Record<PreferenceScope,Pending>>={}
  const listeners=new Set<()=>void>()
  function publish(page:PreferenceScope,value?:Pending){
    state={...state,[page]:value}
    for(const listener of listeners)listener()
  }
  async function run(request:ResetRequest){
    const {page,shortcuts,change:{base}}=request
    const current=state[page]
    if(current&&(current.busy||current.request!==request))return
    const previous=current?.issue
    const operation=shortcuts?'preferences:pair':'preferences:save'
    const active=snapshot()
    const verify=previous?.outcome==='unknown'
    if(!verify&&(previous?.outcome==='changed'||base.settings!==active.settings||shortcuts&&base.keys!==active.keys)){
      publish(page,{request,busy:false,issue:{intent:'settings',operation,outcome:'changed',cause:'deliveryStateChanged',attempts:previous?.attempts??[]}})
      return
    }
    publish(page,{request,busy:true,issue:previous})
    let issue:ActionReport|undefined
    try{
      issue=await write(request,verify)
    }catch{
      issue={intent:'settings',operation,outcome:'unknown',cause:'unknown',attempts:[{operation:verify?'preferences:open':operation,result:'failed'}]}
    }
    if(issue&&previous)issue={...issue,attempts:[...previous.attempts.slice(-6),...issue.attempts]}
    publish(page,issue?{request,busy:false,issue}:undefined)
  }
  function dismiss(item:Pending){
    if(item===state[item.request.page]&&!item.busy)publish(item.request.page)
  }
  return {snapshot:()=>state,subscribe(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener)}},run,dismiss}
}
