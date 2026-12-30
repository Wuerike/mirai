import {AttachmentIssue} from './AttachmentIssue'
import {ModeIssue,activeMode} from './ModeIssue'
import {modeController} from './modeRecovery'
import { Button, MenuButton, MenuOption, Notice, Recovery } from '../ui'
import { TabViewContext, readTabView, writeTabView } from '../tabs/tabViewState'
import { t } from '../settings/text'
import { useCallback, useContext, useEffect, useLayoutEffect, useSyncExternalStore, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react'
import { accessModes, appError, composerCommand, type PanelRequest, type AccessMode, type AgentInventoryState, type CodexSkill, type SkillMention, command, readResourceMention, resourceMention } from '@mirai/contracts'
import { sendMessage,useSubmission,reviewMessage } from './pending'
import {useStopTurn} from './useStopTurn'
import {ComposerIssue} from './ComposerIssue'
import {draftFailure,retryDraft,subscribeDraft} from './composerTarget'
import { Icon } from '../Icon'
import { useProviderModelPicker } from './ProviderModelPicker'
import { type Session } from '../navigation'
import { addImages, DraftImages, imageDraftError, type DraftImage } from './Attachments'
import { useComposerMenus } from './ComposerMenus'
import { modeLabels } from '../sessions/AccessModePicker'
import { errorText } from '../ui/useAction'
import { draggedPaths, mentionText, pathsType } from '../explorer/rules'
import { expand, mentionParts, shorten, pruneResourceMentions, type Mentions } from './mentions'
import { composerFieldId, composerFills, composerKey, readComposerDraft, writeComposerDraft } from './composerTarget'
import { composerImages, setComposerImages, useComposerImages } from './composerImages'
import { ComposerPanels } from './panels/ComposerPanels'
import { useCodexSkills } from './useCodexComposer'
import { decodeSkillMentions, encodeSkills, moveSkillMentions, moveTextRanges, skillMentionsFor, skillParts } from './skillDraft'
import { atHistoryBoundary, bulletAtCaret, bulletMarkers, indentLines, listBreak, moveSelection, syncComposerScroll, type TextEdit, type TextRange } from './composerEditing'
import { promptHistory } from './composerHistory'
import { MentionDirectoryContext } from './mentionDirectory'

interface DraftSnapshot { text: string; skills: readonly SkillMention[]; literalBullets: readonly TextRange[]; paths: Mentions; start: number; end: number; direction: 'forward' | 'backward' | 'none' }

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
export function ComposerAccess({ current, disabled, onChange, onOpen }: {
  current: AccessMode; disabled: boolean; onChange: (mode: AccessMode) => void; onOpen?: () => void
}) {
  const label = t('currentSessionAccessMode', modeLabels[current])
  const shield = (mode: AccessMode) => <Icon name={mode === 'full-access' ? 'shieldAlert' : 'shieldCheck'}/>
  return <span className="model-picker composer-mode" data-access={current}>
    <MenuButton label={t('accessMode')} className="composer-chip" placement="above" disabled={disabled} onOpen={onOpen}
      buttonLabel={label} title={label} button={<>{shield(current)}<span>{modeLabels[current]}</span><Icon name="chevron"/></>}>
      {close => accessModes.map(mode => {
        return <MenuOption key={mode} selected={mode === current} onClick={() => { close(); if(mode!==current)onChange(mode) }}>
          {shield(mode)}<span><strong>{modeLabels[mode]}</strong><small>{t(mode==='full-access' ? 'fullAccessWarning' : 'askForApprovalHint')}</small></span>{mode === current && <Icon name="check"/>}
        </MenuOption>
      })}
    </MenuButton>
  </span>
}

/**
 * The message field: Enter sends, Shift+Enter breaks the line, the draft survives per conversation.
 * While a turn runs and the field is empty, "Parar" takes the place of "Enviar".
 */
type ComposerProps={ session: Session; otherSessions?:Session[]; connected: boolean; inventory?:AgentInventoryState; catalogRevisions?:import('./useModelCatalog').CatalogRevisions; canExecute: boolean; failed: boolean }

export function Composer(props:ComposerProps){
  return <DraftLoader key={composerKey(props.session.target)} {...props}/>
}

function DraftLoader(props:ComposerProps){
  function load(){
    try{return readComposerDraft(props.session.target)}
    catch{return undefined}
  }
  const [initial,setInitial]=useState(load)
  if(initial===undefined)return <div className="chat-note"><ComposerIssue issue={{intent:'composer',operation:'composer.draft.read',
    cause:'EACCES',outcome:'unavailable',attempts:[{operation:'composer.draft.read',result:'failed'}]}} recover={()=>setInitial(load())}/></div>
  return <LoadedComposer {...props} initial={initial}/>
}

function LoadedComposer({ session, connected, inventory, catalogRevisions, canExecute, failed, otherSessions, initial }: ComposerProps&{initial:string}) {
  const {picker,status,openModels,configurationJob,transferBlocked,initialIssue}=useProviderModelPicker({session,connected,inventory,catalogRevisions})
  const waitingToSend = useRef(false)
  const pending=useSubmission(composerKey(session.target))
  const localIssue=useSyncExternalStore(subscribeDraft,()=>draftFailure(session.target))
  const locked=pending?.busy||pending?.issue?.outcome==='unknown'
  const [mode]=useState(()=>modeController(session.target,request=>window.mirai!.command(request)))
  const access=useSyncExternalStore(mode.subscribe,mode.snapshot)
  const accessLocked=!!(access.issue||access.busy)
  const modeDisabled=accessLocked||!connected||failed||transferBlocked
  const canSend = !accessLocked && !locked && canExecute && !failed && !transferBlocked && !initialIssue
  const conversation = composerKey(session.target)
  const fieldId = composerFieldId(session.key)
  const codex = session.provider==='codex'
  const skillCatalog = useCodexSkills(session,codex&&canSend)
  const [panel,setPanel] = useState<{key:string;open:PanelRequest}>()
  const panelKey = JSON.stringify([conversation,session.provider,session.accessMode])
  const openPanel = canExecute && !transferBlocked && panel?.key===panelKey ? panel.open : undefined
  // The draft keeps mentions short; `mentions` holds their full paths, and the stored draft is the full text.
  const directory=useContext(MentionDirectoryContext)
  const mentions = useRef<Mentions>(new Map())
  const [{text:draft,mentions:explicitSkills,literalBullets}, setDraftState] = useState(() => ({
    ...decodeSkillMentions(shorten(initial,mentions.current)), literalBullets: [] as readonly TextRange[],
  }))
  const beforeEdit = useRef<{start:number;end:number}>(undefined)
  const history = useRef<{prompts: string[]; index: number; drafts: Map<number, DraftSnapshot>}>(undefined)
  const releaseTab = useRef(false)
  const [error, setError] = useState('')
  const saveDraft=useCallback((text: string, selected: readonly SkillMention[], literal: readonly TextRange[]) => {
    setError('')
    pruneResourceMentions(text,mentions.current)
    writeComposerDraft(conversation, expand(encodeSkills(text,selected), mentions.current))
    setDraftState({text,mentions:[...selected],literalBullets:literal})
  },[conversation])
  function setDraft(text:string, addedSkill?:SkillMention, edit?:{start:number;end:number;caret:number}) {
    const shifted=moveSkillMentions(draft,text,explicitSkills,edit)
    const selected=addedSkill?[...shifted,addedSkill]:shifted
    saveDraft(text, selected, moveTextRanges(draft,text,literalBullets,edit))
  }
  useEffect(()=>{
    let next=draft, offset=0
    let skills:readonly SkillMention[]=explicitSkills, bullets=literalBullets
    for(const part of mentionParts(draft,token=>mentions.current.has(token))){
      const start=offset
      offset+=part.text.length
      if(!part.mention)continue
      const resource=readResourceMention(mentions.current.get(part.text)??'')
      if(!resource)continue
      const current=directory(resource.kind,resource.id)
      if(!current||current.name===resource.label)continue
      const replacement=shorten(resourceMention(resource.kind,resource.id,current.name),mentions.current)
      const end=start+part.text.length
      const changed=next.slice(0,start)+replacement+next.slice(end)
      const edit={start,end,caret:start+replacement.length}
      skills=moveSkillMentions(next,changed,skills,edit)
      bullets=moveTextRanges(next,changed,bullets,edit)
      offset+=replacement.length-part.text.length
      next=changed
    }
    if(next!==draft)saveDraft(next,skills,bullets)
  },[directory,draft,explicitSkills,literalBullets,saveDraft])
  function changeAccess(accessMode: AccessMode) {
    if(modeDisabled)return
    void mode.change(accessMode,session.accessMode,session.nextAccessMode)
  }
  const modeFocus=useRef(false)
  useLayoutEffect(()=>{
    if(!modeFocus.current||access.busy)return
    modeFocus.current=false
    const form=field.current?.form
    if(document.activeElement!==document.body&&!document.activeElement?.closest('.mode-issue'))return
    const button=form?.querySelector<HTMLButtonElement>('.mode-issue button,.composer-mode button:enabled')
    ;(button??field.current)?.focus()
  })
  const images = useComposerImages(session.target)
  const [refused, setRefused] = useState<string[]>([])
  const [caret, setCaret] = useState(0)
  const [focused, setFocused] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const marks = useRef<HTMLDivElement>(null)
  const pendingCaret = useRef<number>(undefined)
  const pendingSelection = useRef<Pick<DraftSnapshot, 'start' | 'end' | 'direction'>>(undefined)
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
  function showPanel(open:PanelRequest){
    history.current=undefined
    setError('')
    if(open.panel==='model')openModels()
    else setPanel({key:panelKey,open})
  }
  function insertCommand(text:string){
    const next=text+' '
    pendingCaret.current=next.length
    setDraft(next)
    setCaret(next.length)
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
  }, panel=>showPanel({panel}), otherSessions, codex?{...skillCatalog,insert:insertSkill}:undefined)
  useEffect(() => {
    const fill = (event: globalThis.Event) => {
      const {text,focus} = (event as CustomEvent<{text:string;focus:boolean}>).detail
      const next = decodeSkillMentions(shorten(text, mentions.current))
      setDraftState(previous => ({...next, literalBullets: moveTextRanges(previous.text,next.text,previous.literalBullets)}))
      if(focus){
        pendingCaret.current=next.text.length
        field.current?.focus()
      }
    }
    composerFills.addEventListener(conversation, fill)
    return () => composerFills.removeEventListener(conversation, fill)
  }, [conversation])
  useLayoutEffect(() => {
    const el = field.current
    if (!el) return
    const scrollTop = el.scrollTop
    el.style.height = 'auto'
    if (draft) el.style.height = `${el.scrollHeight}px`
    el.scrollTop = scrollTop
    if (!pendingSelection.current && pendingCaret.current === undefined) syncComposerScroll(el, marks.current)
  }, [draft])
  useLayoutEffect(() => {
    const el = field.current
    if(el&&pendingSelection.current){
      const {start,end,direction}=pendingSelection.current
      el.setSelectionRange(start,end,direction)
      pendingSelection.current=undefined
      pendingCaret.current=undefined
      syncComposerScroll(el, marks.current)
    } else if(el&&pendingCaret.current!==undefined){
      el.setSelectionRange(pendingCaret.current,pendingCaret.current)
      pendingCaret.current=undefined
      syncComposerScroll(el, marks.current)
    }
  })
  const tab=useContext(TabViewContext)
  useLayoutEffect(()=>{
    const el=field.current
    if(!tab || !el)return
    const key='composer:'+conversation
    type Position=Pick<DraftSnapshot,'start'|'end'|'direction'> & {top:number;value:string}
    const saved=readTabView<Position>(tab,key)
    if(saved && saved.value===el.value){
      el.setSelectionRange(saved.start,saved.end,saved.direction)
      el.scrollTop=saved.top
    }else{
      el.setSelectionRange(el.value.length,el.value.length)
      el.scrollTop=el.scrollHeight
    }
    if(marks.current)marks.current.scrollTop=el.scrollTop
    return ()=>writeTabView(tab,key,{
      value:el.value,start:el.selectionStart,end:el.selectionEnd,direction:el.selectionDirection,top:el.scrollTop
    } satisfies Position)
  },[tab,conversation])
  const imageError=imageDraftError(images)
  const previewBlocked=images.some(i=>i.preview!=='ready')
  const attachmentErrors=imageError && !refused.includes(imageError) ? [...refused,imageError] : refused
  const text = draft.trim()
  const interruption=useStopTurn(session.target,session.events,session.running)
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
    setComposerImages(session.target,composerImages(session.target).filter(i => i !== image)); setRefused([]);field.current?.focus()
  }

  async function send(event?: FormEvent) {
    event?.preventDefault()
    if ((!text && !images.length) || !connected || !canSend) return
    const action=codex&&explicitSkills.length?undefined:composerCommand(session.provider,text)
    if(action==='arguments'){setError(t(codex?'codexPanelArguments':'agentPanelArguments'));return}
    if(action==='blocked'){setError(errorText(appError('agentNativeCommandUnavailable')));return}
    if(action){setDraft('');setCaret(0);showPanel(action);return}
    if (configurationJob.current) {
      if (waitingToSend.current) return
      waitingToSend.current = true
      try { if (!await configurationJob.current) return } finally { waitingToSend.current = false }
    }
    if(mode.snapshot().busy||mode.snapshot().issue)return
    const submitted=expand(encodeSkills(draft,explicitSkills),mentions.current)
    if(!field.current||field.current.value!==draft)return
    const currentImages = composerImages(session.target)
    if (!submitted.trim() && !currentImages.length) return
    if (composerCommand(session.provider, submitted)) {
      setError(errorText(appError('agentNativeCommandUnavailable')))
      return
    }
    if (imageDraftError(currentImages)||currentImages.some(i=>i.preview!=='ready')) return
    history.current=undefined
    setError(''); setRefused([])
    const parsed=decodeSkillMentions(submitted)
    const prompt=codex?encodeSkills(parsed.text,skillMentionsFor(parsed.text,parsed.mentions,skillCatalog.skills)):submitted
    const request = command('chat.send', session.target, { text: prompt })
    await sendMessage(request,submitted)
  }
  function navigateHistory(el: HTMLTextAreaElement, previous: boolean) {
    if (!atHistoryBoundary(el, marks.current, previous)) return false
    if (!history.current) {
      if (!previous) return false
      const prompts = promptHistory(session.promptEvents ?? session.events)
      if (!prompts.length) return false
      history.current = { prompts, index: prompts.length, drafts: new Map() }
    }
    const navigation = history.current
    const next = navigation.index + (previous ? -1 : 1)
    if (next < 0) return true
    navigation.drafts.set(navigation.index, { text: draft, skills: explicitSkills, literalBullets, paths: new Map(mentions.current),
      start: el.selectionStart, end: el.selectionEnd, direction: el.selectionDirection })
    const saved = navigation.drafts.get(next)
    mentions.current = saved ? new Map(saved.paths) : new Map()
    const restored = saved ? { text: saved.text, mentions: saved.skills } : decodeSkillMentions(shorten(navigation.prompts[next], mentions.current))
    navigation.index = next
    const selection = next === navigation.prompts.length && saved ? saved : { start: restored.text.length, end: restored.text.length, direction: 'none' as const }
    if (next === navigation.prompts.length) history.current = undefined
    pendingSelection.current = selection
    saveDraft(restored.text, restored.mentions, saved?.literalBullets ?? [])
    setCaret(selection.start)
    return true
  }
  function editLines(edits: TextEdit[], el: HTMLTextAreaElement, collapse = false) {
    let text = draft, skills: readonly SkillMention[] = explicitSkills, literal = literalBullets
    let start = el.selectionStart, end = el.selectionEnd
    for (const edit of edits) {
      const next = text.slice(0, edit.start) + edit.text + text.slice(edit.end)
      const change = { start: edit.start, end: edit.end, caret: edit.start + edit.text.length }
      skills = moveSkillMentions(text, next, skills, change)
      literal = moveTextRanges(text, next, literal, change)
      text = next
      start = moveSelection(start, edit)
      end = moveSelection(end, edit)
    }
    if (collapse) start = end
    pendingSelection.current = { start, end, direction: el.selectionDirection }
    beforeEdit.current = undefined
    saveDraft(text, skills, literal)
    setCaret(start)
  }
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    const plain = !event.ctrlKey && !event.metaKey && !event.altKey
    if (plain && event.key === 'Escape') {
      releaseTab.current = true
      menus.keyDown(event)
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (plain && event.key === 'Tab' && releaseTab.current) {
      releaseTab.current = false
      return
    }
    if (event.key !== 'Shift') releaseTab.current = false
    if(event.key==='Enter'&&event.repeat&&!event.shiftKey){event.preventDefault();return}
    if (plain && menus.keyDown(event)) { event.preventDefault(); return }
    const el = event.currentTarget
    if (plain && !event.shiftKey && el.selectionStart === el.selectionEnd &&
        (event.key === 'Backspace' || event.key === 'Delete' && (el.selectionEnd === draft.length || draft[el.selectionEnd] === '\n'))) {
      const marker = bulletAtCaret(draft, el.selectionStart, literalBullets)
      if (marker) {
        event.preventDefault()
        setDraftState(previous => ({...previous, literalBullets: [...previous.literalBullets, marker]}))
        return
      }
    }
    if (plain && !event.shiftKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown') && navigateHistory(el, event.key === 'ArrowUp')) {
      event.preventDefault(); return
    }
    if (plain && event.key === 'Tab') {
      event.preventDefault()
      editLines(indentLines(draft, el.selectionStart, el.selectionEnd, event.shiftKey), el)
      return
    }
    if (plain && event.key === 'Enter' && event.shiftKey) {
      const edit = listBreak(draft, el.selectionStart, el.selectionEnd, literalBullets)
      event.preventDefault()
      if (edit) editLines([edit], el, true)
      else document.execCommand('insertText', false, '\n')
      return
    }
    if (event.key !== 'Enter' || event.shiftKey) return
    event.preventDefault()
    void send()
  }
  const bulletOffsets = bulletMarkers(draft, literalBullets)
  function renderBullets(text: string, start: number) {
    const parts = []
    let at = 0
    for (const position of bulletOffsets) {
      const index = position - start
      if (index < 0 || index >= text.length) continue
      parts.push(text.slice(at, index), <span className="composer-bullet" key={position}>{text.slice(index,index+2)}</span>)
      at = index + 2
    }
    parts.push(text.slice(at))
    return parts
  }
  let offset=0
  return <>{status}<form className={dragging ? 'chat-composer dropping' : 'chat-composer'} onSubmit={send}
    onBlur={event=>{
      if(event.target.closest('.suggestion-issue')&&!event.relatedTarget?.closest('.suggestion-issue,.composer-field'))setFocused(false)
    }}
    onKeyDown={event=>{
      if(event.key==='Escape'&&event.target instanceof Element&&event.target.closest('.suggestion-issue')&&!event.target.closest('dialog')){
        event.preventDefault();event.stopPropagation();menus.keyDown(event);field.current?.focus()
      }
    }}>
    {openPanel?<ComposerPanels key={panelKey+openPanel.panel} open={openPanel} session={session} catalog={skillCatalog} close={closePanel} insert={insertSkill} insertCommand={insertCommand}/>:menus.node}
    <DraftImages images={images} target={session.target} remove={remove}/>
    <label className="sr-only" htmlFor={fieldId}>{t('message')}</label>
    <div className="composer-field">
      {/* The same text behind the field, with mentions and bullet markers styled. */}
      <div className="composer-marks" ref={marks} aria-hidden="true">
        {mentionParts(draft, mention => mentions.current.has(mention)).map(part => {
          const start=offset
          offset+=part.text.length
          if(part.mention){
            const full=mentions.current.get(part.text), resource=readResourceMention(full??'')
            return <mark key={start} title={resource?.label??full} data-resource={resource?.kind}>{part.text}</mark>
          }
          return skillParts(part.text,visibleSkills,start).map(piece=>piece.path?<mark key={piece.start} data-resource="skill" title={piece.path}>{piece.text}</mark>:renderBullets(piece.text,piece.start))
        })}{'\u200b'}
      </div>
      <textarea {...menus.fieldProps} id={fieldId} ref={field} rows={2} placeholder={t('composerPlaceholder')} aria-describedby={`${fieldId}-keyboard`}
        value={draft} onBeforeInput={() => {if(field.current)beforeEdit.current={start:field.current.selectionStart,end:field.current.selectionEnd}}}
        onChange={e => {
          setDraft(e.target.value,undefined,beforeEdit.current&&{...beforeEdit.current,caret:e.target.selectionStart})
          beforeEdit.current=undefined
          setCaret(e.target.selectionStart)
        }} onSelect={e => setCaret(e.currentTarget.selectionStart)}
        onFocus={e => { setFocused(true); setCaret(e.currentTarget.selectionStart) }} onBlur={event => { releaseTab.current=false;if(!event.relatedTarget?.closest('.suggestion-issue'))setFocused(false) }}
        onPointerDown={() => { releaseTab.current=false }}
        onScroll={e => { if (marks.current) marks.current.scrollTop = e.currentTarget.scrollTop }}
        onKeyDown={keyDown} onPaste={paste}/>
    </div>
    <span id={`${fieldId}-keyboard`} className="sr-only">{t('composerKeyboardHint')}</span>
    {!!attachmentErrors.length&&<div className="attachment-refusals">{attachmentErrors.map(cause=>
      <AttachmentIssue key={cause} operation="attachment.add" cause={cause} recover={cause===imageError?undefined:()=>{
        setRefused(previous=>previous.filter(code=>code!==cause));field.current?.focus()
      }}/>)}</div>}
    {session.status && !session.running && <span className="composer-status" role="status">{session.status}</span>}
    {error && <Recovery><Notice className="composer-error" tone="error" actions={
      <Button size="sm" data-review-panel onClick={()=>{
        const input=field.current
        if(!input)return
        const start=composerCommand(session.provider,input.value)==='arguments'?input.value.match(/^\s*\/\s*\S+\s+/)?.[0].length:0
        setError('')
        input.focus()
        input.setSelectionRange(start??0,input.value.length)
      }}>{t('queueReview')}</Button>
    }><span role="alert">{error}</span></Notice></Recovery>}
    {!localIssue&&pending?.recorded&&<ComposerIssue issue={{intent:'composer',operation:'composer.draft.read',cause:'EACCES',
      outcome:'unknown',attempts:[{operation:'chat.send',result:'ok'},{operation:'composer.draft.read',result:'failed'}]}}
      busy={pending.busy} recover={()=>reviewMessage(pending.event,()=>field.current?.focus())}/>}
    {localIssue&&<ComposerIssue issue={localIssue} recover={()=>{retryDraft(session.target);if(!draftFailure(session.target))field.current?.focus()}}/>}
    {session.running&&interruption.entry?.issue&&<ComposerIssue issue={interruption.entry.issue} busy={interruption.entry.busy}
      recover={()=>{interruption.review();if(interruption.entry?.issue?.outcome!=='unknown')field.current?.focus()}}/>}
    {session.running&&interruption.entry&&!interruption.entry.issue&&<span role="status" className="composer-status">{t('stopRequested')}</span>}
    {access.issue&&access.requested?<ModeIssue issue={access.issue} requested={access.requested}
      current={access.selection?.current??session.accessMode} next={access.selection?access.selection.next:session.nextAccessMode}
      busy={access.busy} reconnect={access.reconnect} recover={()=>{modeFocus.current=true;void mode.review()}}/>:
      session.nextAccessMode?<div className="mode-status" data-current={session.accessMode} data-next={session.nextAccessMode}>
        <span role="status">{activeMode(session.accessMode,session.nextAccessMode)}</span>
        <Button size="sm" data-cancel-mode disabled={modeDisabled} onClick={()=>{modeFocus.current=true;changeAccess(session.accessMode)}}>
          {t('modeCancelSchedule')}
        </Button>
      </div>:access.busy&&<span className="composer-status" role="status">{t('modeChecking')}</span>}
    <div className="composer-bar">
      {picker}
      <ComposerAccess current={session.accessMode} onChange={changeAccess} disabled={modeDisabled||!!session.nextAccessMode}/>
      {session.context && <ContextRing context={session.context}/>}
      {stopping ? <button type="button" className="composer-stop" aria-label={t('stop')} title={t('stop')} disabled={!connected||!!interruption.entry} onClick={interruption.stop}><span/></button>
        : <button type="submit" className="composer-send" aria-label={t('send')} title={t('send')}
           disabled={!connected || transferBlocked || !canSend || (!text && !images.length) || !!imageError || previewBlocked}><Icon name="send"/></button>}
    </div>
  </form></>
}
