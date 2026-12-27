import { useCallback, useRef, useState } from 'react'
import { command, isEffortLevel, isRecord, providerNames, type Data, type SubscriptionUsage } from '@mirai/contracts'
import { Button } from '../../ui'
import { modeLabels } from '../../sessions/AccessModePicker'
import { t } from '../../settings/text'
import { clock, formats } from '../../ui/format'
import { errorText } from '../../ui/useAction'
import type { Session } from '../../navigation'
import { requestCodex } from '../useCodexComposer'
import { Footer, PanelLoading, RefreshButton } from './PanelLayout'
import { useSnapshot } from './useSnapshot'

export function StatusPanel({session}: {session: Session}) {
  const provider=session.provider??'claude'
  const codex=provider==='codex'
  const target = useRef(session.target)
  target.current = session.target
  const load = useCallback(async () => {
    const [info, usage] = await Promise.allSettled([
      codex?requestCodex(target.current,'status.read'):Promise.resolve<Data>({}),
      window.mirai!.command(command('usage.read',target.current,{provider})),
    ])
    return {info:info.status==='fulfilled'?info.value:undefined,
      error:info.status==='rejected'?errorText(info.reason):undefined,
      usage:usage.status==='fulfilled'?usage.value.subscription:undefined, updated:Date.now()}
  }, [codex,provider])
  const snapshot = useSnapshot(load)
  const initialLoading = snapshot.busy && !snapshot.value
  const info = isRecord(snapshot.value?.info) ? snapshot.value.info : {}
  const usage = snapshot.value?.usage as SubscriptionUsage | undefined | null
  const model = session.modelLabel ?? session.model ?? (typeof info.model==='string'?info.model:t(codex?'unavailable':'defaultModel'))
  const effort = session.effort ?? (isEffortLevel(info.effort)?info.effort:undefined)
  const access = modeLabels[session.accessMode]
  const nativeId = typeof info.threadId==='string'?info.threadId:undefined
  const currentUsage=isRecord(info.contextUsage)?info.contextUsage:undefined
  const context = typeof currentUsage?.used==='number'?{used:currentUsage.used,
    window:typeof currentUsage.window==='number'?currentUsage.window:undefined}:session.context
  const percentFormat = new Intl.NumberFormat(formats().numbers.resolvedOptions().locale,{style:'percent'})
  const percent = (ratio:number) => percentFormat.format(Math.min(1,Math.max(0,ratio)))
  const count = (value:number) => formats().numbers.format(value)
  const account = info.account==='chatgpt'?'ChatGPT':info.account==='apiKey'?'API key':typeof info.account==='string'?info.account:t('unavailable')
  const [copied,setCopied] = useState(false)
  const backend = !codex?providerNames[provider]:typeof info.version==='string'?'Codex CLI '+info.version+' · ACP':'Codex · ACP'
  function copy() {
    const details = [backend,model,access,
      ...(context ? [t('context')+' · '+count(context.used)+(context.window?' / '+count(context.window):'')] : []),
      ...(usage?.windows??[]).map(item => item.label+' · '+t('composerStatusFree',percent(1-item.percent/100)))]
    void navigator.clipboard.writeText(details.join('\n')).then(() => setCopied(true))
  }
  return <>
    {(snapshot.error || typeof snapshot.value?.error==='string') && <p className="agent-note" role="alert">{snapshot.error||String(snapshot.value?.error)}</p>}
    {initialLoading ? <PanelLoading/> : snapshot.value && <div className="agent-status-grid">
      <section><h3>{t('session')}</h3><small>{t(session.running?'composerStatusActive':'composerStatusIdle')}</small>
        <dl className="agent-facts">
          <dt>{t('model')}</dt><dd>{model}{effort&&' · '+effort}</dd>
          <dt>{t('composerStatusActiveAccess')}</dt><dd>{access}</dd>
          {session.nextAccessMode && <><dt>{t('composerStatusNextAccess')}</dt><dd>{modeLabels[session.nextAccessMode]}</dd></>}
          <dt>{t('composerStatusDirectory')}</dt><dd><code>{String(info.cwd||session.cwd||t('unavailable'))}</code></dd>
          {codex&&<><dt>{t('session')} Codex</dt>
          <dd>{nativeId?<code title={nativeId}>{nativeId}</code>:t('unavailable')}</dd></>}
          <dt>{t(codex?'composerStatusBackend':'agent')}</dt><dd>{backend}</dd>
          {codex&&<><dt>{t('composerStatusAccount')}</dt><dd>{account}</dd></>}
        </dl>
      </section>
      <section><h3>{t('composerStatusUsage')}</h3>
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
          {usage?.status==='stale' && <small>{t('outOfDate')}</small>}
          {!usage?.windows.length && !usage?.balances.length && <p className="agent-note">{t('composerStatusNoQuota')}</p>}
        </div>
      </section>
    </div>}
    <Footer message={initialLoading ? undefined : snapshot.busy ? t('refreshing') :
      typeof snapshot.value?.updated==='number' ? t('readOn')+' '+clock(snapshot.value.updated) : undefined}>
      <RefreshButton busy={snapshot.busy} retry={!!(snapshot.error||snapshot.value?.error)} onClick={() => {setCopied(false);void snapshot.refresh()}}/>
      <Button disabled={!snapshot.value} onClick={copy}>{t(copied?'copied':'copyDiagnostics')}</Button>
    </Footer>
  </>
}
