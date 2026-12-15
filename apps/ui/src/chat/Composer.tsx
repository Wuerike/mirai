import { t } from '../settings/text'
import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react'
import { accessModes, type AccessMode, type AgentInventoryState, type ProviderName, command, isRecord } from '@mirai/contracts'
import { sending, sendFailed } from './pending'
import { Icon } from '../Icon'
import { Handoff } from './Handoff'
import { sessionEffectiveAccess, type Session } from '../navigation'
import { addImages, DraftImages, encodeImages, type DraftImage } from './Attachments'
import { providerCatalogKey, useComposerMenus } from './ComposerMenus'
import { modeLabels } from '../sessions/AccessModePicker'
import { ConfirmDialog } from '../ui/Dialog'
import { MenuButton } from '../ui/Menu'
import { errorText } from '../ui/useAction'
import { draggedPaths, mentionText, pathsType } from '../explorer/rules'
import { expand, mentionParts, shorten, type Mentions } from './mentions'

interface Model { value: string; displayName: string; description: string }

const draftKey = (conversation: string) => `mirai.draft.${conversation}`
const fills = new EventTarget()
/** Puts `text` in the conversation's composer ("Voltar até aqui" gives the message back). */
export function fillComposer(conversation: string, text: string) {
  localStorage.setItem(draftKey(conversation), text)
  fills.dispatchEvent(new CustomEvent(conversation, { detail: text }))
}
/** Adds `text` at the end of the conversation's draft, a space apart ("Mencionar no chat"). */
export function appendToComposer(conversation: string, text: string) {
  const draft = localStorage.getItem(draftKey(conversation)) ?? ''
  fillComposer(conversation, draft && !/\s$/.test(draft) ? `${draft} ${text} ` : `${draft}${text} `)
}
const thousands = (tokens: number) => t('compactThousands',Math.round(tokens / 1000))

/** Context used by the last turn: a ring that turns red above 85 %; hover, focus or a click shows the numbers. */
function ContextRing({ context }: { context: NonNullable<Session['context']> }) {
  const [pinned, setPinned] = useState(false)
  const share = context.window ? Math.min(1, context.used / context.window) : 0
  const label = context.window ? `${thousands(context.used)} / ${thousands(context.window)} tokens` : `${thousands(context.used)} tokens`
  const radius = 10, length = 2 * Math.PI * radius
  return <button type="button" className={`context-ring${share > .85 ? ' high' : ''}${pinned ? ' pinned' : ''}`} aria-label={t('contextUsage', label)}
    aria-expanded={pinned} onClick={() => setPinned(!pinned)} onBlur={() => setPinned(false)}>
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="14" r={radius} className="context-track"/>
      <circle cx="14" cy="14" r={radius} className="context-used" strokeDasharray={`${share * length} ${length}`} transform="rotate(-90 14 14)"/>
    </svg>
    <span className="context-popover" role="tooltip">{label}<span className="context-bar"><span style={{ width: `${share * 100}%` }}/></span></span>
  </button>
}

/** Lists the models the session's Claude Code offers and marks the current one. */
function ModelPicker({ session, disabled }: { session: Session; disabled: boolean }) {
  const [models, setModels] = useState<Model[]>()
  const [current, setCurrent] = useState<string>()
  const [error, setError] = useState('')
  const chosen = session.model ?? current ?? 'default'
  const name = models?.find(m => m.value === chosen)?.displayName ?? (chosen === 'default' ? t('defaultModel') : chosen)
  async function load() {
    setError('')
    if (models) return
    try {
      const result = await window.mirai!.command(command('chat.models', session.target))
      setModels(Array.isArray(result.models) ? result.models.filter(isRecord).map(m => ({ value: String(m.value), displayName: String(m.displayName), description: String(m.description ?? '') })) : [])
      if (typeof result.current === 'string') setCurrent(result.current)
    } catch (err) { setError(errorText(err)) }
  }
  async function choose(model: string) {
    if(disabled)return
    setError('')
    try { await window.mirai!.command(command('chat.setModel', session.target, { model })) }
    catch (err) { setError(errorText(err)) }
  }
  return <span className="model-picker">
    <MenuButton label={t('model')} className="composer-chip" placement="above" disabled={disabled} onOpen={() => void load()}
      button={<>{name}<Icon name="chevron"/></>}>
      {close => <>
        {!models && !error && <p className="menu-note">{t('loading')}</p>}
        {error && <p className="menu-note" role="alert">{error}</p>}
        {models?.map(m => <button key={m.value} type="button" role="option" disabled={disabled} aria-selected={m.value === chosen} onClick={() => { close(); void choose(m.value) }}>
          <span><strong>{m.displayName}</strong>{m.description && <small>{m.description}</small>}</span>{m.value === chosen && <Icon name="check"/>}
        </button>)}
      </>}
    </MenuButton>
    {error && models && <span className="composer-error" role="alert">{error}</span>}
  </span>
}

