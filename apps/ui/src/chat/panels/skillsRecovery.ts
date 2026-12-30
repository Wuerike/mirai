import type {ProviderName} from '@mirai/contracts'
import type {ActionReport} from '../../tabs/tabRecovery'

type Snapshot<T>={skills:T[];updated?:number;errors?:number;cause?:string}
export function keepSkillList(cause:string){
  return ['serviceDisconnected','environmentUnavailable','ETIMEDOUT','ECONNRESET','EBUSY'].includes(cause)
}
export function failedSkills<T>(previous:Snapshot<T>|undefined,cause:string):Snapshot<T>{
  if(previous?.skills.length&&keepSkillList(cause))
    return {skills:previous.skills,updated:previous.updated,cause}
  return {skills:[],cause}
}

export function skillFailure(provider:ProviderName,operation:'chat.commands'|'skills.list'|'clipboard.writeText',cause:string):ActionReport{
  return {provider,intent:'skillsPanel',operation,cause,outcome:'unavailable',attempts:[{operation,result:'failed'}]}
}
