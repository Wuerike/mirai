import { useLayoutEffect, useId, useRef, useState } from 'react'
import { RecoveryLayer, Recovery, Button, Dialog, DialogFooter, IconButton, Notice } from '../ui'
import { Icon } from '../Icon'
import { locale } from '../settings/locale'
import { t } from '../settings/text'
import {diagnostics,type DiagnosticStage} from './diagnostics'
import { tabGuidance, type RecoveryPanel, type TabIssue, type ActionReport } from './tabRecovery'

export type RecoveryActions={
  issues:TabIssue[]; connected:boolean
  reveal?:(panel:RecoveryPanel)=>void
  retry:(issue:TabIssue)=>Promise<void>
  accept:(issue:TabIssue)=>void
}

function message({intent,tab,outcome,retryLayout}:TabIssue,hasHint:boolean){
  const name=tab?.kind==='file' && tab.path.split(/[\\/]/).at(-1)
  if(intent==='openTab'){
    if(outcome==='unknown')return t('tabOpenUnknown')
    return t(tab?.kind==='terminal'?'tabOpenTerminalFailed':tab?.kind==='session'?'tabOpenSessionFailed':'tabOpenUntitledFailed')
  }
  if(intent==='loadDrafts')return t('tabsDraftListFailed')
  if(intent==='moveTab'||intent==='splitPane'||intent==='resizePane'||intent==='resetPanes'){
    if(outcome==='unknown')return t('paneChangeUnknown')
    const action=t(intent==='moveTab'?'paneMoveFailed':intent==='splitPane'?'paneSplitFailed':
      intent==='resizePane'?'paneResizeFailed':'paneResetFailed')
    return action+' '+t(retryLayout?'paneReview':'paneChanged')
  }
  if(intent==='loadTabs')return t('tabLoadFailed')
  if(intent==='editTabs')return t(hasHint?'tabsReviewKeep':'tabChangeFailed')
  if(outcome==='unavailable' && !hasHint)return t(tab?.kind==='file'?'tabFileGone':'tabUnavailable')
  if(outcome==='unknown')return intent==='reopenTab' ? t('tabReopenUnknown') :
    name ? t('tabCloseUnknown',name) : t('tabCloseUnknownGeneric')
  return intent==='closeTab' ? name ? t('tabCloseFailed',name) : t('tabCloseGeneric') :
    name ? t('tabReopenFailed',name) : t('tabReopenGeneric')
}

export function Details({issue,close,stage,related}:{stage?:DiagnosticStage;issue:TabIssue|ActionReport;related?:ActionReport[];close:()=>void}){
  const text=useRef<HTMLPreElement>(null)
  const [status,setStatus]=useState<'copied'|'tabCopyFailed'>()
  const [summary]=useState(()=>{
    const confirmed=issue.attempts.findLast(attempt=>attempt.result==='ok')
    const subject=stage?t(`diagnosticStage${stage[0].toUpperCase()}${stage.slice(1)}` as `diagnosticStage${Capitalize<DiagnosticStage>}`):issue.operation
    if(issue.outcome==='unknown')return t('diagnosticUnknown',subject)
    return confirmed?t('diagnosticConfirmed',subject,confirmed.operation):t('diagnosticPreview',subject)
  })
  const [preview]=useState(()=>diagnostics(related?.length?[issue,...related]:issue,locale(),/Win/.test(navigator.platform)?'win32':
    /Mac/.test(navigator.platform)?'darwin':'linux',t('tabDiagnosticRequest'),stage))
  async function copy(){
    try{await navigator.clipboard.writeText(preview);setStatus('copied')}
    catch{setStatus('tabCopyFailed')}
  }
  return <Dialog className="diagnostic-dialog" label={t('shortcutDiagnostic')} onClose={close}>
    <h2>{t('shortcutDiagnostic')}</h2>
    <p className="diagnostic-status" data-result={status} role={status?'status':undefined}>
      {status&&<Icon name={status==='copied'?'checkCircle':'errorOctagon'}/>}
      {status?t(status):summary}
    </p>
    <pre ref={text} className="tab-diagnostics">{preview}</pre>
    <DialogFooter>
      <Button onClick={close}>{t('cancel')}</Button>
      <Button variant="primary" onMouseDown={event=>{
        // The browser clears the selection on mouse down, before copy can fail.
        const selection=document.getSelection()
        if(event.button===0&&selection&&!selection.isCollapsed&&text.current?.contains(selection.anchorNode))event.preventDefault()
      }} onClick={()=>void copy()}>{t('copyDiagnostics')}</Button>
    </DialogFooter>
  </Dialog>
}

