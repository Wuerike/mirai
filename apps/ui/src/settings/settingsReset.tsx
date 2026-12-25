import { MenuItem, Button, IconButton, ConfirmDialog, MenuButton } from '../ui'
import {useState} from 'react'
import {defaults,preferenceCatalog} from '../../../../packages/contracts/src/catalog'
import {editConfig,readConfig} from '../../../../packages/contracts/src/jsonc'
import {Icon} from '../Icon'
import {t} from './text'
import {profile,saveDocument,savePreferencePair,useProfile,preferenceScope} from './profile'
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
  if(key===presentationKey||category&&(definition.category!==category||definition.group==='internal'))return []
  return key==='mirai.colors'?Object.keys(slots).map(slot=>prefix+slot):[key]
 })
}
type Scope='item'|'page'|'global'
function resetPlan(keys:string[],shortcuts:boolean,current:ReturnType<typeof profile>){
 const base={settings:current.settings,keys:current.keys}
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
 const count=keys.filter(key=>modifiedPreference(key,current.values)).length+[...commands].filter(actionModified).length
 const expands=keys.includes('mirai.sessions.accessMode')&&current.values['mirai.sessions.accessMode']==='ask-for-approval'
 return {base,next:{settings,keys:start.keys},count,expands}
}
export function ResetAction({keys,scope='item',label,tip,shortcuts=false,menu=false,disabled=false}:{keys:string[];scope?:Scope;label?:string;tip?:string;shortcuts?:boolean;menu?:boolean;disabled?:boolean}){
 const snapshot=useProfile()
 useBindings()
 const [plan,setPlan]=useState<ReturnType<typeof resetPlan>>()
 const [busy,setBusy]=useState(false)
 const [failed,setFailed]=useState<ReturnType<typeof resetPlan>>()
 const current=resetPlan(keys,shortcuts,snapshot)
 const title=scope==='global'?t('restoreAllSettings'):scope==='page'?(shortcuts?t('restoreDefaultShortcuts'):t('restoreSettingsPage')):t('restorePreference')
 async function restore(change:ReturnType<typeof resetPlan>){
  setBusy(true);setFailed(undefined)
  const page=scope==='global'?'advanced':shortcuts?'shortcuts':preferenceScope(keys[0]??'')
  const ok=shortcuts?await savePreferencePair(change.next,change.base,page,()=>{}):await saveDocument('settings',change.next.settings,change.base.settings,undefined,()=>{},page)
  setBusy(false);setPlan(undefined)
  if(!ok&&!profile().conflicts[page])setFailed(change)
 }
 if(scope==='item'&&!current.count)return null
 const action={
  'data-reset-scope':scope,disabled:disabled||busy||!current.count,title:tip??title,
  onClick:()=>{if(scope!=='item'||current.expands)setPlan(current);else void restore(current)},
 }
 const accessibleName=label?title+' · '+label:title
 return <>
  {menu?<div className="settings-page-menu"><MenuButton label={t('moreActions')} buttonLabel={t('moreActions')} title={t('moreActions')} className="icon-button" role="menu" button={<Icon name="more"/>}>
    {close=><MenuItem data-reset-scope={scope} disabled={disabled||busy||!current.count} onClick={()=>{close();setPlan(current)}}>{title}</MenuItem>}
  </MenuButton></div>:scope==='item'
    ? <IconButton {...action} data-restore={keys[0]} icon="restore" label={accessibleName}/>
    : <Button {...action} variant="ghost" aria-label={accessibleName}>{title}</Button>}
  {failed&&<div role="alert" className="save-failure" data-reset-failure>{t('settingsSaveFailed')} <Button disabled={busy} onClick={()=>void restore(failed)}>{t('retryProjectPreparation')}</Button></div>}
  {plan&&<ConfirmDialog title={title} confirm={title} busy={busy} onClose={()=>setPlan(undefined)} onConfirm={()=>void restore(plan)}>
    <p data-reset-count>{t('restoreSettingsCount',plan.count)}</p>
    {plan.expands&&<p role="alert">{t('restoreAccessWarning')}</p>}
  </ConfirmDialog>}
 </>
}
