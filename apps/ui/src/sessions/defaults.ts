import { t } from '../settings/text'
import {isProviderName,type ProviderName} from '@mirai/contracts'
import { type AccessMode, accessModes } from '@mirai/contracts'
import { createContext, useContext, useState } from 'react'
import type { ToolCalls } from '../chat/timeline'

export interface SessionDefaults { provider:ProviderName; archiveDays:number; accessMode:AccessMode; toolCalls:ToolCalls }
const initialDefaults: SessionDefaults = {provider:'claude',archiveDays:15,accessMode:'full-access',toolCalls:'collapsed'}
export const toolCallLabels: Record<ToolCalls,string> = {get collapsed(){return t('collapsed')},get expanded(){return t('expanded')},get hidden(){return t('hidden')}}
const storageKey = 'mirai.sessionDefaults.v1'
export const SessionDefaultsContext = createContext(initialDefaults)

export function readSessionDefaults(): SessionDefaults {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    const accessMode = value?.accessMode === 'read-only' || value?.accessMode === 'workspace-write'
      ? 'ask-for-approval'
      : accessModes.find(mode=>mode===value?.accessMode) ?? initialDefaults.accessMode
    return {
      provider:isProviderName(value?.provider)?value.provider:'claude',
      archiveDays:Number.isSafeInteger(value?.archiveDays) && value.archiveDays>0 ? value.archiveDays : 15,
      accessMode,
      toolCalls: (['collapsed','expanded','hidden'] as const).find(mode=>mode===value?.toolCalls) ?? initialDefaults.toolCalls,
    }
  } catch { return initialDefaults }
}

export function storeSessionDefaults(defaults: SessionDefaults) {
  localStorage.setItem(storageKey, JSON.stringify(defaults))
}

export function useSessionAccessMode() {
  const defaults=useContext(SessionDefaultsContext)
  const [override,setOverride]=useState<AccessMode>()
  return [override ?? defaults.accessMode,setOverride] as const
}
