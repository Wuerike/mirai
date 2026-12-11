import { useState } from 'react'
import { command } from '@mirai/contracts'
import { Icon } from '../Icon'
import type { Session } from '../navigation'
import { MessageImages } from './Attachments'

/** Messages waiting for the next turn, above the composer; the next one stands out. */
export function QueueCards({ session, connected }: { session: Session; connected: boolean }) {
  const [error, setError] = useState('')
  const { items, paused } = session.queue
  if (!items.length) return null
  async function run(action: string, payload = {}) {
    setError('')
    try { await window.mirai!.command(command(action, session.target, payload)) }
    catch (err) { setError(String(err)) }
  }
  return <section className="queue" aria-label="Na fila">
    {paused && <p className="queue-paused">Fila pausada · <button type="button" className="ghost-button" disabled={!connected} onClick={() => void run('chat.queue.resume')}>Retomar</button></p>}
    {items.map((item, index) => <article key={item.id} className={index ? 'queue-card' : 'queue-card next'}>
      <header><span className="queue-label">Na fila</span><span className="queue-actions">
        <button type="button" className="ghost-button" disabled={!connected} onClick={() => void run('chat.queue.sendNow', { id: item.id })}>Enviar agora</button>
        <button type="button" className="ghost-button" aria-label="Remover da fila" title="Remover da fila" disabled={!connected}
          onClick={() => void run('chat.queue.remove', { id: item.id })}><Icon name="x"/></button>
      </span></header>
      <MessageImages attachments={item.attachments} target={session.target}/>
      {item.text && <p>{item.text}</p>}
    </article>)}
    {error && <p className="composer-error" role="alert">{error}</p>}
  </section>
}
