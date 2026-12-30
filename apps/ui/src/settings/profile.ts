import {classify,type ActionReport} from '../tabs/tabRecovery'
import {clearWindowIssue,reportWindow} from '../windowRecovery'
import {applyLocale} from './locale'
import {t} from './text'
import {appError,resolveLocale} from '@mirai/contracts'
import {appBindings,commandId,defaultCondition} from './keymap'
import {readSessionDefaults} from '../sessions/defaults'
import {createContext,useContext,useSyncExternalStore} from 'react'
import {defaults,resolveTheme,invalidSetting,invalidRepairableFields,repairsPreference,sessionSelectionChanged,preferenceCatalog,type PreferenceCategory,type Settings} from '../../../../packages/contracts/src/catalog'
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
type SaveStatus={requested?:unknown;patch?:Settings;dismiss?:()=>void;phase:'saving'|'saved'|'failed',field:string,retry?:()=>void,issue?:ActionReport}
type Scoped<T>=Partial<Record<PreferenceScope,T>>
type Diagnostic={issue:ActionReport;retry:()=>void;doc?:Doc;scope:PreferenceScope;message:string}
const clearStatus:Scoped<ReturnType<typeof setTimeout>>={}
let state={invalidFields:[] as string[],pending:{} as Record<string,SaveStatus>,autosaves:{} as Scoped<SaveStatus>,settings:'{}',keys:'[]',values:{...defaults} as Settings,diagnostics:[] as Diagnostic[],conflicts:{} as Scoped<Conflict>}
const waiting:Scoped<Conflict[]>={}
function clearConflict(scope:PreferenceScope,expected:Conflict){
 if(state.conflicts[scope]!==expected)return
 publish({conflicts:{...state.conflicts,[scope]:waiting[scope]?.shift()}})
}
function setConflict(scope:PreferenceScope,conflict:Conflict,expected?:Conflict){
 if(state.conflicts[scope]!==expected){
  if(!expected){waiting[scope]??=[];waiting[scope].push(conflict)}
  return
 }
 publish({conflicts:{...state.conflicts,[scope]:conflict}})
}
function diagnostic(doc:Doc,error:unknown,retry:()=>void):Diagnostic{
 const field=doc==='settings'?Object.keys(preferenceCatalog).find(key=>String(error).includes(key)):undefined
 const issue:ActionReport={intent:'settings',operation:'preferences:open',cause:'invalidContent',outcome:'unavailable',
  attempts:[{operation:'preferences:open',result:'failed'}]}
 return {doc,issue,retry,scope:field?preferenceScope(field):'advanced',message:t('settingsReadInvalid')}
}
const subscribers=new Set<()=>void>()
function publish(patch:Partial<typeof state>){
 state={...state,...patch}
 for(const fn of subscribers)fn()
}
export const ProfileSnapshot=createContext<typeof state|undefined>(undefined)
export function useProfile(){
 const snapshot=useContext(ProfileSnapshot)
 return useSyncExternalStore(observeProfile,()=>snapshot??state)
}
export const profile=()=>state
export function observeProfile(fn:()=>void){subscribers.add(fn);return ()=>{subscribers.delete(fn)}}
function removeLegacy(name:string){
 try{localStorage.removeItem(name)}catch{/* A confirmed profile file remains authoritative. */}
}
function legacy(name:string){
 try{return JSON.parse(localStorage.getItem(name)??'{}')??{}}catch{return {}}
}
function seed(){
 const a=legacy('mirai.appearance'),s=legacy('mirai.sessionDefaults.v1'),session=readSessionDefaults()
 const legacyLanguage=localStorage.getItem('mirai.locale.v1')
 const colors=a.colors&&typeof a.colors==='object'?Object.fromEntries(Object.entries(a.colors).filter(([,value])=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value))):undefined
 const prefs={'workbench.colorTheme':typeof a.preset==='string'?resolveTheme(a.preset):undefined,'mirai.colors':colors,'mirai.locale':legacyLanguage?resolveLocale(legacyLanguage):undefined,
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
 if(doc==='keys'){publish({keys:text,diagnostics:state.diagnostics.filter(item=>item.doc!=='keys'||item.issue.operation!=='preferences:open')});window.dispatchEvent(new Event('mirai-keys'));return}
 // Keep the original document as the edit base so an old invalid size can be repaired.
 const repaired=invalidRepairableFields(obj as Settings)
 if(opening||state.invalidFields.length&&state.settings===text||repaired.length&&repairsPreference(readConfig(state.settings) as Settings,obj as Settings)){
  for(const key of repaired)(obj as Settings)[key]=state.values[key]
 }
 const invalid=invalidSetting(obj as Settings)
 if(invalid)throw Error(invalid)
 const values:Settings={...defaults,'mirai.locale':resolveLocale(window.mirai?.defaultLocale),...obj}
 // Resolve unavailable themes without rewriting the user's settings document.
 values['workbench.colorTheme']=resolveTheme(values['workbench.colorTheme'])
 publish({settings:text,values,invalidFields:repaired,diagnostics:state.diagnostics.filter(item=>item.doc!=='settings'||item.issue.operation!=='preferences:open')})
 applyLocale(resolveLocale(values['mirai.locale']))
 window.dispatchEvent(new Event('mirai-defaults'))

}
// The main process serializes writes. Chain rapid controls against the most
// recent submitted text so acknowledgements cannot rewind the active choice.
let submitted:string|undefined
let revision=0
let refreshRevision=0
export async function bootProfile(){
 const open=window.mirai?.openPreferences
 if(!open)return
 let initialized=false
 async function refresh(){
  const started=revision,refreshId=++refreshRevision
  const initial=!initialized
  try{
   let files:Documents|undefined
   let seeded=false
   if(initial){
    let initialFiles:ReturnType<typeof seed>|undefined
    try{initialFiles=seed()}catch{
     // Storage denied. Never initialize missing files with a partial seed.
     files=await open!('{}','[]',false)
    }
    if(initialFiles){files=await open!(...initialFiles,true);seeded=true}
   }else files=await open!('{}','[]',false)
   if(!files||typeof files.settings!=='string'||typeof files.keys!=='string')throw appError('invalidResponse')
   if(refreshId!==refreshRevision)return
   initialized=true
   clearWindowIssue('preferences:open')
   const errors:Diagnostic[]=[]
   if(started===revision&&submitted===undefined){
    try{
     accept('settings',files.settings,initial)
     if(seeded){
      removeLegacy('mirai.appearance')
      removeLegacy('mirai.locale.v1')
      removeLegacy("mirai.sessionDefaults.v1")
     }
    }catch(error){errors.push(diagnostic('settings',error,refresh))}
   }
   try{
    accept('keys',files.keys,initial)
    // Consume the legacy seed only after a valid keybindings file is available.
    if(seeded)removeLegacy('mirai.shortcuts.v1')
   }catch(error){errors.push(diagnostic('keys',error,refresh))}
   publish({diagnostics:[...state.diagnostics.filter(item=>item.issue.operation!=='preferences:open'),...errors]})
  }catch(error){
   if(refreshId!==refreshRevision)return
   reportWindow('preferences:open',error,refresh)
  }
 }
 window.mirai?.watchPreferences?.(()=>void refresh())
 await refresh()
}
type Failure=(reason:unknown,issue?:ActionReport)=>void
type Change={doc:Doc;base:string;next:string}
type Receipt={text:string;conflicts:string[]}

