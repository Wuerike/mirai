import { useEffect,useRef,useState,useSyncExternalStore } from 'react'
import { providerNames } from '@mirai/contracts'
import { Button } from '../../ui'
import { modeLabels } from '../../sessions/AccessModePicker'
import { t } from '../../settings/text'
import { clock, formats } from '../../ui/format'
import type { Session } from '../../navigation'
import type {ActionReport} from '../../tabs/tabRecovery'
import { Footer, PanelLoading, RefreshButton } from './PanelLayout'
import {statusController,statusDiagnostic,statusFailure} from './statusRecovery'
import {StatusIssue} from './StatusIssue'

export function StatusPanel({session}: {session: Session}) {
  const provider=session.provider??'claude'
  const codex=provider==='codex'
  const [controller]=useState(()=>statusController(session.target,provider,req=>window.mirai!.command(req)))
  const snapshot=useSyncExternalStore(controller.subscribe,controller.snapshot)
  const native=snapshot['status.read'],quota=snapshot['usage.read']
  const busy=!!(native.busy||quota.busy)
  const info=native.value
  const usage=quota.value
  const model=session.modelLabel??session.model??info?.model??t(codex?'unavailable':'defaultModel')
  const effort=session.effort??info?.effort
  const access=modeLabels[session.accessMode]
  const nativeId=info?.threadId
  const context=info?.tokens??session.context
  const refreshRef=useRef<HTMLDivElement>(null)
  const [copyIssue,setCopyIssue]=useState<ActionReport>()
  const [copied,setCopied]=useState(false)
  const [copying,setCopying]=useState(false)
  useEffect(()=>{controller.refresh();return controller.stop},[controller])
  const restore=()=>requestAnimationFrame(()=>{
    if(document.activeElement===document.body)refreshRef.current?.parentElement?.querySelector<HTMLButtonElement>('footer button')?.focus()
  })
  function resetCopy(){
    setCopied(false)
    setCopyIssue(undefined)
  }
  function retry(source:'status.read'|'usage.read'){
    resetCopy()
    void controller.read(source).then(restore)
  }
  const percentFormat = new Intl.NumberFormat(formats().numbers.resolvedOptions().locale,{style:'percent'})
  const percent = (ratio:number) => percentFormat.format(Math.min(1,Math.max(0,ratio)))
  const count = (value:number) => formats().numbers.format(value)
  const account=info?.account==='chatgpt'?'ChatGPT':info?.account==='apiKey'?'API key':t('unavailable')
  const backend=!codex?providerNames[provider]:info?.version?'Codex CLI '+info.version+' · ACP':'Codex · ACP'
  async function copy(){
    if(copying)return
    setCopying(true)
    setCopied(false)
    try{
      await navigator.clipboard.writeText(statusDiagnostic(provider,snapshot))
      setCopied(true)
      setCopyIssue(undefined)
    }catch{
      setCopyIssue(statusFailure(provider,'clipboard.writeText','clipboardUnavailable',copyIssue))
    }finally{setCopying(false);restore()}
  }
  return <>
    <div ref={refreshRef} className="agent-status-grid">
      <section><h3>{t('session')}</h3><small>{t(session.running?'composerStatusActive':'composerStatusIdle')}</small>
        {native.issue&&<StatusIssue issue={native.issue} stale={native.stale} busy={native.busy} recover={()=>retry('status.read')}/>}
        {native.busy&&!info&&<PanelLoading/>}
        {native.updated!==undefined&&<small className="status-time">{t('readOn')} {clock(native.updated)}</small>}
        <dl className="agent-facts">
          <dt>{t('model')}</dt><dd>{model}{effort&&' · '+effort}</dd>
          <dt>{t('composerStatusActiveAccess')}</dt><dd>{access}</dd>
          {session.nextAccessMode && <><dt>{t('composerStatusNextAccess')}</dt><dd>{modeLabels[session.nextAccessMode]}</dd></>}
          <dt>{t('composerStatusDirectory')}</dt><dd><code>{info?.cwd||session.cwd||t('unavailable')}</code></dd>
          {codex&&<><dt>{t('session')} Codex</dt>
          <dd>{nativeId?<code title={nativeId}>{nativeId}</code>:t('unavailable')}</dd></>}
          <dt>{t(codex?'composerStatusBackend':'agent')}</dt><dd>{backend}</dd>
          {codex&&<><dt>{t('composerStatusAccount')}</dt><dd>{account}</dd></>}
        </dl>
      </section>
      <section><h3>{t('composerStatusUsage')}</h3>
        {quota.issue&&<StatusIssue issue={quota.issue} stale={quota.stale} busy={quota.busy} recover={()=>retry('usage.read')}/>}
        {quota.busy&&!usage&&<PanelLoading/>}
        {quota.updated!==undefined&&<small className="status-time">{t('readOn')} {clock(quota.updated)}</small>}
        <div className="agent-readings">
          <div className="agent-metric agent-context"><strong>{t('context')}</strong>
            {context?.window ? <><span>{t('composerStatusFree',percent(1-context.used/context.window))}</span>
              <progress aria-label={t('context')} value={context.used} max={context.window}/>
              <small>{t('composerStatusTokens',count(context.used),count(context.window))}</small></> :
              <small>{context ? count(context.used)+' tokens' : t('composerStatusNoContext')}</small>}
          </div>
          {usage?.windows.map(item => <div className="agent-metric" key={item.label+item.resetsAt}>
            <strong>{item.label}</strong><span>{t('composerStatusFree',percent(1-item.percent/100))}</span>
            <progress aria-label={item.label} value={item.percent} max={100}/>
            {item.resetsAt!==undefined && <small>{t('resetsOn')} {new Date(item.resetsAt).toLocaleString(formats().numbers.resolvedOptions().locale)}</small>}
          </div>)}
          {usage?.balances.map(item => <div className="agent-metric" key={item.label+item.unit}><strong>{item.label}</strong>
            <span>{item.value} {item.unit==='credits'?t('credits'):item.unit}</span></div>)}
          {usage===null&&!quota.busy&&<p className="agent-note" data-quota-empty>{t('statusNoQuota')}</p>}
        </div>
      </section>
    </div>
    {copyIssue&&<StatusIssue issue={copyIssue} busy={copying} recover={()=>void copy()}/>}
    <Footer message={busy?t('refreshing'):copied?t('copied'):undefined}>
      <RefreshButton busy={busy||copying} retry={false} onClick={()=>{resetCopy();controller.refresh()}}/>
      <Button data-status-copy disabled={busy} aria-disabled={copying} onClick={()=>void copy()}>{t('copyDiagnostics')}</Button>
    </Footer>
  </>
}
