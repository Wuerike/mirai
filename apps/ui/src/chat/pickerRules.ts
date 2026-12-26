import { effortLevels,modelCatalogRefreshMs,isProviderName,providerNames,type ChatModel,type EffortLevel } from '@mirai/contracts'

export type PickerModel = ChatModel & {provider:string;agentLabel?:string;effortConfirmedAt?:number}
export type PickerFilter = string

export const hasModelSpecificEffort=(provider:string)=>provider==='antigravity'||provider==='opencode'||provider==='copilot'
export const needsEffortRefresh=(model:PickerModel)=>model.efforts===undefined
  ? hasModelSpecificEffort(model.provider)
  : model.effortConfirmedAt!==undefined&&Date.now()-model.effortConfirmedAt>=modelCatalogRefreshMs

export function pickerAgentName(provider:string){return isProviderName(provider)?providerNames[provider]:provider}

export function modelKey(model:Pick<PickerModel,'provider'|'value'>) {
  return JSON.stringify([model.provider,model.value])
}

const fold=(value:string)=>value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/[‐‑–—]/g,'-')

export function filterPickerModels(models:readonly PickerModel[],filter:PickerFilter,query:string,favorites?:ReadonlySet<string>) {
  const terms=fold(query).trim().split(/\s+/).filter(Boolean)
  const visible:PickerModel[]=[],legacy:PickerModel[]=[]
  for(const model of models){
    if(filter==='favorites'?!favorites?.has(modelKey(model)):filter!=='all'&&filter!==model.provider)continue
    const text=fold([model.displayName,model.value,model.description,model.agentLabel??pickerAgentName(model.provider)].join(' '))
    if(!terms.every(term=>text.includes(term)))continue
    if(model.legacy&&filter!=='favorites')legacy.push(model)
    else visible.push(model)
  }
  return {visible,legacy}
}

export function orderedEfforts(efforts:readonly EffortLevel[] = []) {
  return effortLevels.filter(level=>efforts.includes(level))
}
