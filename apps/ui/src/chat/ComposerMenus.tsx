import { t } from '../settings/text'
import { useId, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { composerCommand, composerPanels, mentionNameKey, type ComposerPanel, type CodexSkill } from '@mirai/contracts'
import { Icon } from '../Icon'
import type { Session } from '../navigation'
import {menuSources,resourceItem,type Suggestion,type Source} from './suggestionRecovery'
import {Recovery} from '../ui'
import {MenuIssue} from './MenuIssue'
import { SkillOriginIcon } from './SkillOrigin'
import { agentCommands, commandRevision, panelHint } from './agentCommands'

interface Item extends Suggestion {panel?:ComposerPanel;skill?:CodexSkill}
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

async function loadCommands(session:Session,connect:boolean,refresh:boolean) {
  const {commands,pending}=await agentCommands(session,connect,refresh)
  return {...pending&&{cause:'agentNativeCommandUnavailable'},items:commands.map(({name,description,argumentHint})=>({
    key:name,label:'/'+name,description,argumentHint,insert:'/'+name+' ',
  }))}
}

const mentionGroups=[{id:'project',label:'projects',icon:'project'},{id:'file',label:'files',icon:'file'},{id:'terminal',label:'terminals',icon:'terminal'},
  {id:'session',label:'sessions',icon:'chat'}] as const
type CodexMenu = {cause?:string;loading:boolean;errors?:number;refresh:()=>Promise<void>;skills:readonly CodexSkill[]; insert:(skill:CodexSkill,start:number,end:number)=>void}

/**
 * The "/" and "@" menus of the composer: arrows move, Enter, Tab or a click inserts, Esc closes.
 * `apply` receives the new text and where the caret goes.
 */
export function useComposerMenus(session: Session, draft: string, caret: number, allowProvider:boolean, apply: (text: string, caret: number) => void,
  onMention: (caret: number) => boolean, openPanel:(panel:ComposerPanel)=>void, otherSessions:Session[] = [], codex?:CodexMenu) {
  const typed = trigger(draft, caret, !!codex)
  // A mention already picked (the caret on it after a click or a drop) is not a search.
  const found = typed && !(typed.kind === '@' && onMention(caret)) ? typed : undefined
  const kind = found?.kind
  const inline=found?.inline===true
  const connect=kind==='/' && allowProvider&&!inline
  const catalog = providerCatalogKey(session,kind)
  const [loaded, setSource] = useState<{ catalog: string; revision?:number; kind: '/' | '@'; lists: Source[] }>()
  const revision=kind==='/' ? commandRevision(session) : undefined
  const source=loaded?.catalog===catalog&&loaded.kind===kind&&loaded.revision===revision ? loaded : undefined
  // The highlighted item, back to the first whenever the query changes.
  const [pick, setPick] = useState<{query:string;index:number}>()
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
    const current=latest.current
    const refresh=connect&&refreshing.current!==catalog
    if(kind==='/')refreshing.current=catalog
    const reader=menuSources(current.target,current.cwd,req=>window.mirai!.command(req),
      lists=>setSource({catalog,revision,kind,lists}))
    if(kind==='@')reader.mentions()
    else if(connect)reader.commands(retry=>loadCommands(current,connect,refresh||retry))
    else setSource({catalog,revision,kind,lists:[]})
    return reader.dispose
  },[open,kind,connect,catalog,revision,inline])
  const sources=source?.lists??[]
  const failures=sources.filter(list=>list.cause)
  const skillsIssue=kind==='/'&&codex&&!codex.loading&&(codex.cause||codex.errors)?codex:undefined
  const blocked=!!(failures.length||skillsIssue)
  const pending=(!source&&!inline)||sources.some(list=>list.pending)||(kind==='/'&&!!codex?.loading)
  const query = kind==='@' ? mentionNameKey(found?.query??'') : found?.query.toLowerCase() ?? ''
  if (pick && (!open || pick.query !== query)) setPick(undefined)
  const setActive = (index: number) => setPick({ query, index })
  useEffect(() => { if (!id) setClosed(undefined) }, [id])

  const sessions = kind!=='@' ? [] : otherSessions.filter(other=>!other.ended && other.target.sessionId)
    .map(other=>resourceItem('session',other.target.sessionId!,other.title))
  const panels:Item[]=kind==='/'&&!inline&&!draft.slice(caret).trim()?composerPanels.map(panel=>({
    key:panel,label:'/'+panel,description:t(panelHint(session.provider,panel)),insert:'',panel,
  })):[]
  // An exact alias must be selectable ahead of longer native completions.
  const local = kind==='/' && !inline ? composerCommand(session.provider,draft) : undefined
  if (typeof local==='object' && !panels.some(item=>item.key===query) && draft.trim().toLowerCase()==='/'+query) {
    panels.unshift({key:query,label:'/'+query,description:t(panelHint(session.provider,local.panel)),insert:'',panel:local.panel})
  }
  const skills:Item[]=codex&&kind==='/'?codex.skills.map(skill=>({key:skill.path,label:'/'+skill.name,
    description:skill.description,insert:'',skill})):[]
  const matches=panels.concat(inline?[]:sources.flatMap(list=>list.items).filter(item=>!panels.some(panel=>panel.key===item.key)))
    .concat(skills)
    .concat(sessions)
    .filter(() => kind!=='/' || allowProvider)
    .filter(item => kind==='/' ? item.label.slice(1).toLowerCase().startsWith(query) : mentionNameKey(item.label).includes(query) || item.group==='file' && !!item.description && mentionNameKey(item.description).includes(query))
  const groups=kind==='@' ? mentionGroups.map(group=>({...group,items:matches.filter(item=>item.group===group.id).slice(0,20)})) : []
  const items=kind==='@' ? groups.flatMap(group=>group.items) : matches
  const active = pick?.query===query && items.length ? Math.min(pick.index,items.length-1) :
    kind==='/' ? Math.max(0,items.findIndex(item=>item.label.slice(1).toLowerCase()===query)) : 0
  const menu=useRef<HTMLDivElement>(null)
  const errors=useRef<HTMLDivElement>(null)
  function choose(item: Item) {
    if (!found) return
    if(item.panel){apply('',0);openPanel(item.panel);return}
    if(codex&&item.skill){codex.insert(item.skill,found.start,found.end??caret);return}
    const text = draft.slice(0, found.start) + item.insert + draft.slice(caret).replace(/^\S*/, '')
    apply(text, found.start + item.insert.length)
  }
  /** Handles the menu keys; true when the key belonged to the menu. */
  function keyDown(event: KeyboardEvent) {
    if (!open || !id) return false
    if (event.key === 'Escape') { setClosed(id); return true }
    if(event.key==='F6'&&blocked){
      errors.current?.querySelector<HTMLButtonElement>('.suggestion-issue button')?.focus()
      return true
    }
    if(!items.length&&event.key==='Enter'&&!event.shiftKey&&(blocked||pending))return true
    if(event.key==='Enter'&&local==='blocked')return false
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
  const commandsLoading = kind==='/'&&pending
  const truncated=sources.some(list=>list.truncated)
  const note=!items.length&&!commandsLoading&&!blocked&&!truncated&&
    (pending?t('loading'):inline?t('codexSkillEmpty'):kind==='/'?t('noCommands'):t('noMentionMatches'))
  function recover(run:()=>void){
    menu.current?.closest('form')?.querySelector<HTMLTextAreaElement>('.composer-field textarea')?.focus({preventScroll:true})
    run()
  }
  function option(item:Item,icon?:'file'|'terminal'|'chat'|'project') {
    const index=items.indexOf(item)
    const folder=item.group==='file' ? item.label.slice(0,item.label.lastIndexOf('/')+1) : ''
    const detail=[item.description,folder].filter(Boolean).join(' · ')
    const matchesByName=item.group&&item.group!=='file'?items.filter(other=>other.group===item.group&&mentionNameKey(other.label)===mentionNameKey(item.label)):[]
    const position=matchesByName.length>1?matchesByName.indexOf(item)+1:undefined
    return <button key={item.key} id={menuId+'-'+index} type="button" role="option" title={item.group==='file' ? item.label : undefined} aria-selected={index===active} tabIndex={-1}
      onMouseDown={event=>event.preventDefault()} onMouseEnter={()=>setActive(index)} onClick={()=>choose(item)}>
      {icon && <Icon name={icon}/>}<span>{item.skill ?
        <strong className="agent-skill-name"><span>{item.label}</span><SkillOriginIcon skill={item.skill}/></strong> :
        <strong>{item.label.slice(folder.length)}{position!==undefined && <small>{' · '+position}</small>}</strong>}
        {detail && <small>{detail}</small>}{item.argumentHint && <small className="command-argument">{item.argumentHint}</small>}</span>
    </button>
  }
  const node = open && <div className="composer-menu mention" ref={menu}>
    {blocked&&<Recovery><div ref={errors}>
    {failures.map(list=><MenuIssue key={list.key} operation={list.operation} cause={list.cause!} project={list.project}
      partial={list.partial} attempts={list.attempts} recover={()=>recover(list.recover)}/>)}
    {skillsIssue&&<MenuIssue operation="chat.codexComposer" cause={skillsIssue.cause??'codexSkillUnavailable'}
      partial={!!skillsIssue.errors} recover={()=>recover(()=>void skillsIssue.refresh())}/>}
    </div></Recovery>}
    {blocked&&<p className="composer-menu-note">{t('suggestKeys')}</p>}
    {truncated&&<p className="composer-menu-note" role="status" data-suggestion-limit>{t('suggestFilesLimit')}</p>}
    {groups.some(group=>group.items.length===20&&matches.filter(i=>i.group===group.id).length>20)&&
      <p className="composer-menu-note" role="status">{t('suggestGroupLimit')}</p>}
    <div id={menuId} className="menu-group" role="listbox" aria-label={kind==='/' ? t('commands') : t('mentions')}>
    {note && <p className="composer-menu-note" data-empty={pending?undefined:true}>{note}</p>}
    {kind==='/' ? <>{items.some(item=>item.panel)&&<p className="composer-menu-note">{t('sessionPanels')}</p>}
    {items.filter(item=>item.panel).map(item=>option(item))}
    {items.some(item=>!item.skill&&!item.panel)&&<p className="composer-menu-note">{t('agentCommands')}</p>}
    {items.filter(item=>!item.skill&&!item.panel).map(item=>option(item))}
    {commandsLoading && <p className="composer-menu-note" role="status">{t('loading')}</p>}
    {items.some(item=>item.skill)&&<fieldset className="menu-group mention-group" key="skills">
      <legend className="composer-menu-note">{t('codexSkills')}</legend>{items.filter(item=>item.skill).map(item=>option(item))}
    </fieldset>}</> : groups.filter(group=>group.items.length).map(group=>
      <fieldset className="menu-group mention-group" key={group.id}>
        <legend className="composer-menu-note">{t(group.label)}</legend>
        {group.items.map(item=>option(item,group.icon))}
      </fieldset>)}
    </div>
  </div>
  return { node, keyDown, fieldProps: open ? {
    'aria-controls': menuId,
    'aria-autocomplete': 'list' as const,
    'aria-activedescendant': items.length ? menuId+'-'+active : undefined,
  } : {} }
}
