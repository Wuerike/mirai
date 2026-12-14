import { t } from '../settings/text'
import { accessModes, type AccessMode } from '@mirai/contracts'

export const modeLabels: Record<AccessMode,string> = {
  get 'read-only'(){return t('readOnly')}, get 'workspace-write'(){return t('editInActivity')}, get 'full-access'(){return t('fullAccess')},
}

export function AccessModePicker({label,value,onChange}:{label:string;value:AccessMode;onChange:(mode:AccessMode)=>void}) {
  return <label>{label}<select aria-label={label} value={value} onChange={event=>onChange(event.target.value as AccessMode)}>
    {accessModes.map(mode=><option key={mode} value={mode}>{modeLabels[mode]}</option>)}
  </select></label>
}