export function confirmsChange({doc,base,next}:Change,text:string){
 if(typeof text!=='string'||text===base&&next!==base)return false
 const actual=readConfig(text,doc==='keys')
 if(doc==='settings'&&invalidSetting(actual as Settings))return text===next&&repairsPreference(readConfig(base) as Settings,actual as Settings)
 if(next===text)return true
 if(base===next)return true
 if(doc==='keys'){
  if(JSON.stringify(readConfig(base,true))===JSON.stringify(readConfig(next,true)))return false
  const merged=mergeDocuments(doc,base,next,text)
  return !merged.conflicts.length&&merged.text===text
 }
 // Preserve comment-only edits. A semantic comparison cannot confirm them.
 if(JSON.stringify(readConfig(base))===JSON.stringify(readConfig(next)))return false
 const before=readConfig(base) as Settings,target=readConfig(next) as Settings
 if(before['mirai.colors']!==undefined||target['mirai.colors']!==undefined){
  if(JSON.stringify(before['mirai.colors'])!==JSON.stringify(target['mirai.colors'])){
   const merged=mergeDocuments('settings',base,next,text)
   return !merged.conflicts.length&&merged.text===text
  }
 }
 if(sessionSelectionChanged(readConfig(base) as Settings,readConfig(next) as Settings,actual as Settings))return false
 return confirmedPreference(text,base,next,'')
}

