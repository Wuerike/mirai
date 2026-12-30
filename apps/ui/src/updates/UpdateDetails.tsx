import { Recovery, MiraiMark, Button, IconButton } from '../ui'
import {useRetryDeadline} from './useRetryDeadline'
import type { UpdateSnapshot } from '@mirai/contracts'
import {useRef,useSyncExternalStore} from 'react'
import {updateActions,updateFailure} from './actionRecovery'
import {UpdateActionIssue} from './UpdateActionIssue'
import { Icon } from '../Icon'
import { locale } from '../settings/locale'
import { t } from '../settings/text'
import { updateView } from './model'
import './updates.css'

type Props = {
  state:UpdateSnapshot
  dismiss:() => void
  panel?:boolean
}

const actions=updateActions(()=>window.mirai!.updates!)
export function useUpdateActions(input?:UpdateSnapshot){
 const action=useSyncExternalStore(actions.subscribe,actions.get)
 return {action,current:input&&actions.current(input)}
}
export function UpdateDetails({state:input,dismiss,panel}:Props) {
  const {action:task,current}=useUpdateActions(input)
  const state=current??input
  const recoveryAction=useRef<HTMLButtonElement>(null)
  const content=useRef<HTMLDivElement>(null)
  const issue=task.issue??updateFailure(state)
  useRetryDeadline(state.retryAt)
  const view = updateView(state,locale())
  async function run(job:Promise<void>|void){
    await job
    requestAnimationFrame(()=>{
      const area=content.current
      if(!area||document.activeElement!==document.body&&!area.querySelector('[data-panel-focus]:focus'))return
      const next=recoveryAction.current??area.querySelector<HTMLElement>('.actions button:enabled')??area
      next.focus()
    })
  }
  const controls = view.buttons.map(({label,action,disabled}) => {
    const primary = action==='install' || action==='download' || action==='retry'
    const variant = primary ? 'primary' : action==='notes' ? 'link' : action==='defer' ? 'ghost' : undefined
    const invoke = () => {
      if (action==='close')return dismiss()
      void run(actions.invoke(state,action))
    }
    const blocked=action!=='close'&&!actions.allowed(state,action)
    return <Button key={action} data-update-action={action} variant={variant} disabled={disabled||blocked} onClick={invoke}>
      {label}{action==='notes' && <Icon name="external"/>}
    </Button>
  })
  return <div className="update-details" ref={content} tabIndex={-1}>
    <header>
      <MiraiMark size={40}/>
      <div><h2 aria-live="polite">{view.title}</h2>{panel && <p>{view.installed}</p>}</div>
      {panel && <IconButton data-panel-focus icon="close" label={t('close')} onClick={dismiss}/>}
    </header>
    <div className="update-body">
    {view.file && <p className="update-file">{view.file}</p>}
    {view.progress && <>
      <p><strong>{view.percent}%</strong> {view.progress}</p>
      <progress aria-label={view.title} aria-valuetext={view.progress} max={state.offer!.size} value={state.received}/>
    </>}
    {issue&&<Recovery local={panel}><UpdateActionIssue actionRef={recoveryAction} issue={issue} message={task.issue?undefined:view.error} busy={task.busy}
      recover={()=>void run(actions.recover())} review={()=>void run(actions.finishReview())}/></Recovery>}
    {view.warning && <p role="status" className="attention-text"><Icon name="alert"/>{view.warning}</p>}
    {view.verified && <p role="status"><Icon name="checkCircle"/>{t('updateVerified')}</p>}
    {view.hint && <p>{view.hint}</p>}
    </div>
    {controls.length>0 && <div className="actions">{controls}</div>}
  </div>
}
