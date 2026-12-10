import { accessModes, type AccessMode } from '@mirai/contracts'

export const modeLabels: Record<AccessMode,string> = {
  'read-only':'Somente leitura', 'workspace-write':'Editar na atividade', 'full-access':'Acesso total (YOLO)',
}

export function AccessModePicker({label,value,onChange}:{label:string;value:AccessMode;onChange:(mode:AccessMode)=>void}) {
  return <label>{label}<select aria-label={label} value={value} onChange={event=>onChange(event.target.value as AccessMode)}>
    {accessModes.map(mode=><option key={mode} value={mode}>{modeLabels[mode]}</option>)}
  </select></label>
}
