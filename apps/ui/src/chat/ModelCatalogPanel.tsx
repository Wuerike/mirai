import {MenuButton} from '../ui/Menu'
import {useLayoutEffect,useRef,useState,type KeyboardEvent,type ReactNode} from 'react'
import type {AgentClient,EffortLevel} from '@mirai/contracts'
import {Icon} from '../Icon'
import {t} from '../settings/text'
import {initialPickerFilter,toggleModelFavorite,useModelFavorites} from '../settings/modelFavorites'
import {filterPickerModels,modelKey,orderedEfforts,pickerAgentName,type PickerFilter,type PickerModel} from './pickerRules'

export type CatalogAgent={id:string;label:string;state:'ready'|'loading'|'error'|'unavailable';message?:string;models?:PickerModel[];inventoryStatus?:AgentClient['status'];fullLabel?:string;outdated?:boolean}
export type PickerSelection={model:PickerModel;effort?:EffortLevel;useAgentDefault?:true}
type Props={
  agents:CatalogAgent[];confirmed:PickerSelection;selection:PickerSelection;onSelect:(value:PickerModel)=>void
  onEffort:(effort:EffortLevel)=>void;onRetry:(provider:string)=>void;initialFilter?:PickerFilter
  action?:ReactNode;notice?:ReactNode;hidden?:boolean;error?:string;loadingEffort?:boolean
  effortOutdated?:boolean;effortError?:string;onEffortRetry?:()=>void;onUseDefault?:()=>void
}

const effortLabels={
  none:'pickerEffortNone',minimal:'pickerEffortMinimal',low:'pickerEffortLow',medium:'pickerEffortMedium',
  high:'pickerEffortHigh',xhigh:'pickerEffortXhigh',max:'pickerEffortMax',ultra:'pickerEffortUltra',default:'pickerEffortDefault',
} as const
export const effortLabel=(effort:EffortLevel)=>t(effortLabels[effort])

const marks={claude:'claudeMark',codex:'terminal',opencode:'code',antigravity:'compassStar',copilot:'copilotMark',gemini:'compassStar'} as const
export function PickerAgentMark({provider}:{provider:string}){
  const icon=Object.hasOwn(marks,provider)?marks[provider as keyof typeof marks]:undefined
  return <span aria-hidden="true" className="picker-agent-mark" data-provider={provider}>
    {icon?<Icon name={icon}/>:provider.slice(0,1).toUpperCase()}
  </span>
}

