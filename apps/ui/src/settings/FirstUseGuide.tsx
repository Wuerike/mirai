import {useEffect,useState} from 'react'
import {isProviderName,providerNames} from '@mirai/contracts'
import {Dialog} from '../ui/Dialog'
import {Icon} from '../Icon'
import {errorText} from '../ui/useAction'
import {AccessModePicker} from '../sessions/AccessModePicker'
import type {SessionDefaults} from '../sessions/defaults'
import {CloneForm} from '../projects/CloneForm'
import {useCatalog} from '../projects/Catalog'
import {AgentSetup} from './AgentSetup'
import {agentOptionLabel,agentOptions,type useAgentInventory} from './useAgentInventory'
import {DefaultModelFields} from './DefaultModelFields'
import {SettingsGroup} from './SettingsRow'
import {updateSettings,useProfile} from './profile'
import {PreferenceConflicts} from './conflicts'
import {t} from './text'

const steps=['firstUseAgent','firstUseModel','firstUseAccess','firstUseProject'] as const

function FirstProject({environmentId,onReady,onProjectsChanged}:{environmentId:string;onReady:(ready:boolean)=>void;onProjectsChanged:()=>void}){
  const {catalog,loaded,error,setError,refresh}=useCatalog(environmentId)
  const [adding,setAdding]=useState(false)
  const ready=loaded&&catalog.projects.length>0
  useEffect(()=>onReady(ready),[onReady,ready])
  return <>
    <p>{t('firstUseProjectHint')}</p>
    {!loaded&&!error&&<p role="status">{t('loading')}</p>}
    {error&&<div role="alert" className="save-failure">{error} <button type="button" onClick={()=>{setError('');void refresh().catch(err=>setError(errorText(err)))}}>{t('retryProjectPreparation')}</button></div>}
    {ready&&<ul className="first-use-projects" aria-label={t('projects')}>
      {catalog.projects.map(project=><li key={project.id}><Icon name="check"/><div><strong>{project.name}</strong><small>{project.path}</small></div></li>)}
    </ul>}
    {loaded&&(!ready||adding)&&<CloneForm environmentId={environmentId} registered={catalog.projects.map(project=>project.path)} onSaved={async paths=>{
      setAdding(!paths.length)
      await refresh()
      onProjectsChanged()
    }}/>}
  </>
}

