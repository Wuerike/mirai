import { Select, Input, Button } from '../ui'
import {preferenceKeys,ResetAction} from './settingsReset'
import {t} from './text'
import {useLocale} from './locale'
import {ImportPreview} from "./ImportPreview"
import type {EditorHandle} from '../files/editorTypes'
import {readConfig} from '../../../../packages/contracts/src/jsonc'
import {lazy,Suspense,useEffect,useRef,useState} from 'react'
import {choices,defaults,labels,preferenceCatalog,fontSizeRange,isFontSize,invalidSetting} from '../../../../packages/contracts/src/catalog'
import {saveDocument,updateSettings,useProfile} from './profile'
import {PreferenceRow,SettingsGroup,SettingsSection,SettingsRow,settingDescription,type PreferenceKey} from './SettingsRow'
const Editor=lazy(()=>import('../files/CodeEditor'))
const preferenceNames:Record<string,Parameters<typeof t>[0]>={
  'editor.fontFamily':'fontEditor',
  'editor.fontSize':'sizeEditor',
  'editor.fontLigatures':'fontLiga',
  'editor.wordWrap':'wrapEditor',
  'editor.minimap.enabled':'editorMini',
  'terminal.integrated.fontFamily':'fontShell',
  'terminal.integrated.fontSize':'sizeShell',
}
function Property({name,value}:{name:PreferenceKey,value:unknown}){
 const autosave=useProfile().autosaves.preferences
 const formatted=String(value)
 const [draft,setDraft]=useState(formatted)

 const locale=useLocale()
 const title=preferenceNames[name]?t(preferenceNames[name]):preferenceCatalog[name].title[locale]
 const font=isFontSize(name)
 const options=choices[name]??(typeof value==='boolean'?['true','false']:undefined)
 const [err,setErr]=useState('')
 useEffect(()=>{setDraft(formatted);setErr('')},[formatted])
 const failed=autosave?.phase==='failed'&&autosave.field===name
 const describedBy=settingDescription(name,failed||!!err)
 function apply(){
  try{
   const input=typeof value==='number'?Number(draft):draft
   if(invalidSetting({[name]:input})){setErr(t('fontSizeInvalid',title));return}
   setErr('')
   void updateSettings({[name]:input})
  }catch{setErr(t('invalidPreference',title))}
 }
 return <PreferenceRow name={name} id={name} title={title} error={(failed||!!err)&&<>
 {failed&&<div className="save-failure" role="alert">
 {t('settingsSaveFailed')} <Button onClick={autosave.retry}>{t('retryProjectPreparation')}</Button></div>}
 {err&&<span role="alert">{err}</span>}
 </>}>
 {options?<Select aria-describedby={describedBy} id={name} name={name} autoComplete="off" spellCheck={false} value={String(value)} onChange={e=>void updateSettings({[name]:typeof value==='boolean'?e.target.value==='true':e.target.value})}>
 {options.map(o=><option key={o} value={o}>{o==='true'||o==='on'?t('settingOn'):o==='false'||o==='off'?t('settingOff'):o}</option>)}</Select>:
 <Input {...(font?fontSizeRange:{})} aria-describedby={describedBy} aria-invalid={!!err} id={name} name={name} autoComplete="off" spellCheck={false} type={typeof value==='number'?'number':'text'} value={draft} onChange={e=>{setDraft(e.target.value);if(e.target.value===formatted)setErr('')}} onBlur={()=>{if(draft!==formatted)apply()}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/>}
 {font&&<small>{fontSizeRange.min}–{fontSizeRange.max} px</small>}
 </PreferenceRow>
}
export function JsonSettings({advanced=false}:{advanced?:boolean}){
 const state=useProfile()
 const [problem,setProblem]=useState('')
 const [loading,setLoading]=useState(false)
 const [saveError,setSaveError]=useState('')
 const editor=useRef<EditorHandle>(null)
 const invalidKey=Object.hasOwn(defaults,saveError)
 const position=/\b(\d+):(\d+)\s+(\w+)/.exec(saveError)
 function failure(error:unknown){
   const text=String(error)
   setSaveError(text)
   const match=/\b(\d+):(\d+)\s+/.exec(text)
   if(match)editor.current?.reveal?.(Number(match[1]),Number(match[2]))
 }
 const [file,setFile]=useState<{reference?:boolean,doc:'settings'|'keys',base:string,text:string}>()
 async function showDefaults(doc:'settings'|'keys'){
  setLoading(true)
  setProblem('')
  try{
   const {defaultFiles}=await import('./defaultFiles')
   const files=await defaultFiles()
   setFile({doc,reference:true,text:files[doc],base:files[doc]})
  }catch{setProblem(t('defaultsError'))}
  finally{setLoading(false)}
 }
 async function showFile(doc:'settings'|'keys'){
  setLoading(true);setProblem('')
  try{
   const files=await window.mirai?.openPreferences?.('{}','[]',false)
   const text=files?.[doc]??state[doc]
   setFile({doc,base:text,text})
  }catch(error){setProblem(String(error))}
  finally{setLoading(false)}
 }
 if(file)return <section className="settings-file">
 <header className="settings-file-heading">
 <h3>{file.reference?'default-':''}{file.doc==='keys'?'keybindings.json':'settings.json'}</h3>
 {file.reference?<p>{t('defaultsReadOnly')}</p>:<p>{file.doc==='keys'?t('editKeysHelp'):t('editSettingsHelp')}</p>}
 <p>{file.reference?t('codeSearchHint'):t('jsonSuggestions')}</p>
 </header>
 <div className="settings-code"><Suspense fallback={t('loadingCodeEditor')}><Editor handle={editor} readOnly={file.reference} path={file.doc==='keys'?'keybindings.json':'settings.json'} value={file.text} onChange={text=>{setSaveError('');setFile({...file,text})}}/></Suspense></div>
  {saveError&&<div className="json-save-error">
    <p role="alert">{invalidKey?t(isFontSize(saveError)?'fontSizeInvalid':'invalidPreference',saveError):position?t(position[3]==='InvalidSymbol'?'jsonInvalidSymbol':'jsonInvalidPosition',position[1],position[2],file.doc==='keys'?'keybindings.json':'settings.json'):t('settingsSaveFailed')}</p>
    {!invalidKey&&<details><summary>{t('technicalInfo')}</summary><code style={{userSelect:'text'}}>{saveError}</code>
      <Button onClick={()=>void navigator.clipboard.writeText(saveError)}>{t('codexStatusCopy')}</Button>
    </details>}
  </div>}
 <div className="settings-actions"><Button data-close-json onClick={()=>{setSaveError('');setFile(undefined)}}>{file.reference?t('returnSettings'):t('cancel')}</Button>
 {!file.reference&&<Button variant="primary" onClick={async()=>{setSaveError('')
  try{
   const parsed=readConfig(file.text,file.doc==='keys')
   if(file.doc==='settings'){
    const invalid=invalidSetting(parsed as Record<string,unknown>)
    if(invalid){setSaveError(invalid);return}
   }
  }catch(err){failure(err);return}
  if(await saveDocument(file.doc,file.text,file.base,undefined,failure,'advanced'))setFile(undefined)}}>{t('save')}</Button>}</div>
 </section>
 if(advanced)return <section className="settings-file">
 <p className="page-lede">{t('customFilesHint')}</p>
 <SettingsGroup title={t('preferenceFiles')}>
 {(['settings','keys'] as const).map(doc=><SettingsRow key={doc} title={doc==='settings'?t('preferencesHeading'):t('customKeysTitle')} description={doc==='settings'?t('settingsFileScope'):t('keysFileScope')}>
 <div className="settings-actions">
 <Button disabled={loading} data-defaults={doc} onClick={()=>void showDefaults(doc)}>{t('viewDefaults')}</Button>
 <Button disabled={loading} data-json={doc} onClick={()=>void showFile(doc)}>{t('editPreferenceFile')} {doc==='settings'?'settings.json':'keybindings.json'}</Button></div>
 </SettingsRow>)}
 </SettingsGroup>
 {loading&&<p role="status">{t('loadingDefaults')}</p>}
 {problem&&<p role="alert">{problem}</p>}
 <ImportPreview/>
 <SettingsGroup title={t('settingsRestoration')}><SettingsRow title={t('restoreAllSettingsHint')}><ResetAction keys={preferenceKeys()} scope="global" shortcuts/></SettingsRow></SettingsGroup>
 </section>
 return <section className="preferences-panel"><PreferenceFields/></section>
}
export function PreferenceFields({filter}:{filter?:Set<string>}){
 const {values}=useProfile()
 return <SettingsSection>{(['editor','terminal'] as const).map(group=>{
  const keys=(Object.keys(labels) as PreferenceKey[]).filter(key=>key.startsWith(group+'.')&&(!filter||filter.has(key)))
  return keys.length>0&&<SettingsGroup key={group} group={group} title={t(group==='editor'?'codeEditor':'interactiveTerminal')}>
    {keys.map(key=><Property key={key} name={key} value={values[key]}/>)}
  </SettingsGroup>
 })}</SettingsSection>
}
