import { useCallback, useRef, useState, type KeyboardEvent } from 'react'
import { appError,type ProviderName,type CodexSkill } from '@mirai/contracts'
import { Check, Input, Button, MenuButton, MenuOption } from '../../ui'
import { Icon } from '../../Icon'
import { t } from '../../settings/text'
import { clock } from '../../ui/format'
import type { Session } from '../../navigation'
import { agentCommands, commandRevision, type AgentCommand } from '../agentCommands'
import { Footer, PanelLoading, RefreshButton } from './PanelLayout'
import { useSnapshot } from './useSnapshot'
import { keepSkillList,skillFailure } from './skillsRecovery'
import { SkillsIssue } from './SkillsIssue'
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
    const {commands,pending}=await agentCommands(current.current,true,refresh,true)
    if(pending)throw appError('agentNativeCommandUnavailable')
    return {commands,updated:Date.now()}
  },[restricted])
  const {value,busy,cause,refresh}=useSnapshot(load,commandRevision(session),keepSkillList)
  if(restricted)return <p data-skills-restricted className="agent-note" role="status">{t('openCodeRestrictedCommands')}</p>
  return <Skills provider={session.provider??'claude'} catalog={{skills:value?.commands??[],
    updated:cause&&!value?.commands.length?undefined:value?.updated,cause,loading:busy,
    refresh:()=>{reload.current=true;return refresh()}}} insert={item=>insert('/'+item.name)}/>
}

type Choice = CodexSkill | AgentCommand
const choiceKey=(item:Choice)=>'path' in item?item.path:item.name
export function Skills<T extends Choice>({catalog, insert, provider='codex'}: {
  catalog: {skills:T[];loading:boolean;cause?:string;errors?:number;updated?:number;refresh:()=>Promise<void>}
  insert:(skill:T)=>void;provider?:ProviderName
}) {
  const native=provider!=='codex'
  const stale=!!catalog.cause&&catalog.updated!==undefined
  const blocked=!!catalog.cause||catalog.loading
  const issue=catalog.cause||catalog.errors?skillFailure(provider,native?'chat.commands':'skills.list',catalog.cause??'codexSkillUnavailable'):undefined
  const [query, setQuery] = useState('')
  const [onlySkills,setOnlySkills]=useState(false)
  const [scope, setScope] = useState<SkillOrigin>('all')
  const [path, setPath] = useState<string>()

  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const filter = query.trim().toLowerCase()
  const classified=native&&catalog.skills.some(item=>'skill' in item&&item.skill)
  const visible = catalog.skills.filter(item => (!classified||!onlySkills||'skill' in item&&item.skill) &&
     (scope === 'all' || 'path' in item && skillOrigin(item) === scope) &&
    (item.name+' '+item.description).toLowerCase().includes(filter))
  const selected = visible.find(item => choiceKey(item) === path)
  const file=selected&&('path' in selected?selected.path:selected.skill?.path)
  if(path!==undefined&&!selected&&!catalog.loading)setPath(undefined)
  async function retry(){
    await catalog.refresh()
    requestAnimationFrame(()=>{if(document.activeElement===document.body)search.current?.focus()})
  }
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
      if (selected === skill) {if(!blocked)insert(skill)}
      else {setPath(choiceKey(skill))}
    }
  }
  const insertButton=selected&&<Button data-insert-skill disabled={blocked} variant="primary" aria-label={t('composerInsert')} onClick={() => insert(selected)}>{t('composerInsert')} <kbd>Enter</kbd></Button>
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
    {issue&&<SkillsIssue issue={issue} stale={stale} partial={catalog.errors} busy={catalog.loading} recover={()=>void retry()}/>}
    {initialLoading ? <PanelLoading/> : catalog.updated!==undefined && <div className="agent-split" data-stale={stale}>
      <div ref={list} className="agent-list" role="listbox" aria-label={t(native?'agentSkills':'codexSkills')}>
        {visible.map((skill,index) => <button type="button" role="option" key={choiceKey(skill)} aria-selected={selected===skill}
          onClick={() => {setPath(choiceKey(skill))}} onKeyDown={event => navigate(event,index)}>
          <strong className="agent-skill-name"><span>{native&&'/'}{skill.name}</span>{'path' in skill&&<SkillOriginIcon skill={skill}/>}</strong>
        </button>)}
        {!visible.length && !issue && <p className="agent-note" data-empty-skills>{t(native?'noCommandsFound':'codexSkillEmpty')}</p>}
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
            {file&&<CopySkill key={file} file={file} provider={provider} blocked={blocked}/>}
          </div>
        </> : visible.length > 0 && <p className="agent-note">{t(native?'agentSkillsDetails':'codexSkillDetails')}</p>}
      </div>
    </div>}
    <Footer message={footer}>
      <RefreshButton busy={catalog.loading} retry={false} onClick={() => void catalog.refresh()}/>
    </Footer>
  </>
}


function CopySkill({file,provider,blocked}:{file:string;provider:ProviderName;blocked:boolean}){
  const [state,setState]=useState<'idle'|'failed'|'copied'>('idle')
  const [busy,setBusy]=useState(false)
  const button=useRef<HTMLButtonElement>(null)
  async function copy(){
    if(blocked||busy)return
    setBusy(true)
    try{
      await navigator.clipboard.writeText(file)
      setState('copied')
    }catch{setState('failed')}finally{setBusy(false)}
    requestAnimationFrame(()=>{if(document.activeElement===document.body)button.current?.focus()})
  }
  return <>
    <Button ref={button} data-copy-skill disabled={blocked} aria-disabled={busy||blocked}
      aria-busy={busy} onClick={()=>void copy()}>{t(state==='copied'?'copied':'copyPath')}</Button>
    {state==='failed'&&!blocked&&<SkillsIssue busy={busy} issue={skillFailure(provider,'clipboard.writeText','clipboardUnavailable')} recover={()=>void copy()}/>}
  </>
}
