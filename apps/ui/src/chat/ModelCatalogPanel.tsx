import type {ActionReport} from '../tabs/tabRecovery'
import {combinedCatalogFailure,ModelIssue} from './ModelIssue'
import { Input, IconButton, Button, MenuButton, MenuOption, Recovery } from '../ui'
import {useEffect,useLayoutEffect,useRef,useState,type KeyboardEvent,type ReactNode,type RefObject} from 'react'
import type {AgentClient,EffortLevel} from '@mirai/contracts'
import {Icon} from '../Icon'
import {t} from '../settings/text'
import {formats} from '../ui/format'
import {initialPickerFilter,toggleModelFavorite,useFavoriteState,reloadFavorites,restartFavorites} from '../settings/modelFavorites'
import {filterPickerModels,modelKey,orderedEfforts,pickerAgentName,type PickerFilter,type PickerModel} from './pickerRules'

export type CatalogAgent={id:string;issue?:ActionReport;label:string;state:'ready'|'loading'|'error'|'unavailable';message?:string;models?:PickerModel[];inventoryStatus?:AgentClient['status'];fullLabel?:string;outdated?:boolean}
export type PickerSelection={model:PickerModel;effort?:EffortLevel;useAgentDefault?:true}
type Props={
  agents:CatalogAgent[];confirmed:PickerSelection;selection:PickerSelection;onSelect:(value:PickerModel)=>void
  onResetSelection:()=>void;onEffort:(effort:EffortLevel)=>void;onRetry:(provider:string)=>void;initialFilter?:PickerFilter
  checkingAgents?:boolean;action?:ReactNode;notice?:ReactNode;hidden?:boolean;error?:string;loadingEffort?:boolean
  locked?:boolean;failure?:ReactNode;effortIssue?:ActionReport;effortOutdated?:boolean;effortError?:string;onEffortRetry?:()=>void;onUseDefault?:()=>void
}

const effortLabels={
  none:'pickerEffortNone',minimal:'pickerEffortMinimal',low:'pickerEffortLow',medium:'pickerEffortMedium',
  high:'pickerEffortHigh',xhigh:'pickerEffortXhigh',max:'pickerEffortMax',ultra:'pickerEffortUltra',default:'pickerEffortDefault',
} as const
export const effortLabel=(effort:EffortLevel)=>t(effortLabels[effort])

export function EffortOptions({efforts,selected,fallback,onEffort,disabled}:{
  efforts:EffortLevel[];disabled?:boolean;selected?:EffortLevel;fallback?:EffortLevel;onEffort:(effort:EffortLevel)=>void
}){
  const active=Math.max(0,efforts.indexOf(selected??fallback??efforts[0]))
  function moveEffort(event:KeyboardEvent<HTMLDivElement>){
    if(disabled)return
    const step=event.key==='ArrowDown'||event.key==='ArrowRight'?1:event.key==='ArrowUp'||event.key==='ArrowLeft'?-1:0
    if(!step)return
    event.preventDefault()
    const next=(active+step+efforts.length)%efforts.length
    onEffort(efforts[next])
    event.currentTarget.querySelectorAll('button')[next]?.focus()
  }
  return <div className="picker-effort-options" role="radiogroup" aria-label={t('pickerEffort')} onKeyDown={moveEffort}>
    {efforts.map((effort,index)=><Button variant="ghost" role="radio" aria-checked={effort===selected} tabIndex={index===active?0:-1}
      data-effort={effort} key={effort} aria-disabled={disabled} onClick={()=>{if(!disabled)onEffort(effort)}}>{effortLabel(effort)}</Button>)}
  </div>
}

const marks={claude:'claudeMark',codex:'terminal',opencode:'code',antigravity:'compassStar',copilot:'copilotMark',gemini:'compassStar'} as const
export function PickerAgentMark({provider}:{provider:string}){
  const icon=Object.hasOwn(marks,provider)?marks[provider as keyof typeof marks]:undefined
  return <span aria-hidden="true" className="picker-agent-mark" data-provider={provider}>
    <Icon name={icon??'unified'}/>
  </span>
}

