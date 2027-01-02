import {archiveField,archiveInput,type ArchiveEdit} from './archiveField'
import {ArchiveDaysIssue} from './ArchiveDaysIssue'
import {AppearanceIssue} from './AppearanceIssue'
import {inlineAppearance} from './appearanceRecovery'
import {PendingSession} from './SessionIssue'
import {NotificationPreference} from './NotificationPreference'
import {accessField,toolsField,sessionField} from './sessionRetry'
import {AgentDetectionIssue} from './AgentLoginIssue'
import { Input, Select, Button, Page, MenuButton, MenuOption } from '../ui'
import {defaultModelKey,defaultEffortKey,findPreferences,labels,normalizePreferenceSearch,notificationField,notificationMode,preferenceCatalog,type Settings} from '../../../../packages/contracts/src/catalog'
import {isProviderName} from '@mirai/contracts'
import {SessionCatalog} from './SessionCatalog'
import {JsonSettings,PreferenceFields,useAdvancedDocument} from "./JsonSettings"
import {PreferenceConflicts} from "./conflicts"
import {SettingsIssue} from './SettingsIssue'
import {preferenceScope,updateSettings,useProfile,type PreferenceScope} from "./profile"
import { t } from './text'
import { useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore } from 'react'
import { AccessModePicker } from '../sessions/AccessModePicker'
import { toolCallLabels, type SessionDefaults } from '../sessions/defaults'
import type { ToolCalls } from '../chat/timeline'

import { UpdateSettings } from '../updates/UpdateSettings'
import { Appearance } from './AppearanceSettings'
import { Shortcuts,useShortcutActions } from './Shortcuts'
import {matchesShortcut,type ShortcutFilters} from './shortcutView'
import {useLocale} from './locale'
import {slots,type Slot} from './appearance'
import {PreferenceRow,SettingsGroup,SettingsRow,settingDescription} from './SettingsRow'
import {Icon} from '../Icon'
import {modifiedPreference,preferenceKeys,ResetAction,ResetFailures,useResetStatus} from './settingsReset'
import type {useAgentInventory} from './useAgentInventory'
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
      <Input variant="compact" data-nav-search type="search" data-settings-search aria-label={label} placeholder={local('Buscar…','Search…')} title={label} value={search.query} onChange={event=>setSearch({...search,query:event.target.value})} onKeyDown={event=>{if(event.key==='Enter'&&searching)showResults()}} autoComplete="off"/>
      <MenuButton label={filterLabel} buttonLabel={`${filterLabel} · ${filterTitle}`} title={`${filterLabel} · ${filterTitle}`} className={`icon-button settings-filter-trigger${search.modified?' active':''}`} button={<Icon name="filter"/>}>
        {close=><>
          <MenuOption selected={!search.modified} data-settings-filter="all" onClick={()=>{close();setSearch({...search,modified:false});showResults()}}>{allLabel}</MenuOption>
          <MenuOption selected={search.modified} data-settings-filter="modified" onClick={()=>{close();setSearch({...search,modified:true});showResults()}}>{modifiedLabel}</MenuOption>
        </>}
      </MenuButton>
    </div>
    {pages.map(page=><button type="button" key={page.id} data-settings-page={page.id} className="nav-entry" aria-current={page.id===selected&&!searching ? 'page' : undefined} onClick={()=>select(page.id)}>
      <span className="nav-entry-name">{page.title}</span>{searching&&<span className="nav-count" data-settings-count={page.id}>{groups.get(page.id)?.size??0}</span>}
    </button>)}
  </section>
}

