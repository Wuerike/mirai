import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent, type FocusEvent, type FormEvent, type KeyboardEvent } from 'react'
import { command, isRecord } from '@mirai/contracts'
import { Icon } from '../Icon'
import type { Session } from '../navigation'
import { addImages, DraftImages, encodeImages, type DraftImage } from './Attachments'
import { useComposerMenus } from './ComposerMenus'

interface Model { value: string; displayName: string; description: string }

const draftKey = (conversation: string) => `mirai.draft.${conversation}`
const fills = new EventTarget()
/** Puts `text` in the conversation's composer ("Voltar até aqui" gives the message back). */
export function fillComposer(conversation: string, text: string) {
  localStorage.setItem(draftKey(conversation), text)
  fills.dispatchEvent(new CustomEvent(conversation, { detail: text }))
}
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
export function Composer({ session, mode, connected, available, onResume }: { session: Session; mode: string; connected: boolean; available: boolean; onResume:()=>void }) {
  const conversation = session.target.conversationId ?? session.key
  const [draft, setDraft] = useState(() => localStorage.getItem(draftKey(conversation)) ?? '')
  const [error, setError] = useState('')
  const [images, setImages] = useState<DraftImage[]>([])
  const [refused, setRefused] = useState<string[]>([])
  const [caret, setCaret] = useState(0)
  const field = useRef<HTMLTextAreaElement>(null)
  const menus = useComposerMenus(session, draft, caret, (text, at) => {
    setDraft(text); setCaret(at)
    requestAnimationFrame(() => field.current?.setSelectionRange(at, at))
  })
  useEffect(() => {
    const fill = (event: globalThis.Event) => { setDraft((event as CustomEvent<string>).detail); field.current?.focus() }
    fills.addEventListener(conversation, fill)
    return () => fills.removeEventListener(conversation, fill)
  }, [conversation])
  const kept = useRef(images)
  kept.current = images
  useEffect(() => () => { for (const image of kept.current) URL.revokeObjectURL(image.url) }, [])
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
  const text = draft.trim()
  const resume=text==='/resume'
  const stopping = session.running && !text && !images.length

  function attach(files: File[]) {
    const result = addImages(images, files)
    setImages(result.images); setRefused(result.errors)
  }
  function paste(event: ClipboardEvent) {
    const files = [...event.clipboardData.files]
    if (!files.length) return
    event.preventDefault()
    attach(files)
  }
  function drop(event: DragEvent) {
    if (!event.dataTransfer.files.length) return
    event.preventDefault()
    attach([...event.dataTransfer.files])
  }
  function remove(image: DraftImage) {
    URL.revokeObjectURL(image.url)
    setImages(images.filter(i => i !== image)); setRefused([])
  }

  async function send(event?: FormEvent) {
    event?.preventDefault()
    if(resume && connected){setDraft('');onResume();return}
    if ((!text && !images.length) || !connected || !available) return
    const sent = images
    setError(''); setRefused([]); setDraft(''); setImages([])
    try {
      await window.mirai!.command(command('chat.send', session.target, { text: draft, ...(sent.length ? { images: await encodeImages(sent) } : {}) }))
      for (const image of sent) URL.revokeObjectURL(image.url)
    } catch (err) {
      setError(String(err)); setDraft(current => current || draft); setImages(current => current.length ? current : sent)
    }
  }
  async function stop() {
    setError('')
    try { await window.mirai!.command(command('chat.stop', session.target)) }
    catch (err) { setError(String(err)) }
  }
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!event.nativeEvent.isComposing && menus.keyDown(event)) { event.preventDefault(); return }
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    void send()
  }
  return <form className="chat-composer" onSubmit={send} onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() }} onDrop={drop}>
    {menus.node}
    <DraftImages images={images} remove={remove}/>
    <label className="sr-only" htmlFor="chat-message">Mensagem</label>
    <textarea id="chat-message" ref={field} rows={2} placeholder="Escreva uma mensagem…"
      value={draft} onChange={e => { setDraft(e.target.value); setCaret(e.target.selectionStart) }} onSelect={e => setCaret(e.currentTarget.selectionStart)}
      onKeyDown={keyDown} onPaste={paste}/>
    {refused.map(message => <p key={message} className="composer-error" role="alert">{message}</p>)}
    {session.status && !session.running && <span className="composer-status" role="status">{session.status}</span>}
    {error && <p className="composer-error" role="alert">{error}</p>}
    <div className="composer-bar">
      <ModelPicker session={session} disabled={!connected}/>
      <span className="composer-mode"><Icon name="terminal"/><output aria-label="Modo de acesso da sessão">{mode}</output></span>
      {session.context && <ContextRing context={session.context}/>}
      {stopping ? <button type="button" className="composer-stop" aria-label="Parar" title="Parar" disabled={!connected} onClick={() => void stop()}><span/></button>
        : <button type="submit" className="composer-send" aria-label="Enviar" title="Enviar"
           disabled={!connected || (!available && !resume) || (!text && !images.length)}><Icon name="send"/></button>}
    </div>
  </form>
}
