import { useState } from 'react'
import { formatMessage, isProviderName, providerNames, type SessionViewConfirmation, type SessionViewStatus } from '@mirai/contracts'
import { locale } from '../settings/locale'
import { t } from '../settings/text'
import { ConfirmDialog } from '../ui/Dialog'
import { useAction } from '../ui/useAction'

export function SessionView({status,onTerminal,onChat,requested,dismissRequested}:{
  status:SessionViewStatus
  onTerminal:(confirmation:SessionViewConfirmation)=>Promise<void>
  onChat:()=>Promise<void>
  requested?:SessionViewConfirmation
  dismissRequested?:()=>void
}) {
  const [manual,setManual]=useState<SessionViewConfirmation>()
  const confirmation=requested?.provider===status.provider ? requested : manual
  function dismiss(){setManual(undefined);dismissRequested?.()}
  const {busy,error,run}=useAction()
  const {view,phase,issue}=status
  const progress=phase==='opening' ? t('openingTerminal')
    : phase==='returning'&&!issue ? t('restoringSessionChat') : undefined
  const problem=error || (issue&&formatMessage(issue,locale()))
  const name=confirmation&&(isProviderName(confirmation.provider) ? providerNames[confirmation.provider] : confirmation.provider)
  return <div className="session-view">
    <fieldset className="session-view-actions">
      <legend className="sr-only">{t('sessionView')}</legend>
      <button type="button" data-view="chat" aria-pressed={view==='chat'}
        disabled={busy||!status.canReturnToChat} onClick={()=>void run(onChat)}>{t('sessionChatView')}</button>
      <button type="button" data-view="terminal" aria-pressed={view==='terminal'}
        disabled={busy||!status.canOpenTerminal} onClick={()=>setManual(status.confirmation)}>{t('sessionTerminalView')}</button>
    </fieldset>
    {(problem||progress)&&<p role={error||phase==='returning'&&issue ? 'alert' : 'status'}>{problem||progress}</p>}
    {confirmation&&<ConfirmDialog title={t('openAgentTerminal')} confirm={t('sessionTerminalView')}
      busy={busy||!status.canOpenTerminal||status.provider!==confirmation.provider} onClose={dismiss}
      onConfirm={()=>{
        dismiss()
        void run(()=>onTerminal(confirmation))
      }}>
      <p>{t('agentTerminalNativePolicy',name)}</p>
    </ConfirmDialog>}
  </div>
}
