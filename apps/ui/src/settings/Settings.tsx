import {findPreferences,labels,normalizePreferenceSearch,preferenceCatalog} from '../../../../packages/contracts/src/catalog'
import {JsonSettings,PreferenceFields} from "./JsonSettings"
import {PreferenceConflicts} from "./conflicts"
import {updateSettings,useProfile} from "./profile"
import { t } from './text'
import { useEffect,useRef,useState } from 'react'
import { AccessModePicker, modeLabels } from '../sessions/AccessModePicker'
import { storeSessionDefaults, toolCallLabels, type SessionDefaults } from '../sessions/defaults'
import type { ToolCalls } from '../chat/timeline'
import { Page } from '../ui/Page'

import { UpdateSettings } from '../updates/UpdateSettings'
import { Appearance } from './AppearanceSettings'
import { Shortcuts,useShortcutActions } from './Shortcuts'
import {matchesShortcut} from './shortcutView'
import {useLocale} from './locale'
import {slots,type Slot} from './appearance'
import {PreferenceRow,SettingsGroup,SettingsRow} from './SettingsRow'
import {modifiedPreference,preferenceKeys,ResetAction,ResetFeedback} from './settingsReset'
import {agentOptionLabel,agentOptions,selectableAgent,type useAgentInventory} from './useAgentInventory'
export type SettingsPage = 'advanced'| 'preferences'| 'shortcuts'| 'appearance'| 'sessions'|'archive'|'updates'

const pages:{id:SettingsPage;title:string;value:(defaults:SessionDefaults)=>string}[] = [
  {id:'preferences',get title(){return t('editorAndTerminal')},value:()=>t('fontsDisplay')},
  {id:'sessions',get title(){return t('sessions')},value:d=>modeLabels[d.accessMode]},
  {id:'shortcuts',get title(){return t('keyboardShortcuts')},value:()=>t('keyBindings')},
  {id:'appearance',get title(){return t('appearanceAndLanguage')},value:()=>t('themeAndColors')},
  {id:'updates',get title(){return t('updates')},value:()=>t('updateCheckVersion')},
  {id:'advanced',get title(){return t('advancedSettings')},value:()=>t('filesAndImports')},
  {id:'archive',get title(){return t('archiving')},value:d=>t(d.archiveDays===1 ? 'deleteAfterOneDay' : 'deleteAfterDays',d.archiveDays)},
]
export const settingsTitle=(page:SettingsPage)=>pages.find(p=>p.id===page)!.title