/** Selects a mode and shows the access confirmed for the next tool call. */
function ModePicker({ session, limit, disabled }: { session: Session; limit?: AccessMode; disabled: boolean }) {
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const current = sessionEffectiveAccess(session)
  async function apply(accessMode: AccessMode) {
    setConfirming(false); setError('')
    try { await window.mirai!.command(command('session.setAccessMode', session.target, { accessMode })) }
    catch (err) { setError(errorText(err)) }
  }
  function choose(mode: AccessMode) {
    if (mode === current && !session.target.delegationId) return
    if (mode === 'full-access' && mode !== current) setConfirming(true)
    else void apply(mode)
  }
  return <span className="model-picker composer-mode">
    <MenuButton label={t('accessMode')} className="composer-chip" placement="above" disabled={disabled} onOpen={() => setError('')}
      buttonLabel={t('currentSessionAccessMode', modeLabels[current])} button={<><Icon name="shield"/>{modeLabels[current]}<Icon name="chevron"/></>}>
      {close => accessModes.map(mode => {
        const above = !!limit && accessModes.indexOf(mode) > accessModes.indexOf(limit)
        return <button key={mode} type="button" role="option" aria-selected={mode === current} disabled={above} onClick={() => { close(); choose(mode) }}>
          <span><strong>{modeLabels[mode]}</strong>{above && <small>{t('limitedByTheOriginatingSessionsAccessMode')}</small>}</span>{mode === current && <Icon name="check"/>}
        </button>
      })}
    </MenuButton>
    {confirming && <ConfirmDialog title={t('confirmFullAccess')} confirm={t('allowFullAccess')} tone="danger"
      onClose={() => setConfirming(false)} onConfirm={() => void apply('full-access')}>
      <p>{t('fullAccessWarning')}</p>
    </ConfirmDialog>}
    {error && <span className="composer-error" role="alert">{error}</span>}
  </span>
}

/**
 * The message field: Enter sends, Shift+Enter breaks the line, the draft survives per conversation.
 * While a turn runs and the field is empty, "Parar" takes the place of "Enviar".
 */
