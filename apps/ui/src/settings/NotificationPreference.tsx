import type {ReactNode} from 'react'
import {notificationField,notificationModes,notificationMode,type NotificationMode} from '../../../../packages/contracts/src/catalog'
import {Select} from '../ui'
import {PreferenceRow,settingDescription} from './SettingsRow'
import {t} from './text'

const labels={off:'notifyOff',app:'notifyApp',activity:'notifyActivity',session:'notifySession'} as const
export const notificationLabel=(mode:NotificationMode)=>t(labels[mode])

export function NotificationPreference({value,change,disabled=false,error}:{
  value:NotificationMode;change:(mode:NotificationMode)=>void;disabled?:boolean;error?:ReactNode
}){
  return <PreferenceRow name={notificationField} id={notificationField} description={t(`${labels[value]}Hint`)}
    resetDisabled={disabled} error={error}>
    <Select id={notificationField} value={value} aria-describedby={settingDescription(notificationField,!!error)}
      disabled={disabled} onChange={event=>change(notificationMode(event.target.value))}>
      {notificationModes.map(mode=><option key={mode} value={mode}>{notificationLabel(mode)}</option>)}
    </Select>
  </PreferenceRow>
}