export function ModelCatalogPanel({agents,confirmed,selection,onSelect,onEffort,onRetry,initialFilter,action,notice,hidden,error,loadingEffort,
  effortOutdated,effortError,onEffortRetry,onUseDefault}:Props){
  const favorites=useModelFavorites()
  const [view,setView]=useState<PickerFilter|undefined>(initialFilter)
  const [query,setQuery]=useState('')
  const [legacyOpen,setLegacyOpen]=useState(false)
  const catalog=useRef<HTMLDivElement>(null)
  const list=useRef<HTMLDivElement>(null)
  const search=useRef<HTMLInputElement>(null)
  const models=agents.flatMap(agent=>agent.state==='ready'?agent.models??[]:[])
  const filter=view!==undefined&&(view==='all'||view==='favorites'||agents.some(agent=>agent.id===view))
    ? view : initialPickerFilter(models,favorites)
  const {visible,legacy}=filterPickerModels(models,filter,query,favorites)
  const loading=agents.some(agent=>(filter==='all'||filter==='favorites'||filter===agent.id)&&agent.state==='loading')
  const unavailable=agents.filter(agent=>filter===agent.id || filter==='all' && (agent.state==='error'||agent.state==='ready'&&!!agent.message))
  const outdated=agents.filter(agent=>agent.outdated&&(filter==='all'||filter==='favorites'||filter===agent.id))
  const efforts=orderedEfforts(selection.model.efforts)
  const showEffort=efforts.length>0||loadingEffort||!!effortError||effortOutdated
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
      panel.style.setProperty('--picker-room',`${Math.max(136,height)}px`)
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
    }
  },[])

  function chooseFilter(value:PickerFilter){
    setView(value)
    if(list.current)list.current.scrollTop=0
  }
  function navigateModels(event:KeyboardEvent){
    if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return
    const options=[...list.current?.querySelectorAll<HTMLButtonElement>('.picker-model-select:not(:disabled)')??[]]
    if(!options.length)return
    const index=options.indexOf(document.activeElement as HTMLButtonElement)
    const next=event.key==='ArrowDown'?(index+1)%options.length:index<=0?options.length-1:index-1
    event.preventDefault()
    options[next]?.focus()
  }
  function moveEffort(event:KeyboardEvent<HTMLDivElement>){
    const step=event.key==='ArrowDown'||event.key==='ArrowRight'?1:event.key==='ArrowUp'||event.key==='ArrowLeft'?-1:0
    if(!step)return
    event.preventDefault()
    const index=efforts.indexOf(selection.effort??selection.model.defaultEffort??efforts[0])
    const next=(index+step+efforts.length)%efforts.length
    onEffort(efforts[next])
    event.currentTarget.querySelectorAll('button')[next]?.focus()
  }
  function rows(items:PickerModel[]){
    return items.map(model=>{
      const key=modelKey(model),selected=key===modelKey(selection.model),favorite=favorites.has(key)
      return <div className="picker-model-row" data-provider={model.provider} data-model={model.value} data-selected={selected} key={key}>
        <button type="button" className="picker-model-select" aria-pressed={selected} onClick={()=>onSelect(model)}>
          <span className="picker-model-icon"><PickerAgentMark provider={model.provider}/></span>
          <span className="picker-model-copy"><strong>{model.displayName}</strong>
            <small>{model.agentLabel??pickerAgentName(model.provider)}{model.description && <> · {model.description}</>}</small>
          </span>
          {selected&&<Icon name="check"/>}
        </button>
        <button type="button" className="picker-star" aria-pressed={favorite}
          aria-label={t(favorite?'pickerUnfavoriteModel':'pickerFavoriteModel',model.displayName)}
          onClick={()=>{setView(filter);toggleModelFavorite(model)}}>{favorite?'★':'☆'}</button>
      </div>
    })
  }
  function agentButtons(){
    return agents.map(agent=><button key={agent.id} type="button" data-filter={agent.id} data-agent-status={agent.inventoryStatus} title={agent.fullLabel} aria-label={agent.label} aria-pressed={filter===agent.id}
      onClick={()=>chooseFilter(agent.id)}>
      <PickerAgentMark provider={agent.id}/><span className="picker-agent-label">{agent.label}</span>
    </button>)
  }
  return <div ref={catalog} className="picker-catalog" inert={hidden} aria-hidden={hidden||undefined} data-hidden={hidden||undefined}>
    <label className="picker-search">
      <Icon name="search"/>
      <input ref={search} data-menu-focus type="search" aria-label={t('pickerSearch')} placeholder={t('pickerSearch')}
        value={query} onChange={event=>{setView(filter);setQuery(event.target.value);if(list.current)list.current.scrollTop=0}} onKeyDown={event=>{if(event.key==='Enter')event.preventDefault();else navigateModels(event)}}/>
      <kbd>Esc</kbd>
    </label>
    <div className={`picker-columns${showEffort?' has-effort':''}`}>
      <nav className="picker-filters" aria-label={t('pickerAgents')}>
        <div className="picker-common-filters">
          <button type="button" aria-pressed={filter==='favorites'} data-filter="favorites" onClick={()=>chooseFilter('favorites')}>☆ {t('pickerFavorites')}</button>
          <button type="button" aria-pressed={filter==='all'} data-filter="all" onClick={()=>chooseFilter('all')}><Icon name="unified"/>{t('pickerAll')}</button>
        </div>
        <div className="picker-wide-agents">{agentButtons()}</div>
        {agents.length>0&&<MenuButton className="picker-narrow-agents" menuClassName="narrow-agent-options"
          label={t('pickerAgents')} button={<><span>{agents.find(agent=>agent.id===filter)?.label??t('pickerAgents')}</span><Icon name="chevron"/></>}>
          {close=>agents.map(agent=><button type="button" key={agent.id} role="option" aria-selected={filter===agent.id}
            title={agent.fullLabel} data-filter={agent.id} onClick={()=>{chooseFilter(agent.id);close()}}>
            <PickerAgentMark provider={agent.id}/>{agent.label}
          </button>)}
        </MenuButton>}
      </nav>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Delegates arrow navigation to the model buttons. */}
      <div className="picker-model-list" ref={list} onKeyDown={event=>{
        if((event.target as HTMLElement).classList.contains('picker-model-select'))navigateModels(event)
      }}>
        <h3>{filter==='favorites'?t('pickerFavoriteModels'):filter==='all'?t('pickerAllModels'):pickerAgentName(filter)}</h3>
        {rows(visible)}
        {legacy.length>0&&<><button type="button" className="picker-legacy" aria-expanded={legacyOpen} onClick={()=>setLegacyOpen(!legacyOpen)}>
          <Icon name={legacyOpen?'chevron':'chevronRight'}/>{t('pickerLegacy')}
        </button>{legacyOpen&&rows(legacy)}</>}
        {loading&&<p className="picker-note" role="status">{t('pickerLoadingModels')}</p>}
        {outdated.map(agent=><p key={agent.id} className="picker-note" role="status" data-catalog-stale={agent.id}>{agent.label} · {t('pickerCatalogOutdated')}</p>)}
        {unavailable.filter(agent=>agent.state==='unavailable'||!!agent.message).map(agent=><div className="picker-note" key={agent.id}>
          <p role={agent.state==='unavailable'?'status':'alert'}>{agent.label} · {agent.message}</p>
          {agent.state!=='unavailable'&&<button type="button" data-retry={agent.id} onClick={()=>onRetry(agent.id)}>{t('pickerRetryCatalog')}</button>}
        </div>)}
        {!visible.length&&!legacy.length&&!loading&&!unavailable.some(agent=>agent.state==='error'||agent.state==='unavailable')&&
          <p className="picker-note" role="status">{filter==='favorites'&&!query.trim()&&!favorites.size
            ? <>{t('emptyModelFavorites')} <button type="button" onClick={()=>chooseFilter('all')}>{t('pickerAll')}</button></>
            : t('pickerNoResults')}</p>}
      </div>
      {showEffort&&<div className="picker-effort">
        <h3>{t('pickerEffort')}</h3><p>{selection.model.displayName}</p>
        {effortOutdated&&<p role="status" data-effort-stale>{t('pickerEffortOutdated')}</p>}
        {loadingEffort&&<p role="status">{t('loading')}</p>}
        {!!efforts.length&&<div className="picker-effort-options" role="radiogroup" aria-label={t('pickerEffort')} onKeyDown={moveEffort}>
          {efforts.map((effort,index)=>{
            const checked=effort===selection.effort
            // biome-ignore lint/a11y/useSemanticElements: The roving radio buttons retain focus while announcing the selected effort.
            return <button type="button" role="radio" aria-checked={checked} tabIndex={checked||(!selection.effort&&index===0)?0:-1}
              data-effort={effort} key={effort} onClick={()=>onEffort(effort)}>{effortLabel(effort)}</button>
          })}
        </div>}
        {effortError&&<div className="picker-note picker-effort-error">
          <p role="alert">{effortError}</p>
          <button type="button" data-effort-retry onClick={onEffortRetry}>{t('pickerRetryCatalog')}</button>
          <button type="button" data-effort-default onClick={onUseDefault}>{t('pickerUseAgentDefault')}</button>
        </div>}
      </div>}
    </div>
    <footer className="picker-footer">
      <div>{error?<p role="alert">{error}</p>:notice??<><Icon name="check"/>{t(pending?'pickerPending':'pickerCurrent')}</>}</div>
      {action}
    </footer>
  </div>
}
