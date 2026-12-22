import { t } from '../settings/text'
import { useId, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { appError, command, isRecord, providerNames, resourceMention, mentionNameKey, type CodexPanel, type CodexSkill, type MentionResource } from '@mirai/contracts'
import { Icon } from '../Icon'
import type { Session } from '../navigation'
import { workspacePath } from './mentions'
import { errorText } from '../ui/useAction'
import { SkillOriginIcon } from './CodexPanels'

interface Item { key: string; label: string; description?: string; argumentHint?:string; insert: string; group?: 'file'|MentionResource; panel?:CodexPanel; skill?:CodexSkill }
/** What the text before the caret asks for: "/" at the start of the message, "@" at the start of a word. */
interface Trigger { kind: '/' | '@'; start: number; query: string; end?:number; inline?:boolean }

function trigger(draft: string, caret: number, codex: boolean): Trigger | undefined {
  const before = draft.slice(0, caret)
  if(codex){
    const slash=/(?:^|[\s([{“‘"'])\/([a-z0-9_.-]*)$/i.exec(before)
    if(slash){
      const start=caret-slash[1].length-1
      const end=caret+(/^[a-z0-9_-]*(?:\.[a-z0-9_-]+)*/i.exec(draft.slice(caret))?.[0].length??0)
      const after=draft.slice(end)
      if(!after||/^[\s.,!?;:)\]}"'”’…]/.test(after))return {kind:'/',start,end,query:slash[1],inline:!!(draft.slice(0,start).trim()||after.trim())}
    }
  }else{
    const slash = /^\/(\S*)$/.exec(before)
    if (slash) return { kind: '/', start: 0, query: slash[1] }
  }
  const at = /(^|\s)@(?:"([^"\n]*)|([^\s"]*))$/.exec(before)
  if (at) return { kind: '@', start: at.index + at[1].length, query: at[2] ?? at[3] }
  return undefined
}

function providerCatalogKey(session: Session, kind?:Trigger['kind']) {
  return JSON.stringify([session.key, session.target.conversationId, session.provider ?? 'claude',kind==='/'?session.accessMode:null])
}

const removedCodexCommands = new Set(['plan', 'compact', 'goal', 'rename', 'logout'])

export function removedComposerCommand(provider: Session['provider'], text: string) {
  if (provider !== 'codex') return false
  const name = /^\/\s*(\S+)/.exec(text.trimStart())?.[1]
  return name !== undefined && removedCodexCommands.has(name.toLowerCase())
}

async function loadCommands(session:Session,connect:boolean,refresh:boolean) {
  const provider=session.provider??'claude'
  const result=await window.mirai!.command(command('chat.commands',session.target,{connect,refresh}))
  if(!isRecord(result.context)||result.context.provider!==provider)throw appError('agentNativeCommandContextChanged')
  if(!Array.isArray(result.commands))throw appError('agentInvalidReply',providerNames[provider])
  const items=result.commands.filter(isRecord).flatMap((entry):Item[]=>
    typeof entry.name==='string' && !removedComposerCommand(provider, '/'+entry.name) ? [{key:entry.name,label:'/'+entry.name,description:String(entry.description??''),
      argumentHint:String(entry.argumentHint??''),insert:'/'+entry.name+' '}] : [])
  return {items,pending:result.status==='loading'?1:0}
}

/**
 * The activity's files and those of its ready projects, read again each time the "@" menu opens.
 * The inserted path is relative to the activity folder; a project's files show under the project's name.
 */
async function loadFiles(session: Session) {
  const { environmentId, workspaceId } = session.target
  const own = { environmentId, ...(workspaceId ? { workspaceId } : {}) }
  const listing = (target: typeof own & { projectId?: string; worktreeId?: string }, name?: string) =>
    window.mirai!.command(command('files.list', target, { recursive: true })).then(result => ({ result, name }))
  const projects = workspaceId
    ? ((await window.mirai!.command(command('workspace.projects', own)).catch(() => ({ projects: [] }))).projects as Record<string, unknown>[] ?? [])
      .filter(p => p.state === 'Pronta' && typeof p.worktreeId === 'string' && typeof p.projectId === 'string')
    : []
  const [first, ...rest] = await Promise.allSettled([listing(own),
    ...projects.map(p => listing({ ...own, projectId: String(p.projectId), worktreeId: String(p.worktreeId) }, String(p.name)))])
  if (first.status === 'rejected') throw first.reason
  const cwd = String(first.value.result.path)
  return projects.map(p=>resourceItem('project',String(p.projectId),String(p.name))).concat([first, ...rest].flatMap(entry => {
    if (entry.status !== 'fulfilled') return []
    const { result, name } = entry.value, root = String(result.path).replace(/[/\\]+$/, '')
    return (Array.isArray(result.files) ? result.files : []).map((file):Item => {
      const path = workspacePath(`${root}/${String(file)}`, cwd)
      return { group:'file', key: path, label: path, description: name, insert: `@${path.includes(' ') ? `"${path}"` : path} ` }
    })
  }))
}

function resourceItem(kind:MentionResource,id:string,label:string):Item {
  return {key:`${kind}:${id}`,label,group:kind,insert:resourceMention(kind,id,label)+' ',
    description:kind==='terminal' ? t('mentionTerminalHistory') : undefined}
}

async function loadTerminals(session:Session) {
  const {environmentId,workspaceId}=session.target
  if(!workspaceId)return []
  const {terminals}=await window.mirai!.command(command('terminal.list',{environmentId,workspaceId}))
  return (Array.isArray(terminals) ? terminals.filter(isRecord) : [])
    .filter(item=>typeof item.id==='string' && typeof item.name==='string')
    .map(item=>resourceItem('terminal',String(item.id),/^\d+$/.test(String(item.name)) ? t('terminalNumber',String(item.name)) : String(item.name)))
}

const mentionGroups=[{id:'project',label:'projects',icon:'project'},{id:'file',label:'files',icon:'file'},{id:'terminal',label:'terminals',icon:'terminal'},
  {id:'session',label:'sessions',icon:'chat'}] as const
const panelDescriptions={mcp:'codexMcpHint',skills:'codexSkillsHint',status:'codexStatusHint'} as const
type CodexMenu = {skills:readonly CodexSkill[]; open:(panel:CodexPanel)=>void; insert:(skill:CodexSkill,start:number,end:number)=>void}

/**
 * The "/" and "@" menus of the composer: arrows move, Enter, Tab or a click inserts, Esc closes.
 * `apply` receives the new text and where the caret goes.
 */
export function useComposerMenus(session: Session, draft: string, caret: number, allowProvider:boolean, apply: (text: string, caret: number) => void,
  onMention: (caret: number) => boolean, otherSessions:Session[] = [], codex?:CodexMenu) {
  const typed = trigger(draft, caret, !!codex)
  // A mention already picked (the caret on it after a click or a drop) is not a search.
  const found = typed && !(typed.kind === '@' && onMention(caret)) ? typed : undefined
  const kind = found?.kind
  const inline=found?.inline===true
  const connect=kind==='/' && allowProvider&&!inline
  const catalog = providerCatalogKey(session,kind)
  const [loaded, setSource] = useState<{ catalog: string; revision?:number; kind: '/' | '@'; items: Item[]; pending: number; error?: string }>()
  const commandRevision=kind==='/' ? session.events.findLast(event=>event.kind==='chat.commands.changed'&&
    isRecord(event.payload.context)&&event.payload.context.provider===(session.provider??'claude'))?.sequence : undefined
  const source=loaded?.catalog===catalog&&loaded.kind===kind&&loaded.revision===commandRevision ? loaded : undefined
  // The highlighted item, back to the first whenever the query changes.
  const [pick, setPick] = useState({ query: '', index: 0 })
  const [closed, setClosed] = useState<string>()
  const id = found && `${found.kind}${found.start}`
  const menuId=useId()
  const open=!!found&&closed!==id
  const latest = useRef(session)
  latest.current = session
  const refreshing=useRef<string>(undefined)
  // Each menu opening discovers a fresh catalog. Notifications re-read that connection without rediscovering skills again.
  useEffect(()=>{
    if(!open||kind!=='/')refreshing.current=undefined
    if(!open||!kind||inline){setSource(undefined);return}
    let live=true
    const current=latest.current
    const refresh=connect&&refreshing.current!==catalog
    if(kind==='/')refreshing.current=catalog
    const lists=kind==='/'
      ? [loadCommands(current,connect,refresh)]
      : [loadFiles(current),loadTerminals(current)].map(list=>list.then(items=>({items,pending:0})))
    setSource({catalog,revision:commandRevision,kind,items:[],pending:lists.length})
    for(const list of lists)void list.then(result=>{
      if(live)setSource(previous=>previous&&{...previous,items:[...previous.items,...result.items],pending:previous.pending-1+result.pending})
    },error=>{
      if(live)setSource(previous=>previous&&{...previous,error:errorText(error),pending:previous.pending-1})
    })
    return ()=>{live=false}
  },[open,kind,connect,catalog,commandRevision,inline])
  const query = kind==='@' ? mentionNameKey(found?.query??'') : found?.query.toLowerCase() ?? ''
  const setActive = (index: number) => setPick({ query, index })
  useEffect(() => { if (!id) setClosed(undefined) }, [id])

  const sessions = kind!=='@' ? [] : otherSessions.filter(other=>!other.ended && other.target.sessionId)
    .map(other=>resourceItem('session',other.target.sessionId!,other.title))
  const panels:Item[]=codex&&kind==='/'&&!inline?(Object.keys(panelDescriptions) as CodexPanel[]).map(panel=>({
    key:panel,label:'/'+panel,description:t(panelDescriptions[panel]),insert:'',panel,
  })):[]
  const skills:Item[]=codex&&kind==='/'?codex.skills.map(skill=>({key:skill.path,label:'/'+skill.name,
    description:skill.description,insert:'',skill})):[]
  const matches=panels.concat(inline?[]:(source?.kind===kind ? source?.items ?? [] : []).filter(item=>!panels.some(panel=>panel.key===item.key)))
    .concat(skills)
    .concat(sessions)
    .filter(() => kind!=='/' || allowProvider)
    .filter(item => kind==='/' ? item.label.slice(1).toLowerCase().startsWith(query) : mentionNameKey(item.label).includes(query) || item.group==='file' && !!item.description && mentionNameKey(item.description).includes(query))
  const groups=kind==='@' ? mentionGroups.map(group=>({...group,items:matches.filter(item=>item.group===group.id).slice(0,20)})) : []
  const items=kind==='@' ? groups.flatMap(group=>group.items) : matches
  const active = pick.query===query && items.length ? Math.min(pick.index,items.length-1) :
    kind==='/' ? Math.max(0,items.findIndex(item=>item.label.slice(1).toLowerCase()===query)) : 0
  const menu=useRef<HTMLDivElement>(null)
  function choose(item: Item) {
    if (!found) return
    if(codex&&item.panel){apply('',0);codex.open(item.panel);return}
    if(codex&&item.skill){codex.insert(item.skill,found.start,found.end??caret);return}
    const text = draft.slice(0, found.start) + item.insert + draft.slice(caret).replace(/^\S*/, '')
    apply(text, found.start + item.insert.length)
  }
  /** Handles the menu keys; true when the key belonged to the menu. */
  function keyDown(event: KeyboardEvent) {
    if (!open || !id) return false
    if (event.key === 'Escape') { setClosed(id); return true }
    if (!items.length) return event.key === 'ArrowDown' || event.key === 'ArrowUp'
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const step = event.key === 'ArrowDown' ? 1 : -1
      const next=(active+step+items.length)%items.length
      setActive(next)
      menu.current?.querySelectorAll('[role=option]')[next]?.scrollIntoView({block:'nearest'})
      return true
    }
    if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') { choose(items[Math.min(active, items.length - 1)]); return true }
    return false
  }
  const pending = !source || source.pending > 0
  const codexCommandsLoading = !!codex && connect && pending
  const note = !items.length && !codexCommandsLoading && (inline?t('codexSkillEmpty'):pending ? t('loading') : source.error ?? (kind==='/' ? t('noCommands') : t('noMentionMatches')))
  function option(item:Item,icon?:'file'|'terminal'|'chat'|'project') {
    const index=items.indexOf(item)
    const folder=item.group==='file' ? item.label.slice(0,item.label.lastIndexOf('/')+1) : ''
    const detail=[item.description,folder].filter(Boolean).join(' · ')
    const matchesByName=item.group&&item.group!=='file'?items.filter(other=>other.group===item.group&&mentionNameKey(other.label)===mentionNameKey(item.label)):[]
    const position=matchesByName.length>1?matchesByName.indexOf(item)+1:undefined
    return <button key={item.key} id={menuId+'-'+index} type="button" role="option" title={item.group==='file' ? item.label : undefined} aria-selected={index===active} tabIndex={-1}
      onMouseDown={event=>event.preventDefault()} onMouseEnter={()=>setActive(index)} onClick={()=>choose(item)}>
      {icon && <Icon name={icon}/>}<span>{item.skill ?
        <strong className="codex-skill-name"><span>{item.label}</span><SkillOriginIcon skill={item.skill}/></strong> :
        <strong>{item.label.slice(folder.length)}{position!==undefined && <small>{' · '+position}</small>}</strong>}
        {detail && <small>{detail}</small>}{item.argumentHint && <small className="command-argument">{item.argumentHint}</small>}</span>
    </button>
  }
  const node = open && <div id={menuId} className="composer-menu mention" ref={menu} role="listbox" aria-label={kind==='/' ? t('commands') : t('mentions')}>
    {note && <p className="composer-menu-note">{note}</p>}
    {kind==='/' ? <>{items.some(item=>item.panel)&&<p className="composer-menu-note">{t('sessionPanels')}</p>}
    {items.filter(item=>item.panel).map(item=>option(item))}
    {items.some(item=>!item.skill&&!item.panel)&&<p className="composer-menu-note">{t('agentCommands')}</p>}
    {items.filter(item=>!item.skill&&!item.panel).map(item=>option(item))}
    {codexCommandsLoading && <p className="composer-menu-note" role="status">{t('loading')}</p>}
    {items.some(item=>item.skill)&&<fieldset className="menu-group mention-group" key="skills">
      <legend className="composer-menu-note">{t('codexSkills')}</legend>{items.filter(item=>item.skill).map(item=>option(item))}
    </fieldset>}</> : groups.filter(group=>group.items.length).map(group=>
      <fieldset className="menu-group mention-group" key={group.id}>
        <legend className="composer-menu-note">{t(group.label)}</legend>
        {group.items.map(item=>option(item,group.icon))}
      </fieldset>)}
  </div>
  return { node, keyDown, fieldProps: open ? {
    'aria-controls': menuId,
    'aria-autocomplete': 'list' as const,
    'aria-activedescendant': items.length ? menuId+'-'+active : undefined,
  } : {} }
}