export function Composer({ session, limit, connected, available, inventory, canExecute, failed, onResume }: { session: Session; limit?: AccessMode; connected: boolean; available: boolean; inventory?:AgentInventoryState; canExecute: boolean; failed: boolean; onResume:()=>void }) {
  const [choosingAgent, setChoosingAgent] = useState(false)
  const selection = useRef<Promise<boolean> | null>(null)
  const waitingToSend = useRef(false)
  const canSend = canExecute && available && !failed
  const conversation = session.target.conversationId ?? session.key
  // The draft keeps mentions short; `mentions` holds their full paths, and the stored draft is the full text.
  const mentions = useRef<Mentions>(new Map())
  const [draft, setDraft] = useState(() => shorten(localStorage.getItem(draftKey(conversation)) ?? '', mentions.current))
  const [error, setError] = useState('')
  const [images, setImages] = useState<DraftImage[]>([])
  const [refused, setRefused] = useState<string[]>([])
  const [caret, setCaret] = useState(0)
  const field = useRef<HTMLTextAreaElement>(null)
  const marks = useRef<HTMLDivElement>(null)
  const menus = useComposerMenus(session, draft, caret, canExecute, (text, at) => {
    const before = shorten(text.slice(0, at), mentions.current), after = shorten(text.slice(at), mentions.current)
    setDraft(before + after); setCaret(before.length)
    requestAnimationFrame(() => field.current?.setSelectionRange(before.length, before.length))
  }, at => {
    let start = 0
    for (const part of mentionParts(draft, mention => mentions.current.has(mention))) {
      if (part.mention && at > start && at <= start + part.text.length) return true
      start += part.text.length
    }
    return false
  })
  useEffect(() => {
    const fill = (event: globalThis.Event) => { setDraft(shorten((event as CustomEvent<string>).detail, mentions.current)); field.current?.focus() }
    fills.addEventListener(conversation, fill)
    return () => fills.removeEventListener(conversation, fill)
  }, [conversation])
  const kept = useRef(images)
  kept.current = images
  useEffect(() => () => { for (const image of kept.current) URL.revokeObjectURL(image.url) }, [])
  useEffect(() => {
    if (draft) localStorage.setItem(draftKey(conversation), expand(draft, mentions.current))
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
  function drop(event: globalThis.DragEvent) {
    if (!event.dataTransfer) return
    // Rows dragged from the explorer become "@" mentions where the caret is, as if picked in the "@" menu.
    if (event.dataTransfer.types.includes(pathsType)) {
      event.preventDefault()
      const dropped = shorten(draggedPaths(event.dataTransfer).map(path => mentionText(path, session.cwd ?? '')).join(' '), mentions.current)
      if (!dropped) return
      const at = field.current?.selectionStart ?? draft.length
      const before = draft.slice(0, at), after = draft.slice(at)
      const text = `${before}${before && !/\s$/.test(before) ? ' ' : ''}${dropped}${/^\s/.test(after) ? '' : ' '}`
      setDraft(text + after); setCaret(text.length)
      requestAnimationFrame(() => { field.current?.focus(); field.current?.setSelectionRange(text.length, text.length) })
      return
    }
    if (!event.dataTransfer.files.length) return
    event.preventDefault()
    attach([...event.dataTransfer.files])
  }
  const dropLatest = useRef(drop)
  dropLatest.current = drop
  const [dragging, setDragging] = useState(false)
  useEffect(() => {
    // The whole chat takes the drop, not only the field: explorer rows become mentions and files become attachments.
    const area = field.current?.closest('#workspace-main')
    if (!area) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const over = (event: globalThis.DragEvent) => {
      const types = event.dataTransfer?.types ?? []
      if (!types.includes(pathsType) && !types.includes('Files')) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
      setDragging(true)
      clearTimeout(timer)
      timer = setTimeout(() => setDragging(false), 150)
    }
    const onDrop = (event: globalThis.DragEvent) => { clearTimeout(timer); setDragging(false); dropLatest.current(event) }
    area.addEventListener('dragover', over as EventListener)
    area.addEventListener('drop', onDrop as EventListener)
    return () => { clearTimeout(timer); area.removeEventListener('dragover', over as EventListener); area.removeEventListener('drop', onDrop as EventListener) }
  }, [])
  function remove(image: DraftImage) {
    URL.revokeObjectURL(image.url)
    setImages(images.filter(i => i !== image)); setRefused([])
  }

  async function chooseInitialAgent(provider: ProviderName) {
    if (provider === (session.provider ?? 'claude') || selection.current) return
    setChoosingAgent(true); setError('')
    selection.current = window.mirai!.command(command('session.selectProvider', session.target, { provider }))
      .then(() => true, err => { setError(errorText(err)); return false })
    try { await selection.current } finally { selection.current = null; setChoosingAgent(false) }
  }
  async function send(event?: FormEvent) {
    event?.preventDefault()
    if(resume && connected){setDraft('');onResume();return}
    if ((!text && !images.length) || !canSend) return
    if (selection.current) {
      if (waitingToSend.current) return
      waitingToSend.current = true
      try { if (!await selection.current) return } finally { waitingToSend.current = false }
    }
    const sent = images
    setError(''); setRefused([]); setDraft(''); setImages([])
    const request = command('chat.send', session.target, { text: expand(draft, mentions.current) })
    sending(conversation, request)
    try {
      if (sent.length) request.payload.images = await encodeImages(sent)
      await window.mirai!.command(request)
      for (const image of sent) URL.revokeObjectURL(image.url)
    } catch (err) {
      sendFailed(conversation, request.operationId, err); setDraft(current => current || draft); setImages(current => current.length ? current : sent)
    }
  }
  async function stop() {
    setError('')
    try { await window.mirai!.command(command('chat.stop', session.target)) }
    catch (err) { setError(errorText(err)) }
  }
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!event.nativeEvent.isComposing && menus.keyDown(event)) { event.preventDefault(); return }
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    void send()
  }
  return <form className={dragging ? 'chat-composer dropping' : 'chat-composer'} onSubmit={send}>
    {menus.node}
    <DraftImages images={images} remove={remove}/>
    <label className="sr-only" htmlFor="chat-message">{t('message')}</label>
    <div className="composer-field">
      {/* The same text behind the field, with the mentions marked: the field itself stays a plain textarea. */}
      <div className="composer-marks" ref={marks} aria-hidden="true">
        {mentionParts(draft, mention => mentions.current.has(mention)).map((part, index) => part.mention
          // biome-ignore lint/suspicious/noArrayIndexKey: the parts are the text's own order.
          ? <mark key={index} title={mentions.current.get(part.text)}>{part.text}</mark> : part.text)}{'\u200b'}
      </div>
      <textarea id="chat-message" ref={field} rows={2} placeholder={t('composerPlaceholder')}
        value={draft} onChange={e => { setDraft(e.target.value); setCaret(e.target.selectionStart) }} onSelect={e => setCaret(e.currentTarget.selectionStart)}
        onScroll={e => { if (marks.current) marks.current.scrollTop = e.currentTarget.scrollTop }}
        onKeyDown={keyDown} onPaste={paste}/>
    </div>
    {refused.map(message => <p key={message} className="composer-error" role="alert">{message}</p>)}
    {session.status && !session.running && <span className="composer-status" role="status">{session.status}</span>}
    {error && <p className="composer-error" role="alert">{error}</p>}
    <div className="composer-bar">
      <Handoff key={conversation} session={session} connected={connected && available} inventory={inventory} choosingAgent={choosingAgent} onInitialChoice={chooseInitialAgent}/>
      <ModelPicker key={providerCatalogKey(session)} session={session} disabled={!canExecute || choosingAgent}/>
      <ModePicker session={session} limit={limit} disabled={session.target.delegationId
        ? !connected || !!session.ended || (!available && !session.conflict)
        : !connected || !available || failed}/>
      {session.context && <ContextRing context={session.context}/>}
      {stopping ? <button type="button" className="composer-stop" aria-label={t('stop')} title={t('stop')} disabled={!connected} onClick={() => void stop()}><span/></button>
        : <button type="submit" className="composer-send" aria-label={t('send')} title={t('send')}
           disabled={!connected || (!canSend && !resume) || (!text && !images.length)}><Icon name="send"/></button>}
    </div>
  </form>
}
