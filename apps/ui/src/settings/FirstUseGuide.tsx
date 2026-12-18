import {useEffect,useState,useRef} from 'react'
import {resolveLocale,supportedLocales} from '@mirai/contracts'
import {Dialog} from '../ui/Dialog'
import {Icon} from '../Icon'
import {errorText} from '../ui/useAction'
import {AccessModePicker} from '../sessions/AccessModePicker'
import type {SessionDefaults} from '../sessions/defaults'
import {CloneForm,type CloneFormState} from '../projects/CloneForm'
import {useCatalog} from '../projects/Catalog'
import {AgentSetupList} from './AgentSetup'
import {agentOptions,type useAgentInventory} from './useAgentInventory'
import {DefaultModelFields,usePreloadDefaultModels} from './DefaultModelFields'
import {SettingsGroup} from './SettingsRow'
import {updateSettings,useProfile} from './profile'
import {PreferenceConflicts} from './conflicts'
import {t} from './text'
import {languageName,useLocale} from './locale'

const steps=['firstUseAgent','firstUseModel','firstUseAccess','firstUseProject'] as const

const projectFormId='first-use-project-form'
const emptyForm={pending:false,canSubmit:false,busy:false}
function FirstProject({environmentId,onReady,onProjectsChanged,onFormState,onFinish}:{environmentId:string;onReady:(ready:boolean)=>void;onProjectsChanged:()=>void;onFormState:(state:CloneFormState)=>void;onFinish:()=>void}){
  const {catalog,loaded,error,setError,refresh}=useCatalog(environmentId)
  const [adding,setAdding]=useState(false)
  const ready=loaded&&catalog.projects.length>0
  useEffect(()=>onReady(ready),[onReady,ready])
  useEffect(()=>()=>onFormState(emptyForm),[onFormState])
  return <>
    <p>{t('firstUseProjectHint')}</p>
    {!loaded&&!error&&<p role="status">{t('loading')}</p>}
    {error&&<div role="alert" className="save-failure">{error} <button type="button" onClick={()=>{setError('');void refresh().catch(err=>setError(errorText(err)))}}>{t('retryProjectPreparation')}</button></div>}
    {ready&&<ul className="first-use-projects" aria-label={t('projects')}>
      {catalog.projects.map(project=><li key={project.id}><Icon name="check"/><div><strong>{project.name}</strong><small>{project.path}</small></div></li>)}
    </ul>}
    {loaded&&(!ready||adding)&&<CloneForm formId={projectFormId} onStateChange={onFormState} environmentId={environmentId} registered={catalog.projects.map(project=>project.path)} onSaved={async paths=>{
      if(!paths.length)setAdding(true)
      await refresh()
      onProjectsChanged()
      if(paths.length)onFinish()
    }}/>}
  </>
}