async function persist(changes:Change[],scope:PreferenceScope,write:()=>Promise<Receipt[]>,
 onError:Failure|undefined,verifyOnly:boolean,request?:number,pair?:{base:Documents;next:Documents},expected?:Conflict){
 const operation=pair?'preferences:pair':'preferences:save'
 const attempts:ActionReport['attempts']=[]
 let reason:unknown
 const acceptAll=(texts:string[])=>{
  if(request===undefined||request===revision){
   for(const [index,{doc}] of changes.entries())accept(doc,texts[index])
   if(expected)clearConflict(scope,expected)
   publish({diagnostics:state.diagnostics.filter(item=>item.scope!==scope||item.issue.operation!==operation)})
  }
  return true
 }
 if(!verifyOnly)try{
  const receipts=await write()
  for(const [index,{doc,base,next}] of changes.entries()){
   const receipt=receipts[index]
   if(typeof receipt?.text!=='string'||!Array.isArray(receipt.conflicts)||!receipt.conflicts.every(id=>typeof id==='string'))
    throw appError('invalidResponse')
   if(receipt.conflicts.length){
    setConflict(scope,{doc,base,next,disk:receipt.text,fields:receipt.conflicts,pair},expected)
    return false
   }
  }
  if(!changes.every((change,i)=>confirmsChange(change,receipts[i].text)))throw appError('invalidResponse')
  return acceptAll(receipts.map(item=>item.text))
 }catch(error){
  reason=error
  attempts.push({operation,result:'failed'})
 }
 let outcome:ActionReport['outcome']='unknown'
 try{
  const disk=await window.mirai?.openPreferences?.('{}','[]',false)
  if(!disk)throw appError('serviceDisconnected')
  const texts=changes.map(({doc})=>disk[doc])
  if(texts.some(text=>typeof text!=='string'))throw appError('invalidResponse')
  if(changes.every((change,i)=>confirmsChange(change,texts[i])))return acceptAll(texts)
  outcome=changes.every(({base},i)=>texts[i]===base)?'unchanged':'changed'
  attempts.push({operation:'preferences:open',result:'ok'})
 }catch(error){
  reason??=error
  attempts.push({operation:'preferences:open',result:'failed'})
 }
 const issue:ActionReport={operation,intent:'settings',cause:reason?classify(reason):'unconfirmed',outcome,attempts}
 if(onError)onError(reason??appError('invalidResponse'),issue)
 else{
  const item:Diagnostic={doc:pair?undefined:changes[0].doc,scope,message:t('settingsSaveFailed'),issue,retry:()=>{
   if(state.diagnostics.includes(item))void persist(changes,scope,write,undefined,outcome==='unknown',request,pair)
  }}
  publish({diagnostics:[...state.diagnostics.filter(other=>other.scope!==scope||other.issue.operation!==operation),item]})
 }
 return false
}

export function saveDocument(doc:Doc,next:string,base=state[doc],request?:number,onError?:Failure,scope:PreferenceScope=doc==='keys'?'shortcuts':'advanced',verifyOnly=false,expected?:Conflict){
 return persist([{doc,base,next}],scope,async()=>{
  const save=window.mirai?.savePreferenceFile
  if(!save)throw appError('serviceDisconnected')
  return [await save(doc,base,next)]
 },onError,verifyOnly,request,undefined,expected)
}
export function acceptGuideAccess(base:string,saved:string){
 if(submitted!==undefined)return false
 if(state.settings===saved)return true
 if(state.settings!==base)return false
 ++revision
 accept('settings',saved)
 return true
}