export interface SettingsSearch {query:string;modified:boolean}
const emptySearch:SettingsSearch={query:'',modified:false}
function activeSearch(search:SettingsSearch){return !!search.query.trim()||search.modified}
function useSettingResults(search:SettingsSearch){
 const locale=useLocale(),{values}=useProfile(),actions=useShortcutActions()
 const preferences=findPreferences(search.query,locale).filter(key=>key!=='mirai.colors') as string[]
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

export function SettingsList({defaults,selected,select,search=emptySearch}:{defaults:SessionDefaults;selected:SettingsPage;select:(page:SettingsPage)=>void;search?:SettingsSearch}) {
  const groups=useSettingResults(search)
  return <section className="nav-group" aria-label={t('settings')}>
    <div className="nav-heading"><h2>{t('settings')}</h2></div>
    {pages.map(page=><button type="button" key={page.id} data-settings-page={page.id} className="nav-entry" aria-current={page.id===selected&&!activeSearch(search) ? 'page' : undefined} onClick={()=>select(page.id)}>
      <span className="nav-entry-name">{page.title}</span><small data-settings-count={activeSearch(search)?page.id:undefined}>{activeSearch(search)?groups.get(page.id)?.size??0:page.value(defaults)}</small>
    </button>)}
  </section>
}

export function SettingsDetail({page,defaults,save,agents,configureAgents,search=emptySearch,setSearch=()=>{}}:{
  page:SettingsPage;defaults:SessionDefaults;save:(defaults:SessionDefaults)=>void;
  agents:ReturnType<typeof useAgentInventory>;configureAgents?:()=>void;search?:SettingsSearch;setSearch?:(value:SettingsSearch)=>void
}) {
  const {error,autosave}=useProfile()
  const locale=useLocale(),local=(pt:string,en:string)=>locale==='en'?en:pt
  const results=useSettingResults(search),searching=activeSearch(search),searchInput=useRef<HTMLInputElement>(null)
  useEffect(()=>{
   function keydown(event:KeyboardEvent){
    const target=event.target
    if(!(target instanceof Element)||!target.closest('.settings-detail,.nav-group')||target.closest('[data-key-capture],[data-shortcut-editor],dialog[open],:popover-open,.settings-code'))return
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='f'){event.preventDefault();event.stopImmediatePropagation();searchInput.current?.focus()}
    else if(event.key==='Escape'&&searching){event.preventDefault();event.stopImmediatePropagation();setSearch(emptySearch)}
   }
   window.addEventListener('keydown',keydown,true);return ()=>window.removeEventListener('keydown',keydown,true)
  },[searching,setSearch])
  const automatic=searching||['preferences','archive','sessions','appearance'].includes(page)
  const failed=autosave?.phase==='failed'
  const inline=page==='preferences'&&autosave&&Object.hasOwn(labels,autosave.field)
  function apply(value:SessionDefaults){ storeSessionDefaults(value); save(value); void updateSettings({"mirai.sessions.defaultAgent":value.provider,"mirai.sessions.archiveDays":value.archiveDays,"mirai.sessions.accessMode":value.accessMode,"mirai.sessions.toolCalls":value.toolCalls}) }
  return <Page title={searching?local('Resultados da busca','Search results'):settingsTitle(page)} className="settings-detail"
    lede={automatic?t('autosaveHint'):page==='shortcuts'?local('Personalize as combinações de cada ação e suas condições de execução.','Customize each action’s shortcuts and activation conditions.'):undefined}
    actions={<>{automatic&&!searching&&<ResetAction keys={preferenceKeys(page)} scope="page"/>}<ResetAction keys={preferenceKeys()} scope="global" shortcuts/></>}
    titleExtra={automatic&&<span role="status" className="save-status" data-save-state={autosave?.phase}>
      {autosave?.phase==='saving'?t('saving'):autosave?.phase==='saved'&&page!=='appearance'?'✓ '+t('settingsSaved'):failed?t('unsaved'):''}
    </span>}>
    {automatic&&failed&&!inline&&<div className="save-failure" role="alert">{t('settingsSaveFailed')}
      <button type="button" onClick={autosave.retry}>{t('retryProjectPreparation')}</button></div>}
    <div className="settings-search-bar">
     <label className="settings-global-query">{local('Buscar configurações e atalhos','Search settings and shortcuts')}<input type="search" data-settings-search ref={searchInput} value={search.query} onChange={event=>setSearch({...search,query:event.target.value})} autoComplete="off"/></label>
     <label className="settings-modified-filter"><input type="checkbox" data-settings-modified checked={search.modified} onChange={event=>setSearch({...search,modified:event.target.checked})}/>{local('Somente alteradas','Modified only')}</label>
    </div>
    <ResetFeedback/><PreferenceConflicts/>{error&&<p role="alert">{error}</p>}
    {searching?<section className="settings-search-results">
      {!results.size&&<div role="status">{local('Nenhuma configuração encontrada','No settings found')} <button type="button" onClick={()=>setSearch(emptySearch)}>{t('clearSearch')}</button></div>}
      {pages.filter(item=>results.has(item.id)).map(item=>{
       const filter=results.get(item.id)!
       return <section key={item.id} data-result-category={item.id}><h2>{item.title} <small>({filter.size})</small></h2>
        {item.id==='preferences'?<PreferenceFields filter={filter}/>:item.id==='appearance'?<Appearance filter={filter}/>:item.id==='sessions'?<SessionFields defaults={defaults} apply={apply} agents={agents} filter={filter}/>:item.id==='archive'?<ArchiveDays defaults={defaults} apply={apply}/>:item.id==='shortcuts'?<Shortcuts only={filter} embedded/>:null}
       </section>
      })}
    </section>:page==='advanced'||page==='preferences'? <JsonSettings advanced={page==='advanced'}/> : page==='updates' ? <UpdateSettings/> : page==='sessions' ? <SessionFields defaults={defaults} apply={apply} agents={agents} configureAgents={configureAgents}/> : page==='shortcuts' ? <Shortcuts/> : page==='appearance' ? <Appearance/> : <ArchiveDays defaults={defaults} apply={apply}/>}
  </Page>
}

