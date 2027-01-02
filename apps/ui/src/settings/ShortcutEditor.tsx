import {Notice,Recovery, Input, Select, Button } from '../ui'
import {type ReactNode,useId,useLayoutEffect,useRef,useState} from 'react'
import type {Rule} from '../../../../packages/contracts/src/bindings'
import {eventKey} from './keyboard'
import {useLocale} from './locale'
import {t} from './text'
import {scopes} from './keymap'

export function shortcutConditions(local:(pt:string,en:string)=>string){
 const focusOptions=[['',local('Qualquer foco','Any focus')],['editorTextFocus',t('codeEditor')],['mirai.markdownFocus',t('markdownDocument')],['terminalFocus',t('interactiveTerminal')],['filesExplorerFocus',t('filesPanel')],['inputFocus',local('Campo de entrada','Input field')],...Object.entries(scopes).map(([scope,definition])=>['mirai.scope.'+scope,definition.label])]
 const stateOptions=[['',local('Qualquer estado','Any state')],['!editorReadonly',local('Editor editável','Editable editor')],['editorReadonly',local('Editor somente leitura','Read-only editor')],['!mirai.menuVisible',local('Menu fechado','Menu closed')],['!mirai.dialogVisible',local('Diálogo fechado','Dialog closed')]]
 return {focusOptions,stateOptions}
}

export function ShortcutEditor({rule,onChange,onSave,onCancel,onRestore,stale,valid,changed,busy,shared,conflicts,onReassign,problem,recovery}:{rule:Rule;onChange:(value:Rule)=>void;onSave:()=>void;onCancel:()=>void;onRestore?:()=>void;stale?:boolean;valid:boolean;changed:boolean;busy:boolean;shared:string[];conflicts:string[];onReassign:()=>void;problem?:"condition"|"duplicate"|"empty"|"invalid";recovery?:ReactNode}){
 const locale=useLocale(),local=(pt:string,en:string)=>locale==='en'?en:pt
 const [sequence,setSequence]=useState(false),[special,setSpecial]=useState(false)
 const {focusOptions,stateOptions}=shortcutConditions(local)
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
 const description=useId()
 const error=problem==='condition'?local('Condição inválida ou não suportada. Confira os nomes e operadores.','Invalid or unsupported condition. Check names and operators.'):
  problem==='duplicate'?local('Esta atribuição já existe. Escolha outra combinação ou condição.','This assignment already exists. Choose another shortcut or condition.'):
  problem==='empty'?local('Pressione uma combinação para salvar o atalho.','Press a key combination to save the shortcut.'):
  problem==='invalid'?local('Use uma tecla além dos modificadores.','Use a key in addition to modifiers.'):undefined
 const canSave=valid&&changed&&!busy&&!conflicts.length
 // biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the editor from any of its interactive descendants.
 return <section className="shortcut-inline" data-shortcut-editor aria-label={t("changeShortcut")} onKeyDown={event=>{
   if(event.key==='Escape'&&!event.defaultPrevented&&!(event.target as Element).closest('dialog')){event.preventDefault();event.stopPropagation();onCancel()}
  }}>
  <div className="shortcut-capture-field">
   <label>{t('pressTheNewShortcut')}<Input variant="shortcut" wrapped readOnly ref={capture} data-key-capture aria-invalid={!!error&&problem!=='condition'} aria-describedby={problem&&problem!=='condition'||conflicts.length&&!problem?description:undefined} value={rule.key} onKeyDown={event=>{
    const plain=!event.ctrlKey&&!event.altKey&&!event.metaKey&&!event.shiftKey
    if(!special&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&event.key==='Tab')return
    if(busy&&event.key!=='Escape'){event.preventDefault();event.stopPropagation();return}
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
    <Button data-add-sequence disabled={busy||!rule.key} aria-pressed={sequence} onClick={()=>{setSequence(true);capture.current?.focus()}}>{local('Adicionar sequência','Add sequence')}</Button>
    <Button data-special-key disabled={busy} aria-pressed={special} onClick={()=>{setSpecial(true);capture.current?.focus()}}>{t('recordANavigationKey')}</Button>
   </div>
   {(special||sequence)&&<p role="status">{special?t('navigationKeyPrompt'):local('Pressione a próxima combinação.','Press the next key combination.')}</p>}
  </div>
  <Button variant="ghost" data-advanced-when aria-pressed={advanced} onClick={()=>{if(advanced){const parts=(rule.when??'').split(' && ');setFocus(focusOptions.some(([key])=>key===parts[0])?parts[0]:'');setState(stateOptions.some(([key])=>key===parts[1])?parts[1]:'')}setAdvanced(value=>!value)}}>{local('Condição avançada','Advanced condition')}</Button>
  {advanced?<label>{local('Condição (when)','Condition (when)')}<Input wrapped data-when-expression readOnly={busy} aria-invalid={problem==='condition'} aria-describedby={problem==='condition'?description:undefined} value={rule.when??''} onChange={event=>onChange({...rule,when:event.target.value||undefined})}/></label>:
   <div className="shortcut-filter-options">
    <label>{local('Foco','Focus')}<Select disabled={busy} data-when-focus value={focus} onChange={event=>visual(event.target.value,state)}>{focusOptions.map(([key,label])=><option key={key} value={key}>{label}</option>)}</Select></label>
    <label>{local('Estado','State')}<Select disabled={busy} data-when-state value={state} onChange={event=>visual(focus,event.target.value)}>{stateOptions.map(([key,label])=><option key={key} value={key}>{label}</option>)}</Select></label>
   </div>}
  {!!shared.length&&<p className="field-hint">{local('Combinação compartilhada; a última regra aplicável tem prioridade.','Shared combination; the last applicable rule takes priority.')} {shared.join(', ')}</p>}
  {!problem&&!!conflicts.length&&<Recovery><Notice tone="error"><p id={description} data-key-error="conflict" role="alert">{t('shortcutAlreadyAssigned',conflicts.join(', '))}</p></Notice></Recovery>}
  {error&&<Recovery><Notice tone="error"><p id={description} data-key-error={problem} role="alert">{error}</p></Notice></Recovery>}
  {recovery}
  <div className="settings-actions">
   <Button onClick={onCancel}>{t('cancel')}</Button>
   {onRestore&&<Button disabled={busy||stale} onClick={onRestore}>{t('restorePreference')}</Button>}
   {!!conflicts.length&&<Button data-reassign disabled={!valid||!changed||busy} onClick={onReassign}>{local('Reatribuir','Reassign')}</Button>}
   <Button variant="primary" data-apply-key disabled={!canSave} onClick={onSave}>{t('save')}</Button>
  </div>
 </section>
}
