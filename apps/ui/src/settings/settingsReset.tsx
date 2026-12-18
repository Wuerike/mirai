import {useState,useSyncExternalStore} from 'react'
import {defaults,preferenceCatalog} from '../../../../packages/contracts/src/catalog'
import {editConfig,readConfig} from '../../../../packages/contracts/src/jsonc'
import {ConfirmDialog} from '../ui/Dialog'
import {MenuButton} from '../ui/Menu'
import {Icon} from '../Icon'
import {t} from './text'
import {profile,saveDocument,savePreferencePair,useProfile} from './profile'
import {actionModified,knownCommands,resetShortcutText,presentationKey,useBindings} from './keyboard'
import {slots} from './appearance'

const prefix='mirai.colors.'
export function defaultPreference(key:string){
 if(key==='mirai.locale')return window.mirai?.defaultLocale??'en'
 if(key.startsWith(prefix))return undefined
 return defaults[key as keyof typeof defaults]
}
export function modifiedPreference(key:string,values=profile().values){
 if(key.startsWith(prefix))return typeof (values['mirai.colors'] as Record<string,unknown>)?.[key.slice(prefix.length)]==='string'
 return JSON.stringify(values[key])!==JSON.stringify(defaultPreference(key))
}
export function preferenceKeys(category?:string){
 return Object.entries(preferenceCatalog).flatMap(([key,definition])=>{
  if(key===presentationKey||category&&definition.category!==category)return []
  return key==='mirai.colors'?Object.keys(slots).map(slot=>prefix+slot):[key]
 })
}
type Scope='item'|'page'|'global'
function resetPlan(keys:string[],shortcuts:boolean){
 const base={settings:profile().settings,keys:profile().keys}
 const commands=shortcuts?knownCommands():new Set<string>()
 const start=shortcuts?resetShortcutText(commands):base
 let settings=start.settings
 const raw=readConfig(settings) as Record<string,unknown>
 for(const key of keys){
  if(key.startsWith(prefix)){
   const colors=raw['mirai.colors']
   if(colors&&typeof colors==='object'&&Object.hasOwn(colors,key.slice(prefix.length)))settings=editConfig(settings,['mirai.colors',key.slice(prefix.length)],undefined)
  }else if(Object.hasOwn(raw,key))settings=editConfig(settings,[key],undefined)
 }
 const count=keys.filter(key=>modifiedPreference(key)).length+[...commands].filter(actionModified).length
 const expands=keys.includes('mirai.sessions.accessMode')&&profile().values['mirai.sessions.accessMode']==='ask-for-approval'
 return {base,next:{settings,keys:start.keys},count,expands}
}
let feedback:{undo?:()=>Promise<boolean>}|undefined
const listeners=new Set<()=>void>()
function report(value:typeof feedback){feedback=value;for(const listener of listeners)listener()}
export function ResetFeedback(){
 const value=useSyncExternalStore(fn=>{listeners.add(fn);return ()=>{listeners.delete(fn)}},()=>feedback)
 if(!value)return null
 return <div className="settings-actions settings-reset-feedback" role="status">{t('restoredSettings')}
  {value.undo&&<button type="button" data-undo-reset onClick={async()=>{if(await value.undo?.())report(undefined)}}>{t('undoSetting')}</button>}
  <button type="button" className="icon-button" aria-label={t('closeDialog')} onClick={()=>report(undefined)}><Icon name="close"/></button>
 </div>
}
export function ResetAction({keys,scope='item',label,tip,shortcuts=false,menu=false,disabled=false}:{keys:string[];scope?:Scope;label?:string;tip?:string;shortcuts?:boolean;menu?:boolean;disabled?:boolean}){
 useProfile();useBindings()
 const [plan,setPlan]=useState<ReturnType<typeof resetPlan>>()
 const [busy,setBusy]=useState(false)
 const [failed,setFailed]=useState<ReturnType<typeof resetPlan>>()
 const current=resetPlan(keys,shortcuts)
 const title=scope==='global'?t('restoreAllSettings'):scope==='page'?(shortcuts?t('restoreDefaultShortcuts'):t('restoreSettingsPage')):t('restorePreference')
 async function restore(change:ReturnType<typeof resetPlan>){
  setBusy(true);setFailed(undefined)
  const ok=shortcuts?await savePreferencePair(change.next,change.base):await saveDocument('settings',change.next.settings,change.base.settings)
  setBusy(false);setPlan(undefined)
  if(ok)report(scope==='item'?{undo:()=>saveDocument('settings',change.base.settings,change.next.settings)}:{})
  else if(!profile().conflict)setFailed(change)
 }
 if(scope==='item'&&!current.count)return null
 return <>
  {menu?<div className="settings-page-menu"><MenuButton label={t('moreActions')} buttonLabel={t('moreActions')} title={t('moreActions')} className="icon-button" role="menu" button={<Icon name="more"/>}>
    {close=><button type="button" role="menuitem" data-reset-scope={scope} disabled={disabled||busy||!current.count} onClick={()=>{close();setPlan(current)}}>{title}</button>}
  </MenuButton></div>:<button type="button" className={scope==='item'?'icon-button':'ghost-button settings-reset-action'}
    data-restore={scope==='item'?keys[0]:undefined} data-reset-scope={scope} disabled={disabled||busy||!current.count}
    aria-label={label?title+' · '+label:title} title={tip??title} onClick={()=>{if(scope!=='item'||current.expands)setPlan(current);else void restore(current)}}>
    {scope==='item'?<Icon name="restore"/>:title}
  </button>}
  {failed&&<div role="alert" className="save-failure" data-reset-failure>{t('settingsSaveFailed')} <button type="button" disabled={busy} onClick={()=>void restore(failed)}>{t('retryProjectPreparation')}</button></div>}
  {plan&&<ConfirmDialog title={title} confirm={title} busy={busy} onClose={()=>setPlan(undefined)} onConfirm={()=>void restore(plan)}>
    <p data-reset-count>{t('restoreSettingsCount',plan.count)}</p>
    {plan.expands&&<p role="alert">{t('restoreAccessWarning')}</p>}
  </ConfirmDialog>}
 </>
}
