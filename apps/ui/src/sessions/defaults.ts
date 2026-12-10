import { type AccessMode, accessModes } from '@mirai/contracts'
import { createContext, useContext, useState } from 'react'

export interface SessionDefaults { archiveDays:number; accessMode:AccessMode; provider: string; environmentId: string }
const initialDefaults: SessionDefaults = {archiveDays:15,accessMode:'workspace-write', provider: 'codex', environmentId: ''}
const storageKey = 'mirai.sessionDefaults.v1'
export const SessionDefaultsContext = createContext(initialDefaults)

export function readSessionDefaults(): SessionDefaults {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    return {
      archiveDays:Number.isSafeInteger(value?.archiveDays) && value.archiveDays>0 ? value.archiveDays : 15,
      provider: value?.provider === 'claude' ? 'claude' : 'codex',
      accessMode: accessModes.find(mode=>mode===value?.accessMode) ?? initialDefaults.accessMode,
      environmentId: typeof value?.environmentId === 'string' ? value.environmentId : '',
    }
  } catch { return initialDefaults }
}

export function storeSessionDefaults(defaults: SessionDefaults) {
  localStorage.setItem(storageKey, JSON.stringify(defaults))
}

export function useSessionProvider(initial?:string) {
  const defaults = useContext(SessionDefaultsContext)
  const [override, setOverride] = useState<string|undefined>(initial)
  return [override ?? defaults.provider, setOverride] as const
}

export function useSessionAccessMode(initial?:AccessMode) {
  const defaults=useContext(SessionDefaultsContext)
  const [override,setOverride]=useState<AccessMode|undefined>(initial)
  return [override ?? defaults.accessMode,setOverride] as const
}
