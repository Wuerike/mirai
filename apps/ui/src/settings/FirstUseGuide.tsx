import { Select, Check, Button, DialogFooter, Dialog } from '../ui'
import {useEffect,useLayoutEffect,useState,useRef} from 'react'
import {accessModes,providerNames,resolveLocale,supportedLocales} from '@mirai/contracts'
import {Icon} from '../Icon'
import {errorText} from '../ui/useAction'
import {modeLabels} from '../sessions/AccessModePicker'
import type {SessionDefaults} from '../sessions/defaults'
import {CloneForm,type CloneFormState} from '../projects/CloneForm'
import {useCatalog} from '../projects/Catalog'
import {AgentSetupList} from './AgentSetup'
import {agentOptions,type useAgentInventory} from './useAgentInventory'
import {DefaultModelFields,usePreloadDefaultModels} from './DefaultModelFields'
import {updateSettings,useProfile} from './profile'
import {PreferenceConflicts} from './conflicts'
import {t} from './text'
import {languageName,useLocale} from './locale'

const steps=['firstUseAgent','model','firstUseAccess','projects'] as const
const titles=['firstUseChooseAgent','firstUseModel','firstUsePermissions','firstUseProject'] as const

const projectFormId='first-use-project-form'
const emptyForm={pending:false,canSubmit:false,busy:false}
function FirstProject({environmentId,onReady,onProjectsChanged,onFormState,onFinish}:{environmentId:string;onReady:(ready:boolean)=>void;onProjectsChanged:()=>void;onFormState:(state:CloneFormState)=>void;onFinish:()=>void}){
  const {catalog,loaded,error,setError,refresh}=useCatalog(environmentId)
  const [adding,setAdding]=useState(false)
  const ready=loaded&&catalog.projects.length>0
  useEffect(()=>onReady(ready),[onReady,ready])
  useEffect(()=>()=>onFormState(emptyForm),[onFormState])
  return <>
    <p>{t(ready?'firstUseRegisteredHint':'firstUseProjectHint')}</p>
    <div className="first-use-project-scroll">
      {!loaded&&!error&&<p role="status">{t('loading')}</p>}
      {error&&<div role="alert" className="save-failure">{error} <Button onClick={()=>{setError('');void refresh().catch(err=>setError(errorText(err)))}}>{t('retryProjectPreparation')}</Button></div>}
      {ready&&<ul className="first-use-projects" aria-label={t('projects')}>
        {catalog.projects.map(project=><li key={project.id}><Icon name="check"/><div><strong>{project.name}</strong><small>{project.path}</small></div></li>)}
      </ul>}
      {loaded&&(!ready||adding)&&<CloneForm formId={projectFormId} onStateChange={onFormState} environmentId={environmentId} registered={catalog.projects.map(project=>project.path)} onSaved={async paths=>{
        if(!paths.length)setAdding(true)
        await refresh()
        onProjectsChanged()
        if(paths.length)onFinish()
      }}/>}
    </div>
  </>
}

