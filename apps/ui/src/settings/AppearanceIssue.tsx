import {supportedLocales} from '@mirai/contracts'
import {isOfficialTheme} from '../../../../packages/contracts/src/catalog'
import type {ActionReport} from '../tabs/tabRecovery'
import {languageName} from './locale'
import {Recovery} from '../ui'
import {SettingsIssue} from './SettingsIssue'
import {localeField,themeField,positionField} from './appearanceRecovery'
import {presets} from './appearance'
import {t} from './text'

function requestedLabel(field:string,value:unknown){
 if(field===localeField){
  const locale=supportedLocales.find(item=>item===value)
  return locale&&languageName(locale)
 }
 if(field===themeField&&isOfficialTheme(value))return t(presets[value])
 if(field===positionField&&(value==='list'||value==='top'))return t(value==='list'?'openActivityInList':'openActivityAtTop')
 if(field.startsWith('mirai.colors.')&&typeof value==='string'&&/^#[\da-f]{6}$/i.test(value))return value
}
export function AppearanceIssue({field,requested,issue,recover,dismiss,place='field',busy=false}:{
 field:string;requested?:unknown;issue:ActionReport;recover:()=>void;dismiss?:()=>void;place?:'field'|'page';busy?:boolean
}){
 const choice=requestedLabel(field,requested)
 function cancel(){
  dismiss?.()
  requestAnimationFrame(()=>{if(document.activeElement===document.body)document.getElementById(field)?.focus()})
 }
 return <Recovery><div className="appearance-issue" data-field={field}>
  <SettingsIssue stage="appearance" field={field} place={place} title={choice?t('appearanceRequested',choice):undefined}
    busy={busy} issue={issue} recover={recover} dismiss={dismiss?cancel:undefined}/>
 </div></Recovery>
}
