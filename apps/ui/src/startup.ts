import {appError,isRecord,type DesktopApi} from '@mirai/contracts'
import {classify,type ActionReport} from './tabs/tabRecovery'

export function startupEnvironments(raw:unknown){
  if(!Array.isArray(raw))throw appError('environmentUnavailable')
  const ids=new Set(raw.flatMap(item=>isRecord(item)&&typeof item.id==='string'&&item.id.trim()?[item.id]:[]))
  if(!ids.size)throw appError('environmentUnavailable')
  return Array.from(ids,id=>({id,events:[]}))
}

export function startupFailure(operation:'desktop.environments'|'desktop.subscribe',error:unknown,previous?:ActionReport):ActionReport{
  return {operation,intent:'startup',cause:classify(error),outcome:'unavailable',
    attempts:[...previous?.attempts??[],{operation,result:'failed'}]}
}

export async function readFirstUse(){
  const legacy=['mirai.sessionDefaults.v1','mirai.appearance','mirai.shortcuts.v1','mirai.locale.v1'].some(key=>localStorage.getItem(key)!==null)
  return window.mirai?.firstUse?.(legacy)
}

// A write can succeed before the renderer loses its reply. Check the stored
// disposition again on manual retry, without replaying a completed write.
export function finishFirstUse(api:Pick<DesktopApi,'firstUse'|'finishFirstUse'>,status:'skipped'|'completed'){
  let attempted=false
  return async()=>{
    if(attempted && (await api.firstUse?.())?.status===status)return
    attempted=true
    try{await api.finishFirstUse?.(status)}
    catch(error){
      if((await api.firstUse?.())?.status!==status)throw error
    }
  }
}
