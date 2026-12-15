import { t } from '../settings/text'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { command, isRecord, providerNames, resourceMention, type MentionResource } from '@mirai/contracts'
import { Icon } from '../Icon'
import type { Session } from '../navigation'
import { relativePath } from './labels'
import { errorText } from '../ui/useAction'

interface Item { key: string; label: string; description?: string; insert: string; group?: 'file'|MentionResource }
/** What the text before the caret asks for: "/" at the start of the message, "@" at the start of a word. */
interface Trigger { kind: '/' | '@'; start: number; query: string }

function trigger(draft: string, caret: number): Trigger | undefined {
  const before = draft.slice(0, caret)
  const slash = /^\/(\S*)$/.exec(before)
  if (slash) return { kind: '/', start: 0, query: slash[1] }
  const at = /(^|\s)@(?:"([^"\n]*)|([^\s"]*))$/.exec(before)
  if (at) return { kind: '@', start: at.index + at[1].length, query: at[2] ?? at[3] }
  return undefined
}

export function providerCatalogKey(session: Session) {
  return JSON.stringify([session.key, session.target.conversationId, session.provider ?? 'claude'])
}

/** Full command lists are reusable only within the same native conversation and provider. */
const commandLists = new Map<string, Promise<Item[]>>()

function loadCommands(session: Session,connect:boolean) {
  const key = providerCatalogKey(session)
  let list = commandLists.get(key)
  if (!list) {
    list = window.mirai!.command(command('chat.commands', session.target,{connect})).then(result => {
      const items=(Array.isArray(result.commands) ? result.commands : []).filter(isRecord)
        .map(c => ({ key: String(c.name), label: `/${String(c.name)}`, get description(){ return ['new','clear'].includes(String(c.name)) ? t('resetThisSessionsContext') : c.name==='resume' ? t('resumeActivitySession') : String(c.description ?? '') }, insert: `/${String(c.name)} ` }))
      if(result.localOnly)items.push({key:'',get label(){return t('listProviderCommands',providerNames[session.provider ?? 'claude'])},get description(){return t('connectTheAgent')},insert:''})
      return items
    })
    if (connect) {
      commandLists.set(key, list)
      list.catch(() => { if (commandLists.get(key) === list) commandLists.delete(key) })
    }
  }
  return list
}

/**
 * The activity's files and those of its ready projects, read again each time the "@" menu opens.
 * The inserted path is relative to the session folder; a project's files show under the project's name.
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
  const cwd = session.cwd ?? String(first.value.result.path)
  return [first, ...rest].flatMap(entry => {
    if (entry.status !== 'fulfilled') return []
    const { result, name } = entry.value, root = String(result.path)
    return (Array.isArray(result.files) ? result.files : []).map((file):Item => {
      const path = relativePath(`${root}/${String(file)}`, cwd)
      return { group:'file', key: path, label: name ? `${name}/${String(file)}` : path, insert: `@${path.includes(' ') ? `"${path}"` : path} ` }
    })
  })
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

const mentionGroups=[{id:'file',label:'files',icon:'file'},{id:'terminal',label:'terminals',icon:'terminal'},
  {id:'session',label:'sessions',icon:'chat'}] as const

/**
 * The "/" and "@" menus of the composer: arrows move, Enter, Tab or a click inserts, Esc closes.
 * `apply` receives the new text and where the caret goes.
 */
export function useComposerMenus(session: Session, draft: string, caret: number, allowProvider:boolean, apply: (text: string, caret: number) => void,
  onMention: (caret: number) => boolean, otherSessions:Session[] = []) {
  const typed = trigger(draft, caret)
  // A mention already picked (the caret on it after a click or a drop) is not a search.
  const found = typed && !(typed.kind === '@' && onMention(caret)) ? typed : undefined
  const kind = found?.kind
  const [allCommands,setAllCommands]=useState(false)
  const connect=kind==='/' && allowProvider && (allCommands || !'resume'.startsWith(found?.query.toLowerCase() ?? ''))
  const catalog = providerCatalogKey(session)
  const [loaded, setSource] = useState<{ catalog: string; kind: '/' | '@'; items: Item[]; pending: number; error?: string }>()
  const source = loaded?.catalog === catalog ? loaded : undefined
  // The highlighted item, back to the first whenever the query changes.
  const [pick, setPick] = useState({ query: '', index: 0 })
  const [closed, setClosed] = useState<string>()
  const id = found && `${found.kind}${found.start}`
  const latest = useRef(session)
  latest.current = session
  // Commands are cached per session. Files and terminals may change between mentions.
  useEffect(() => {
    if (!kind) {setSource(undefined);setAllCommands(false);return}
    let live = true
    const lists=kind==='/' ? [loadCommands(latest.current,connect)] : [loadFiles(latest.current),loadTerminals(latest.current)]
    setSource({catalog,kind,items:[],pending:lists.length})
    for(const list of lists){
      void list.then(items=>{
        if(live)setSource(current=>current && {...current,items:[...current.items,...items],pending:current.pending-1})
      },error=>{
        if(live)setSource(current=>current && {...current,error:errorText(error),pending:current.pending-1})
      })
    }
    return () => { live = false }
  }, [kind,connect,catalog])
  const query = found?.query.toLowerCase() ?? ''
  const setActive = (index: number) => setPick({ query, index })
  useEffect(() => { if (!id) setClosed(undefined) }, [id])

  const sessions = kind!=='@' ? [] : otherSessions.filter(other=>!other.ended && other.target.sessionId &&
    (!other.assignment || other.assignment.state==='active' || other.assignment.state==='blocked' && other.assignment.intent==='read'))
    .map(other=>resourceItem('session',other.target.sessionId!,other.title))
  const matches=(source?.kind===kind ? source?.items ?? [] : [])
    .concat(sessions)
    .filter(item => kind!=='/' || allowProvider || ['new','clear','resume'].includes(item.key))
    .filter(item => kind==='/' ? item.key.toLowerCase().startsWith(query) : item.label.toLowerCase().includes(query))
  const groups=kind==='@' ? mentionGroups.map(group=>({...group,items:matches.filter(item=>item.group===group.id).slice(0,20)})) : []
  const items=kind==='@' ? groups.flatMap(group=>group.items) : matches
  const active = pick.query===query && items.length ? Math.min(pick.index,items.length-1) : 0
  const open = !!found && closed !== id
  const menu=useRef<HTMLDivElement>(null)
  function choose(item: Item) {
    if (!found) return
    if(found.kind==='/' && !item.key){setAllCommands(true);return}
    const text = draft.slice(0, found.start) + item.insert + draft.slice(caret).replace(/^\S*/, '')
    apply(text, found.start + item.insert.length)
  }
  /** Handles the menu keys; true when the key belonged to the menu. */
  function keyDown(event: KeyboardEvent) {
    if (!open || !id) return false
    if (event.key === 'Escape') { setClosed(id); return true }
    if (!items.length) return false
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
  const note = !items.length && (!source || source.pending ? t('loading') : source.error ?? (kind==='/' ? t('noCommands') : t('noMentionMatches')))
  function option(item:Item,icon?:'file'|'terminal'|'chat') {
    const index=items.indexOf(item)
    const duplicate=item.group && item.group!=='file' && items.some(other=>other!==item && other.group===item.group && other.label===item.label)
    const id=duplicate ? item.key.split(':').at(-1) : undefined
    return <button key={item.key} type="button" role="option" aria-selected={index===active} tabIndex={-1}
      onMouseDown={event=>event.preventDefault()} onMouseEnter={()=>setActive(index)} onClick={()=>choose(item)}>
      {icon && <Icon name={icon}/>}<span><strong>{item.label}{id && <small title={id}>{' · '+id.slice(0,8)}</small>}</strong>
        {item.description && <small>{item.description}</small>}</span>
    </button>
  }
  const node = open && <div className="composer-menu mention" ref={menu} role="listbox" aria-label={kind==='/' ? t('commands') : t('mentions')}>
    {note && <p className="composer-menu-note">{note}</p>}
    {kind==='/' ? items.map(item=>option(item)) : groups.filter(group=>group.items.length).map(group=>
      <fieldset className="menu-group mention-group" key={group.id}>
        <legend className="composer-menu-note">{t(group.label)}</legend>
        {group.items.map(item=>option(item,group.icon))}
      </fieldset>)}
  </div>
  return { node, keyDown }
}