export function FirstUseGuide({defaults,agents,onClose,onProjectsChanged,onRetryEnvironment,finishing}:{defaults:SessionDefaults;agents:ReturnType<typeof useAgentInventory>;onClose:(status:'skipped'|'completed')=>void;onProjectsChanged:()=>void;onRetryEnvironment:()=>void;finishing:boolean}){
  const [step,setStep]=useState(0)
  const [modelLabel,setModelLabel]=useState<string>()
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
  const withoutProject=step===3&&!projectReady&&!projectForm.pending
  const canAdvance=!blocked&&!!target&&agentReady&&(step===0?true:step===1?modelReady:step===2?true:!projectForm.pending||projectForm.canSubmit)
  const firstReady=clients.find(client=>client.status==='ready')?.id
  // Preserve an existing usable choice. A new/unavailable default falls back to the first ready client.
  useEffect(()=>{
    if(step!==0||agents.checking||agentReady||!firstReady||blocked)return
    const key=JSON.stringify([target,agents.inventory?.generation,defaults.provider,firstReady])
    if(automaticAgent.current===key)return
    automaticAgent.current=key
    void updateSettings({'mirai.sessions.defaultAgent':firstReady})
  },[step,agents.checking,agents.inventory?.generation,agentReady,firstReady,blocked,target,defaults.provider])

  const title=t(step===3&&projectReady?'firstUseRegistered':titles[step])
  const heading=useRef<HTMLHeadingElement>(null)
  const summaries=[providerNames[defaults.provider],modelLabel??t('defaultFromProvider'),modeLabels[defaults.accessMode]]
  const previousStep=useRef(step)
  useLayoutEffect(()=>{
    if(previousStep.current!==step)heading.current?.focus()
    previousStep.current=step
  },[step])
  function navigate(next:number){
    setModelReady(false);setProjectReady(false);setProjectForm(emptyForm);setStep(next)
  }
  return <Dialog label={t('firstUseTitle')} className="first-use-guide" onClose={()=>{if(!projectForm.busy&&!finishing)onClose('skipped')}}>
    <aside className="first-use-sidebar">
      <div className="first-use-brand"><img src="./mirai.svg" alt="" width="30" height="30"/>Mirai</div>
      <p>{t('firstUseTitle')}</p>
      <ol className="first-use-steps" aria-label={t('firstUseTitle')}>
        {steps.map((label,index)=>{
          const complete=index<step
          const content=<>
            <span className="first-use-marker">{complete?<Icon name="check"/>:index+1}</span>
            <span className="first-use-label">{t(label)}
              {complete&&<small title={summaries[index]}>{summaries[index]}</small>}
            </span>
          </>
          return <li key={label} aria-current={step===index?'step':undefined}>
            {complete?<Button variant="ghost" disabled={finishing||projectForm.busy} onClick={()=>navigate(index)}>{content}</Button>:<div>{content}</div>}
          </li>
        })}
      </ol>
    </aside>
    <h2 className="first-use-heading" ref={heading} tabIndex={-1}>{title}</h2>
    <section key={step} className="first-use-content" aria-label={title} data-guide-step={step+1}>
      {step===0&&<label className="first-use-language">{t('language')}
          <Select data-guide-language value={locale} disabled={saving} onChange={event=>void updateSettings({'mirai.locale':resolveLocale(event.target.value)})}>
            {supportedLocales.map(value=><option key={value} value={value}>{languageName(value)}</option>)}
          </Select>
        </label>}
      {!target?<><p role="status">{t('firstUseEnvironmentUnavailable')}</p><Button onClick={onRetryEnvironment}>{t('retryProjectPreparation')}</Button></>:step===0?<>
        <div className="first-use-agent-header">
          <strong>{t('defaultAgent')}</strong>
          <Button variant="link" data-guide-detect disabled={agents.checking} onClick={()=>void agents.detect()}>{t('agentSetupDetectAgain')}</Button>
        </div>
        <AgentSetupList key={JSON.stringify(target)} target={target} state={agents} selection={{provider:defaults.provider,disabled:saving,choose:provider=>void updateSettings({'mirai.sessions.defaultAgent':provider})}}/>
      </>:step===1?<>
        <p>{t('firstUseModelHint',providerNames[defaults.provider])}</p>
        <DefaultModelFields key={defaults.provider} provider={defaults.provider} agents={agents} onValidity={setModelReady} onModelLabel={setModelLabel}/>
      </>:step===2?<>
        <p>{t('firstUseAccessHint')}</p>
        <div className="first-use-permissions" role="radiogroup" aria-label={t('defaultAccessMode')}>
          {accessModes.map(mode=><label key={mode}>
            <Check type="radio" name="first-use-access" value={mode} checked={defaults.accessMode===mode}
              disabled={saving} onChange={()=>void updateSettings({'mirai.sessions.accessMode':mode})}/>
            <span><strong>{modeLabels[mode]}</strong>
              <span>{t(mode==='full-access'?'fullAccessWarning':'askForApprovalHint')}</span>
            </span>
          </label>)}
        </div>
      </>:<FirstProject key={target.environmentId} environmentId={target.environmentId} onReady={setProjectReady} onProjectsChanged={onProjectsChanged} onFormState={setProjectForm} onFinish={()=>onClose('completed')}/>}
      {step>0&&target&&!agents.checking&&!agentReady&&<p role="alert">{t('defaultUnavailableAgent')}</p>}
      {saving&&<p role="status">{t('saving')}</p>}
      {failed&&<div role="alert" className="save-failure">{t('settingsSaveFailed')} <Button onClick={failed.retry}>{t('retryProjectPreparation')}</Button></div>}
      {error&&<p role="alert">{error}</p>}
      <PreferenceConflicts scope="appearance"/><PreferenceConflicts scope="sessions"/>
    </section>
    <footer className="first-use-footer">
      {step===3&&target ? <span role="status">{!blocked&&<><Icon name="check"/> {t('firstUseSaved')}</>}</span> :
        <Button variant="ghost" data-guide-skip disabled={finishing||projectForm.busy} onClick={()=>onClose('skipped')}>{t('firstUseSkip')}</Button>}
      <DialogFooter>
        {step>0&&<Button data-guide-back disabled={finishing||projectForm.busy} onClick={()=>navigate(step-1)}>{t('firstUseBack')}</Button>}
        <Button variant="primary" type={step===3&&projectForm.pending?'submit':'button'} form={step===3&&projectForm.pending?projectFormId:undefined} data-guide-next disabled={!canAdvance||finishing} onClick={()=>{if(step!==3)navigate(step+1);else if(!projectForm.pending)onClose('completed')}}>{t(withoutProject?'firstUseWithoutProject':step===steps.length-1?'firstUseFinish':'firstUseNext')}</Button>
      </DialogFooter>
    </footer>
  </Dialog>
}