export function navigateModels(event:KeyboardEvent,list:RefObject<HTMLDivElement|null>){
  if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return
  const options=[...list.current?.querySelectorAll<HTMLButtonElement>('.picker-model-select:not(:disabled)')??[]]
  if(!options.length)return
  const index=options.indexOf(document.activeElement as HTMLButtonElement)
  const next=event.key==='ArrowDown'?(index+1)%options.length:index<=0?options.length-1:index-1
  event.preventDefault()
  options[next]?.focus()
}

export function ModelSearch({list,query,onQuery,showEscape}:{list:RefObject<HTMLDivElement|null>;query:string;onQuery:(value:string)=>void;showEscape?:boolean}){
  return <label className="picker-search">
    <Icon name="search"/>
    <Input data-menu-focus type="search" aria-label={t('pickerSearch')} placeholder={t('pickerSearch')}
      value={query} onChange={event=>{onQuery(event.target.value);if(list.current)list.current.scrollTop=0}} onKeyDown={event=>{if(event.key==='Enter')event.preventDefault();else navigateModels(event,list)}}/>
    {showEscape&&<kbd>Esc</kbd>}
  </label>
}

export function ModelRows({visible,legacy,selectedModel,favorites,onSelect,onFavorite,disabled,preferences}:{
  visible:PickerModel[];legacy:PickerModel[];selectedModel:Pick<PickerModel,'provider'|'value'>;favorites?:ReadonlySet<string>
  onSelect:(model:PickerModel)=>void;onFavorite?:()=>void;disabled?:boolean;preferences?:boolean
}){
  const [legacyOpen,setLegacyOpen]=useState(()=>!!preferences&&legacy.some(row=>modelKey(row)===modelKey(selectedModel)))
  function rows(items:PickerModel[]){
    return items.map(model=>{
      const key=modelKey(model),selected=key===modelKey(selectedModel),favorite=favorites?.has(key)
      return <div className="picker-model-row" data-provider={model.provider} data-model={model.value} data-selected={selected} key={key}>
        <button type="button" className="picker-model-select" aria-pressed={selected} aria-disabled={disabled} onClick={()=>{if(!disabled)onSelect(model)}}>
          <span className="picker-model-icon"><PickerAgentMark provider={model.provider}/></span>
          <span className="picker-model-copy"><strong>{model.displayName}</strong>
            <small title={model.description||undefined}>{preferences&&model.description?model.description:
              <>{model.agentLabel??pickerAgentName(model.provider)}{model.description && <> · {model.description}</>}</>}</small>
          </span>
          {selected&&<Icon name="check"/>}
        </button>
        {favorites&&(!preferences||model.value!=='default')&&<IconButton icon="star" size="sm" data-picker-star aria-pressed={favorite}
          label={t(favorite?'pickerUnfavoriteModel':'pickerFavoriteModel',model.displayName)}
          onClick={()=>{onFavorite?.();toggleModelFavorite(model)}}/>}
      </div>
    })
  }
  return <>
    {rows(visible)}
    {legacy.length>0&&<><Button variant="ghost" size="sm" data-picker-legacy aria-expanded={legacyOpen} onClick={()=>setLegacyOpen(!legacyOpen)}>
      <Icon name={legacyOpen?'chevron':'chevronRight'}/>{t('pickerLegacy')}
    </Button>{legacyOpen&&rows(legacy)}</>}
  </>
}

