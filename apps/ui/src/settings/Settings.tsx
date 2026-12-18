import {defaultModelKey,defaultEffortKey,findPreferences,labels,normalizePreferenceSearch,preferenceCatalog,type Settings} from '../../../../packages/contracts/src/catalog'
import {isProviderName,unavailableConfiguration} from '@mirai/contracts'
import {DefaultModelFields} from './DefaultModelFields'
import {JsonSettings,PreferenceFields} from "./JsonSettings"
import {PreferenceConflicts} from "./conflicts"
import {updateSettings,useProfile,type PreferenceScope} from "./profile"
import { t } from './text'
import { useEffect,useState } from 'react'
import { AccessModePicker } from '../sessions/AccessModePicker'
import { toolCallLabels, type SessionDefaults } from '../sessions/defaults'
import type { ToolCalls } from '../chat/timeline'
import { Page } from '../ui/Page'
import { MenuButton } from '../ui/Menu'

import { UpdateSettings } from '../updates/UpdateSettings'
import { Appearance } from './AppearanceSettings'
import { Shortcuts,useShortcutActions } from './Shortcuts'
import {matchesShortcut,type ShortcutFilters} from './shortcutView'
import {useLocale} from './locale'
import {slots,type Slot} from './appearance'
import {PreferenceRow,SettingsGroup,SettingsRow} from './SettingsRow'
import {Icon} from '../Icon'
import {modifiedPreference,preferenceKeys,ResetAction} from './settingsReset'
import {agentOptionLabel,agentOptions,selectableAgent,type useAgentInventory} from './useAgentInventory'
export type SettingsPage = 'advanced'| 'preferences'| 'shortcuts'| 'appearance'| 'sessions'|'archive'|'updates'

const pages:{id:SettingsPage;title:string}[] = [
  {id:'preferences',get title(){return t('editorAndTerminal')}},
  {id:'sessions',get title(){return t('sessions')}},
  {id:'shortcuts',get title(){return t('keyboardShortcuts')}},
  {id:'appearance',get title(){return t('appearanceAndLanguage')}},
  {id:'archive',get title(){return t('archiving')}},
  {id:'updates',get title(){return t('updates')}},
  {id:'advanced',get title(){return t('advancedSettings')}},
]
export const settingsTitle=(page:SettingsPage)=>pages.find(p=>p.id===page)!.title

export interface SettingsSearch {query:string;modified:boolean}
const emptySearch:SettingsSearch={query:'',modified:false}
function activeSearch(search:SettingsSearch){return !!search.query.trim()||search.modified}
function useSettingResults(search:SettingsSearch){
 const locale=useLocale(),{values}=useProfile(),actions=useShortcutActions()
 const provider=isProviderName(values['mirai.sessions.defaultAgent'])?values['mirai.sessions.defaultAgent']:'claude'
 const preferences=findPreferences(search.query,locale).filter(key=>key!=='mirai.colors'&&
  (!key.startsWith('mirai.sessions.defaultModel.')&&!key.startsWith('mirai.sessions.defaultEffort.')||key===defaultModelKey(provider)||key===defaultEffortKey(provider))) as string[]
 const query=normalizePreferenceSearch(search.query.trim())
 const colorMatches=findPreferences(search.query,locale).includes('mirai.colors')
 for(const slot of Object.keys(slots) as Slot[]){
  if(colorMatches||normalizePreferenceSearch([slot,t(slots[slot][0])].join(' ')).includes(query))preferences.push('mirai.colors.'+slot)
 }
 const groups=new Map<SettingsPage,Set<string>>()
 if(activeSearch(search))for(const key of preferences){
  if(search.modified&&!modifiedPreference(key,values))continue
  const page:SettingsPage=key.startsWith('mirai.colors.')?'appearance':preferenceCatalog[key as keyof typeof preferenceCatalog].category
  const group=groups.get(page)??new Set<string>()
  group.add(key);groups.set(page,group)
 }
 const shortcuts=activeSearch(search)?new Set(actions.filter(action=>matchesShortcut(action,{query:search.query,categories:[],state:search.modified?'modified':undefined})).map(action=>action.id)):new Set<string>()
 if(shortcuts.size)groups.set('shortcuts',shortcuts)
 return groups
}

