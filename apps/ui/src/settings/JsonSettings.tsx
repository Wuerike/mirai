import {Icon} from '../Icon'
import {t} from './text'
import {defaultFiles} from './defaultFiles'
import {ImportPreview} from "./ImportPreview"
import type {EditorHandle} from '../files/editorTypes'
import {readConfig} from '../../../../packages/contracts/src/jsonc'
import {lazy,Suspense,useRef,useState} from 'react'
import {choices,defaults,labels,fontSizeRange,isFontSize,invalidSetting} from '../../../../packages/contracts/src/catalog'
import {saveDocument,updateSettings,useProfile} from './profile'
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
function Property({name,value}:{name:string,value:unknown}){
 const {autosave}=useProfile()
 const [draft,setDraft]=useState(typeof value==='object'?JSON.stringify(value):String(value))
 const title=preferenceNames[name]?t(preferenceNames[name]):name
 const fallback=defaults[name as keyof typeof defaults]
 const restoreLabel=t('restorePreference')+' · '+title
 const font=isFontSize(name)
 const options=choices[name]??(typeof value==='boolean'?['true','false']:undefined)
 const [err,setErr]=useState('')
 function apply(){
  try{
   const input=typeof value==='number'?Number(draft):name==='workbench.colorCustomizations'?JSON.parse(draft):draft
   if(font&&invalidSetting({[name]:input})){setErr(t('fontSizeInvalid',title));return}
   setErr('')
   void updateSettings({[name]:input})
  }catch{setErr(t('invalidPreference',title))}
 }
 return <div className="preference-row">
 <label htmlFor={name}>{title}{labels[name]&&<small>{name}</small>}</label>
 <div className="preference-control">
 {options?<select id={name} name={name} autoComplete="off" spellCheck={false} value={String(value)} onChange={e=>void updateSettings({[name]:typeof value==='boolean'?e.target.value==='true':e.target.value})}>
 {options.map(o=><option key={o} value={o}>{o==='true'||o==='on'?t('settingOn'):o==='false'||o==='off'?t('settingOff'):o}</option>)}</select>:
 <input {...(font?fontSizeRange:{})} aria-invalid={!!err} id={name} name={name} autoComplete="off" spellCheck={false} type={typeof value==='number'?'number':'text'} value={draft} onChange={e=>setDraft(e.target.value)} onBlur={()=>{if(draft!==(typeof value==='object'?JSON.stringify(value):String(value)))apply()}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/>}
 {font&&<small>{fontSizeRange.min}–{fontSizeRange.max} px</small>}
 {(font||value!==fallback)&&<button className="icon-button" data-restore={name} type="button"
  title={restoreLabel} aria-label={restoreLabel} onClick={async()=>{
   if(await updateSettings({[name]:undefined})){
    setDraft(String(fallback));setErr('');document.getElementById(name)?.focus()
   }
  }}><Icon name="restore"/></button>}
 </div>
 {autosave?.phase==='failed'&&autosave.field===name&&<div className="save-failure" role="alert">
 {t('settingsSaveFailed')} <button type="button" onClick={autosave.retry}>{t('retryProjectPreparation')}</button></div>}
 {err&&<span role="alert">{err}</span>}

 </div>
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
   const files=await defaultFiles()
   setFile({doc,reference:true,text:files[doc],base:files[doc]})
  }catch{setProblem(t('defaultsError'))}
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
      <button type="button" onClick={()=>void navigator.clipboard.writeText(saveError)}>{t('codexStatusCopy')}</button>
    </details>}
  </div>}
 <div className="settings-actions"><button data-close-json type="button" onClick={()=>{setSaveError('');setFile(undefined)}}>{file.reference?t('returnSettings'):t('cancel')}</button>
 {!file.reference&&<button type="button" className="primary" onClick={async()=>{setSaveError('')
  try{
   const parsed=readConfig(file.text,file.doc==='keys')
   if(file.doc==='settings'){
    const invalid=invalidSetting(parsed as Record<string,unknown>)
    if(invalid){setSaveError(invalid);return}
   }
  }catch(err){failure(err);return}
  if(await saveDocument(file.doc,file.text,file.base,undefined,failure))setFile(undefined)}}>{t('save')}</button>}</div>
 </section>
 if(advanced)return <section className="settings-file">
 <p className="page-lede">{t('customFilesHint')}</p>
 {(['settings','keys'] as const).map(doc=><div className="settings-document" key={doc}>
 <div><h2>{doc==='settings'?t('preferencesHeading'):t('customKeysTitle')}</h2>
 <p>{doc==='settings'?t('settingsFileScope'):t('keysFileScope')}</p></div>
 <div className="settings-actions">
 <button type="button" disabled={loading} data-defaults={doc} onClick={()=>void showDefaults(doc)}>{t('viewDefaults')}</button>
 <button type="button" disabled={loading} data-json={doc} onClick={()=>setFile({doc,base:state[doc],text:state[doc]})}>{t('editPreferenceFile')} {doc==='settings'?'settings.json':'keybindings.json'}</button></div>
 </div>)}
 {loading&&<p role="status">{t('loadingDefaults')}</p>}
 {problem&&<p role="alert">{problem}</p>}
 <ImportPreview/>
 </section>
 return <section className="preferences-panel">
 {Object.keys(labels).map(key=><Property name={key} key={key+JSON.stringify(state.values[key])} value={state.values[key]}/>)}
 </section>
}