function Item({issue,actions}:{issue:TabIssue;actions:RecoveryActions}){
  const [busy,setBusy]=useState(false)
  const [details,show]=useState(false)
  const {panel,hint}=tabGuidance(issue)
  const effect=message(issue,!!hint)
  const reading=issue.intent==='loadTabs'||issue.intent==='loadDrafts'
  const verify=issue.outcome==='unknown' && !reading
  const retry=verify || reading || issue.intent==='openTab' || issue.retryLayout || issue.outcome!=='unavailable' && issue.key &&
    ['serviceDisconnected','environmentUnavailable','gitStatus','ENOSPC','ETIMEDOUT','ECONNRESET','EBUSY','tabRevisionChanged'].includes(issue.cause)
  return <Notice tone="error" actions={<>
    {panel && actions.reveal && <Button onClick={()=>actions.reveal?.(panel)}>
      {t(panel==='files'?'tabsShowFiles':panel==='changes'?'tabsShowChanges':'tabsShowNavigation')}
    </Button>}
    {retry && <Button aria-busy={busy} aria-disabled={busy||undefined} disabled={!actions.connected} onClick={()=>{
      if(busy)return
      setBusy(true)
      void actions.retry(issue).finally(()=>setBusy(false))
    }}>{t(busy?'loading':verify?'tabCheck':'tryAgain')}</Button>}
    <Button variant="ghost" data-recovery-action="details" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    {!verify && !reading && <Button variant="ghost" data-recovery-action="accept" disabled={busy}
      onClick={()=>actions.accept(issue)}>{t('tabAccept')}</Button>}
  </>}>
    <div role="status" aria-atomic="true">{effect && <div>{effect}</div>}{hint && <div>{t(hint)}</div>}</div>
    {details && <Details issue={issue} close={()=>show(false)}/>}
  </Notice>
}

export function TabRecoveryNotice({actions,inline=false,side=false,shared=false}:{actions:RecoveryActions;inline?:boolean;side?:boolean;shared?:boolean}){
  const panelId=useId()
  const trigger=useRef<HTMLButtonElement>(null)
  const stripNotice=useRef<HTMLDivElement>(null)
  const focused=useRef<{element:HTMLElement;index:number}>(null)
  const [hidden,hide]=useState<number>()
  const latest=actions.issues.at(-1)?.id
  const expanded=inline || latest!==hidden
  useLayoutEffect(()=>{
    const panel=stripNotice.current,previous=focused.current
    if(!panel||!previous||previous.element.isConnected)return
    focused.current=null
    if(document.activeElement!==document.body)return
    const notices=panel.querySelectorAll('.tab-issues > .notice')
    const next=notices[Math.min(previous.index,notices.length-1)]
    const strip=panel.closest('.workspace-tabs')
    const target=next?.querySelector<HTMLElement>('button:enabled:not([aria-disabled=true])')??trigger.current??
      strip?.querySelector<HTMLElement>('[role=tab][aria-selected=true]')??
      strip?.querySelector<HTMLElement>('button[aria-haspopup=menu]:enabled')
    target?.focus({preventScroll:true})
  })
  const items=actions.issues.map(issue=><Item key={issue.id} issue={issue} actions={actions}/>)
  if(side)return items.length ? <RecoveryLayer inherit={shared}>{actions.issues.map(issue=><Recovery key={issue.id}><section className="tab-side-issues" aria-label={t('tabIssueTitle')} data-density="compact"><Item issue={issue} actions={actions}/></section></Recovery>)}</RecoveryLayer> : null
  if(inline)return <div className="tab-load-error">{items}</div>
  return <div className="tab-recovery" ref={stripNotice} onFocusCapture={event=>{
    const item=event.target.closest('.notice')
    const index=item?Array.from(event.currentTarget.querySelectorAll('.tab-issues > .notice')).indexOf(item):-1
    focused.current={element:event.target,index}
  }} onBlurCapture={event=>{
    if(event.relatedTarget)focused.current=null
  }}>
    {latest!==undefined && <>
      <IconButton ref={trigger} icon="errorOctagon" aria-controls={expanded?panelId:undefined} label={t('tabIssueTitle')} aria-expanded={expanded}
        onClick={()=>hide(expanded?latest:undefined)}/>
      {expanded && <section id={panelId} aria-label={t('tabIssueTitle')} className="tab-issues" onKeyDown={event=>{
        if(event.key==='Escape'&&!event.defaultPrevented&&!event.nativeEvent.isComposing&&!event.currentTarget.querySelector('dialog')){
          event.preventDefault()
          event.stopPropagation()
          hide(latest)
          trigger.current?.focus()
        }
      }}>{items}</section>}
    </>}
  </div>
}
