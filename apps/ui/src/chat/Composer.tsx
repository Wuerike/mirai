import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type FormEvent, type KeyboardEvent } from 'react'
import { command, isRecord, type Event } from '@mirai/contracts'
import { Icon } from '../Icon'
import type { Session } from '../navigation'

interface Model { value: string; displayName: string; description: string }

const draftKey = (conversation: string) => `mirai.draft.${conversation}`
const thousands = (tokens: number) => `${Math.round(tokens / 1000)} mil`

/** Context used by the last turn: a ring that turns red above 85 %, with the numbers on hover. */
function ContextRing({ context }: { context: NonNullable<Session['context']> }) {
  const share = context.window ? Math.min(1, context.used / context.window) : 0
  const label = context.window ? `${thousands(context.used)} / ${thousands(context.window)} tokens` : `${thousands(context.used)} tokens`
  const radius = 10, length = 2 * Math.PI * radius
  return <button type="button" className={`context-ring${share > .85 ? ' high' : ''}`} aria-label={`Uso de contexto: ${label}`}>
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="14" r={radius} className="context-track"/>
      <circle cx="14" cy="14" r={radius} className="context-used" strokeDasharray={`${share * length} ${length}`} transform="rotate(-90 14 14)"/>
    </svg>
    <span className="context-popover" role="tooltip">{label}<span className="context-bar"><span style={{ width: `${share * 100}%` }}/></span></span>
  </button>
}

/** Lists the models the session's Claude Code offers and marks the current one. */
function ModelPicker({ session, disabled }: { session: Session; disabled: boolean }) {
  const [open, setOpen] = useState(false)
  const [models, setModels] = useState<Model[]>()
  const [current, setCurrent] = useState<string>()
  const [error, setError] = useState('')
  const wrap = useRef<HTMLSpanElement>(null)
  const chosen = session.model ?? current ?? 'default'
  const name = models?.find(m => m.value === chosen)?.displayName ?? (chosen === 'default' ? 'Modelo padrão' : chosen)
  async function show() {
    setOpen(!open); setError('')
    if (open || models) return
    try {
      const result = await window.mirai!.command(command('chat.models', session.target))
      setModels(Array.isArray(result.models) ? result.models.filter(isRecord).map(m => ({ value: String(m.value), displayName: String(m.displayName), description: String(m.description ?? '') })) : [])
      if (typeof result.current === 'string') setCurrent(result.current)
    } catch (err) { setError(String(err)) }
  }
  async function choose(model: string) {
    setOpen(false); setError('')
    try { await window.mirai!.command(command('chat.setModel', session.target, { model })) }
    catch (err) { setError(String(err)) }
  }
  // Escape or focus leaving the picker closes the list.
  const close = { onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) },
    onBlur: (e: FocusEvent) => { if (!wrap.current?.contains(e.relatedTarget)) setOpen(false) } }
  return <span className="model-picker" ref={wrap}>
    <button type="button" className="composer-chip" aria-haspopup="listbox" aria-expanded={open} disabled={disabled} onClick={() => void show()} {...close}>{name}<Icon name="chevron"/></button>
    {open && <div className="composer-menu" role="listbox" aria-label="Modelo" {...close}>
      {!models && !error && <p className="composer-menu-note">Carregando…</p>}
      {models?.map(m => <button key={m.value} type="button" role="option" aria-selected={m.value === chosen} onClick={() => void choose(m.value)}>
        <span><strong>{m.displayName}</strong>{m.description && <small>{m.description}</small>}</span>{m.value === chosen && <Icon name="check"/>}
      </button>)}
    </div>}
    {error && <span className="composer-error" role="alert">{error}</span>}
  </span>
}

/**
 * The message field: Enter sends, Shift+Enter breaks the line, the draft survives per conversation.
 * While a turn runs and the field is empty, "Parar" takes the place of "Enviar".
 */
export function Composer({ session, mode, connected, available, question }: {
  session: Session; mode: string; connected: boolean; available: boolean; question?: Event
}) {
  const conversation = session.target.conversationId ?? session.key
  const [draft, setDraft] = useState(() => localStorage.getItem(draftKey(conversation)) ?? '')
  const [error, setError] = useState('')
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (draft) localStorage.setItem(draftKey(conversation), draft)
    else localStorage.removeItem(draftKey(conversation))
  }, [conversation, draft])
  useLayoutEffect(() => {
    const el = field.current
    if (!el) return
    el.style.height = 'auto'
    if (draft) el.style.height = `${el.scrollHeight}px`
  }, [draft])
  const questions = Array.isArray(question?.payload.questions) ? question.payload.questions.filter(isRecord) : []
  const text = draft.trim()
  const stopping = session.running && !text && !questions.length

  async function send(event?: FormEvent) {
    event?.preventDefault()
    if (!text || !connected || !available) return
    setError(''); setDraft('')
    try {
      // A pending mirai_ask question takes the message as its answer (until the question card, T22).
      await window.mirai!.command(question ? command('chat.answer', session.target, { requestId: question.payload.requestId,
        answers: Object.fromEntries(questions.map(q => [String(q.id), draft])), text: draft }) : command('chat.send', session.target, { text: draft }))
    } catch (err) { setError(String(err)); setDraft(current => current || draft) }
  }
  async function stop() {
    setError('')
    try { await window.mirai!.command(command('chat.stop', session.target)) }
    catch (err) { setError(String(err)) }
  }
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    void send()
  }
  return <form className="chat-composer" onSubmit={send}>
    {questions.map(q => <p key={String(q.id)} className="composer-question"><Icon name="chat"/>{String(q.question)}</p>)}
    <label className="sr-only" htmlFor="chat-message">Mensagem</label>
    <textarea id="chat-message" ref={field} rows={2} placeholder={questions.length ? 'Escreva a resposta…' : 'Escreva uma mensagem…'}
      value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={keyDown}/>
    {session.status && !session.running && <span className="composer-status" role="status">{session.status}</span>}
    {error && <p className="composer-error" role="alert">{error}</p>}
    <div className="composer-bar">
      <ModelPicker session={session} disabled={!connected}/>
      <span className="composer-mode"><Icon name="terminal"/><output aria-label="Modo de acesso da sessão">{mode}</output></span>
      {session.context && <ContextRing context={session.context}/>}
      {stopping ? <button type="button" className="composer-stop" aria-label="Parar" title="Parar" disabled={!connected} onClick={() => void stop()}><span/></button>
        : <button type="submit" className="composer-send" aria-label={questions.length ? 'Responder' : 'Enviar'} title={questions.length ? 'Responder' : 'Enviar'}
          disabled={!connected || !available || !text}><Icon name="send"/></button>}
    </div>
  </form>
}
