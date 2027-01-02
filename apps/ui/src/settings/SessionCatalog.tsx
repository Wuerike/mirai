import {agentField} from './sessionRetry'
import {providerNames,type ProviderName} from '@mirai/contracts'
import {useContext,useEffect,useState,type ReactNode} from 'react'
import {Icon} from '../Icon'
import {PickerAgentMark} from '../chat/ModelCatalogPanel'
import {Button,MenuButton,MenuOption} from '../ui'
import {AgentSetupList} from './AgentSetup'
import {DefaultModelFields} from './DefaultModelFields'
import {ProfileSnapshot,useProfile} from './profile'
import {ResetAction} from './settingsReset'
import {t} from './text'
import {agentOptions,agentOptionLabel,type useAgentInventory} from './useAgentInventory'

type Agents=ReturnType<typeof useAgentInventory>
type Option=ReturnType<typeof agentOptions>[number]
const installed=(agent:Option)=>agent.status==='ready'||agent.status==='login'||agent.status==='incompatible'

const availability=(agent:Option)=>installed(agent)?'available':agent.status==='missing'?'unavailable':'unknown'

export function AgentPicker({options,current,selected,disabled,choose,reset,children}:{
  options:Option[];current:ProviderName;selected:ProviderName;disabled:boolean
  choose:(id:ProviderName)=>void;reset?:ReactNode;children:ReactNode
}){
  const sorted=[...options].sort((a,b)=>Number(installed(b))-Number(installed(a))||providerNames[a.id].localeCompare(providerNames[b.id]))
  function label(agent:Option){
    return <>
      <PickerAgentMark provider={agent.id}/>
      <span className="picker-agent-label">{providerNames[agent.id]}</span>
      {agent.status==='missing'?<Icon name="minus"/>:agent.status==='failed'?<Icon name="alert"/>:agent.status==='login'?<Icon name="lock"/>:
        agent.id===current&&agent.status==='ready'?<Icon name="check"/>:null}
    </>
  }
  return <div className="session-picker" data-density="header">
    <div className="session-picker-grid">
      <nav className="picker-filters" aria-label={t('defaultAgent')}>
        <div className="default-model-heading"><h3>{t('defaultAgent')}</h3>{reset}</div>
        <div className="picker-wide-agents">
          {sorted.map(agent=><Button key={agent.id} variant="filter" availability={availability(agent)} data-filter={agent.id} data-missing={agent.status==='missing'||undefined} data-installed={installed(agent)}
            aria-pressed={selected===agent.id} aria-label={agentOptionLabel(agent)} title={agentOptionLabel(agent)}
            deferDisabledFeedback disabled={disabled} onClick={()=>choose(agent.id)}>{label(agent)}</Button>)}
        </div>
        <MenuButton className="picker-narrow-agents" menuClassName="narrow-agent-options" disabled={disabled}
          label={t('defaultAgent')} button={<><PickerAgentMark provider={selected}/><span>{providerNames[selected]}</span><Icon name="chevron"/></>}>
          {close=>sorted.map(agent=><MenuOption key={agent.id} availability={availability(agent)} data-filter={agent.id} data-missing={agent.status==='missing'||undefined} selected={selected===agent.id}
            aria-label={agentOptionLabel(agent)} title={agentOptionLabel(agent)} onClick={()=>{choose(agent.id);close()}}>{label(agent)}</MenuOption>)}
        </MenuButton>
      </nav>
      {children}
    </div>
  </div>
}

export function SessionCatalog({provider,agents,choose,allowReset=false,onValidity,onModelLabel}:{
  provider:ProviderName;agents:Agents;choose:(id:ProviderName)=>void;allowReset?:boolean
  onValidity?:(valid:boolean)=>void;onModelLabel?:(label:string|undefined)=>void
}){
  const frozen=!!useContext(ProfileSnapshot)
  const [pending,setPending]=useState<{id:ProviderName;previous:ProviderName;frozen?:boolean}>()
  // A preview behind the guide is display-only, even if detection succeeds in the guide.
  const preview=pending?.previous===provider&&(!pending.frozen||frozen)?pending.id:undefined
  const {autosaves,pending:failures}=useProfile()
  const busy=autosaves.sessions?.phase==='saving'||!!failures[agentField]&&allowReset
  const options=agentOptions(agents.inventory)
  const selected=preview??provider
  const client=agents.inventory?.clients.find(item=>item.id===selected)
  const ready=client?.status==='ready'
  // A failed inventory can still contain verified clients.
  const showModels=ready&&selected===provider
  useEffect(()=>{
    if(!showModels)onValidity?.(false)
  },[showModels,onValidity])
  // Only persist a preview once the selected client is usable.
  useEffect(()=>{
    if(frozen){
      if(pending&&!pending.frozen)setPending({...pending,frozen:true})
      return
    }
    if(pending?.frozen||pending&&pending.previous!==provider){setPending(undefined);return}
    if(preview&&ready&&!busy&&!agents.checking){
      setPending(undefined)
      if(preview!==provider)choose(preview)
    }
  },[frozen,pending,preview,ready,busy,agents.checking,provider,choose])
  if(agents.checking&&!agents.inventory)return <div className="session-picker session-agent-detail" role="status">
    <p>{t('agentSetupChecking')}</p>
  </div>
  return <AgentPicker options={options} current={provider} selected={selected} disabled={busy||agents.checking}
    reset={allowReset&&<ResetAction keys={['mirai.sessions.defaultAgent']} label={t('defaultAgent')} disabled={busy||agents.checking}/>}
    choose={id=>{
      if(options.find(item=>item.id===id)?.status!=='ready'){setPending({id,previous:provider});return}
      setPending(undefined)
      if(id!==provider)choose(id)
    }}>
    {showModels?<DefaultModelFields key={provider} provider={provider} agents={agents} version={client?.version}
      allowReset={allowReset} onValidity={onValidity} onModelLabel={onModelLabel}/>:
      <div className="session-agent-detail">
        <AgentSetupList key={selected} target={agents.target} state={allowReset&&agents.issue?{...agents,error:''}:agents} focused={selected}/>
      </div>}
  </AgentPicker>
}
