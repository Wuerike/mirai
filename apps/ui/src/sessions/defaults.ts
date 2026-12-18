import { t } from '../settings/text'
import {isProviderName,isEffortLevel,type EffortLevel,type ProviderName} from '@mirai/contracts'
import {defaultModelKey,defaultEffortKey,type Settings} from '../../../../packages/contracts/src/catalog'
import { type AccessMode, accessModes } from '@mirai/contracts'
import { createContext, useContext, useState } from 'react'
import type { ToolCalls } from '../chat/timeline'

export interface SessionDefaults { provider:ProviderName; model?:string; effort?:EffortLevel; archiveDays:number; accessMode:AccessMode; toolCalls:ToolCalls }
const initialDefaults: SessionDefaults = {provider:'claude',archiveDays:15,accessMode:'full-access',toolCalls:'collapsed'}
export const toolCallLabels: Record<ToolCalls,string> = {get collapsed(){return t('collapsed')},get expanded(){return t('expanded')},get hidden(){return t('hidden')}}
const storageKey = 'mirai.sessionDefaults.v1'
export const SessionDefaultsContext = createContext(initialDefaults)

function parseSessionDefaults(value: {provider?:unknown;model?:unknown;effort?:unknown;archiveDays?:unknown;accessMode?:unknown;toolCalls?:unknown}|null): SessionDefaults {
  const accessMode = value?.accessMode === 'read-only' || value?.accessMode === 'workspace-write'
    ? 'ask-for-approval'
    : accessModes.find(mode=>mode===value?.accessMode) ?? initialDefaults.accessMode
  const model=typeof value?.model==='string'&&value.model.trim()&&value.model!=='default'?value.model:undefined
  const effort=isEffortLevel(value?.effort)&&value.effort!=='default'?value.effort:undefined
  return {
    provider:isProviderName(value?.provider)?value.provider:initialDefaults.provider,
    ...(model&&{model}), ...(effort&&{effort}),
    archiveDays:typeof value?.archiveDays==='number'&&Number.isSafeInteger(value.archiveDays)&&value.archiveDays>0?value.archiveDays:initialDefaults.archiveDays,
    accessMode,
    toolCalls: (['collapsed','expanded','hidden'] as const).find(mode=>mode===value?.toolCalls) ?? initialDefaults.toolCalls,
  }
}

export function sessionDefaultsFromSettings(values:Settings): SessionDefaults {
  const provider=isProviderName(values['mirai.sessions.defaultAgent'])?values['mirai.sessions.defaultAgent']:initialDefaults.provider
  return parseSessionDefaults({provider,model:values[defaultModelKey(provider)],effort:values[defaultEffortKey(provider)],
    archiveDays:values['mirai.sessions.archiveDays'],accessMode:values['mirai.sessions.accessMode'],toolCalls:values['mirai.sessions.toolCalls']})
}

export function readSessionDefaults(): SessionDefaults {
  try {return parseSessionDefaults(JSON.parse(localStorage.getItem(storageKey) ?? 'null'))}
  catch {return initialDefaults}
}

export function storeSessionDefaults(defaults: SessionDefaults) {
  localStorage.setItem(storageKey, JSON.stringify(defaults))
}

export function useSessionAccessMode() {
  const defaults=useContext(SessionDefaultsContext)
  const [override,setOverride]=useState<AccessMode>()
  return [override ?? defaults.accessMode,setOverride] as const
}