export function ModelCatalogPanel({agents,confirmed,selection,onSelect,onResetSelection,onEffort,onRetry,initialFilter,checkingAgents,action,notice,hidden,error,loadingEffort,
  locked,failure,effortIssue,effortOutdated,effortError,onEffortRetry,onUseDefault}:Props){
  const {items:favorites,cause:favoriteCause,raw}=useFavoriteState()
  const [view,setView]=useState<PickerFilter|undefined>(initialFilter)
  const [query,setQuery]=useState('')
  const catalog=useRef<HTMLDivElement>(null)
  const list=useRef<HTMLDivElement>(null)
  const favoriteFocus=useRef(false)
  function recoverFavorites(reset=false){
    favoriteFocus.current=true
    if(reset&&typeof raw==='string')restartFavorites(raw)
    else reloadFavorites()
  }
  useLayoutEffect(()=>{
    if(!favoriteFocus.current)return
    favoriteFocus.current=false
    if(document.activeElement===document.body||document.activeElement?.closest('.favorite-issue')){
      const action=list.current?.closest('.model-catalog-menu')?.querySelector<HTMLButtonElement>('.favorite-issue button')??
        list.current?.querySelector<HTMLButtonElement>('[data-picker-star]')??
        catalog.current?.querySelector<HTMLButtonElement>('[data-filter=all]')
      action?.focus()
    }
  })
  const models=agents.flatMap(agent=>agent.state==='ready'?agent.models??[]:[])
  const filter=view!==undefined&&(view==='all'||view==='favorites'||agents.some(agent=>agent.id===view))
    ? view : initialPickerFilter(models,favorites)
  const {visible,legacy}=filterPickerModels(models,filter,query,favorites)
  const detecting=checkingAgents&&(filter==='all'||filter==='favorites')
  const loading=agents.some(agent=>(filter==='all'||filter==='favorites'||filter===agent.id)&&agent.state==='loading')
  const unavailable=agents.filter(agent=>filter===agent.id || filter==='all' && (agent.state==='error'||agent.state==='ready'&&!!agent.message))
  const failed=unavailable.filter((agent):agent is CatalogAgent&{issue:ActionReport}=>!!agent.issue)
  const outdated=agents.filter(agent=>agent.outdated&&(!agent.issue||filter==='favorites')&&(filter==='all'||filter==='favorites'||filter===agent.id))
  const efforts=orderedEfforts(selection.model.efforts)
  const otherAgent=filter!=='all'&&filter!=='favorites'&&filter!==selection.model.provider
  const needsModel=otherAgent||!models.some(model=>model.provider===selection.model.provider&&model.value===selection.model.value)
  const effortFailure=needsModel?undefined:effortIssue
  const reports=failed.map(agent=>agent.issue)
  if(effortFailure)reports.push(effortFailure)
  const [firstIssue,...related]=reports
  const sameAgent=effortFailure&&failed.length===1&&failed[0].id===selection.model.provider
  const groupedMessage=sameAgent?combinedCatalogFailure(failed[0].label,reports):related.length?[
    t('pickerCatalogFailedFor',formats().list.format(failed.map(agent=>agent.label))),
    effortFailure&&t('pickerEffortFailedFor',pickerAgentName(selection.model.provider)),
  ].filter(Boolean).join(' '):undefined
  const lookup=!needsModel&&loadingEffort&&!efforts.length?modelKey(selection.model):undefined
  const [slowLookup,setSlowLookup]=useState<string>()
  useEffect(()=>{
    if(!lookup){setSlowLookup(undefined);return}
    const timer=setTimeout(()=>setSlowLookup(lookup),200)
    return ()=>clearTimeout(timer)
  },[lookup])
  const pending=modelKey(selection.model)!==modelKey(confirmed.model)||selection.effort!==confirmed.effort

  useLayoutEffect(()=>{
    const panel=catalog.current?.closest<HTMLElement>('.model-catalog-menu')
    const composer=panel?.closest('.chat-composer')
    const conversation=composer?.closest('.conversation-body')
    if(!panel||!composer||!conversation)return
    const heading=conversation.querySelector(':scope > .session-title-heading')
    function resize(){
      if(!panel||!composer||!conversation)return
      const top=Math.max(0,conversation.getBoundingClientRect().top,heading?.getBoundingClientRect().bottom??0)
      const height=Math.floor(composer.getBoundingClientRect().top-top-8)
      panel.style.setProperty('--picker-room',`${Math.max(0,height)}px`)
      panel.toggleAttribute('data-compact-height',height<240)
    }
    resize()
    const observer=new ResizeObserver(resize)
    observer.observe(composer)
    observer.observe(conversation)
    if(heading)observer.observe(heading)
    window.addEventListener('resize',resize)
    window.addEventListener('scroll',resize,true)
    return ()=>{
      observer.disconnect()
      window.removeEventListener('resize',resize)
      window.removeEventListener('scroll',resize,true)
      panel.style.removeProperty('--picker-room')
      panel.removeAttribute('data-compact-height')
    }
  },[])

  function chooseFilter(value:PickerFilter){
    if(value!=='all'&&value!=='favorites'&&value!==selection.model.provider)onResetSelection()
    setView(value)
    if(list.current)list.current.scrollTop=0
  }
  function agentButtons(){
    return agents.map(agent=><Button variant="ghost" key={agent.id} data-filter={agent.id} data-agent-status={agent.inventoryStatus} title={agent.fullLabel} aria-label={agent.label} aria-pressed={filter===agent.id} onClick={()=>chooseFilter(agent.id)}>
      <PickerAgentMark provider={agent.id}/><span className="picker-agent-label">{agent.label}</span>
    </Button>)
  }
  return <div ref={catalog} className="picker-catalog" data-density="header" inert={hidden} aria-hidden={hidden||undefined} data-hidden={hidden||undefined}>
    <ModelSearch list={list} query={query} onQuery={value=>{setView(filter);setQuery(value)}} showEscape/>
    <div className="picker-columns">
      <nav className="picker-filters" aria-label={t('pickerAgents')}>
        <div className="picker-common-filters">
          <Button variant="ghost" aria-pressed={filter==='favorites'} data-filter="favorites" onClick={()=>chooseFilter('favorites')}>{t('pickerFavorites')}</Button>
          <Button variant="ghost" aria-pressed={filter==='all'} data-filter="all" onClick={()=>chooseFilter('all')}>{t('pickerAll')}</Button>
        </div>
        <div className="picker-wide-agents">{agentButtons()}</div>
        {agents.length>0&&<MenuButton className="picker-narrow-agents" menuClassName="narrow-agent-options"
          label={t('pickerAgents')} button={<><span>{agents.find(agent=>agent.id===filter)?.label??t('pickerAgents')}</span><Icon name="chevron"/></>}>
          {close=>agents.map(agent=><MenuOption key={agent.id} selected={filter===agent.id}
            title={agent.fullLabel} data-filter={agent.id} onClick={()=>{chooseFilter(agent.id);close()}}>
            <PickerAgentMark provider={agent.id}/>{agent.label}
          </MenuOption>)}
        </MenuButton>}
      </nav>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Delegates arrow navigation to the model buttons. */}
      <div className="picker-model-list" ref={list} onKeyDown={event=>{
        if((event.target as HTMLElement).classList.contains('picker-model-select'))navigateModels(event,list)
      }}>
        <h3>{filter==='favorites'?t('pickerFavoriteModels'):filter==='all'?t('pickerAllModels'):pickerAgentName(filter)}</h3>
        {favoriteCause&&<Recovery><div className="favorite-issue" data-cause={favoriteCause}>
          <ModelIssue issue={{intent:'modelPicker',operation:'picker.favorites',cause:favoriteCause,outcome:'unavailable',
            attempts:[{operation:'picker.favorites',result:'failed'}]}} recover={()=>recoverFavorites()}/>
          {favoriteCause==='invalidResponse'&&typeof raw==='string'&&<Button size="sm" onClick={()=>recoverFavorites(true)}>{t('modelFavoriteRestart')}</Button>}
        </div></Recovery>}
        <ModelRows visible={visible} legacy={legacy} selectedModel={selection.model} favorites={favorites}
          onSelect={onSelect} onFavorite={()=>setView(filter)}/>
        {detecting&&!loading&&<p className="picker-note" role="status">{t('agentSetupChecking')}</p>}
        {loading&&<p className="picker-note" role="status">{t('pickerLoadingModels')}</p>}
        {outdated.map(agent=><p key={agent.id} className="picker-note" role="status" data-catalog-stale={agent.id}>{agent.label} · {t('pickerCatalogOutdated')}</p>)}
        {firstIssue&&<Recovery><div className={effortFailure?'picker-effort-error':undefined}>
          <ModelIssue issue={firstIssue} related={related} message={groupedMessage}
            retryId={failed.length>1?'all':failed[0]?.id} effort={!!effortFailure}
            stale={failed.some(agent=>!!agent.models?.length)||!!effortFailure&&!!efforts.length}
            recover={()=>{
              for(const agent of failed)onRetry(agent.id)
              if(effortFailure)onEffortRetry?.()
            }}/>
          {effortFailure&&<Button data-effort-default disabled={locked} onClick={onUseDefault}>{t('pickerUseAgentDefault')}</Button>}
        </div></Recovery>}
        {unavailable.filter(agent=>!agent.issue&&(agent.state==='unavailable'||!!agent.message)).map(agent=><div className="picker-note" key={agent.id}>
          <p role={agent.state==='unavailable'?'status':'alert'}>{agent.label} · {agent.message}</p>
          {agent.state!=='unavailable'&&<Button data-retry={agent.id} onClick={()=>onRetry(agent.id)}>{t('pickerRetryCatalog')}</Button>}
        </div>)}
        {!visible.length&&!legacy.length&&!loading&&!detecting&&!unavailable.some(agent=>agent.state==='error'||agent.state==='unavailable')&&
          <p className="picker-note" role="status">{filter==='favorites'&&!query.trim()&&!favorites.size
            ? <>{t('emptyModelFavorites')} <Button onClick={()=>chooseFilter('all')}>{t('pickerAll')}</Button></>
            : t('pickerNoResults')}</p>}
      </div>
      <div className="picker-effort" data-awaiting-model={needsModel||undefined}>
        <h3>{t('pickerEffort')}</h3>
        {needsModel?<p>{t('pickerChooseModel')}</p>:<>
          {effortOutdated&&!effortFailure&&<p role="status" data-effort-stale>{t('pickerEffortOutdated')}</p>}
          {lookup&&<div className="picker-effort-wait" role="status">{slowLookup===lookup?t('loading'):null}</div>}
          {!!efforts.length&&<EffortOptions efforts={efforts} selected={selection.effort} fallback={selection.model.defaultEffort} onEffort={onEffort} disabled={locked}/>}
          {!lookup&&!efforts.length&&!effortError&&!effortIssue&&<p>{t('pickerNoEffort')}</p>}
          {effortError&&<div className="picker-note picker-effort-error">
            <p role="alert">{effortError}</p>
            <Button data-effort-retry onClick={onEffortRetry}>{t('pickerRetryCatalog')}</Button>
            <Button data-effort-default onClick={onUseDefault}>{t('pickerUseAgentDefault')}</Button>
          </div>}
        </>}
      </div>
    </div>
    <footer className="picker-footer">
      <div>{failure?<Recovery>{failure}</Recovery>:(error?<p role="alert">{error}</p>:needsModel?<span className="picker-model-prompt">{t('pickerChooseModel')}</span>:
        notice??<><Icon name="check"/>{t(pending?'pickerPending':'pickerCurrent')}</>)}</div>
      {action}
    </footer>
  </div>
}
