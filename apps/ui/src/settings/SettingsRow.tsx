import type {ReactNode} from 'react'
import {preferenceCatalog} from '../../../../packages/contracts/src/catalog'
import {useLocale} from './locale'
import {useProfile} from './profile'
import {t} from './text'
import {Icon} from '../Icon'
import {defaultPreference,modifiedPreference,preferenceKeys,ResetAction} from './settingsReset'

export function SettingsSection({title,description,children}:{title?:ReactNode;description?:ReactNode;children:ReactNode}){
 return <section className="settings-section">
  {title&&<h2>{title}</h2>}{description&&<p className="field-hint">{description}</p>}
  {children}
 </section>
}
export function SettingsGroup({title,children,actions,group}:{title:ReactNode;children:ReactNode;actions?:ReactNode;group?:string}){
 return <section className="settings-group" data-settings-group={group}>
  <header className="settings-group-heading"><h3>{title}</h3>{actions??(group&&preferenceKeys(undefined,group).length>0&&<ResetAction keys={preferenceKeys(undefined,group)} scope="group"/>)}</header>
  <div className="settings-card">{children}</div>
 </section>
}
export function SettingsRow({title,description,id,children,actions,modified=false,readonly=false,technical,error}:{title:ReactNode;description?:ReactNode;id?:string;children:ReactNode;actions?:ReactNode;modified?:boolean;readonly?:boolean;technical?:string;error?:ReactNode}){
 return <div className="preference-row settings-row" data-setting-key={technical??id}>
  <div className="settings-row-copy">
   {id?<label htmlFor={id} title={technical}>{title}</label>:<strong title={technical}>{title}</strong>}
   {description&&<p className="field-hint">{description}</p>}
   {modified&&<small className="setting-state" data-setting-modified>{t('modified')}</small>}
   {readonly&&<small title={t('defaultsReadOnly')} className="setting-state"><Icon name="lock"/></small>}
  </div>
  <div className="preference-control settings-row-control">
   <div className="settings-control-value">{children}</div>
   <div className="settings-row-actions">{actions}</div>
  </div>
  {error&&<div className="settings-row-error">{error}</div>}
 </div>
}
export type PreferenceKey=keyof typeof preferenceCatalog
export function PreferenceRow({name,id,title,description,children,error}:{name:PreferenceKey;id?:string;title?:ReactNode;description?:ReactNode;children:ReactNode;error?:ReactNode}){
 const locale=useLocale(),{values}=useProfile()
 const definition=preferenceCatalog[name]
 const fallback=defaultPreference(name)
 const modified=modifiedPreference(name,values)
 const label=definition.title[locale]
 return <SettingsRow title={title??label} description={description??definition.description[locale]} id={id} technical={name} modified={modified} error={error}
  actions={<ResetAction keys={[name]} label={label} tip={t('restorePreference')+' · '+JSON.stringify(fallback)}/>}>{children}</SettingsRow>
}
