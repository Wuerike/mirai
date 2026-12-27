import { useCallback, useRef, useState, type KeyboardEvent } from 'react'
import type { CodexSkill } from '@mirai/contracts'
import { Check, Input, Button, MenuButton, MenuOption } from '../../ui'
import { Icon } from '../../Icon'
import { t } from '../../settings/text'
import { clock } from '../../ui/format'
import type { Session } from '../../navigation'
import { agentCommands, commandRevision, type AgentCommand } from '../agentCommands'
import { Footer, PanelLoading, RefreshButton } from './PanelLayout'
import { useSnapshot } from './useSnapshot'
import { origins, originChoices, skillOrigin, SkillOriginIcon, type SkillOrigin } from '../SkillOrigin'

export function NativeSkills({session,insert}:{session:Session;insert:(text:string)=>void}){
  const current=useRef(session)
  current.current=session
  const reload=useRef(true)
  const restricted=session.provider==='opencode'&&session.accessMode!=='full-access'
  const load=useCallback(async()=>{
    if(restricted)return {commands:[]}
    const refresh=reload.current
    reload.current=false
    const {commands}=await agentCommands(current.current,true,refresh,true)
    return {commands,updated:Date.now()}
  },[restricted])
  const {value,busy,error,refresh}=useSnapshot(load,commandRevision(session))
  if(restricted)return <p className="agent-note" role="status">{t('openCodeRestrictedCommands')}</p>
  return <Skills native catalog={{skills:value?.commands??[],loading:busy,error,updated:value?.updated,
    refresh:()=>{reload.current=true;return refresh()}}} insert={item=>insert('/'+item.name)}/>
}

type Choice = CodexSkill | AgentCommand
const choiceKey=(item:Choice)=>'path' in item?item.path:item.name
export function Skills<T extends Choice>({catalog, insert, native=false}: {
  catalog: {skills:T[];loading:boolean;error?:string;errors?:number;updated?:number;refresh:()=>Promise<void>}
  insert:(skill:T)=>void;native?:boolean
}) {
  const [query, setQuery] = useState('')
  const [onlySkills,setOnlySkills]=useState(false)
  const [scope, setScope] = useState<SkillOrigin>('all')
  const [path, setPath] = useState<string>()
  const [copied, setCopied] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const filter = query.trim().toLowerCase()
  const classified=native&&catalog.skills.some(item=>'skill' in item&&item.skill)
  const visible = catalog.skills.filter(item => (!classified||!onlySkills||'skill' in item&&item.skill) &&
     (scope === 'all' || 'path' in item && skillOrigin(item) === scope) &&
    (item.name+' '+item.description).toLowerCase().includes(filter))
  const selected = visible.find(item => choiceKey(item) === path)
  const file=selected&&('path' in selected?selected.path:selected.skill?.path)
  function navigate(event: KeyboardEvent, index: number) {
    if (event.nativeEvent.isComposing) return
    if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      if (!visible.length) return
      event.preventDefault()
      const next = index < 0 ? event.key === 'ArrowDown' ? 0 : visible.length - 1 : index + (event.key === 'ArrowDown' ? 1 : -1)
      if (next < 0) search.current?.focus()
      else list.current?.querySelectorAll<HTMLButtonElement>('[role=option]')[Math.min(next, visible.length - 1)]?.focus()
    } else if (index >= 0 && event.key === 'Enter') {
      event.preventDefault()
      if (event.repeat) return
      const skill = visible[index]
      if (selected === skill) insert(skill)
      else {setPath(choiceKey(skill));setCopied(false)}
    }
  }
  const insertButton=selected&&<Button variant="primary" aria-label={t('composerInsert')} onClick={() => insert(selected)}>{t('composerInsert')} <kbd>Enter</kbd></Button>
  const originLabel = t('codexSkillScope')
  const selectedOrigin = origins[scope]
  const initialLoading = catalog.loading && catalog.updated===undefined
  const countLabel = native ? (visible.length===1?'singleCommandFound':'commandsFoundCount') :
    (visible.length===1?'singleSkillFound':'codexSkillCount')
  const footer = initialLoading ? undefined : catalog.loading ? t('refreshing') :
    catalog.updated!==undefined ? t(countLabel, visible.length)+' · '+t('readOn')+' '+clock(catalog.updated) : undefined
  return <>
    <div className="agent-filter">
      <Input data-panel-focus type="search" ref={search} aria-label={t(native?'agentSkillsSearch':'codexSkillSearch')} placeholder={t(native?'agentSkillsSearch':'codexSkillSearch')}
        value={query} onChange={event => {setQuery(event.target.value);setPath(undefined)}} onKeyDown={event => navigate(event, -1)}/>
      {classified&&<label><Check checked={onlySkills}
        onChange={event=>{setOnlySkills(event.target.checked);setPath(undefined)}}/>{t('onlySkills')}</label>}
      {!native&&<MenuButton label={originLabel} buttonLabel={originLabel+' · '+t(selectedOrigin.label)}
        className="agent-skill-origin-filter" menuClassName="agent-skill-origins"
        button={<><Icon name={selectedOrigin.icon}/><span>{t(selectedOrigin.label)}</span><Icon name="chevron"/></>}>
        {close => originChoices.map(origin => <MenuOption key={origin} selected={scope===origin}
          onClick={() => {setScope(origin);setPath(undefined);close()}}>
          <Icon name={origins[origin].icon}/>{t(origins[origin].label)}
        </MenuOption>)}
      </MenuButton>}
    </div>
    {(catalog.error || !!catalog.errors) && <p className="agent-note" role="status">{catalog.error ?? t('codexSkillErrors',catalog.errors)}</p>}
    {initialLoading ? <PanelLoading/> : catalog.updated!==undefined && <div className="agent-split">
      <div ref={list} className="agent-list" role="listbox" aria-label={t(native?'agentSkills':'codexSkills')}>
        {visible.map((skill,index) => <button type="button" role="option" key={choiceKey(skill)} aria-selected={selected===skill}
          onClick={() => {setPath(choiceKey(skill));setCopied(false)}} onKeyDown={event => navigate(event,index)}>
          <strong className="agent-skill-name"><span>{native&&'/'}{skill.name}</span>{'path' in skill&&<SkillOriginIcon skill={skill}/>}</strong>
        </button>)}
        {!visible.length && <p className="agent-note">{t(native?'noCommandsFound':'codexSkillEmpty')}</p>}
      </div>
      <div className="agent-detail" aria-live="polite">
        {selected ? <>
          <h3 className="agent-skill-name"><span>{native&&'/'}{selected.name}</span>{'path' in selected&&<SkillOriginIcon skill={selected}/>}</h3>
          {native&&<div className="agent-actions">{insertButton}</div>}
          <p>{selected.description}</p>
          {'argumentHint' in selected&&selected.argumentHint&&!selected.skill&&<code>{selected.argumentHint}</code>}
          {file&&<code>{file}</code>}
          <div className="agent-actions">
            {!native&&insertButton}
            {file&&<Button onClick={() => void navigator.clipboard.writeText(file).then(() => setCopied(true))}>{t(copied?'copied':'copyPath')}</Button>}
          </div>
        </> : visible.length > 0 && <p className="agent-note">{t(native?'agentSkillsDetails':'codexSkillDetails')}</p>}
      </div>
    </div>}
    <Footer message={footer}>
      <RefreshButton busy={catalog.loading} retry={!!(catalog.error||catalog.errors)} onClick={() => void catalog.refresh()}/>
    </Footer>
  </>
}