export function SettingsDetail({page,defaults,agents,openGuide,search=emptySearch,setSearch=()=>{},focusSearch}:{
  page:SettingsPage;defaults:SessionDefaults;
  agents:ReturnType<typeof useAgentInventory>;openGuide?:()=>void;search?:SettingsSearch;setSearch?:(value:SettingsSearch)=>void;focusSearch:()=>void
}) {
  const {diagnostics,autosaves,pending}=useProfile()
  const advancedDocument=useAdvancedDocument()
  const panel=useRef<HTMLElement>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset scroll only when the query or filter changes, never on autosave.
  useLayoutEffect(()=>{
    panel.current?.scrollTo({top:0,behavior:'instant'})
  },[search.query,search.modified])
  const [shortcutFilters,setShortcutFilters]=useState<ShortcutFilters>({query:'',categories:[]})
  const locale=useLocale(),local=(pt:string,en:string)=>locale==='en'?en:pt
  const results=useSettingResults(search),searching=activeSearch(search)
  useEffect(()=>{
   function keydown(event:KeyboardEvent){
    const target=event.target
    if(!(target instanceof Element)||!target.closest('.settings-detail,.nav-group')||target.closest('[data-key-capture],[data-shortcut-editor],dialog[open],:popover-open,.settings-code'))return
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='f'){event.preventDefault();event.stopImmediatePropagation();focusSearch()}
    else if(event.key==='Escape'&&searching&&!target.matches('[data-preference-draft=true]')){event.preventDefault();event.stopImmediatePropagation();setSearch(emptySearch)}
   }
   window.addEventListener('keydown',keydown,true);return ()=>window.removeEventListener('keydown',keydown,true)
  },[searching,setSearch,focusSearch])
  const visibleScopes=searching?[...results.keys()]:[page]
  const editingDays=useSyncExternalStore(watchArchive,()=>!!archiveEdit)&&visibleScopes.includes('archive')
  const automatic=visibleScopes.some(scope=>['preferences','archive','sessions','appearance'].includes(scope))
  const statuses=visibleScopes.flatMap(scope=>scope==='updates'?[]:autosaves[scope]?[autosaves[scope]!]:[])
  const failures=Object.values(pending).filter(status=>visibleScopes.includes(preferenceScope(status.field)))
  const resetStatus=useResetStatus(visibleScopes)
  const autosave=statuses.find(status=>status.phase==='saving')??failures[0]??resetStatus??statuses[0]
  const inline=(field:string)=>field===archiveField||visibleScopes.includes('appearance')&&inlineAppearance(field,searching?results.get('appearance'):undefined)||visibleScopes.includes('sessions')&&sessionField(field,searching?results.get('sessions'):undefined)||Object.hasOwn(labels,field)&&(!searching||results.get('preferences')?.has(field))
  function apply(patch:Settings){void updateSettings(patch)}
  return <Page ref={panel} title={searching?local('Resultados da busca','Search results'):settingsTitle(page)} className="settings-detail"
    lede={automatic && <span role="status" className="save-status" data-save-state={editingDays?'editing':autosave?.phase}>
      {editingDays?local('Prazo em edição','Editing period'):!autosave?t('autosaveHint'):autosave.phase==='saving'?t('saving'):autosave.phase==='saved'?'✓ '+t('settingsSaved'):autosave.issue?.outcome==='unknown'?t('settingsUnconfirmed'):t('unsaved')}
    </span>}
    titleExtra={<>
      {!searching&&(automatic||page==='shortcuts')&&<ResetAction keys={page==='shortcuts'?[]:preferenceKeys(page)} scope="page" shortcuts={page==='shortcuts'} menu/>}
    </>}>
    <ResetFailures pages={visibleScopes}/>
    {failures.map(({field,issue,retry,dismiss,requested})=>issue&&retry&&!inline(field)&&(preferenceScope(field)==='appearance'?
      <AppearanceIssue key={field} field={field} place="page" requested={requested} issue={issue} recover={retry} dismiss={dismiss}/>:
      <SettingsIssue key={field} field={field} issue={issue}
      title={preferenceCatalog[field as keyof typeof preferenceCatalog]?.title[locale]} recover={retry}/>))}
    {searching&&!!results.size&&<div className="settings-result-controls"><Button variant="ghost" onClick={()=>{setSearch(emptySearch);focusSearch()}}>{t('clearSearch')}</Button></div>}
    {visibleScopes.filter((scope):scope is PreferenceScope=>scope!=='updates').map(scope=><PreferenceConflicts key={scope} scope={scope}/>)}
    {diagnostics.filter(item=>visibleScopes.includes(item.scope)&&
      !(page==='advanced'&&!searching&&advancedDocument&&item.doc===advancedDocument&&item.issue.operation==='preferences:open')).map(item=>
      <SettingsIssue key={item.scope+item.doc+item.issue.operation} place="diagnostic" issue={item.issue} recover={item.retry}
        title={item.doc==='keys'?t('customKeysTitle'):t('preferencesHeading')}/>)}
    {searching?<section className="settings-search-results">
      {!results.size&&<div role="status">{local('Nenhuma configuração encontrada','No settings found')} <Button onClick={()=>{setSearch(emptySearch);focusSearch()}}>{t('clearSearch')}</Button></div>}
      {pages.filter(item=>results.has(item.id)).map(item=>{
       const filter=results.get(item.id)!
       return <section key={item.id} data-result-category={item.id}><h2>{item.title} <small>({filter.size})</small></h2>
        {item.id==='preferences'?<PreferenceFields filter={filter}/>:item.id==='appearance'?<Appearance filter={filter}/>:item.id==='sessions'?<SessionFields defaults={defaults} apply={apply} agents={agents} filter={filter}/>:item.id==='archive'?<ArchiveDays defaults={defaults} apply={apply}/>:item.id==='shortcuts'?<Shortcuts only={filter} embedded searchable={page==='shortcuts'} filters={shortcutFilters} setFilters={setShortcutFilters}/>:null}
       </section>
      })}
    </section>:page==='advanced'||page==='preferences'? <JsonSettings advanced={page==='advanced'}/> : page==='updates' ? <UpdateSettings/> : page==='sessions' ? <SessionFields defaults={defaults} apply={apply} agents={agents} openGuide={openGuide}/> : page==='shortcuts' ? <Shortcuts filters={shortcutFilters} setFilters={setShortcutFilters}/> : page==='appearance' ? <Appearance/> : <ArchiveDays defaults={defaults} apply={apply}/>}
  </Page>
}

