import { t } from './text'
import { useEffect, useState } from 'react'
import { command, isRecord, type Data } from '@mirai/contracts'
import { AccessModePicker, modeLabels } from '../sessions/AccessModePicker'
import { storeSessionDefaults, toolCallLabels, type SessionDefaults } from '../sessions/defaults'
import type { ToolCalls } from '../chat/timeline'
import { Page } from '../ui/Page'
import { errorText } from '../ui/useAction'

import { UpdateSettings } from '../updates/UpdateSettings'
import { Appearance } from './AppearanceSettings'
import { Shortcuts } from './Shortcuts'
import {agentOptionLabel,detectedAgents,type useAgentInventory} from './useAgentInventory'
export type SettingsPage = 'shortcuts'| 'appearance'| 'sessions'|'tools'|'archive'|'updates'

const pages:{id:SettingsPage;title:string;value:(defaults:SessionDefaults)=>string}[] = [
  {id:'sessions',get title(){return t('sessions')},value:d=>modeLabels[d.accessMode]},
  {id:'shortcuts',get title(){return t('keyboardShortcuts')},value:()=>t('keyBindings')},
  {id:'appearance',get title(){return t('appearanceAndLanguage')},value:()=>t('themeAndColors')},
  {id:'tools',get title(){return t('tools')},value:()=>t('allowedWithoutApproval')},
  {id:'updates',get title(){return t('updates')},value:()=>t('updateCheckVersion')},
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

export function SettingsDetail({page,defaults,save,environmentId,agents,configureAgents}:{
  page:SettingsPage;defaults:SessionDefaults;save:(defaults:SessionDefaults)=>void;environmentId?:string
  agents:ReturnType<typeof useAgentInventory>;configureAgents?:()=>void
}) {
  function apply(value:SessionDefaults){ storeSessionDefaults(value); save(value) }
  const clients=detectedAgents(agents.inventory)
  const selected=clients.find(client=>client.id===defaults.provider)?.id??''
  return <Page title={settingsTitle(page)} className="settings-detail">
    {page==='updates' ? <UpdateSettings/> : page==='sessions' ? <>
      <section className="field-group">
        <label>{t('defaultAgent')}<select aria-label={t('defaultAgent')} value={selected} disabled={!clients.length}
          onChange={e=>{
            const client=clients.find(item=>item.id===e.target.value)
            if(client)apply({...defaults,provider:client.id})
          }}>
          {!selected&&<option value="" disabled>{t('chooseAgent')}</option>}
          {clients.map(client=><option key={client.id} value={client.id}>{agentOptionLabel(client)}</option>)}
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
    </> : page==='shortcuts' ? <Shortcuts/> : page==='appearance' ? <Appearance/> : page==='tools' ? <ToolPolicy environmentId={environmentId}/> : <ArchiveDays defaults={defaults} apply={apply}/>}
  </Page>
}

function ArchiveDays({defaults,apply}:{defaults:SessionDefaults;apply:(defaults:SessionDefaults)=>void}) {
  const [text,setText]=useState(String(defaults.archiveDays))
  const days=Number(text)
  const valid=Number.isSafeInteger(days) && days>0
  return <section className="field-group">
    <label>{t('defaultDeletionPeriodDays')}<input type="number" inputMode="numeric" min={1} step={1} required value={text}
      onChange={e=>{
        setText(e.target.value)
        const value=Number(e.target.value)
        if(Number.isSafeInteger(value) && value>0)apply({...defaults,archiveDays:value})
      }}/></label>
    {valid ? <p className="field-hint">{t('defaultDeletionPeriodHint')}</p> :
      <p role="alert">{t('invalidDeletionPeriod')}</p>}
  </section>
}

const policyModes=['read-only','workspace-write'] as const
interface Policy { policy:Record<string,string[]>; tools:string[] }
function parsePolicy(result:Data):Policy {
  const policy=isRecord(result.policy) ? result.policy : {}
  return {tools:Array.isArray(result.tools) ? result.tools.map(String) : [],
    policy:Object.fromEntries(policyModes.map(mode=>[mode,Array.isArray(policy[mode]) ? policy[mode].map(String) : []]))}
}

/** Claude Code's native tools with a "Liberada" switch per mode, kept by the service. */
function ToolPolicy({environmentId}:{environmentId?:string}) {
  const [state,setState]=useState<Policy>()
  const [error,setError]=useState('')
  useEffect(()=>{
    if(!environmentId) return
    let active=true
    window.mirai!.command(command('tools.policy',{environmentId})).then(r=>{if(active)setState(parsePolicy(r))},err=>{if(active)setError(errorText(err))})
    return ()=>{active=false}
  },[environmentId])
  async function toggle(mode:string,tool:string,allowed:boolean) {
    if(!environmentId) return
    setError('')
    const previous=state
    // The switch moves at once; the service's answer replaces it, or a failure puts it back.
    setState(current=>current && {...current,policy:{...current.policy,[mode]:allowed ? [...current.policy[mode],tool] : current.policy[mode].filter(t=>t!==tool)}})
    try { setState(parsePolicy(await window.mirai!.command(command('tools.setPolicy',{environmentId},{mode,tool,allowed})))) }
    catch(err) { setState(previous); setError(errorText(err)) }
  }
  return <section className="tool-policy">
    <p className="field-hint">{t('allowedToolsHint')}</p>
    <p className="field-hint">{t('fullAccessExceptions')}</p>
    {!environmentId && <p role="status">{t('serviceDisconnected')}</p>}
    {error && <p role="alert">{error}</p>}
    {state && <table className="tool-table">
      <caption>{t('allowedWithoutApprovalByMode')}</caption>
      <thead><tr><th scope="col">{t('toolLabel')}</th>{policyModes.map(mode=><th scope="col" key={mode}>{modeLabels[mode]}</th>)}</tr></thead>
      <tbody>{state.tools.map(tool=><tr key={tool}><th scope="row"><code>{tool}</code></th>
        {policyModes.map(mode=><td key={mode}><input type="checkbox" className="switch" checked={state.policy[mode].includes(tool)}
          aria-label={t('toolAllowedInMode', tool, modeLabels[mode])} onChange={e=>void toggle(mode,tool,e.target.checked)}/></td>)}
      </tr>)}</tbody>
    </table>}
  </section>
}