export function SettingsList({selected,select,search,setSearch,showResults}:{selected:SettingsPage;select:(page:SettingsPage)=>void;search:SettingsSearch;setSearch:(value:SettingsSearch)=>void;showResults:()=>void}) {
  const groups=useSettingResults(search),searching=activeSearch(search)
  const locale=useLocale(),local=(pt:string,en:string)=>locale==='en'?en:pt
  const label=local('Buscar configurações e atalhos','Search settings and shortcuts')
  const filterLabel=local('Filtrar configurações','Filter settings')
  const modifiedLabel=local('Somente alteradas','Modified only')
  const allLabel=local('Todas as configurações','All settings')
  const filterTitle=search.modified?modifiedLabel:allLabel
  return <section className="nav-group settings-navigation" aria-label={t('settings')}>
    <div className="nav-heading"><h2>{t('settings')}</h2></div>
    <div className="settings-sidebar-search">
      <input className="nav-search" type="search" data-settings-search aria-label={label} placeholder={local('Buscar…','Search…')} title={label} value={search.query} onChange={event=>setSearch({...search,query:event.target.value})} onKeyDown={event=>{if(event.key==='Enter'&&searching)showResults()}} autoComplete="off"/>
      <MenuButton label={filterLabel} buttonLabel={`${filterLabel} · ${filterTitle}`} title={`${filterLabel} · ${filterTitle}`} className={`icon-button settings-filter-trigger${search.modified?' active':''}`} button={<Icon name="filter"/>}>
        {close=><>
          <button type="button" role="option" aria-selected={!search.modified} data-settings-filter="all" onClick={()=>{close();setSearch({...search,modified:false});showResults()}}>{allLabel}</button>
          <button type="button" role="option" aria-selected={search.modified} data-settings-filter="modified" onClick={()=>{close();setSearch({...search,modified:true});showResults()}}>{modifiedLabel}</button>
        </>}
      </MenuButton>
    </div>
    {pages.map(page=><button type="button" key={page.id} data-settings-page={page.id} className="nav-entry" aria-current={page.id===selected&&!searching ? 'page' : undefined} onClick={()=>select(page.id)}>
      <span className="nav-entry-name">{page.title}</span>{searching&&<span className="nav-count" data-settings-count={page.id}>{groups.get(page.id)?.size??0}</span>}
    </button>)}
  </section>
}

