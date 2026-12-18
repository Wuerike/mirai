import { t } from '../settings/text'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react'
import { accessModes, appError, type AccessMode, type AgentInventoryState, type CodexSkill, type SkillMention, command, readResourceMention } from '@mirai/contracts'
import { sending, sendFailed } from './pending'
import { Icon } from '../Icon'
import { useProviderModelPicker } from './ProviderModelPicker'
import { type Session } from '../navigation'
import { addImages, DraftImages, encodeImages, imageDraftError, type DraftImage } from './Attachments'
import { removedComposerCommand, useComposerMenus } from './ComposerMenus'
import { modeLabels } from '../sessions/AccessModePicker'
import { MenuButton } from '../ui/Menu'
import { errorText } from '../ui/useAction'
import { draggedPaths, mentionText, pathsType } from '../explorer/rules'
import { expand, mentionParts, shorten, type Mentions } from './mentions'
import { composerFieldId, composerFills, composerKey, fillComposer, readComposerDraft, writeComposerDraft } from './composerTarget'
import { composerImages, finishComposerImages, setComposerImages, takeComposerImages, useComposerImages } from './composerImages'
import { CodexPanels } from './CodexPanels'
import { codexPanelCommand, startsWithCodexPanel, useCodexSkills } from './useCodexComposer'
import { decodeSkillMentions, encodeSkills, moveSkillMentions, skillMentionsFor, skillParts } from './skillDraft'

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

/** Selects a mode and shows the access confirmed for the next tool call. */
function ModePicker({ session, disabled }: { session: Session; disabled: boolean }) {
  const [error, setError] = useState('')
  const current = session.nextAccessMode ?? session.accessMode
  async function apply(accessMode: AccessMode) {
    setError('')
    try { await window.mirai!.command(command('session.setAccessMode', session.target, { accessMode })) }
    catch (err) { setError(errorText(err)) }
  }
  return <span className="model-picker composer-mode">
    <MenuButton label={t('accessMode')} className="composer-chip" placement="above" disabled={disabled} onOpen={() => setError('')}
      buttonLabel={t('currentSessionAccessMode', modeLabels[current])} button={<><Icon name="shield"/>{modeLabels[current]}<Icon name="chevron"/></>}>
      {close => accessModes.map(mode => {
        return <button key={mode} type="button" role="option" aria-selected={mode === current} onClick={() => { close(); if(mode!==current)void apply(mode) }}>
          <span><strong>{modeLabels[mode]}</strong><small>{t(mode==='full-access' ? 'fullAccessWarning' : 'askForApprovalHint')}</small></span>{mode === current && <Icon name="check"/>}
        </button>
      })}
    </MenuButton>
    {session.nextAccessMode && <small className="field-hint" role="status">{t('accessModeNextTurn')}</small>}
    {error && <span className="composer-error" role="alert">{error}</span>}
  </span>
}

/**
 * The message field: Enter sends, Shift+Enter breaks the line, the draft survives per conversation.
 * While a turn runs and the field is empty, "Parar" takes the place of "Enviar".
 */
