import {useLayoutEffect,useRef,useState} from 'react'
import type {Rule} from '../../../../packages/contracts/src/bindings'
import {eventKey} from './keyboard'
import {useLocale} from './locale'
import {t} from './text'
import {scopes} from './keymap'

export function ShortcutEditor({rule,onChange,onSave,onCancel,onRestore,valid,changed,busy,shared,conflicts,onReassign,error}:{rule:Rule;onChange:(value:Rule)=>void;onSave:()=>void;onCancel:()=>void;onRestore?:()=>void;valid:boolean;changed:boolean;busy:boolean;shared:string[];conflicts:string[];onReassign:()=>void;error?:string}){
 const locale=useLocale(),local=(pt:string,en:string)=>locale==='en'?en:pt
 const [sequence,setSequence]=useState(false),[special,setSpecial]=useState(false)
 const focusOptions=[['',local('Qualquer foco','Any focus')],['editorTextFocus',t('codeEditor')],['mirai.markdownFocus',t('markdownDocument')],['terminalFocus',t('interactiveTerminal')],['filesExplorerFocus',t('filesPanel')],['inputFocus',local('Campo de entrada','Input field')],...Object.entries(scopes).map(([scope,definition])=>['mirai.scope.'+scope,definition.label])]
 const stateOptions=[['',local('Qualquer estado','Any state')],['!editorReadonly',local('Editor editável','Editable editor')],['editorReadonly',local('Editor somente leitura','Read-only editor')],['!mirai.menuVisible',local('Menu fechado','Menu closed')],['!mirai.dialogVisible',local('Diálogo fechado','Dialog closed')]]
 const pieces=(rule.when??'').split(' && ')
 const initialFocus=focusOptions.some(([key])=>key===pieces[0])?pieces[0]:''
 const initialState=stateOptions.some(([key])=>key===pieces[1])?pieces[1]:''
 const [advanced,setAdvanced]=useState(!!rule.when&&[initialFocus,initialState].filter(Boolean).join(' && ')!==rule.when)
 const [focus,setFocus]=useState(initialFocus),[state,setState]=useState(initialState)
 const capture=useRef<HTMLInputElement>(null)
 useLayoutEffect(()=>capture.current?.focus(),[])
 function visual(nextFocus:string,nextState:string){
  setFocus(nextFocus);setState(nextState);onChange({...rule,when:[nextFocus,nextState].filter(Boolean).join(' && ')||undefined})
 }
 const canSave=valid&&changed&&!busy&&!conflicts.length
 // biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the editor from any of its interactive descendants.
 return <section className="shortcut-inline" data-shortcut-editor aria-label={t("changeShortcut")} onKeyDown={event=>{
   if(event.key==='Escape'&&!event.defaultPrevented){event.preventDefault();event.stopPropagation();onCancel()}
  }}>
  <div className="shortcut-capture-field">
   <label>{t('pressTheNewShortcut')}<input readOnly ref={capture} data-key-capture value={rule.key} onKeyDown={event=>{
    const plain=!event.ctrlKey&&!event.altKey&&!event.metaKey&&!event.shiftKey
    if(!special&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&event.key==='Tab')return
    if(!special&&plain){
     if(event.key==='Escape'){event.preventDefault();event.stopPropagation();onCancel();return}
     if(event.key==='Enter'){event.preventDefault();event.stopPropagation();if(canSave)onSave();return}
     if(event.key==='Backspace'){event.preventDefault();event.stopPropagation();onChange({...rule,key:''});return}
    }
    event.preventDefault();event.stopPropagation()
    const next=eventKey(event.nativeEvent)
    if(next){onChange({...rule,key:sequence&&rule.key?rule.key+' '+next:next});setSpecial(false);setSequence(false)}
   }}/></label>
   <div className="settings-actions">
    <button type="button" data-add-sequence disabled={!rule.key} aria-pressed={sequence} onClick={()=>{setSequence(true);capture.current?.focus()}}>{local('Adicionar sequência','Add sequence')}</button>
    <button type="button" data-special-key aria-pressed={special} onClick={()=>{setSpecial(true);capture.current?.focus()}}>{t('recordANavigationKey')}</button>
   </div>
   {(special||sequence)&&<p role="status">{special?t('navigationKeyPrompt'):local('Pressione a próxima combinação.','Press the next key combination.')}</p>}
  </div>
  <button type="button" className="ghost-button" data-advanced-when aria-pressed={advanced} onClick={()=>{if(advanced){const parts=(rule.when??'').split(' && ');setFocus(focusOptions.some(([key])=>key===parts[0])?parts[0]:'');setState(stateOptions.some(([key])=>key===parts[1])?parts[1]:'')}setAdvanced(value=>!value)}}>{local('Condição avançada','Advanced condition')}</button>
  {advanced?<label>{local('Condição (when)','Condition (when)')}<input data-when-expression value={rule.when??''} onChange={event=>onChange({...rule,when:event.target.value||undefined})}/></label>:
   <div className="shortcut-filter-options">
    <label>{local('Foco','Focus')}<select data-when-focus value={focus} onChange={event=>visual(event.target.value,state)}>{focusOptions.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <label>{local('Estado','State')}<select data-when-state value={state} onChange={event=>visual(focus,event.target.value)}>{stateOptions.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
   </div>}
  {rule.when&&<p className="field-hint">{rule.when}</p>}
  {!!shared.length&&<p className="field-hint">{local('Combinação compartilhada; a última regra aplicável tem prioridade.','Shared combination; the last applicable rule takes priority.')} {shared.join(', ')}</p>}
  {!!conflicts.length&&<p role="alert">{t('shortcutAlreadyAssigned',conflicts.join(', '))}</p>}
  {error&&<p role="alert">{error}</p>}
  <div className="settings-actions">
   <button type="button" onClick={onCancel}>{t('cancel')}</button>
   {onRestore&&<button type="button" onClick={onRestore}>{t('restorePreference')}</button>}
   {!!conflicts.length&&<button type="button" data-reassign disabled={!valid||!changed||busy} onClick={onReassign}>{local('Reatribuir','Reassign')}</button>}
   <button type="button" className="primary" data-apply-key disabled={!canSave} onClick={onSave}>{t('save')}</button>
  </div>
 </section>
}
