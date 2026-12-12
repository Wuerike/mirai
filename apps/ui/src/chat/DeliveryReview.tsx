import { t } from '../settings/text'
import { command, type Event, type Target } from '@mirai/contracts'
import { Notice } from '../ui/Page'
import { useAction } from '../ui/useAction'

export function DeliveryReview({ delivery, messages, current, title, approved, connected, onRefresh }: {
  delivery: Event; messages: Event[]; current: Target; title:string; approved: Target; connected: boolean; onRefresh: () => void
}) {
  const { busy, error, run } = useAction()
  const reset = delivery.target.conversationId !== current.conversationId
  const changed = approved.conversationId !== current.conversationId
  const decide = (decision: 'received' | 'resend') => void run(() => window.mirai!.command(command('delivery.decide', delivery.target, {
    delegationId: delivery.payload.delegationId, decision, ...(decision === 'resend' ? { destination: approved } : {}) })))
  return <Notice tone="warn" className="delivery-review" title={t("Entrega incerta")} label={t("Conferência da entrega")} actions={<>
      <button type="button" disabled={!connected || busy} onClick={() => decide('received')}>{t("Já recebi o resultado")}</button>
      {changed ? <button type="button" className="primary" disabled={busy} onClick={onRefresh}>{t("Conferir novo destino")}</button> :
        <button type="button" className="primary" disabled={!connected || busy} onClick={() => decide('resend')}>{reset ? t("Reenviar à conversa atual") : t("Autorizar reenvio")}</button>}
    </>}>
    <p>{t("Não dá para saber se")} <strong>{title}</strong> {t("recebeu a tarefa delegada. Confira as mensagens abaixo antes de decidir.")}</p>
    <section className="delivery-log" aria-label={t("Histórico do destino original")} role="log">{messages.map(event =>
      <article key={event.sequence}><strong>{event.payload.role === 'user' ? t("Você") : 'Claude'}</strong><p>{String(event.payload.text)}</p></article>)}</section>
    {reset && <p className="field-hint">{t("A conversa desta sessão foi reiniciada depois da tentativa; o reenvio vai para a conversa atual.")}</p>}
    {changed && <p role="status">{t("A conversa mudou desde a abertura da conferência.")}</p>}
    {error && <p role="alert">{error}</p>}
  </Notice>
}
