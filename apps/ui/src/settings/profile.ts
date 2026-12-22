import {t} from './text'
import {resolveLocale} from '@mirai/contracts'
import {appBindings,commandId,defaultCondition} from './keymap'
import {readSessionDefaults,sessionDefaultsFromSettings,storeSessionDefaults} from '../sessions/defaults'
import {useSyncExternalStore} from 'react'
import {defaults,isOfficialTheme,invalidSetting,isFontSize,preferenceCatalog,type PreferenceCategory,type Settings} from '../../../../packages/contracts/src/catalog'
import {editConfig,readConfig} from '../../../../packages/contracts/src/jsonc'
import {mergeDocuments} from '../../../../packages/contracts/src/merge'

type Doc='settings'|'keys'
export type PreferenceScope=PreferenceCategory|'advanced'|'shortcuts'
export function preferenceScope(field:string):PreferenceScope{
 if(field==='mirai.keybindingsPresentation')return 'shortcuts'
 if(field.startsWith('mirai.colors.'))return 'appearance'
 return preferenceCatalog[field as keyof typeof preferenceCatalog]?.category??'advanced'
}
type Documents=Record<Doc,string>
export type Conflict={doc:Doc,base:string,next:string,disk:string,fields:string[],pair?:{base:Documents,next:Documents}}
type SaveStatus={phase:'saving'|'saved'|'failed',field:string,retry?:()=>void}
type Scoped<T>=Partial<Record<PreferenceScope,T>>
type Diagnostic={doc?:Doc;scope:PreferenceScope;message:string}
const clearStatus:Scoped<ReturnType<typeof setTimeout>>={}
let state={autosaves:{} as Scoped<SaveStatus>,settings:'{}',keys:'[]',values:{...defaults} as Settings,diagnostics:[] as Diagnostic[],conflicts:{} as Scoped<Conflict>}
function clearConflict(scope:PreferenceScope){publish({conflicts:{...state.conflicts,[scope]:undefined},diagnostics:state.diagnostics.filter(item=>item.scope!==scope||item.doc!==undefined)})}
function setConflict(scope:PreferenceScope,conflict:Conflict){publish({conflicts:{...state.conflicts,[scope]:conflict}})}
function diagnostic(doc:Doc|undefined,error:unknown,scope?:PreferenceScope):Diagnostic{
 const message=String(error)
 const field=doc==='settings'?Object.keys(preferenceCatalog).find(key=>message.includes(key)):undefined
 return {doc,scope:scope??(field?preferenceScope(field):'advanced'),message:doc?doc+' '+message:message}
}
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
function previousPreset(){
 const {preset}=legacy('mirai.lastValidThemes')
 return isOfficialTheme(preset)?preset:defaults['workbench.colorTheme']
}
function seed(){
 const a=legacy('mirai.appearance'),s=legacy('mirai.sessionDefaults.v1'),session=readSessionDefaults()
 const legacyLanguage=localStorage.getItem('mirai.locale.v1')
 const colors=a.colors&&typeof a.colors==='object'?Object.fromEntries(Object.entries(a.colors).filter(([,value])=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value))):undefined
 const prefs={'workbench.colorTheme':isOfficialTheme(a.preset)?a.preset:typeof a.preset==='string'?previousPreset():undefined,'mirai.colors':colors,'mirai.locale':legacyLanguage?resolveLocale(legacyLanguage):undefined,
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
 if(doc==='keys'){publish({keys:text,diagnostics:state.diagnostics.filter(item=>item.doc!=='keys')});window.dispatchEvent(new Event('mirai-keys'));return}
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
 publish({settings:text,values,diagnostics:state.diagnostics.filter(item=>item.doc!=='settings')})
 storeSessionDefaults(sessionDefaultsFromSettings(values))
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
// Rewrite only legacy string identifiers. Keep comments, unrelated settings and explicit null.
async function migrateThemes(text:string){
 const values=readConfig(text,false) as Settings
 const color=values['workbench.colorTheme'],icons=values['workbench.iconTheme']
 let next=text
 if(typeof color==='string'&&!isOfficialTheme(color)){
  next=editConfig(next,['workbench.colorTheme'],previousPreset())
 }
 if(typeof icons==='string'&&icons!=='vs-seti')next=editConfig(next,['workbench.iconTheme'],'vs-seti')
 if(next===text)return text
 const result=await window.mirai?.savePreferenceFile?.('settings',text,next)
 return result?.text??next
}
export async function bootProfile(){
 const open=window.mirai?.openPreferences
 if(!open)return
 async function refresh(initial=false){
  try{
   const started=revision,refreshId=++refreshRevision
   const [settings,keys]=initial?seed():['{}','[]']
   const files=await open!(settings,keys,initial)
   if(refreshId!==refreshRevision)return
   const errors:Diagnostic[]=[]
   let text=files.settings
   if(initial){
    try{text=await migrateThemes(text)}
    catch(error){errors.push(diagnostic('settings',error))}
   }
   if(refreshId!==refreshRevision)return
   if(!errors.length&&started===revision&&submitted===undefined){
    try{
     accept('settings',text,initial)
     if(initial)localStorage.removeItem('mirai.lastValidThemes')
    }catch(error){errors.push(diagnostic('settings',error))}
   }
   try{accept('keys',files.keys,initial)}catch(error){errors.push(diagnostic('keys',error))}
   publish({diagnostics:errors})
  }catch(error){publish({diagnostics:[diagnostic(undefined,error)]})}
 }
 window.mirai?.watchPreferences?.(()=>void refresh())
 await refresh(true)
}
export async function saveDocument(doc:Doc,next:string,base=state[doc],request?:number,onError?:(reason:unknown)=>void,scope:PreferenceScope=doc==='keys'?'shortcuts':'advanced'){
 try{
  const result=await window.mirai?.savePreferenceFile?.(doc,base,next)
  if(request!==undefined&&request!==revision)return !result?.conflicts.length
  if(result?.conflicts.length){
   setConflict(scope,{doc,base,next,disk:result.text,fields:result.conflicts})
   return false
  }
  accept(doc,result?.text??next)
  clearConflict(scope)
  return true
 }catch(error){
  if(onError)onError(error)
  else if(request===undefined)publish({diagnostics:[...state.diagnostics.filter(item=>item.doc!==doc),diagnostic(doc,error,scope)]})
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
 const scope=preferenceScope(field)
 clearTimeout(clearStatus[scope])
 const request=++revision
 submitted=text
 const saving:SaveStatus={phase:'saving',field}
 publish({autosaves:{...state.autosaves,[scope]:saving}})
 return saveDocument('settings',text,base,request,undefined,scope).then(ok=>{
  if(request===revision)submitted=undefined
  if(state.autosaves[scope]!==saving)return ok
  const status:SaveStatus|undefined=state.conflicts[scope]?undefined:ok?{phase:'saved',field}:{phase:'failed',field,retry:()=>void submitSettings(base,text,field)}
  publish({autosaves:{...state.autosaves,[scope]:status}})
  if(status?.phase==='saved')clearStatus[scope]=setTimeout(()=>publish({autosaves:{...state.autosaves,[scope]:undefined}}),3000)
  return ok
 })
}
export async function savePreferencePair(next:Documents,base:Documents={settings:state.settings,keys:state.keys},scope:PreferenceScope='shortcuts',onError?:(reason:unknown)=>void){
 try{
  const result=await window.mirai?.savePreferencePair?.(base,next)
  if(result)for(const doc of ['settings','keys'] as const){
   if(result[doc].conflicts.length){
    setConflict(scope,{doc,base:base[doc],next:next[doc],disk:result[doc].text,fields:result[doc].conflicts,pair:{base,next}})
    return false
   }
  }
  accept('settings',result?.settings.text??next.settings)
  accept('keys',result?.keys.text??next.keys)
  clearConflict(scope)
  return true
 }catch(error){
  if(onError)onError(error)
  else publish({diagnostics:[...state.diagnostics.filter(item=>item.scope!==scope),diagnostic(undefined,error,scope)]})
  return false
 }
}
export async function resolveConflict(scope:PreferenceScope,choices:Record<string,boolean>){
 const c=state.conflicts[scope]
 if(!c)return
 const merged=mergeDocuments(c.doc,c.base,c.next,c.disk,choices)
 if(merged.conflicts.length)return false
 if(c.pair)return savePreferencePair({...c.pair.next,[c.doc]:merged.text},{...c.pair.base,[c.doc]:c.disk},scope)
 return saveDocument(c.doc,merged.text,c.disk,undefined,undefined,scope)
}