export function SettingsDetail({page,defaults,agents,configureAgents,openGuide,search=emptySearch,setSearch=()=>{},focusSearch}:{
  page:SettingsPage;defaults:SessionDefaults;
  agents:ReturnType<typeof useAgentInventory>;configureAgents?:()=>void;openGuide?:()=>void;search?:SettingsSearch;setSearch?:(value:SettingsSearch)=>void;focusSearch:()=>void
}) {
  const {diagnostics,autosaves}=useProfile()
  const [shortcutFilters,setShortcutFilters]=useState<ShortcutFilters>({query:'',categories:[]})
  const locale=useLocale(),local=(pt:string,en:string)=>locale==='en'?en:pt
  const results=useSettingResults(search),searching=activeSearch(search)
  useEffect(()=>{
   function keydown(event:KeyboardEvent){
    const target=event.target
    if(!(target instanceof Element)||!target.closest('.settings-detail,.nav-group')||target.closest('[data-key-capture],[data-shortcut-editor],dialog[open],:popover-open,.settings-code'))return
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='f'){event.preventDefault();event.stopImmediatePropagation();focusSearch()}
    else if(event.key==='Escape'&&searching){event.preventDefault();event.stopImmediatePropagation();setSearch(emptySearch)}
   }
   window.addEventListener('keydown',keydown,true);return ()=>window.removeEventListener('keydown',keydown,true)
  },[searching,setSearch,focusSearch])
  const automatic=searching||['preferences','archive','sessions','appearance'].includes(page)
  const visibleScopes=searching?[...results.keys()]:[page]
  const statuses=visibleScopes.flatMap(scope=>scope==='updates'?[]:autosaves[scope]?[autosaves[scope]!]:[])
  const autosave=statuses.find(status=>status.phase==='saving')??statuses.find(status=>status.phase==='failed')??statuses[0]
  const failed=autosave?.phase==='failed'
  const inline=(page==='preferences'&&!searching||searching&&results.get('preferences')?.has(autosave?.field??''))&&autosave&&Object.hasOwn(labels,autosave.field)
  function apply(patch:Settings){void updateSettings(patch)}
  return <Page title={searching?local('Resultados da busca','Search results'):settingsTitle(page)} className="settings-detail"
    titleExtra={<>
      {automatic&&autosave&&(autosave.phase!=='saved'||page!=='appearance'||searching)&&<span role="status" className="save-status" data-save-state={autosave.phase}>
        {autosave.phase==='saving'?t('saving'):autosave.phase==='saved'?'✓ '+t('settingsSaved'):t('unsaved')}
      </span>}
      {!searching&&(automatic||page==='shortcuts')&&<ResetAction keys={page==='shortcuts'?[]:preferenceKeys(page)} scope="page" shortcuts={page==='shortcuts'} menu/>}
    </>}>
    {automatic&&failed&&!inline&&<div className="save-failure" role="alert">{t('settingsSaveFailed')}
      <button type="button" onClick={autosave.retry}>{t('retryProjectPreparation')}</button></div>}
    {searching&&!!results.size&&<div className="settings-result-controls"><button type="button" className="ghost-button" onClick={()=>{setSearch(emptySearch);focusSearch()}}>{t('clearSearch')}</button></div>}
    {visibleScopes.filter((scope):scope is PreferenceScope=>scope!=='updates').map(scope=><PreferenceConflicts key={scope} scope={scope}/>)}
    {diagnostics.filter(item=>visibleScopes.includes(item.scope)).map(item=><p key={item.scope+item.doc+item.message} role="alert">{item.message}</p>)}
    {searching?<section className="settings-search-results">
      {!results.size&&<div role="status">{local('Nenhuma configuração encontrada','No settings found')} <button type="button" onClick={()=>{setSearch(emptySearch);focusSearch()}}>{t('clearSearch')}</button></div>}
      {pages.filter(item=>results.has(item.id)).map(item=>{
       const filter=results.get(item.id)!
       return <section key={item.id} data-result-category={item.id}><h2>{item.title} <small>({filter.size})</small></h2>
        {item.id==='preferences'?<PreferenceFields filter={filter}/>:item.id==='appearance'?<Appearance filter={filter}/>:item.id==='sessions'?<SessionFields defaults={defaults} apply={apply} agents={agents} filter={filter}/>:item.id==='archive'?<ArchiveDays defaults={defaults} apply={apply}/>:item.id==='shortcuts'?<Shortcuts only={filter} embedded searchable={page==='shortcuts'} filters={shortcutFilters} setFilters={setShortcutFilters}/>:null}
       </section>
      })}
    </section>:page==='advanced'||page==='preferences'? <JsonSettings advanced={page==='advanced'}/> : page==='updates' ? <UpdateSettings/> : page==='sessions' ? <SessionFields defaults={defaults} apply={apply} agents={agents} configureAgents={configureAgents} openGuide={openGuide}/> : page==='shortcuts' ? <Shortcuts filters={shortcutFilters} setFilters={setShortcutFilters}/> : page==='appearance' ? <Appearance/> : <ArchiveDays defaults={defaults} apply={apply}/>}
  </Page>
}

