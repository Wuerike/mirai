import {Notice,Recovery, Select, Input, Button, Dialog, DialogFooter } from '../ui'
import {FieldProblem} from './FieldProblem'
import {preferenceInput,type FieldEdit,type FieldProblemKind} from './preferenceField'
import {SettingsIssue} from './SettingsIssue'
import {preferenceKeys,ResetAction} from './settingsReset'
import {t} from './text'
import {useLocale} from './locale'
import {ImportPreview} from "./ImportPreview"
import type {EditorHandle} from '../files/editorTypes'
import {appError} from '@mirai/contracts'
import {DocumentEditor} from '../files/DocumentEditor'
import {JsonIssue} from './JsonIssue'
import {jsonController} from './jsonRecovery'
import type {ActionReport} from '../tabs/tabRecovery'
import {useSyncExternalStore,useRef,useState} from 'react'
import {choices,labels,preferenceCatalog,fontSizeRange,isFontSize} from '../../../../packages/contracts/src/catalog'
import {saveDocument,updateSettings,useProfile} from './profile'
import {PreferenceRow,SettingsGroup,SettingsSection,SettingsRow,settingDescription,type PreferenceKey} from './SettingsRow'
const preferenceNames:Record<string,Parameters<typeof t>[0]>={
  'editor.fontFamily':'fontEditor',
  'editor.fontSize':'sizeEditor',
  'editor.fontLigatures':'fontLiga',
  'editor.wordWrap':'wrapEditor',
  'editor.minimap.enabled':'editorMini',
  'terminal.integrated.fontFamily':'fontShell',
  'terminal.integrated.fontSize':'sizeShell',
}
// Keep unfinished input while a section or a search result is unmounted.
const edits=new Map<string,FieldEdit>()

function Property({name,value}:{name:PreferenceKey,value:unknown}){
 const {pending,invalidFields,autosaves}=useProfile()
 const autosave=pending[name]
 const current=String(value)
 const previous=String(autosave?.requested??value)
 const [edit,setEdit]=useState(()=>edits.get(name))
 const [invalid,setInvalid]=useState(false)
 const field=useRef<HTMLInputElement>(null)
 const locale=useLocale()
 const title=preferenceNames[name]?t(preferenceNames[name]):preferenceCatalog[name].title[locale]
 const font=isFontSize(name)
 const options=choices[name]??(typeof value==='boolean'?['true','false']:undefined)
 const checked=edit&&preferenceInput(name,edit,current,previous)
 const problem:FieldProblemKind|undefined=checked?.kind==='changed'?'changed':invalid?'invalid':
   edit?.checked&&(checked?.kind==='size'||checked?.kind==='family')?checked.kind:undefined
 const failed=autosave?.phase==='failed'
 const repairing=invalidFields.includes(name)
 const describedBy=problem?name+'-problem':settingDescription(name,failed||repairing)
 function change(next?:FieldEdit){
  if(next)edits.set(name,next)
  else edits.delete(name)
  setEdit(next)
  setInvalid(false)
 }
 function restore(){
  change()
  field.current?.focus()
 }
 function apply(){
  if(!edit||!checked||checked.kind==='changed')return
  if(checked.kind==='unchanged'){change();return}
  if(checked.kind!=='ready'){change({...edit,checked:true});return}
  try{
   void updateSettings({[name]:checked.input})
   change()
  }catch{setInvalid(true)}
 }
 return <PreferenceRow name={name} id={name} title={title} resetDisabled={!!edit||failed}
  error={(failed||!!problem||repairing)&&<>
   {failed&&autosave.issue&&autosave.retry&&<SettingsIssue place="field" field={name} issue={autosave.issue}
     busy={!!edit} recover={autosave.retry}/>}
   {problem&&<FieldProblem id={name+'-problem'} title={title} kind={problem} restore={restore} review={()=>{
    if(edit)change({...edit,base:current})
    field.current?.focus()
   }}/>}
   {repairing&&!edit&&!failed&&<div className="preference-repair">
    <span>{t('fontRepairHint')}</span>
    <Button size="sm" data-repair-preference disabled={autosaves.preferences?.phase==='saving'}
      onClick={()=>void updateSettings({[name]:value})}>{t('fontApplyCurrent')}</Button>
   </div>}
  </>}>
 {options?<Select aria-describedby={describedBy} id={name} name={name} autoComplete="off" spellCheck={false} value={previous}
  onChange={e=>void updateSettings({[name]:typeof value==='boolean'?e.target.value==='true':e.target.value})}>
 {options.map(o=><option key={o} value={o}>{o==='true'||o==='on'?t('settingOn'):o==='false'||o==='off'?t('settingOff'):o}</option>)}</Select>:
 <Input {...(font?fontSizeRange:{})} ref={field} data-preference-draft={!!edit} aria-describedby={describedBy}
   aria-invalid={!!problem} id={name} name={name} autoComplete="off" spellCheck={false}
   type={typeof value==='number'?'number':'text'} value={edit?.text??previous}
   onChange={e=>change(e.target.value===previous&&edit?.base===current?undefined:{text:e.target.value,base:edit?.base??current})}
   onBlur={apply} onKeyDown={e=>{
    if(e.nativeEvent.isComposing)return
    if(e.key==='Escape'&&edit){e.preventDefault();e.stopPropagation();restore()}
    if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}
   }}/>}
 {font&&<small>{fontSizeRange.min}–{fontSizeRange.max} px</small>}
 </PreferenceRow>
}
const documents=jsonController(async reference=>{
 if(reference){
  const {defaultFiles}=await import('./defaultFiles')
  return defaultFiles(true)
 }
 if(!window.mirai?.openPreferences)throw appError('serviceDisconnected')
 return window.mirai.openPreferences('{}','[]',false)
},async(file,verify)=>{
 let failure:ActionReport|undefined
 const ok=await saveDocument(file.doc,file.text,file.base,undefined,(_,issue)=>{failure=issue},'advanced',verify)
 return failure??ok
})