export function FirstUseGuide({defaults,agents,onClose,onProjectsChanged,onRetryEnvironment,finishing}:{defaults:SessionDefaults;agents:ReturnType<typeof useAgentInventory>;onClose:(status:'skipped'|'completed')=>void;onProjectsChanged:()=>void;onRetryEnvironment:()=>void;finishing:boolean}){
  const [step,setStep]=useState(0)
  const [modelReady,setModelReady]=useState(false)
  const [projectReady,setProjectReady]=useState(false)
  const [projectForm,setProjectForm]=useState<CloneFormState>(emptyForm)
  const locale=useLocale()
  const automaticAgent=useRef<string|undefined>(undefined)
  const {autosaves,conflicts,diagnostics}=useProfile()
  const failed=[autosaves.appearance,autosaves.sessions].find(status=>status?.phase==='failed')
  const error=diagnostics.filter(item=>item.doc!=='keys'&&(item.scope==='sessions'||item.scope==='appearance'||item.scope==='advanced')).map(item=>item.message).join('\n')
  const target=agents.target
  const clients=agentOptions(agents.inventory)
  const agentReady=clients.some(client=>client.id===defaults.provider&&client.status==='ready')
  usePreloadDefaultModels(agents)
  const saving=autosaves.sessions?.phase==='saving'||autosaves.appearance?.phase==='saving'
  const blocked=saving||projectForm.busy||!!failed||!!conflicts.sessions||!!conflicts.appearance||!!error
  const canAdvance=!blocked&&!!target&&agentReady&&(step===0?true:step===1?modelReady:step===2?true:projectForm.pending?projectForm.canSubmit:projectReady)
  const firstReady=clients.find(client=>client.status==='ready')?.id
  // Preserve an existing usable choice. A new/unavailable default falls back to the first ready client.
  useEffect(()=>{
    if(step!==0||agents.checking||agentReady||!firstReady||blocked)return
    const key=JSON.stringify([target,agents.inventory?.generation,defaults.provider,firstReady])
    if(automaticAgent.current===key)return
    automaticAgent.current=key
    void updateSettings({'mirai.sessions.defaultAgent':firstReady})
  },[step,agents.checking,agents.inventory?.generation,agentReady,firstReady,blocked,target,defaults.provider])

  function navigate(next:number){
    setModelReady(false);setProjectReady(false);setProjectForm(emptyForm);setStep(next)
  }
  return <Dialog label={t('firstUseTitle')} className="first-use-guide" onClose={()=>{if(!projectForm.busy&&!finishing)onClose('skipped')}}>
    <header className="first-use-header"><h2>{t('firstUseTitle')}</h2></header>
    <ol className="first-use-steps" aria-label={t('firstUseTitle')}>
      {steps.map((label,index)=><li key={label} aria-current={step===index?'step':undefined} data-complete={step>index||undefined}><span>{step>index?<Icon name="check"/>:index+1}</span>{t(label)}</li>)}
    </ol>
    <section className="first-use-content" aria-label={t(steps[step])} data-guide-step={step+1}>
      {step===0&&<label className="first-use-language">{t('language')}
          <select data-guide-language value={locale} disabled={saving} onChange={event=>void updateSettings({'mirai.locale':resolveLocale(event.target.value)})}>
            {supportedLocales.map(value=><option key={value} value={value}>{languageName(value)}</option>)}
          </select>
        </label>}
      {!target?<><p role="status">{t('firstUseEnvironmentUnavailable')}</p><button type="button" onClick={onRetryEnvironment}>{t('retryProjectPreparation')}</button></>:step===0?<>
        <p>{t('firstUseAgentHint')}</p>
        <AgentSetupList key={JSON.stringify(target)} target={target} state={agents} selection={{provider:defaults.provider,disabled:saving,choose:provider=>void updateSettings({'mirai.sessions.defaultAgent':provider})}}/>
      </>:step===1?<>
        <p>{t('firstUseModelHint')}</p>
        <SettingsGroup group="agent"><DefaultModelFields key={defaults.provider} provider={defaults.provider} agents={agents} onValidity={setModelReady}/></SettingsGroup>
      </>:step===2?<>
        <p>{t('defaultAccessModeHint')}</p>
        <AccessModePicker label={t('defaultAccessMode')} value={defaults.accessMode} onChange={accessMode=>void updateSettings({'mirai.sessions.accessMode':accessMode})}/>
        <p>{defaults.accessMode==='full-access'?t('fullAccessWarning'):t('askForApprovalHint')}</p>
      </>:<FirstProject key={target.environmentId} environmentId={target.environmentId} onReady={setProjectReady} onProjectsChanged={onProjectsChanged} onFormState={setProjectForm} onFinish={()=>onClose('completed')}/>}
      {step>0&&target&&!agents.checking&&!agentReady&&<p role="alert">{t('defaultUnavailableAgent')}</p>}
      {saving&&<p role="status">{t('saving')}</p>}
      {failed&&<div role="alert" className="save-failure">{t('settingsSaveFailed')} <button type="button" onClick={failed.retry}>{t('retryProjectPreparation')}</button></div>}
      {error&&<p role="alert">{error}</p>}
      <PreferenceConflicts scope="appearance"/><PreferenceConflicts scope="sessions"/>
    </section>
    <footer className="first-use-footer">
      <button type="button" className="ghost-button" data-guide-skip disabled={finishing||projectForm.busy} onClick={()=>onClose('skipped')}>{t('firstUseSkip')}</button>
      <div className="dialog-actions">
        {step>0&&<button type="button" data-guide-back disabled={finishing||projectForm.busy} onClick={()=>navigate(step-1)}>{t('firstUseBack')}</button>}
        {step===0&&target&&<button type="button" data-guide-detect className="ghost-button" disabled={agents.checking} onClick={()=>void agents.detect()}>{t('agentSetupDetectAgain')}</button>}
        <button type={step===3&&projectForm.pending?'submit':'button'} form={step===3&&projectForm.pending?projectFormId:undefined} className="primary" data-guide-next disabled={!canAdvance||finishing} onClick={()=>{if(step!==3)navigate(step+1);else if(!projectForm.pending)onClose('completed')}}>{t(step===steps.length-1?'firstUseFinish':'firstUseNext')}</button>
      </div>
    </footer>
  </Dialog>
}
