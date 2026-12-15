import { t } from '../settings/text'
import { command, type Event, type Target } from '@mirai/contracts'
import { Notice } from '../ui/Page'
import { useAction } from '../ui/useAction'

export function DeliveryReview({ delivery, messages, current, title, approved, connected, canExecute, onRefresh }: {
  delivery: Event; messages: Event[]; current: Target; title:string; approved: Target; connected: boolean; canExecute:boolean; onRefresh: () => void
}) {
  const { busy, error, run } = useAction()
  const reset = delivery.target.conversationId !== current.conversationId
  const changed = approved.conversationId !== current.conversationId
  const decide = (decision: 'received' | 'resend') => void run(() => window.mirai!.command(command('delivery.decide', delivery.target, {
    delegationId: delivery.payload.delegationId, decision, ...(decision === 'resend' ? { destination: approved } : {}) })))
  return <Notice tone="warn" className="delivery-review" title={t('uncertainDelivery')} label={t('deliveryReview')} actions={<>
      <button type="button" disabled={!connected || busy} onClick={() => decide('received')}>{t('iAlreadyReceivedTheResult')}</button>
      {changed ? <button type="button" className="primary" disabled={busy} onClick={onRefresh}>{t('reviewNewDestination')}</button> :
        <button type="button" className="primary" disabled={!canExecute || busy} onClick={() => decide('resend')}>{reset ? t('resendToTheCurrentConversation') : t('authorizeResend')}</button>}
    </>}>
    <p>{t('deliveryUncertaintyPrefix')} <strong>{title}</strong> {t('deliveryUncertaintyReviewHint')}</p>
    <section className="delivery-log" aria-label={t('originalDestinationHistory')} role="log">{messages.map(event =>
      <article key={event.sequence}><strong>{event.payload.role === 'user' ? t('you') : 'Claude'}</strong><p>{String(event.payload.text)}</p></article>)}</section>
    {reset && <p className="field-hint">{t('resendAfterConversationRestartHint')}</p>}
    {changed && <p role="status">{t('conversationChangedDuringReview')}</p>}
    {error && <p role="alert">{error}</p>}
  </Notice>
}