export function useAdvancedDocument(){
 return useSyncExternalStore(documents.subscribe,()=>{
  const file=documents.get().file
  return file?.reference?undefined:file?.doc
 })
}

export function JsonSettings({advanced=false}:{advanced?:boolean}){
 return advanced?<AdvancedSettings/>:<section className="preferences-panel"><PreferenceFields/></section>
}
function AdvancedSettings(){
 const {file,problem,issue,opening,busy}=useSyncExternalStore(documents.subscribe,documents.get)
 const [discard,confirm]=useState(false)
 const recoveryAction=useRef<HTMLButtonElement>(null)
 const editor=useRef<EditorHandle>(null)
 const unknown=issue?.outcome==='unknown'
 const title=(doc:'settings'|'keys')=>doc==='keys'?'keybindings.json':'settings.json'
 const focusButton=()=>{
  if(!file)return
  const selector='['+(file.reference?'data-defaults':'data-json')+'='+file.doc+']'
  requestAnimationFrame(()=>{
   if(document.activeElement===document.body)document.querySelector<HTMLElement>('.settings-file '+selector)?.focus()
  })
 }
 function close(){
  confirm(false)
  documents.close()
  focusButton()
 }
 function reveal(){
  if(problem)editor.current?.reveal?.(problem.line,problem.column)
 }
 async function save(){
  await documents.save()
  const next=documents.get()
  if(!next.file)focusButton()
  else if(next.problem||next.issue)requestAnimationFrame(()=>{
   if(document.activeElement===document.body)recoveryAction.current?.focus({preventScroll:true})
  })
 }
 if(file){
  const name=title(file.doc)
  const message=problem&&(problem.kind==='preference'&&problem.key?t(isFontSize(problem.key)?'fontSizeInvalid':'invalidPreference',problem.key):
    problem.kind==='shape'?t(file.doc==='keys'?'jsonExpectedArray':'jsonExpectedObject'):
    t(problem.kind==='binding'?'jsonInvalidBinding':problem.symbol?'jsonInvalidSymbol':'jsonInvalidPosition',String(problem.line),String(problem.column),name))
  return <section className="settings-file">
   <header className="settings-file-heading">
    <h3>{file.reference?'default-':''}{name}</h3>
    {file.reference?<p>{t('defaultsReadOnly')}</p>:<p>{file.doc==='keys'?t('editKeysHelp'):t('editSettingsHelp')}</p>}
    <p>{file.reference?t('codeSearchHint'):t('jsonSuggestions')}</p>
   </header>
   <div className="settings-code" inert={busy}>
    <DocumentEditor handle={editor} readOnly={file.reference||unknown} path={name} value={file.text} onChange={documents.edit}/>
   </div>
   {problem&&<Recovery><div className="json-save-error settings-issue save-failure" data-kind={problem.kind}>
    <Notice tone="warn" actions={<>
     <Button ref={recoveryAction} size="sm" onClick={reveal}>{t('jsonLocate',String(problem.line),String(problem.column))}</Button>
    </>}>
     <span role="alert">{message}</span>
    </Notice>
   </div></Recovery>}
   {issue&&<JsonIssue actionRef={recoveryAction} issue={issue} busy={busy} recover={()=>void save()}/>}
   <div className="settings-actions">
    <Button data-close-json disabled={!!busy||unknown} onClick={()=>{if(file.text!==file.base)confirm(true);else close()}}>
     {file.reference?t('returnSettings'):t('cancel')}
    </Button>
    {!file.reference&&<Button variant="primary" data-save-json disabled={!!busy||!!issue} onClick={()=>void save()}>{t(busy?'saving':'save')}</Button>}
   </div>
   {discard&&<Dialog label={t('jsonDiscard')} onClose={()=>confirm(false)}>
     <h2>{t('jsonDiscard')}</h2>
     <p>{t('jsonDiscardHint',name)}</p>
     <DialogFooter>
      <Button onClick={()=>confirm(false)}>{t('jsonContinue')}</Button>
      <Button data-discard-json onClick={close}>{t('jsonDiscardButton')}</Button>
     </DialogFooter>
   </Dialog>}
  </section>
 }
 return <section className="settings-file">
  <p className="page-lede">{t('customFilesHint')}</p>
  <SettingsGroup title={t('preferenceFiles')}>
   {(['settings','keys'] as const).map(doc=><SettingsRow key={doc}
     title={doc==='settings'?t('preferencesHeading'):t('customKeysTitle')}
     description={doc==='settings'?t('settingsFileScope'):t('keysFileScope')}
     error={issue&&opening?.doc===doc&&<JsonIssue issue={issue} busy={busy} recover={()=>void documents.open(doc,opening.reference)}/>}>
     <div className="settings-actions">
      <Button disabled={busy} data-defaults={doc} onClick={()=>void documents.open(doc,true)}>{t('viewDefaults')}</Button>
      <Button disabled={busy} data-json={doc} onClick={()=>void documents.open(doc,false)}>{t('editPreferenceFile')} {title(doc)}</Button>
     </div>
   </SettingsRow>)}
  </SettingsGroup>
  {busy&&<p role="status">{t(opening?.reference?'loadingDefaults':'loading')}</p>}
  <ImportPreview/>
  <SettingsGroup title={t('settingsRestoration')}><SettingsRow title={t('restoreAllSettingsHint')}><ResetAction keys={preferenceKeys()} scope="global" shortcuts/></SettingsRow></SettingsGroup>
 </section>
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
