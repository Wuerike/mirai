import {labels} from '../../../../packages/contracts/src/catalog'
import {JsonSettings} from "./JsonSettings"
import {PreferenceConflicts} from "./conflicts"
import {updateSettings,useProfile} from "./profile"
import { t } from './text'
import { useState } from 'react'
import { AccessModePicker, modeLabels } from '../sessions/AccessModePicker'
import { storeSessionDefaults, toolCallLabels, type SessionDefaults } from '../sessions/defaults'
import type { ToolCalls } from '../chat/timeline'
import { Page } from '../ui/Page'

import { UpdateSettings } from '../updates/UpdateSettings'
import { Appearance } from './AppearanceSettings'
import { Shortcuts } from './Shortcuts'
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

export function SettingsList({defaults,selected,select}:{defaults:SessionDefaults;selected:SettingsPage;select:(page:SettingsPage)=>void}) {
  return <section className="nav-group" aria-label={t('settings')}>
    <div className="nav-heading"><h2>{t('settings')}</h2></div>
    {pages.map(page=><button type="button" key={page.id} data-settings-page={page.id} className="nav-entry" aria-current={page.id===selected ? 'page' : undefined} onClick={()=>select(page.id)}>
      <span className="nav-entry-name">{page.title}</span><small>{page.value(defaults)}</small>
    </button>)}
  </section>
}

export function SettingsDetail({page,defaults,save,agents,configureAgents}:{
  page:SettingsPage;defaults:SessionDefaults;save:(defaults:SessionDefaults)=>void;
  agents:ReturnType<typeof useAgentInventory>;configureAgents?:()=>void
}) {
  const {error,autosave}=useProfile()
  const automatic=['preferences','archive','sessions','appearance'].includes(page)
  const failed=autosave?.phase==='failed'
  const inline=page==='preferences'&&autosave&&Object.hasOwn(labels,autosave.field)
  function apply(value:SessionDefaults){ storeSessionDefaults(value); save(value); void updateSettings({"mirai.sessions.defaultAgent":value.provider,"mirai.sessions.archiveDays":value.archiveDays,"mirai.sessions.accessMode":value.accessMode,"mirai.sessions.toolCalls":value.toolCalls}) }
  const clients=agentOptions(agents.inventory)
  return <Page title={settingsTitle(page)} className="settings-detail"
    lede={automatic?t('autosaveHint'):undefined}
    titleExtra={automatic&&<span role="status" className="save-status" data-save-state={autosave?.phase}>
      {autosave?.phase==='saving'?t('saving'):autosave?.phase==='saved'&&page!=='appearance'?'✓ '+t('settingsSaved'):failed?t('unsaved'):''}
    </span>}>
    {automatic&&failed&&!inline&&<div className="save-failure" role="alert">{t('settingsSaveFailed')}
      <button type="button" onClick={autosave.retry}>{t('retryProjectPreparation')}</button></div>}
    <PreferenceConflicts/>{error&&<p role="alert">{error}</p>}
    {page==='advanced'||page==='preferences'? <JsonSettings advanced={page==='advanced'}/> : page==='updates' ? <UpdateSettings/> : page==='sessions' ? <>
      <section className="field-group">
        <label>{t('defaultAgent')}<select aria-label={t('defaultAgent')} value={defaults.provider}
          onChange={e=>{
            const client=clients.find(item=>item.id===e.target.value)
            if(client&&selectableAgent(client))apply({...defaults,provider:client.id})
          }}>
          {clients.map(client=><option key={client.id} value={client.id} disabled={!selectableAgent(client)}>{agentOptionLabel(client)}</option>)}
        </select></label>
        <AccessModePicker label={t('defaultAccessMode')}  value={defaults.accessMode} onChange={accessMode=>apply({...defaults,accessMode})}/>
        <p className="field-hint">{t('defaultAccessModeHint')}</p>
      </section>
      {configureAgents&&<section className="field-group agent-configuration">
        <button type="button" className="ghost-button" onClick={configureAgents}>{t('agentSetupTitle')}</button>
        {agents.checking&&<p role="status">{t('agentSetupChecking')}</p>}
      </section>}
      <section className="field-group">
        <label>{t('toolCalls')}<select value={defaults.toolCalls} onChange={e=>apply({...defaults,toolCalls:e.target.value as ToolCalls})}>
          {Object.entries(toolCallLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></label>
        <p className="field-hint">{t('toolCallDisplayHint')}</p>
      </section>
    </> : page==='shortcuts' ? <Shortcuts/> : page==='appearance' ? <Appearance/> : <ArchiveDays defaults={defaults} apply={apply}/>}
  </Page>
}

function ArchiveDays({defaults,apply}:{defaults:SessionDefaults;apply:(defaults:SessionDefaults)=>void}) {
  const [text,setText]=useState(String(defaults.archiveDays))
  const days=Number(text)
  const valid=Number.isSafeInteger(days) && days>0
  return <section className="field-group">
    <label>{t('defaultDeletionPeriodDays')}<input id="mirai.sessions.archiveDays" type="number" inputMode="numeric" min={1} step={1} required value={text}
      onChange={e=>{
        setText(e.target.value)
        const value=Number(e.target.value)
        if(Number.isSafeInteger(value) && value>0)apply({...defaults,archiveDays:value})
      }}/></label>
    {valid ? <p className="field-hint">{t('defaultDeletionPeriodHint')}</p> :
      <p role="alert">{t('invalidDeletionPeriod')}</p>}
  </section>
}
