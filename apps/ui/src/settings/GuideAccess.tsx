import {accessModes,type AccessMode} from '@mirai/contracts'
import {useLayoutEffect,useRef,useState} from 'react'
import {modeLabels} from '../sessions/AccessModePicker'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Notice,Recovery,Button,Check} from '../ui'
import {saveGuideAccess} from './guideAccessSave'
import {acceptGuideAccess,useProfile} from './profile'
import {t} from './text'

type AccessFailure={base:string;requested:AccessMode;issue:ActionReport}

export function useGuideAccess(){
  const {settings}=useProfile()
  const [failure,setFailure]=useState<AccessFailure>()
  const [busy,setBusy]=useState(false)
  const saving=useRef(false)
  const issue=failure&&settings!==failure.base&&failure.issue.outcome==='unchanged'?
    {...failure.issue,outcome:'changed' as const}:failure?.issue
  async function choose(requested:AccessMode,retry?:AccessFailure){
    if(saving.current)return
    saving.current=true
    setBusy(true)
    const base=retry?.base??settings
    try{
      const checked=await saveGuideAccess(window.mirai??{},base,requested,retry?.issue)
      if(checked.settings!==undefined&&!acceptGuideAccess(settings,checked.settings)){
        // Another update arrived during I/O. Do not replace it or claim a
        // permission level until the user can check the current revision.
        setFailure({base,requested,issue:{intent:'guideAccess',operation:'preferences:save',outcome:'unknown',
          cause:'preferenceConflict',attempts:checked.issue?.attempts??[{operation:retry?'preferences:open':'preferences:save',result:'ok'}]}})
      }else setFailure(checked.issue?{base,requested,issue:checked.issue}:undefined)
    }finally{setBusy(false);saving.current=false}
  }
  return {requested:failure?.requested,issue,busy,choose,
    retry:()=>{if(failure&&issue?.outcome!=='changed')void choose(failure.requested,failure)},
    accept:()=>{if(!saving.current&&issue?.outcome!=='unknown')setFailure(undefined)}}
}

export function GuideAccess({current,requested,issue,busy=false,choose,retry,accept}:{
  current:AccessMode;requested?:AccessMode;issue?:ActionReport;busy?:boolean
  choose:(mode:AccessMode)=>void;retry:()=>void;accept:()=>void
}){
  const [details,show]=useState(false)
  const uncertain=issue?.outcome==='unknown'
  const changed=issue?.outcome==='changed'
  const selected=useRef<HTMLInputElement>(null)
  const notice=useRef<HTMLDivElement>(null)
  const restore=useRef(false)
  useLayoutEffect(()=>{
    if(busy||!restore.current)return
    restore.current=false
    const active=document.activeElement
    if(active===document.body||active?.closest('.first-use-permissions,.guide-access-failure')){
      if(active===document.body)(issue?notice.current?.querySelector('button'):selected.current)?.focus({preventScroll:true})
      const destination=issue?notice.current:selected.current
      destination?.scrollIntoView({block:'nearest'})
    }
  },[busy,issue])
  return <>
    <p>{t('firstUseAccessHint')}</p>
    <div className="first-use-permissions" role="radiogroup" aria-label={t('defaultAccessMode')}>
      {accessModes.map(mode=><label key={mode}>
        <Check ref={current===mode?selected:undefined} type="radio" name="first-use-access" value={mode}
          checked={!uncertain&&current===mode} disabled={busy||uncertain}
          onChange={()=>{restore.current=true;choose(mode)}}/>
        <span><strong>{modeLabels[mode]}</strong>
          <span>{t(mode==='full-access'?'fullAccessWarning':'askForApprovalHint')}</span>
        </span>
      </label>)}
    </div>
    {issue&&requested&&<Recovery><div ref={notice} className="guide-save-failure guide-access-failure" data-outcome={issue.outcome}>
      <Notice tone="warn" actions={<>
        {!changed&&<Button size="sm" loading={busy} onClick={()=>{restore.current=true;retry()}}>
          {uncertain?t('guideAccessVerify'):t('guideAccessApply',modeLabels[requested])}
        </Button>}
        <Button variant="ghost" size="sm" disabled={busy} onClick={()=>show(true)}>{t('tabDetails')}</Button>
        {!uncertain&&<Button size="sm" variant="ghost" disabled={busy} onClick={()=>{accept();selected.current?.focus()}}>
          {t('guideAccessKeep',modeLabels[current])}
        </Button>}
      </>}>
        <p role="status">{t(uncertain?'guideAccessUnknown':changed?'guideAccessChanged':'guideAccessRefused',
        modeLabels[requested],modeLabels[current])}</p>
      </Notice>
      {details&&<Details issue={issue} close={()=>show(false)}/>}
    </div></Recovery>}
  </>
}
