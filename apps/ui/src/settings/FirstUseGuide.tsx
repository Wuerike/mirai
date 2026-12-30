import {GuideAccess,useGuideAccess} from './GuideAccess'
import {GuideDetection,GuideSaveFailure} from './GuideDetection'
import {StartupOffline} from '../Home'
import type {ActionReport} from '../tabs/tabRecovery'
import { MiraiMark, Select, Button, DialogFooter, Dialog } from '../ui'
import {useEffect,useLayoutEffect,useState,useRef} from 'react'
import {providerNames,resolveLocale,supportedLocales} from '@mirai/contracts'
import {Icon} from '../Icon'
import {GuideCatalogError} from './GuideCatalogError'
import {modeLabels} from '../sessions/AccessModePicker'
import type {SessionDefaults} from '../sessions/defaults'
import type {CloneFormState} from '../projects/CloneForm'
import {GuideFolderForm} from '../projects/GuideFolderForm'
import type {Project} from '../projects/Catalog'
import {guideCatalogFailure,readGuideProjects} from './guideCatalog'
import {SessionCatalog} from './SessionCatalog'
import {agentOptions,type useAgentInventory} from './useAgentInventory'
import {usePreloadDefaultModels} from './DefaultModelFields'
import {updateSettings,useProfile} from './profile'
import {PreferenceConflicts} from './conflicts'
import {t} from './text'
import {languageName,useLocale} from './locale'

const steps=['firstUseAgent','firstUseAccess','projects'] as const
const titles=['firstUseChooseAgent','firstUsePermissions','firstUseProject'] as const

const projectFormId='first-use-project-form'
const emptyForm={pending:false,canSubmit:false,busy:false}
function FirstProject({environmentId,onReady,onProjectsChanged,onFormState,onFinish}:{environmentId:string;onReady:(ready:boolean)=>void;onProjectsChanged:(paths:string[])=>void;onFormState:(state:CloneFormState)=>void;onFinish:()=>void}){
  const [projects,setProjects]=useState<Project[]>()
  const [failure,setFailure]=useState<ActionReport>()
  const [attempt,retry]=useState(0)
  const [busy,setBusy]=useState(true)
  const [adding,setAdding]=useState(false)
  const ready=!!projects?.length
  const current=useRef(0)
  useEffect(()=>{
    const generation=++current.current
    if(attempt===0)setProjects(undefined)
    setBusy(true)
    void readGuideProjects(environmentId).then(rows=>{
      if(generation!==current.current)return
      setProjects(rows)
      setFailure(undefined)
    },error=>{
      if(generation===current.current)setFailure(old=>guideCatalogFailure(error,old))
    }).finally(()=>{if(generation===current.current)setBusy(false)})
    return ()=>{current.current++}
  },[environmentId,attempt])
  useEffect(()=>onReady(ready),[onReady,ready])
  useEffect(()=>()=>onFormState(emptyForm),[onFormState])
  return <>
    <p>{t(ready?'firstUseRegisteredHint':'firstUseProjectHint')}</p>
    <div className="first-use-project-scroll">
      {busy&&!failure&&<p role="status">{t('loading')}</p>}
      {failure&&<GuideCatalogError issue={failure} busy={busy} retry={()=>retry(value=>value+1)}/>}
      {ready&&projects&&<ul className="first-use-projects" aria-label={t('projects')}>
        {projects.map(project=><li key={project.id}><Icon name="check"/><div><strong>{project.name}</strong><small>{project.path}</small></div></li>)}
      </ul>}
      {projects&&(!ready||adding)&&<GuideFolderForm formId={projectFormId} onStateChange={onFormState} environmentId={environmentId} registered={projects.map(project=>project.path)} onSaved={async paths=>{
        if(!paths.length)setAdding(true)
        const generation=current.current
        const saved=await readGuideProjects(environmentId,paths)
        if(generation!==current.current)return
        setProjects(saved)
        onProjectsChanged(paths)
        if(paths.length)onFinish()
      }}/>}
    </div>
  </>
}

