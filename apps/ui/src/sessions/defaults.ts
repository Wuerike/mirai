import { type AccessMode, accessModes } from '@mirai/contracts'
import { createContext, useContext, useState } from 'react'

export interface SessionDefaults { archiveDays:number; accessMode:AccessMode }
const initialDefaults: SessionDefaults = {archiveDays:15,accessMode:'workspace-write'}
const storageKey = 'mirai.sessionDefaults.v1'
export const SessionDefaultsContext = createContext(initialDefaults)

export function readSessionDefaults(): SessionDefaults {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    return {
      archiveDays:Number.isSafeInteger(value?.archiveDays) && value.archiveDays>0 ? value.archiveDays : 15,
      accessMode: accessModes.find(mode=>mode===value?.accessMode) ?? initialDefaults.accessMode,
    }
  } catch { return initialDefaults }
}

export function storeSessionDefaults(defaults: SessionDefaults) {
  localStorage.setItem(storageKey, JSON.stringify(defaults))
}

export function useSessionAccessMode(initial?:AccessMode) {
  const defaults=useContext(SessionDefaultsContext)
  const [override,setOverride]=useState<AccessMode|undefined>(initial)
  return [override ?? defaults.accessMode,setOverride] as const
}