export function Composer({ session, connected, inventory, catalogRevisions, canExecute, failed, otherSessions }: { session: Session; otherSessions?:Session[]; connected: boolean; inventory?:AgentInventoryState; catalogRevisions?:import('./useModelCatalog').CatalogRevisions; canExecute: boolean; failed: boolean }) {
  const {picker,status,configurationJob,transferBlocked,initialIssue}=useProviderModelPicker({session,connected,inventory,catalogRevisions})
  const waitingToSend = useRef(false)
  const canSend = canExecute && !failed && !transferBlocked && !initialIssue
  const conversation = composerKey(session.target)
  const fieldId = composerFieldId(session.key)
  const codex = session.provider==='codex'
  const skillCatalog = useCodexSkills(session,codex&&canSend)
  const [panel,setPanel] = useState<{key:string;open:NonNullable<ReturnType<typeof codexPanelCommand>>}>()
  const panelKey = JSON.stringify([conversation,session.provider,session.accessMode])
  const openPanel = codex && canExecute && !transferBlocked && panel?.key===panelKey ? panel.open : undefined
  // The draft keeps mentions short; `mentions` holds their full paths, and the stored draft is the full text.
  const mentions = useRef<Mentions>(new Map())
  const [{text:draft,mentions:explicitSkills}, setDraftState] = useState(() => decodeSkillMentions(shorten(readComposerDraft(session.target),mentions.current)))
  const beforeEdit = useRef<{start:number;end:number}>(undefined)
  function setDraft(text:string, addedSkill?:SkillMention, edit?:{start:number;end:number;caret:number}) {
    const shifted=moveSkillMentions(draft,text,explicitSkills,edit)
    const selected=addedSkill?[...shifted,addedSkill]:shifted
    writeComposerDraft(conversation, expand(encodeSkills(text,selected), mentions.current))
    setDraftState({text,mentions:[...selected]})
  }
  const [error, setError] = useState('')
  const images = useComposerImages(session.target)
  const [refused, setRefused] = useState<string[]>([])
  const [caret, setCaret] = useState(0)
  const [focused, setFocused] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const marks = useRef<HTMLDivElement>(null)
  const pendingCaret = useRef<number>(undefined)
  const closePanel=useCallback(()=>{setPanel(undefined);field.current?.focus()},[])
  const visibleSkills=codex?skillMentionsFor(draft,explicitSkills,skillCatalog.skills):[]
  function insertSkill(skill:CodexSkill,start=field.current?.selectionStart??caret,end=field.current?.selectionEnd??start){
    const before=draft.slice(0,start),after=draft.slice(end)
    const prefix=before&&!/[\s([{“‘"']$/.test(before)?' ':''
    const suffix=/^[\s.,!?;:)\]}"'”’…]/.test(after)?'':' '
    const token='/'+skill.name
    const at=start+prefix.length+token.length+suffix.length
    const next=before+prefix+token+suffix+after
    pendingCaret.current=at
    setDraft(next,{name:skill.name,path:skill.path,start:start+prefix.length,end:start+prefix.length+token.length},
      {start,end,caret:at})
    setCaret(at)
    closePanel()
  }
  const menus = useComposerMenus(session, draft, focused&&!openPanel ? caret : 0, canExecute&&!initialIssue&&!openPanel, (text, at) => {
    const before = shorten(text.slice(0, at), mentions.current), after = shorten(text.slice(at), mentions.current)
    pendingCaret.current=before.length
    setDraft(before + after); setCaret(before.length)
  }, at => {
    let start = 0
    for (const part of mentionParts(draft, mention => mentions.current.has(mention))) {
      if (part.mention && at > start && at <= start + part.text.length) return true
      start += part.text.length
    }
    return false
  }, otherSessions, codex?{skills:skillCatalog.skills,open:panel=>{setError('');setPanel({key:panelKey,open:{panel}})},insert:insertSkill}:undefined)
  useEffect(() => {
    const fill = (event: globalThis.Event) => {
      const {text,focus} = (event as CustomEvent<{text:string;focus:boolean}>).detail
      setDraftState(decodeSkillMentions(shorten(text, mentions.current)))
      if(focus)field.current?.focus()
    }
    composerFills.addEventListener(conversation, fill)
    return () => composerFills.removeEventListener(conversation, fill)
  }, [conversation])
  useLayoutEffect(() => {
    const el = field.current
    if(el&&pendingCaret.current!==undefined){
      el.setSelectionRange(pendingCaret.current,pendingCaret.current)
      pendingCaret.current=undefined
    }
  })
  useLayoutEffect(() => {
    const el = field.current
    if (!el) return
    el.style.height = 'auto'
    if (draft) el.style.height = `${el.scrollHeight}px`
  }, [draft])
  const imageError=imageDraftError(images)
  const attachmentErrors=imageError && !refused.includes(imageError) ? [...refused,imageError] : refused
  const text = draft.trim()
  const [stopRequested,setStopRequested]=useState(false)
  useEffect(()=>{if(!session.running)setStopRequested(false)},[session.running])
  const stopping = session.running && !text && !images.length

  function attach(files: File[]) {
    const result = addImages(composerImages(session.target), files)
    setComposerImages(session.target,result.images); setRefused(result.errors)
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
    const area = field.current?.closest('.conversation-body')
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
    setComposerImages(session.target,composerImages(session.target).filter(i => i !== image)); setRefused([])
  }

  async function send(event?: FormEvent) {
    event?.preventDefault()
    if ((!text && !images.length) || !canSend) return
    const action=codex&&!explicitSkills.length?codexPanelCommand(text):undefined
    if(action){setError('');setDraft('');setCaret(0);setPanel({key:panelKey,open:action});return}
    if(codex&&!explicitSkills.length&&startsWithCodexPanel(text)){
      setError(t('codexPanelArguments'))
      return
    }
    if (configurationJob.current) {
      if (waitingToSend.current) return
      waitingToSend.current = true
      try { if (!await configurationJob.current) return } finally { waitingToSend.current = false }
    }
    const submitted = readComposerDraft(session.target)
    const currentImages = composerImages(session.target)
    if (!submitted.trim() && !currentImages.length) return
    if (removedComposerCommand(session.provider, submitted)) {
      setError(errorText(appError('agentNativeCommandUnavailable')))
      return
    }
    if (imageDraftError(currentImages)) return
    const sent = takeComposerImages(session.target)
    setError(''); setRefused([]); setDraft('')
    const parsed=decodeSkillMentions(submitted)
    const prompt=codex?encodeSkills(parsed.text,skillMentionsFor(parsed.text,parsed.mentions,skillCatalog.skills)):submitted
    const request = command('chat.send', session.target, { text: prompt })
    const restoreDraft=()=>{
      if(finishComposerImages(session.target,sent,false)&&submitted){
        const current=readComposerDraft(session.target)
        fillComposer(session.target,current ? submitted+'\n'+current : submitted,false)
      }
    }
    sending(conversation, request)
    try {
      if (sent.length) request.payload.images = await encodeImages(sent)
      await window.mirai!.command(request)
      finishComposerImages(session.target,sent,true)
    } catch (err) {
      sendFailed(conversation, request.operationId, err)
      restoreDraft()
    }
  }
  async function stop() {
    setError('')
    setStopRequested(true)
    try { await window.mirai!.command(command('chat.stop', session.target)) }
    catch (err) { setStopRequested(false);setError(errorText(err)) }
  }
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if(event.key==='Enter'&&event.repeat&&!event.shiftKey){event.preventDefault();return}
    if (!event.nativeEvent.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey && menus.keyDown(event)) { event.preventDefault(); return }
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    void send()
  }
  let offset=0
  return <>{status}<form className={dragging ? 'chat-composer dropping' : 'chat-composer'} onSubmit={send}>
    {openPanel?<CodexPanels key={panelKey+openPanel.panel} open={openPanel} session={session} catalog={skillCatalog} close={closePanel} insert={insertSkill}/>:menus.node}
    <DraftImages images={images} remove={remove}/>
    <label className="sr-only" htmlFor={fieldId}>{t('message')}</label>
    <div className="composer-field">
      {/* The same text behind the field, with the mentions marked: the field itself stays a plain textarea. */}
      <div className="composer-marks" ref={marks} aria-hidden="true">
        {mentionParts(draft, mention => mentions.current.has(mention)).map(part => {
          const start=offset
          offset+=part.text.length
          if(part.mention)return <mark key={start} title={mentions.current.get(part.text)} data-resource={readResourceMention(mentions.current.get(part.text)??'')?.kind}>{part.text}</mark>
          return skillParts(part.text,visibleSkills,start).map(piece=>piece.path?<mark key={piece.start} data-resource="skill" title={piece.path}>{piece.text}</mark>:piece.text)
        })}{'\u200b'}
      </div>
      <textarea id={fieldId} ref={field} rows={2} placeholder={t('composerPlaceholder')}
        value={draft} onBeforeInput={() => {if(field.current)beforeEdit.current={start:field.current.selectionStart,end:field.current.selectionEnd}}}
        onChange={e => {
          setDraft(e.target.value,undefined,beforeEdit.current&&{...beforeEdit.current,caret:e.target.selectionStart})
          beforeEdit.current=undefined
          setCaret(e.target.selectionStart)
        }} onSelect={e => setCaret(e.currentTarget.selectionStart)}
        onFocus={e => { setFocused(true); setCaret(e.currentTarget.selectionStart) }} onBlur={() => setFocused(false)}
        onScroll={e => { if (marks.current) marks.current.scrollTop = e.currentTarget.scrollTop }}
        onKeyDown={keyDown} onPaste={paste}/>
    </div>
    {attachmentErrors.map(message => <p key={message} className="composer-error" role="alert">{message}</p>)}
    {session.status && !session.running && <span className="composer-status" role="status">{session.status}</span>}
    {error && <p className="composer-error" role="alert">{error}</p>}
    {session.running&&stopRequested&&<span role="status" className="composer-status">{t('stopRequested')}</span>}
    <div className="composer-bar">
      {picker}
      <ModePicker session={session} disabled={!connected || failed || transferBlocked}/>
      {session.context && <ContextRing context={session.context}/>}
      {stopping ? <button type="button" className="composer-stop" aria-label={t('stop')} title={t('stop')} disabled={!connected} onClick={() => void stop()}><span/></button>
        : <button type="submit" className="composer-send" aria-label={t('send')} title={t('send')}
           disabled={!connected || transferBlocked || !canSend || (!text && !images.length) || !!imageError}><Icon name="send"/></button>}
    </div>
  </form></>
}
