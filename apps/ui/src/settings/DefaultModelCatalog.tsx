import {useRef,useState,type ReactNode} from 'react'
import {type EffortLevel,type ProviderName} from '@mirai/contracts'
import {effortLabel,EffortOptions,ModelRows,ModelSearch,navigateModels} from '../chat/ModelCatalogPanel'
import {filterPickerModels,type PickerModel} from '../chat/pickerRules'
import {t} from './text'

type Props={
  version?:string;provider:ProviderName;models:PickerModel[];model:string;effort:EffortLevel;levels:EffortLevel[]
  recovery?:ReactNode;modelReset?:ReactNode;effortReset?:ReactNode;
  defaultName?:string;defaultEffort?:EffortLevel;disabled:boolean;effortBlocked?:boolean;loading:boolean;modelStatus?:ReactNode;effortStatus?:ReactNode
  onModel:(model:string)=>void;onEffort:(value:EffortLevel)=>void
}

export function DefaultModelCatalog({version,provider,models,model,effort,levels,defaultName,defaultEffort,disabled,effortBlocked,loading,
  recovery,modelReset,effortReset,modelStatus,effortStatus,onModel,onEffort}:Props){
  const [query,setQuery]=useState('')
  const list=useRef<HTMLDivElement>(null)
  const choices=[
    {provider,value:'default',displayName:t('defaultFromProvider'),description:defaultName??''},
    ...models.filter(row=>row.value!=='default'),
  ]
  const {visible,legacy}=filterPickerModels(choices,'all',query)
  return <div className="default-model-catalog" data-density="header">
    <div className="default-model-search">
      <ModelSearch list={list} query={query} onQuery={setQuery}/>
      {version&&<small className="agent-version" title={version}>{version}</small>}
    </div>
    <div className="picker-columns">
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Arrow keys move focus between the model buttons. */}
      <div className="picker-model-list" ref={list} onKeyDown={event=>{
        if((event.target as HTMLElement).classList.contains('picker-model-select'))navigateModels(event,list)
      }}>
        <div className="default-model-heading"><h3>{t('defaultModel')}</h3>{modelReset}</div>
        <ModelRows preferences visible={visible} legacy={legacy} selectedModel={{provider,value:model}}
          disabled={disabled} onSelect={row=>onModel(row.value)}/>
        {!loading&&!visible.length&&!legacy.length&&<p className="picker-note" role="status">{t('pickerNoResults')}</p>}
        {modelStatus}
      </div>
      <div className="picker-effort">
        <div className="default-model-heading"><h3>{t('pickerEffort')}</h3>{effortReset}</div>
        <EffortOptions efforts={['default',...levels]} selected={effort} disabled={disabled||!!effortBlocked} onEffort={onEffort}/>
        {effort==='default'&&defaultEffort&&defaultEffort!=='default'&&<p className="picker-note">{t('pickerEffortDefault')} · {effortLabel(defaultEffort)}</p>}
        {effortStatus}
      </div>
    </div>
    {recovery}
  </div>
}
