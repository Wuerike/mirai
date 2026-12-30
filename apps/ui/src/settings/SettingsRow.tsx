import type {ReactNode} from 'react'
import {preferenceCatalog} from '../../../../packages/contracts/src/catalog'
import {useLocale} from './locale'
import {t} from './text'
import {Icon} from '../Icon'
import {Recovery,RecoverySource} from '../ui'
import {defaultPreference,ResetAction} from './settingsReset'

export function SettingsSection({title,description,children}:{title?:ReactNode;description?:ReactNode;children:ReactNode}){
 return <section className="settings-section">
  {title&&<h2>{title}</h2>}{description&&<p className="field-hint">{description}</p>}
  {children}
 </section>
}
export function SettingsGroup({title,children,actions,group}:{title?:ReactNode;children:ReactNode;actions?:ReactNode;group?:string}){
 return <section className="settings-group" data-settings-group={group}>
  {(title||actions)&&<header className="settings-group-heading">{title&&<h3>{title}</h3>}{actions}</header>}
  <div className="settings-card">{children}</div>
 </section>
}
export function settingDescription(id:string,hasError=false){
 return hasError ? `${id}-description ${id}-error` : `${id}-description`
}

export function SettingsRow({title,description,id,children,actions,readonly=false,technical,error}:{title:ReactNode;description?:ReactNode;id?:string;children:ReactNode;actions?:ReactNode;readonly?:boolean;technical?:string;error?:ReactNode}){
 return <div className="preference-row settings-row" data-setting-key={technical??id}>
  <div className="settings-row-copy">
   {id?<label htmlFor={id} title={technical}>{title}</label>:<strong title={technical}>{title}</strong>}
   {description&&<p id={id && settingDescription(id)} className="field-hint">{description}</p>}
   {readonly&&<small title={t('defaultsReadOnly')} className="setting-state"><Icon name="lock"/></small>}
  </div>
  <div className="preference-control settings-row-control">
   <div className="settings-control-value">{children}</div>
   <div className="settings-row-actions">{actions}</div>
  </div>
  {error&&<RecoverySource.Provider value={typeof title==='string'?title:undefined}>
    <Recovery><div id={id && id+"-error"} data-setting-error={technical??id} className="settings-row-error">{error}</div></Recovery>
  </RecoverySource.Provider>}
 </div>
}
export type PreferenceKey=keyof typeof preferenceCatalog
export function PreferenceRow({name,id,title,description,children,error,resetKeys,resetDisabled}:{name:PreferenceKey;id?:string;title?:ReactNode;description?:ReactNode;children:ReactNode;error?:ReactNode;resetKeys?:PreferenceKey[];resetDisabled?:boolean}){
 const locale=useLocale()
 const definition=preferenceCatalog[name]
 const fallback=defaultPreference(name)
 const label=definition.title[locale]
 return <SettingsRow title={title??label} description={description??definition.description[locale]} id={id} technical={name} error={error}
  actions={<ResetAction keys={resetKeys??[name]} disabled={resetDisabled} label={label} tip={t('restorePreference')+' · '+JSON.stringify(fallback)}/>}>{children}</SettingsRow>
}
