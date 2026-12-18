import {t} from './text'
import {resolveLocale} from '@mirai/contracts'
import {appBindings,commandId,defaultCondition} from './keymap'
import {readSessionDefaults} from '../sessions/defaults'
import {useSyncExternalStore} from 'react'
import {defaults,invalidSetting,isFontSize,type Settings} from '../../../../packages/contracts/src/catalog'
import {editConfig,readConfig} from '../../../../packages/contracts/src/jsonc'
import {mergeDocuments} from '../../../../packages/contracts/src/merge'

type Doc='settings'|'keys'
type Documents=Record<Doc,string>
type Conflict={doc:Doc,base:string,next:string,disk:string,fields:string[],pair?:{base:Documents,next:Documents}}
type SaveStatus={phase:'saving'|'saved'|'failed',field:string,retry?:()=>void}
let clearStatus:ReturnType<typeof setTimeout>|undefined
let state={autosave:undefined as SaveStatus|undefined,settings:'{}',keys:'[]',values:{...defaults} as Settings,error:'',conflict:undefined as Conflict|undefined}
const subscribers=new Set<()=>void>()
function publish(patch:Partial<typeof state>){
 state={...state,...patch}
 for(const fn of subscribers)fn()
}
export function useProfile(){
 return useSyncExternalStore(fn=>{subscribers.add(fn);return ()=>{subscribers.delete(fn)}},()=>state)
}
export const profile=()=>state
export function observeProfile(fn:()=>void){subscribers.add(fn);return ()=>{subscribers.delete(fn)}}
function legacy(name:string){
 try{return JSON.parse(localStorage.getItem(name)??'{}')??{}}catch{return {}}
}
function seed(){
 const a=legacy('mirai.appearance'),s=legacy('mirai.sessionDefaults.v1'),session=readSessionDefaults()
 const legacyLanguage=localStorage.getItem('mirai.locale.v1')
 const colors=a.colors&&typeof a.colors==='object'?Object.fromEntries(Object.entries(a.colors).filter(([,value])=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value))):undefined
 const prefs={'workbench.colorTheme':typeof a.preset==='string'?a.preset:undefined,'mirai.colors':colors,'mirai.locale':legacyLanguage?resolveLocale(legacyLanguage):undefined,
 'mirai.sessions.defaultAgent':s.provider===undefined?undefined:session.provider,'mirai.sessions.archiveDays':s.archiveDays===undefined?undefined:session.archiveDays,'mirai.sessions.accessMode':s.accessMode===undefined?undefined:session.accessMode,'mirai.sessions.toolCalls':s.toolCalls===undefined?undefined:session.toolCalls}
 const rows=appBindings()
 const keys=Object.entries(legacy('mirai.shortcuts.v1')).flatMap(([id,key])=>{
  if(typeof key!=='string')return []
  const command=commandId(id),row=rows.find(item=>item.id===id)
  const when=row?defaultCondition(row):undefined
  return [...row?.defaultKey&&row.defaultKey!==key?[{key:row.defaultKey,command:'-'+command,when}]:[],...key?[{key,command,when}]:[]]
 })
 return [JSON.stringify(prefs,null,2),JSON.stringify(keys,null,2)] as const
}
function accept(doc:Doc,text:string,opening=false){
 const obj=readConfig(text,doc==='keys')
 if(doc==='keys'){publish({keys:text});window.dispatchEvent(new Event('mirai-keys'));return}
 // Keep the original document as the edit base so an old invalid size can be repaired.
 const repaired:string[]=[]
 if(opening)for(const key of Object.keys(obj)){
  const settings=obj as Settings
  if(isFontSize(key)&&invalidSetting({[key]:settings[key]})){
   settings[key]=state.values[key]
   repaired.push(key)
  }
 }
 const invalid=invalidSetting(obj as Settings)
 if(invalid)throw Error(invalid)
 const values:Settings={...defaults,'mirai.locale':resolveLocale(window.mirai?.defaultLocale),...obj}
 publish({settings:text,values,error:''})
 const session={provider:values['mirai.sessions.defaultAgent'],archiveDays:values['mirai.sessions.archiveDays'],accessMode:values['mirai.sessions.accessMode'],toolCalls:values['mirai.sessions.toolCalls']}
 localStorage.setItem('mirai.sessionDefaults.v1',JSON.stringify(session))
 localStorage.setItem('mirai.appearance',JSON.stringify({preset:values['workbench.colorTheme'],colors:values['mirai.colors']??{}}))
 const locale=resolveLocale(values['mirai.locale'])
 if(document.documentElement.lang!==locale||localStorage.getItem('mirai.locale.v1')!==locale){
  localStorage.setItem('mirai.locale.v1',locale);document.documentElement.lang=locale
  window.dispatchEvent(new Event('mirai-locale'));void window.mirai?.setLocale?.(locale)
 }
 window.dispatchEvent(new StorageEvent('storage',{key:'mirai.appearance'}))
 window.dispatchEvent(new Event('mirai-defaults'))
 if(repaired.length)throw Error(t('fontSizeInvalid',repaired.join(', ')))
}
// The main process serializes writes. Chain rapid controls against the most
// recent submitted text so acknowledgements cannot rewind the active choice.
let submitted:string|undefined
let revision=0
let refreshRevision=0
export async function bootProfile(){
 const open=window.mirai?.openPreferences
 if(!open)return
 async function refresh(initial=false){
  try{
   const started=revision,refreshId=++refreshRevision
   const [settings,keys]=initial?seed():['{}','[]']
   const files=await open!(settings,keys,initial)
   if(refreshId!==refreshRevision)return
   const errors:string[]=[]
   for(const doc of ['settings','keys'] as const)try{if(doc==='keys'||(started===revision&&submitted===undefined))accept(doc,files[doc],initial)}catch(err){errors.push(doc+' '+String(err))}
   publish({error:errors.join('\n')})
  }catch(error){publish({error:String(error)})}
 }
 window.mirai?.watchPreferences?.(()=>void refresh())
 await refresh(true)
}
export async function saveDocument(doc:Doc,next:string,base=state[doc],request?:number,onError?:(reason:unknown)=>void){
 try{
  const result=await window.mirai?.savePreferenceFile?.(doc,base,next)
  if(request!==undefined&&request!==revision)return !result?.conflicts.length
  if(result?.conflicts.length){
   publish({conflict:{doc,base,next,disk:result.text,fields:result.conflicts}})
   return false
  }
  accept(doc,result?.text??next)
  publish({conflict:undefined})
  return true
 }catch(error){
  if(onError)onError(error)
  else if(request===undefined)publish({error:String(error)})
  return false
 }
}
export function updateThemeColor(slot:string,color:string){
 const base=submitted??state.settings
 return submitSettings(base,editConfig(base,["mirai.colors",slot],color),"mirai.colors")
}
export function updateSettings(patch:Settings){
 const base=submitted??state.settings
 let text=base
 for(const [key,value] of Object.entries(patch))text=editConfig(text,[key],value)
 return submitSettings(base,text,Object.keys(patch)[0])
}
function submitSettings(base:string,text:string,field:string){
 clearTimeout(clearStatus)
 const request=++revision
 submitted=text
 publish({autosave:{phase:'saving',field}})
 return saveDocument('settings',text,base,request).then(ok=>{
  if(request!==revision)return ok
  submitted=undefined
  if(state.conflict)publish({autosave:undefined})
  else if(ok){
   publish({autosave:{phase:'saved',field}})
   clearStatus=setTimeout(()=>publish({autosave:undefined}),3000)
  }else{
   publish({autosave:{phase:'failed',field,retry:()=>void submitSettings(base,text,field)}})
  }
  return ok
 })
}
export async function savePreferencePair(next:Documents,base:Documents={settings:state.settings,keys:state.keys}){
 try{
  const result=await window.mirai?.savePreferencePair?.(base,next)
  if(result)for(const doc of ['settings','keys'] as const){
   if(result[doc].conflicts.length){
    publish({conflict:{doc,base:base[doc],next:next[doc],disk:result[doc].text,fields:result[doc].conflicts,pair:{base,next}}})
    return false
   }
  }
  accept('settings',result?.settings.text??next.settings)
  accept('keys',result?.keys.text??next.keys)
  publish({conflict:undefined})
  return true
 }catch(error){publish({error:String(error)});return false}
}
export async function resolveConflict(choices:Record<string,boolean>){
 const c=state.conflict
 if(!c)return
 const merged=mergeDocuments(c.doc,c.base,c.next,c.disk,choices)
 if(merged.conflicts.length)return false
 if(c.pair)return savePreferencePair({...c.pair.next,[c.doc]:merged.text},{...c.pair.base,[c.doc]:c.disk})
 return saveDocument(c.doc,merged.text,c.disk)
}