export function SessionFields({defaults,apply,agents,openGuide,filter}:{defaults:SessionDefaults;apply:(patch:Settings)=>void;agents:ReturnType<typeof useAgentInventory>;openGuide?:()=>void;filter?:Set<string>}){
 const show=(key:string)=>!filter||filter.has(key)
 const {pending,values}=useProfile()
 const notice=(field:string)=>pending[field]&&<PendingSession key={field} field={field} agents={agents}/>
 return <>
   {(show('mirai.sessions.defaultAgent')||show(defaultModelKey(defaults.provider))||show(defaultEffortKey(defaults.provider)))&&<SettingsGroup group="agent">
    <section tabIndex={-1} className="session-models" aria-label={t('firstUseChooseAgent')} data-setting-key="mirai.sessions.defaultAgent">
      <SessionCatalog key={JSON.stringify(agents.target)} provider={defaults.provider} agents={agents} allowReset
        choose={provider=>apply({'mirai.sessions.defaultAgent':provider})}/>
      {Object.keys(pending).filter(key=>key!==accessField&&key!==toolsField&&key!==notificationField&&sessionField(key,filter)).map(notice)}
      {agents.issue&&!agents.checking&&<AgentDetectionIssue settings issue={agents.issue} partial={!!agents.inventory?.clients.some(client=>client.status==='ready')}/>}
      <div className="settings-agent-actions"><Button data-agent-detect-retry aria-live="polite" disabled={!agents.target||agents.checking} onClick={()=>void agents.detect()}>{t(agents.checking?'agentSetupDetecting':'agentSetupDetectAgain')}</Button></div>
    </section>
    {!filter&&openGuide&&<SettingsRow title={t('firstUseTitle')}><Button data-open-first-use onClick={openGuide}>{t('firstUseOpen')}</Button></SettingsRow>}
   </SettingsGroup>}
   {show(notificationField)&&<SettingsGroup group="notifications">
    <NotificationPreference value={notificationMode(values[notificationField])} change={mode=>apply({[notificationField]:mode})}
      disabled={!!pending[notificationField]} error={notice(notificationField)}/>
   </SettingsGroup>}
   {show('mirai.sessions.accessMode')&&<SettingsGroup group="access">
    <PreferenceRow error={notice(accessField)} resetDisabled={!!pending[accessField]} name="mirai.sessions.accessMode" id="mirai.sessions.accessMode" title={t('defaultAccessMode')} description={t('defaultAccessModeHint')}><AccessModePicker id="mirai.sessions.accessMode" disabled={!!pending[accessField]} aria-describedby={settingDescription(accessField,!!pending[accessField])} value={defaults.accessMode} onChange={accessMode=>apply({'mirai.sessions.accessMode':accessMode})}/></PreferenceRow>
   </SettingsGroup>}
   {show('mirai.sessions.toolCalls')&&<SettingsGroup group="display">
    <PreferenceRow error={notice(toolsField)} resetDisabled={!!pending[toolsField]} name="mirai.sessions.toolCalls" id="mirai.sessions.toolCalls" title={t('toolCalls')} description={t('toolCallDisplayHint')}><Select id="mirai.sessions.toolCalls" disabled={!!pending[toolsField]} aria-describedby={settingDescription(toolsField,!!pending[toolsField])} value={defaults.toolCalls} onChange={e=>apply({'mirai.sessions.toolCalls':e.target.value as ToolCalls})}>
     {Object.entries(toolCallLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
    </Select></PreferenceRow>
   </SettingsGroup>}
 </>
}
// Keep unfinished edits when the user filters the list or leaves this page.
let archiveEdit:ArchiveEdit|undefined
const archiveListeners=new Set<()=>void>()
function watchArchive(listener:()=>void){
 archiveListeners.add(listener)
 return ()=>{archiveListeners.delete(listener)}
}
function editArchive(next?:ArchiveEdit){
 archiveEdit=next
 for(const listener of archiveListeners)listener()
}
export function ArchiveDays({defaults,apply}:{defaults:SessionDefaults;apply:(patch:Settings)=>void}) {
 const {pending,invalidFields,autosaves}=useProfile()
 const draft=useSyncExternalStore(watchArchive,()=>archiveEdit)
 const input=useRef<HTMLInputElement>(null)
 const days=defaults.archiveDays
 const status=pending[archiveField]
 const saving=autosaves.archive?.phase==='saving'
 const checked=draft&&archiveInput(draft,days)
 const problem=checked?.kind==='invalid'||checked?.kind==='changed'?checked.kind:undefined
 const repair=invalidFields.includes(archiveField)
 const blocked=!!status||saving
 const text=draft?.text??String(status?.requested??days)

 function restore(){
  editArchive()
  input.current?.focus()
 }
 function commit(){
  if(!draft||blocked||draft!==archiveEdit)return
  const result=archiveInput(draft,days)
  if(result.kind==='changed'||result.kind==='invalid')return
  editArchive()
  if(result.kind==='ready')apply({[archiveField]:result.value})
  else if(repair)apply({[archiveField]:days})
 }
 const issue=status?.issue&&status.retry?<div className="archive-days-issue" data-kind="save">
   <SettingsIssue field={archiveField} place="field" issue={status.issue} recover={status.retry}
     title={t('archiveDaysRequested',String(status.requested))} dismiss={status.dismiss?()=>{
      status.dismiss?.()
      requestAnimationFrame(()=>input.current?.focus())
     }:undefined}/>
  </div>:problem?<ArchiveDaysIssue kind={problem} tooLong={/^\d+$/.test(text)&&Number(text)>0} days={days} restore={restore} review={()=>{
    editArchive({text,base:days})
    input.current?.focus()
  }}/>:repair&&!draft?<ArchiveDaysIssue kind="repair" busy={saving} days={days} restore={()=>apply({[archiveField]:days})}/>:undefined
 return <SettingsGroup group="retention">
  <PreferenceRow name={archiveField} id={archiveField} title={t('defaultDeletionPeriodDays')} description={t('defaultDeletionPeriodHint')}
    resetDisabled={!!draft||blocked} error={issue}>
   <Input ref={input} id={archiveField} data-preference-draft={!!draft} aria-invalid={!!problem}
    aria-describedby={settingDescription(archiveField,!!issue)} type="number" inputMode="numeric" min={1} step={1} required
    value={text} readOnly={blocked} onBlur={commit}
    onChange={event=>{
     const value=event.target.value
     editArchive(value===String(days)&&!repair?undefined:{text:value,base:draft?.base??days})
    }}
    onKeyDown={event=>{
      if(event.nativeEvent.isComposing)return
      if(event.key==='Escape'&&draft){event.preventDefault();event.stopPropagation();restore()}
      if(event.key==='Enter'){event.preventDefault();commit()}
    }}/>
  </PreferenceRow>
 </SettingsGroup>
}
