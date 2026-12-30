import { MenuItem, Button, IconButton, ConfirmDialog, MenuButton } from '../ui'
import {useState,useSyncExternalStore} from 'react'
import {SettingsIssue} from './SettingsIssue'
import {resetController,requiresResetReview,type ResetRequest} from './resetRecovery'
import type {ActionReport} from '../tabs/tabRecovery'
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
const resets=resetController(profile,async({change,page,shortcuts},verify)=>{
 let issue:ActionReport|undefined
 const failure=(_:unknown,report?:ActionReport)=>{issue=report}
 if(shortcuts)await savePreferencePair(change.next,change.base,page,failure,verify)
 else await saveDocument('settings',change.next.settings,change.base.settings,undefined,failure,page,verify)
 return issue
})
function Confirmation({request,busy,close}:{request:ResetRequest;busy:boolean;close:()=>void}){
 const {change,title}=request
 return <ConfirmDialog title={title} confirm={title} busy={busy} onClose={close} onConfirm={()=>void resets.run(request).then(close)}>
    <p data-reset-count>{t('restoreSettingsCount',change.count)}</p>
    {change.expands&&<p role="alert">{t('restoreAccessWarning')}</p>}
  </ConfirmDialog>
}
export function useResetStatus(pages:readonly string[]){
 const state=useSyncExternalStore(resets.subscribe,resets.snapshot)
 const current=Object.values(state).find(item=>item&&pages.includes(item.request.page))
 if(current)return {phase:current.busy?'saving':'failed',issue:current.issue}
}

export function ResetFailures({pages}:{pages:readonly string[]}){
 const state=useSyncExternalStore(resets.subscribe,resets.snapshot)
 const [review,setReview]=useState<ResetRequest>()
 return Object.values(state).map(item=>{
  if(!item?.issue||!pages.includes(item.request.page))return null
  const {request,issue,busy}=item
  const changed=issue.outcome==='changed'
  const confirm=issue.outcome==='unchanged'&&requiresResetReview(request)
  return <section key={request.page} className="settings-reset-failure">
   <SettingsIssue place="reset" title={request.title} issue={issue} busy={busy} field={request.key}
    review={confirm||changed} dismiss={issue.outcome==='unchanged'?()=>resets.dismiss(item):undefined}
    recover={()=>{if(changed)resets.dismiss(item);else if(confirm)setReview(request);else void resets.run(request)}}/>
   {review===request&&<Confirmation request={request} busy={busy} close={()=>setReview(undefined)}/>}
  </section>
 })
}
export function ResetAction({keys,scope='item',label,tip,shortcuts=false,menu=false,disabled=false}:{keys:string[];scope?:Scope;label?:string;tip?:string;shortcuts?:boolean;menu?:boolean;disabled?:boolean}){
 const snapshot=useProfile()
 useBindings()
 const [plan,setPlan]=useState<ResetRequest>()
 const page=scope==='global'?'advanced':shortcuts?'shortcuts':preferenceScope(keys[0]??'')
 const pending=useSyncExternalStore(resets.subscribe,resets.snapshot)[page]
 const busy=!!pending
 const current=resetPlan(keys,shortcuts,snapshot)
 const title=scope==='global'?t('restoreAllSettings'):scope==='page'?(shortcuts?t('restoreDefaultShortcuts'):t('restoreSettingsPage')):t('restorePreference')
 const request:ResetRequest={scope,shortcuts,page,title:label?title+' · '+label:title,key:scope==='item'?keys[0]:undefined,change:current}
 if(scope==='item'&&!current.count)return null
 const action={
  'data-reset-scope':scope,disabled:disabled||busy||!current.count,title:tip??title,
  onClick:()=>{if(requiresResetReview(request))setPlan(request);else void resets.run(request)},
 }
 const accessibleName=label?title+' · '+label:title
 return <>
  {menu?<div className="settings-page-menu"><MenuButton label={t('moreActions')} buttonLabel={t('moreActions')} title={t('moreActions')} className="icon-button" role="menu" button={<Icon name="more"/>}>
    {close=><MenuItem data-reset-scope={scope} disabled={disabled||busy||!current.count} onClick={()=>{close();setPlan(request)}}>{title}</MenuItem>}
  </MenuButton></div>:scope==='item'
    ? <IconButton {...action} data-restore={keys[0]} icon="restore" label={accessibleName}/>
    : <Button {...action} variant="ghost" aria-label={accessibleName}>{title}</Button>}
  {plan&&<Confirmation request={plan} busy={!!pending?.busy} close={()=>setPlan(undefined)}/>}
 </>
}
