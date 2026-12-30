import { Button, Recovery } from '../ui'
import {useRetryDeadline} from './useRetryDeadline'
import { useEffect,useRef,useState,useSyncExternalStore } from 'react'
import { Icon } from '../Icon'
import { t } from '../settings/text'
import {SettingsGroup,SettingsRow} from '../settings/SettingsRow'
import {checkController} from './checkRecovery'
import { UpdateDetails,useUpdateActions } from './UpdateDetails'
import {UpdateCheckIssue} from './UpdateCheckIssue'

export function UpdateSettings() {
  const [controller]=useState(()=>checkController(()=>window.mirai?.updates))
  const {state:input,busy:loading,issue,missing}=useSyncExternalStore(controller.subscribe,controller.get)
  const {action,current:state}=useUpdateActions(input)
  const [hidden,setHidden] = useState<string>()
  const recoveryAction=useRef<HTMLButtonElement>(null)
  const owner=useRef<HTMLElement>(null)
  const limited=useRetryDeadline(state?.retryAt)
  useEffect(()=>{
    void controller.load()
    return controller.stop
  },[controller])
  const busy=!!loading||state?.checkState==='checking'
  async function check(){
    setHidden(undefined)
    await controller.check()
    requestAnimationFrame(()=>{
      if(document.activeElement!==document.body)return
      const section=owner.current
      const button=(!recoveryAction.current?.disabled?recoveryAction.current:null)??
        section?.querySelector<HTMLElement>('[data-update-check]:enabled')
      if(button)button.focus()
      else section?.focus()
    })
  }
  const notice=issue&&<UpdateCheckIssue actionRef={recoveryAction} issue={issue} recover={()=>void check()} busy={busy||state?.preparing}
    limited={limited} retryAt={state?.retryAt}/>
  if(!state)return <section ref={owner} className="update-settings" id="update-settings" tabIndex={-1} aria-label={t('updateTitle')}
   data-state={missing?'missing':issue?'error':'loading'}>
   {notice??<p role="status" className="field-hint">{t(missing?'updatePackaged':'loading')}</p>}
  </section>
  const {attempt,checkState,offer,installed}=state
  const status = busy ? t('updateChecking') : !issue&&checkState==='current'?t('updateCurrent'):undefined
  const details = action.issue || (offer&&(!issue&&!busy||state.downloadState!=='idle')) || (attempt && attempt.result!=='success')
  return <section ref={owner} className="update-settings" data-state={busy?'checking':issue&&checkState!=='unavailable'?'error':checkState}
   id="update-settings" tabIndex={-1} aria-label={t('updateTitle')}>
    <SettingsGroup title={t('updateTitle')}>
      <SettingsRow title={t('updateInstalled',installed)} description={t('updateAutomatic')}>
        <Button data-update-check disabled={limited || busy || state.preparing} onClick={check}>
          {t('updateManual')}
        </Button>
      </SettingsRow>
    </SettingsGroup>
    {notice&&<Recovery>{notice}</Recovery>}
    {status && <p role="status">{status}</p>}
    {attempt?.result==='success' && attempt.version===installed &&
      <p role="status" className="update-success"><Icon name="checkCircle"/>{t('updateSuccess',installed)}</p>}
    {details && (!action.issue && hidden && hidden===offer?.offerId ?
      <Button data-show-offer onClick={()=>setHidden(undefined)}>{t('updateShow')}</Button> :
      <UpdateDetails state={state} dismiss={()=>setHidden(offer?.offerId)}/>)}
  </section>
}