export function FirstUseGuide({defaults,agents,onClose,onProjectsChanged,onRetryEnvironment,environmentIssue,environmentBusy,finishing}:{environmentIssue?:ActionReport;environmentBusy?:boolean;defaults:SessionDefaults;agents:ReturnType<typeof useAgentInventory>;onClose:(status:'skipped'|'completed')=>void;onProjectsChanged:(paths:string[])=>void;onRetryEnvironment:()=>void;finishing:boolean}){
  const [step,setStep]=useState(0)
  const access=useGuideAccess()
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
  const saving=access.busy||autosaves.sessions?.phase==='saving'||autosaves.appearance?.phase==='saving'
  const blocked=saving||projectForm.busy||!!failed||!!conflicts.sessions||!!conflicts.appearance||!!error
  const withoutProject=step===2&&!projectReady&&!projectForm.pending
  const canAdvance=!blocked&&!!target&&agentReady&&(step===0?modelReady:step===1?!access.issue:!projectForm.pending||projectForm.canSubmit)
  const failedDefault=clients.some(client=>client.id===defaults.provider&&client.status==='failed')
  const firstReady=clients.find(client=>client.status==='ready')?.id
  // Preserve an existing usable choice. A new/unavailable default falls back to the first ready client.
  useEffect(()=>{
    if(step!==0||agents.checking||agentReady||failedDefault||!firstReady||blocked)return
    const key=JSON.stringify([target,agents.inventory?.generation,defaults.provider,firstReady])
    if(automaticAgent.current===key)return
    automaticAgent.current=key
    void updateSettings({'mirai.sessions.defaultAgent':firstReady})
  },[step,agents.checking,agents.inventory?.generation,agentReady,failedDefault,firstReady,blocked,target,defaults.provider])

  const title=t(step===2&&projectReady?'firstUseRegistered':titles[step])
  const heading=useRef<HTMLHeadingElement>(null)
  const summaries=[[providerNames[defaults.provider],modelLabel].filter(Boolean).join(' · '),modeLabels[defaults.accessMode]]
  const previousStep=useRef(step)
  useLayoutEffect(()=>{
    if(previousStep.current!==step)heading.current?.focus()
    previousStep.current=step
  },[step])
  function navigate(next:number){
    setModelReady(false);setProjectReady(false);setProjectForm(emptyForm);setStep(next)
  }
  return <Dialog label={t('firstUseTitle')} className="first-use-guide" onClose={()=>{if(!projectForm.busy&&!finishing&&!access.busy)onClose('skipped')}}>
    <aside className="first-use-sidebar">
      <div className="first-use-brand"><MiraiMark size={30}/>Mirai</div>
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
            {complete?<Button variant="ghost" disabled={finishing||projectForm.busy||access.busy} onClick={()=>navigate(index)}>{content}</Button>:<div>{content}</div>}
          </li>
        })}
      </ol>
    </aside>
    <h2 className="first-use-heading" ref={heading} tabIndex={-1}>{title}</h2>
    <section key={step} className="first-use-content" aria-label={title} data-guide-step={step+1}>
      {step===0&&<div className="first-use-agent-header"><label className="first-use-language">{t('language')}
          <Select data-guide-language value={locale} disabled={saving} onChange={event=>void updateSettings({'mirai.locale':resolveLocale(event.target.value)})}>
            {supportedLocales.map(value=><option key={value} value={value}>{languageName(value)}</option>)}
          </Select>
        </label>
        {target&&<Button data-guide-detect aria-live="polite" disabled={!agents.target||agents.checking} onClick={()=>void agents.detect()}>{t(agents.checking?'agentSetupDetecting':'agentSetupDetectAgain')}</Button>}
        {target&&agents.issue&&!agents.checking&&<GuideDetection issue={agents.issue} partial={!!firstReady}/>}
        {failed&&<GuideSaveFailure language={failed.field==='mirai.locale'} retry={failed.retry} issue={failed.issue}/>}
      </div>}
      {!target?<StartupOffline guide retry={onRetryEnvironment} busy={environmentBusy} issue={environmentIssue}/>:step===0&&agents.error?null:step===0?
        <SessionCatalog key={JSON.stringify(target)} provider={defaults.provider} agents={agents}
          onValidity={setModelReady} onModelLabel={setModelLabel} choose={provider=>void updateSettings({'mirai.sessions.defaultAgent':provider})}/>
      :step===1?<GuideAccess {...access} busy={saving||finishing} current={defaults.accessMode}/>:<FirstProject key={target.environmentId} environmentId={target.environmentId} onReady={setProjectReady} onProjectsChanged={onProjectsChanged} onFormState={setProjectForm} onFinish={()=>onClose('completed')}/>}
      {step>0&&target&&!agents.checking&&!agentReady&&<div className="guide-agent-unavailable">
        <span role="status">{t('guideAccessAgent')}</span>
        <Button size="sm" disabled={saving||finishing||projectForm.busy} onClick={()=>navigate(0)}>{t('guideAccessChooseAgent')}</Button>
      </div>}
      {saving&&<span className="sr-only" role="status">{t('saving')}</span>}
      {step>0&&failed&&<GuideSaveFailure language={false} retry={failed.retry} issue={failed.issue}/>}
      {error&&<p role="alert">{t('guideProfileHint')}</p>}
      <PreferenceConflicts scope="appearance"/><PreferenceConflicts scope="sessions"/>
    </section>
    <footer className="first-use-footer">
      {step===2&&target ? <span role="status">{!blocked&&<><Icon name="check"/> {t('firstUseSaved')}</>}</span> :
        <Button variant="ghost" data-guide-skip disabled={finishing||projectForm.busy||access.busy} onClick={()=>onClose('skipped')}>{t('firstUseSkip')}</Button>}
      <DialogFooter>
        {step>0&&<Button data-guide-back disabled={finishing||projectForm.busy||access.busy} onClick={()=>navigate(step-1)}>{t('firstUseBack')}</Button>}
        <Button variant="primary" type={step===2&&projectForm.pending?'submit':'button'} form={step===2&&projectForm.pending?projectFormId:undefined} data-guide-next deferDisabledFeedback disabled={!canAdvance||finishing} onClick={()=>{if(step!==2)navigate(step+1);else if(!projectForm.pending)onClose('completed')}}>{t(withoutProject?'firstUseWithoutProject':step===steps.length-1?'firstUseFinish':'firstUseNext')}</Button>
      </DialogFooter>
    </footer>
  </Dialog>
}