export function SessionFields({defaults,apply,agents,configureAgents,openGuide,filter}:{defaults:SessionDefaults;apply:(patch:Settings)=>void;agents:ReturnType<typeof useAgentInventory>;configureAgents?:()=>void;openGuide?:()=>void;filter?:Set<string>}){
 const clients=agentOptions(agents.inventory)
 const autosave=useProfile().autosaves.sessions
 const agentUnavailable=unavailableConfiguration({},undefined,clients.find(client=>client.id===defaults.provider)?.status)==='agent'
 const show=(key:string)=>!filter||filter.has(key)
 return <>
   {(show('mirai.sessions.defaultAgent')||show(defaultModelKey(defaults.provider))||show(defaultEffortKey(defaults.provider)))&&<SettingsGroup group="agent">
    {show('mirai.sessions.defaultAgent')&&<PreferenceRow name="mirai.sessions.defaultAgent" id="mirai.sessions.defaultAgent" title={t('defaultAgent')} error={agentUnavailable&&<p role="alert">{t('defaultUnavailableAgent')}</p>}><select id="mirai.sessions.defaultAgent" aria-label={t('defaultAgent')} value={defaults.provider} disabled={autosave?.phase==='saving'}
      onChange={e=>{const client=clients.find(item=>item.id===e.target.value);if(client&&selectableAgent(client))apply({'mirai.sessions.defaultAgent':client.id})}}>
     {clients.map(client=><option key={client.id} value={client.id} disabled={!selectableAgent(client)}>{agentOptionLabel(client)}</option>)}
    </select></PreferenceRow>}
    <DefaultModelFields key={defaults.provider} provider={defaults.provider} agents={agents} filter={filter}/>
    {!filter&&configureAgents&&<SettingsRow title={t('agentSetupTitle')}
      description={agents.checking?<span role="status">{t('agentSetupChecking')}</span>:(agents.error||agents.inventory?.status==='failed')?<span role="status" data-agent-detection-error>{t('agentSetupDetectionFailed')} {agents.error}</span>:undefined}>
      <div className="agent-configuration">
        <button type="button" className="ghost-button" onClick={configureAgents}>{t('agentSetupTitle')}</button>
        {(agents.error||agents.inventory?.status==='failed')&&<button type="button" data-agent-detect-retry className="ghost-button" disabled={agents.checking} onClick={()=>void agents.detect()}>{t('agentSetupDetectAgain')}</button>}
      </div>
    </SettingsRow>}
    {!filter&&openGuide&&<SettingsRow title={t('firstUseTitle')}><button type="button" className="ghost-button" data-open-first-use onClick={openGuide}>{t('firstUseOpen')}</button></SettingsRow>}
   </SettingsGroup>}
   {show('mirai.sessions.accessMode')&&<SettingsGroup group="access">
    <PreferenceRow name="mirai.sessions.accessMode" title={t('defaultAccessMode')} description={t('defaultAccessModeHint')}><AccessModePicker label={t('defaultAccessMode')} value={defaults.accessMode} onChange={accessMode=>apply({'mirai.sessions.accessMode':accessMode})}/></PreferenceRow>
   </SettingsGroup>}
   {show('mirai.sessions.toolCalls')&&<SettingsGroup group="display">
    <PreferenceRow name="mirai.sessions.toolCalls" id="mirai.sessions.toolCalls" title={t('toolCalls')} description={t('toolCallDisplayHint')}><select id="mirai.sessions.toolCalls" value={defaults.toolCalls} onChange={e=>apply({'mirai.sessions.toolCalls':e.target.value as ToolCalls})}>
     {Object.entries(toolCallLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
    </select></PreferenceRow>
   </SettingsGroup>}
 </>
}
export function ArchiveDays({defaults,apply}:{defaults:SessionDefaults;apply:(patch:Settings)=>void}) {
 const [text,setText]=useState(String(defaults.archiveDays))
 useEffect(()=>setText(String(defaults.archiveDays)),[defaults.archiveDays])
 const days=Number(text),valid=Number.isSafeInteger(days)&&days>0
 return <SettingsGroup group="retention">
  <PreferenceRow name="mirai.sessions.archiveDays" id="mirai.sessions.archiveDays" title={t('defaultDeletionPeriodDays')} description={t('defaultDeletionPeriodHint')} error={!valid&&<p role="alert">{t('invalidDeletionPeriod')}</p>}>
   <input id="mirai.sessions.archiveDays" type="number" inputMode="numeric" min={1} step={1} required value={text}
    onChange={e=>{setText(e.target.value);const value=Number(e.target.value);if(Number.isSafeInteger(value)&&value>0)apply({'mirai.sessions.archiveDays':value})}}/>
  </PreferenceRow>
 </SettingsGroup>
}