export function SessionFields({defaults,apply,agents,configureAgents,filter}:{defaults:SessionDefaults;apply:(value:SessionDefaults)=>void;agents:ReturnType<typeof useAgentInventory>;configureAgents?:()=>void;filter?:Set<string>}){
 const clients=agentOptions(agents.inventory)
 const show=(key:string)=>!filter||filter.has(key)
 return <>
   {show('mirai.sessions.defaultAgent')&&<SettingsGroup title={t('defaultAgent')} group="agent">
    <PreferenceRow name="mirai.sessions.defaultAgent" id="mirai.sessions.defaultAgent" title={t('defaultAgent')}><select id="mirai.sessions.defaultAgent" aria-label={t('defaultAgent')} value={defaults.provider}
      onChange={e=>{const client=clients.find(item=>item.id===e.target.value);if(client&&selectableAgent(client))apply({...defaults,provider:client.id})}}>
     {clients.map(client=><option key={client.id} value={client.id} disabled={!selectableAgent(client)}>{agentOptionLabel(client)}</option>)}
    </select></PreferenceRow>
    {!filter&&configureAgents&&<SettingsRow title={t('agentSetupTitle')}><div className="agent-configuration"><button type="button" className="ghost-button" onClick={configureAgents}>{t('agentSetupTitle')}</button>{agents.checking&&<p role="status">{t('agentSetupChecking')}</p>}</div></SettingsRow>}
   </SettingsGroup>}
   {show('mirai.sessions.accessMode')&&<SettingsGroup title={t('defaultAccessMode')} group="access">
    <PreferenceRow name="mirai.sessions.accessMode" title={t('defaultAccessMode')} description={t('defaultAccessModeHint')}><AccessModePicker label={t('defaultAccessMode')} value={defaults.accessMode} onChange={accessMode=>apply({...defaults,accessMode})}/></PreferenceRow>
   </SettingsGroup>}
   {show('mirai.sessions.toolCalls')&&<SettingsGroup title={t('toolCalls')} group="display">
    <PreferenceRow name="mirai.sessions.toolCalls" id="mirai.sessions.toolCalls" title={t('toolCalls')} description={t('toolCallDisplayHint')}><select id="mirai.sessions.toolCalls" value={defaults.toolCalls} onChange={e=>apply({...defaults,toolCalls:e.target.value as ToolCalls})}>
     {Object.entries(toolCallLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
    </select></PreferenceRow>
   </SettingsGroup>}
 </>
}
export function ArchiveDays({defaults,apply}:{defaults:SessionDefaults;apply:(defaults:SessionDefaults)=>void}) {
 const [text,setText]=useState(String(defaults.archiveDays))
 useEffect(()=>setText(String(defaults.archiveDays)),[defaults.archiveDays])
 const days=Number(text),valid=Number.isSafeInteger(days)&&days>0
 return <SettingsGroup title={t('archiving')} group="retention">
  <PreferenceRow name="mirai.sessions.archiveDays" id="mirai.sessions.archiveDays" title={t('defaultDeletionPeriodDays')} description={t('defaultDeletionPeriodHint')} error={!valid&&<p role="alert">{t('invalidDeletionPeriod')}</p>}>
   <input id="mirai.sessions.archiveDays" type="number" inputMode="numeric" min={1} step={1} required value={text}
    onChange={e=>{setText(e.target.value);const value=Number(e.target.value);if(Number.isSafeInteger(value)&&value>0)apply({...defaults,archiveDays:value})}}/>
  </PreferenceRow>
 </SettingsGroup>
}