export function FirstUseGuide({defaults,agents,onClose,onProjectsChanged,onRetryEnvironment,finishing}:{defaults:SessionDefaults;agents:ReturnType<typeof useAgentInventory>;onClose:(status:'skipped'|'completed')=>void;onProjectsChanged:()=>void;onRetryEnvironment:()=>void;finishing:boolean}){
  const [step,setStep]=useState(0)
  const [manage,setManage]=useState(false)
  const [modelReady,setModelReady]=useState(false)
  const [projectReady,setProjectReady]=useState(false)
  const {autosave,conflict,error}=useProfile()
  const target=agents.target
  const clients=agentOptions(agents.inventory)
  const agentReady=clients.some(client=>client.id===defaults.provider&&client.status==='ready')
  const saving=autosave?.phase==='saving'
  const blocked=saving||autosave?.phase==='failed'||!!conflict||!!error
  const canAdvance=!blocked&&!!target&&agentReady&&(step===0?true:step===1?modelReady:step===2?true:projectReady)

  function navigate(next:number){
    setModelReady(false);setProjectReady(false);setStep(next)
  }
  return <><Dialog label={t('firstUseTitle')} className="first-use-guide" onClose={()=>onClose('skipped')}>
    <header className="first-use-header"><h2>{t('firstUseTitle')}</h2></header>
    <ol className="first-use-steps" aria-label={t('firstUseTitle')}>
      {steps.map((label,index)=><li key={label} aria-current={step===index?'step':undefined} data-complete={step>index||undefined}><span>{step>index?<Icon name="check"/>:index+1}</span>{t(label)}</li>)}
    </ol>
    <section className="first-use-content" aria-label={t(steps[step])} data-guide-step={step+1}>
      {!target?<><p role="status">{t('firstUseEnvironmentUnavailable')}</p><button type="button" onClick={onRetryEnvironment}>{t('retryProjectPreparation')}</button></>:step===0?<>
        <p>{t('firstUseAgentHint')}</p>
        {agents.checking&&<p role="status">{t('agentSetupChecking')}</p>}
        {agents.error&&<p role="alert">{agents.error}</p>}
        <label className="first-use-agent-select">{t('defaultAgent')}
          <select aria-label={t('defaultAgent')} value={defaults.provider} disabled={saving} onChange={event=>{
            const provider=event.target.value
            if(isProviderName(provider)&&clients.some(client=>client.id===provider&&client.status==='ready'))void updateSettings({'mirai.sessions.defaultAgent':provider})
          }}>
            {clients.map(client=><option key={client.id} value={client.id} disabled={client.status!=='ready'}>{agentOptionLabel(client)}</option>)}
          </select>
        </label>
        <ul className="first-use-agent-list" aria-label={t('firstUseAgent')}>
          {clients.map(client=><li key={client.id} data-agent-status={client.status??'checking'}><span>{providerNames[client.id]}</span><small>{client.status==='ready'?t('agentSetupAvailable',providerNames[client.id]).replace(providerNames[client.id],'').trim():client.status?agentOptionLabel(client).slice(providerNames[client.id].length).replace(/^ · /,''):t('loading')}</small></li>)}
        </ul>
        <div className="first-use-agent-actions">
          <button type="button" className="ghost-button" disabled={agents.checking} onClick={()=>void agents.detect()}>{t('agentSetupDetectAgain')}</button>
          <button type="button" onClick={()=>setManage(true)}>{t('agentSetupTitle')}</button>
        </div>
      </>:step===1?<>
        <p>{t('firstUseModelHint')}</p>
        <SettingsGroup group="agent"><DefaultModelFields key={defaults.provider} provider={defaults.provider} agents={agents} onValidity={setModelReady}/></SettingsGroup>
      </>:step===2?<>
        <p>{t('defaultAccessModeHint')}</p>
        <AccessModePicker label={t('defaultAccessMode')} value={defaults.accessMode} onChange={accessMode=>void updateSettings({'mirai.sessions.accessMode':accessMode})}/>
        <p>{defaults.accessMode==='full-access'?t('fullAccessWarning'):t('askForApprovalHint')}</p>
      </>:<FirstProject key={target.environmentId} environmentId={target.environmentId} onReady={setProjectReady} onProjectsChanged={onProjectsChanged}/>}
      {step>0&&target&&!agents.checking&&!agentReady&&<p role="alert">{t('defaultUnavailableAgent')}</p>}
      {saving&&<p role="status">{t('saving')}</p>}
      {autosave?.phase==='failed'&&<div role="alert" className="save-failure">{t('settingsSaveFailed')} <button type="button" onClick={autosave.retry}>{t('retryProjectPreparation')}</button></div>}
      {error&&<p role="alert">{error}</p>}
      <PreferenceConflicts/>
    </section>
    <footer className="first-use-footer">
      <button type="button" className="ghost-button" data-guide-skip disabled={finishing} onClick={()=>onClose('skipped')}>{t('firstUseSkip')}</button>
      <div className="dialog-actions">
        {step>0&&<button type="button" data-guide-back disabled={finishing} onClick={()=>navigate(step-1)}>{t('firstUseBack')}</button>}
        <button type="button" className="primary" data-guide-next disabled={!canAdvance||finishing} onClick={()=>step===steps.length-1?onClose('completed'):navigate(step+1)}>{t(step===steps.length-1?'firstUseFinish':'firstUseNext')}</button>
      </div>
    </footer>
  </Dialog>
  {target&&manage&&<AgentSetup target={target} state={agents} dismiss={()=>setManage(false)}/>}
  </>
}