export function updateThemeColor(slot:string,color:string){
 const base=submitted??state.settings
 return submitSettings(base,editConfig(base,["mirai.colors",slot],color),'mirai.colors.'+slot)
}
export function updateSettings(patch:Settings){
 const base=submitted??state.settings
 let text=base
 for(const [key,value] of Object.entries(patch))text=editConfig(text,[key],value)
 return submitSettings(base,text,Object.keys(patch)[0],undefined,patch)
}
export function confirmedPreference(saved:string,base:string,next:string,field:string){
 const before=readConfig(base) as Settings,disk=readConfig(saved) as Settings,expected=readConfig(next) as Settings
 const same=(a:Settings,b:Settings,key:string)=>Object.hasOwn(a,key)===Object.hasOwn(b,key)&&
  JSON.stringify(a[key])===JSON.stringify(b[key])
 // Model changes can reset an effort in the same save. Verify removals too,
 // while accepting unrelated concurrent updates in the profile.
 return [...new Set([field,...Object.keys(before),...Object.keys(expected)])].every(key=>
  key!==field&&same(before,expected,key)||same(disk,expected,key))
}
function requestedPreference(text:string,field:string){
 const values=readConfig(text) as Settings
 return field.startsWith('mirai.colors.')?(values['mirai.colors'] as Settings)?.[field.slice('mirai.colors.'.length)]:values[field]
}
const latest=new Map<string,number>()
function submitSettings(base:string,text:string,field:string,previous?:ActionReport,patch?:Settings){
 const scope=preferenceScope(field)
 clearTimeout(clearStatus[scope])
 const request=++revision
 latest.set(field,request)
 submitted=text
 const saving:SaveStatus={phase:'saving',field}
 const pending={...state.pending}
 delete pending[field]
 publish({pending,autosaves:{...state.autosaves,[scope]:saving}})
 let report:ActionReport|undefined
 const save=(verifyOnly:boolean)=>saveDocument('settings',text,base,request,(_,issue)=>{report=issue},scope,verifyOnly)
 async function run(){
  if(previous){
   if(await save(true))return true
   if(previous.outcome==='unknown'||report?.outcome==='unknown'||latest.get(field)!==request)return false
  }
  return save(false)
 }
 return run().then(ok=>{
  if(request===revision)submitted=undefined
  if(latest.get(field)!==request)return ok
  const issue=report&&{...report,attempts:[...previous?.attempts.slice(-6)??[],...report.attempts]}
  function dismiss(){
   if(state.pending[field]!==status)return
   const pending={...state.pending}
   delete pending[field]
   publish({pending,...(state.autosaves[scope]===status&&{autosaves:{...state.autosaves,[scope]:undefined}})})
  }
  const status:SaveStatus|undefined=ok?{phase:'saved',field}:!issue?undefined:{phase:'failed',field,requested:requestedPreference(text,field),
   patch,issue,dismiss:issue.outcome==='unknown'?undefined:dismiss,retry:()=>{
   if(state.pending[field]===status)void submitSettings(base,text,field,issue,patch)
  }}
  const pending={...state.pending}
  if(status?.phase==='failed')pending[field]=status
  const current=state.autosaves[scope]===saving
  publish({pending,...(current&&{autosaves:{...state.autosaves,[scope]:status}})})
  if(current&&status?.phase==='saved')clearStatus[scope]=setTimeout(()=>{
   if(state.autosaves[scope]===status)publish({autosaves:{...state.autosaves,[scope]:undefined}})
  },3000)
  return ok
 })
}
export function savePreferencePair(next:Documents,base:Documents={settings:state.settings,keys:state.keys},scope:PreferenceScope='shortcuts',onError?:Failure,verifyOnly=false,expected?:Conflict,strict=false){
 const docs=['settings','keys'] as const
 return persist(docs.map(doc=>({doc,base:base[doc],next:next[doc]})),scope,async()=>{
  const save=window.mirai?.savePreferencePair
  if(!save)throw appError('serviceDisconnected')
  const results=await save(base,next,strict)
  return docs.map(doc=>results[doc])
 },onError,verifyOnly,undefined,{base,next},expected)
}
export function dismissConflict(scope:PreferenceScope,expected:Conflict){
 clearConflict(scope,expected)
}

function conflictReadFailure(error:unknown,failed:Failure){
 failed(error,{intent:'settings',operation:'preferences:open',cause:classify(error),outcome:'unavailable',
  attempts:[{operation:'preferences:open',result:'failed'}]})
}

export async function refreshConflict(scope:PreferenceScope,expected:Conflict,failed:Failure){
 if(state.conflicts[scope]!==expected)return
 try{
  const files=await window.mirai?.openPreferences?.('{}','[]',false)
  if(state.conflicts[scope]!==expected)return
  const {doc}=expected,disk=files?.[doc]
  if(typeof disk!=='string')throw appError('invalidResponse')
  let {base,next}=expected
  let merged=mergeDocuments(doc,base,next,disk)
  if(!merged.conflicts.length&&merged.text===disk&&!expected.pair){
   accept(doc,disk)
   clearConflict(scope,expected)
   return
  }
  if(!merged.conflicts.length){
   // Compare against the last displayed file if the competing edit was reverted.
   const keep=Object.fromEntries(expected.fields.map(key=>[key,true]))
   next=mergeDocuments(doc,base,next,expected.disk,keep).text
   base=expected.disk
   merged=mergeDocuments(doc,base,next,disk)
  }
  if(!merged.conflicts.length)throw appError('deliveryStateChanged')
  setConflict(scope,{...expected,disk,base,next,fields:merged.conflicts.map(item=>item.id)},expected)
 }catch(error){conflictReadFailure(error,failed)}
}

export async function resolveConflict(scope:PreferenceScope,choices:Record<string,boolean>,c:Conflict,failed:Failure,verifyOnly=false){
 if(state.conflicts[scope]!==c)return false
 try{
  const items=mergeDocuments(c.doc,c.base,c.next,c.disk).conflicts
  if(!items.length||items.some(({id})=>!Object.hasOwn(choices,id)||typeof choices[id]!=='boolean'))
   throw appError('invalidResponse')
  const merged=mergeDocuments(c.doc,c.base,c.next,c.disk,choices)
  if(merged.conflicts.length)throw appError('invalidResponse')
  if(c.pair)return savePreferencePair({...c.pair.next,[c.doc]:merged.text},{...c.pair.base,[c.doc]:c.disk},scope,failed,verifyOnly,c)
  return saveDocument(c.doc,merged.text,c.disk,undefined,failed,scope,verifyOnly,c)
 }catch(error){
  conflictReadFailure(error,failed)
  return false
 }
}
