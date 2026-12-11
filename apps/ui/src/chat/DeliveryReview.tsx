import { useState } from 'react'
import { command, type Event, type Target } from '@mirai/contracts'

export function DeliveryReview({ delivery, messages, current, title, approved, connected, onRefresh }: {
  delivery: Event; messages: Event[]; current: Target; title:string; approved: Target; connected: boolean; onRefresh: () => void
}) {
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const reset = delivery.target.conversationId !== current.conversationId
  const changed = approved.conversationId !== current.conversationId
  async function decide(decision: 'received' | 'resend') {
    setBusy(true); setError('')
    try {
      await window.mirai!.command(command('delivery.decide',delivery.target,{delegationId:delivery.payload.delegationId,decision,
        ...(decision === 'resend' ? {destination:approved} : {})}))
    } catch (err) {setError(String(err))} finally {setBusy(false)}
  }
  return <section className="review" aria-label="Conferência da entrega">
    <h3>Entrega incerta</h3>
    <p>Sessão de destino: {title}. Conversa da tentativa: {delivery.target.conversationId}</p>
    <section aria-label="Histórico do destino original" role="log">{messages.map(event=>
      <article key={event.sequence}><strong>{event.payload.role==='user'?'Você':'Claude'}</strong><div>{String(event.payload.text)}</div></article>)}</section>
    {reset && <p>O reenvio será dirigido à conversa atual da sessão: {current.conversationId}</p>}
    {changed && <p role="status">A conversa mudou desde a abertura da conferência.</p>}
    {error && <p role="alert">{error}</p>}
    <button type="button" disabled={!connected || busy} onClick={()=>void decide('received')}>Já recebi o resultado</button>
    {changed ? <button type="button" disabled={busy} onClick={onRefresh}>Conferir novo destino</button> :
      <button type="button" disabled={!connected || busy} onClick={()=>void decide('resend')}>{reset ? 'Reenviar à conversa atual' : 'Autorizar reenvio'}</button>}
  </section>
}
