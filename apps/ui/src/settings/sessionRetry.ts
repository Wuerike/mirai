import {isProviderName,modelCatalogRefreshMs,type ChatModelCatalogSnapshot,type ProviderName} from '@mirai/contracts'
import {defaultModelKey,defaultEffortKey,notificationField,type Settings} from '../../../../packages/contracts/src/catalog'

export const agentField='mirai.sessions.defaultAgent'
export const accessField='mirai.sessions.accessMode'
export const toolsField='mirai.sessions.toolCalls'
export function sessionField(field:string,filter?:Set<string>){
 if(field===accessField||field===toolsField||field===notificationField)return !filter||filter.has(field)
 const agent=(name:string)=>name===agentField||name.startsWith('mirai.sessions.defaultModel.')||name.startsWith('mirai.sessions.defaultEffort.')
 return agent(field)&&(!filter||[...filter].some(agent))
}

export function sessionChoice(field:string,values:Settings,patch:Settings){
 const provider=field.split('.').at(-1)
 if(!isProviderName(provider))return
 const next={...values,...patch}
 return {provider,model:String(next[defaultModelKey(provider)]??'default'),effort:String(next[defaultEffortKey(provider)]??'default')}
}

export function canRepeatChoice(choice:{provider:ProviderName;model:string;effort:string},catalog:ChatModelCatalogSnapshot,now=Date.now()){
 const fresh=(time?:number)=>time!==undefined&&time<=now&&now-time<modelCatalogRefreshMs
 if(catalog.provider!==choice.provider||!fresh(catalog.catalogConfirmedAt))return false
 const id=choice.model==='default'?catalog.current??'default':choice.model
 const row=catalog.models?.find(item=>item.value===id)
 if(choice.model!=='default'&&!row)return false
 return choice.effort==='default'||(fresh(catalog.effortConfirmedAt?.[id])&&!!row?.efforts?.some(value=>value===choice.effort))
}
