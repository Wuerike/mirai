import {MenuButton} from '../ui/Menu'
import {Dialog} from '../ui/Dialog'
import {Icon} from '../Icon'
import {useEffect,useRef,useState} from 'react'
import {assignmentId,normalizeKey,validRule,type Assignment,type Rule} from '../../../../packages/contracts/src/bindings'
import {baseRules,overlaps,possibleShortcutFocus,scopes,type Binding,type CommandCategory,type CommandOrigin,type Scope} from './keymap'
import {canonicalCommand,canonicalRules,changeAssignment,commandRows,defaultForAssignment,diagnoseShortcut,eventKey,keyPresentation,knownCommands,resetShortcutText,resolvedRules,shortcutCatalogReady,useBindings} from './keyboard'
import {profile,savePreferencePair,useProfile} from './profile'
import {bindingForAssignment,categoryOrder,duplicateAssignment,effectivePrimary,groupShortcuts,matchesShortcut,shortcutActions,shortcutStates,type ShortcutAction,type ShortcutFilters,type ShortcutState} from './shortcutView'
import {t} from './text'
import {useLocale} from './locale'
import {ShortcutEditor} from './ShortcutEditor'
import {mergeDocuments} from '../../../../packages/contracts/src/merge'
import {conditionKeys,conditionsOverlap} from '../../../../packages/contracts/src/when'

const categories:Record<CommandCategory,[string,string]>={
 navigation:['Geral e navegação','General and navigation'],
 activities:['Atividades e sessões','Activities and sessions'],
 chat:['Chat e composer','Chat and composer'],
 files:['Arquivos e explorador','Files and explorer'],
 code:['Editor de código','Code editor'],
 markdown:['Markdown','Markdown'],
 terminal:['Terminal','Terminal'],
 git:['Git e controle de versão','Git and version control'],
}
const subcategories:Record<string,[string,string]>={
 window:['Janela','Window'],tabs:['Abas','Tabs'],menu:['Menus','Menus'],dialog:['Diálogos','Dialogs'],drawer:['Painéis','Panels'],resize:['Painéis','Panels'],
 rename:['Renomeação','Renaming'],catalog:['Gerenciamento','Management'],branch:['Branches','Branches'],composer:['Mensagens','Messages'],suggest:['Sugestões','Suggestions'],
 queue:['Fila','Queue'],question:['Aprovações','Approvals'],search:['Busca','Search'],explorer:['Explorador','Explorer'],editor:['Edição e navegação','Editing and navigation'],
 editing:['Edição','Editing'],sql:['SQL','SQL'],formatting:['Formatação','Formatting'],blocks:['Blocos','Blocks'],execution:['Execução','Execution'],navigation:['Navegação','Navigation'],commits:['Commits','Commits'],
 creation:['Criação','Creation'],settings:['Configurações','Settings'],changes:['Alterações','Changes'],worktrees:['Worktrees','Worktrees'],panels:['Painéis','Panels'],tree:['Árvore','Tree'],fileOperations:['Manipulação de arquivos e pastas','File and folder operations'],selection:['Seleção','Selection'],refactor:['Refatoração','Refactoring'],diff:['Diff','Diff'],lists:['Listas','Lists'],tables:['Tabelas','Tables'],copy:['Cópia','Copy'],paste:['Colagem','Paste'],
}
const origins:Record<CommandOrigin,string>={mirai:'Mirai',monaco:'Monaco',tiptap:'TipTap',electron:'Electron'}
const terminalRow=():Binding=>({id:'terminal.input',scope:'terminal',label:t('shellInput'),defaultKey:'',when:t('shellTextAndCommands'),readonly:true})
export function useShortcutActions(){
 useBindings();const {conflict}=useProfile();useLocale()
 if(!shortcutCatalogReady())return []
 const rows=[...commandRows(),terminalRow()]
 const actions=shortcutActions(rows,resolvedRules(),canonicalRules(),keyPresentation())
 if(conflict?.doc!=='keys')return actions
 const conflicts=mergeDocuments('keys',conflict.base,conflict.next,conflict.disk).conflicts
 const ids=new Set(conflicts.flatMap(item=>[item.local,item.disk].flat().filter(validRule).map(rule=>canonicalCommand(rule.command).replace(/^-/,''))))
 return actions.map(action=>({...action,conflict:ids.has(action.id)}))
}
export function KeyChips({value}:{value:string}){
 const chords=value.split(' ').map((chord,index)=>({
  id:`${chord}:${index}`,
  keys:(chord.endsWith('+')?[...chord.slice(0,-1).split('+').filter(Boolean),'+']:chord.split('+')).map((key,index)=>({id:`${key}:${index}`,key,separator:index>0}))
 }))
 return <span className="key-chips" data-key-display={value}>
  {value?chords.map(chord=><span key={chord.id} className="key-chord">{chord.keys.map(item=><span key={item.id}>{item.separator&&<span className="key-plus" aria-hidden>+</span>}<kbd>{item.key||'+'}</kbd></span>)}</span>):<kbd>—</kbd>}
 </span>
}
type Editing={action:ShortcutAction;item?:Assignment;opener:HTMLElement;duplicate?:boolean}
const groupStorage='mirai.shortcutGroups'
function initialGroups(){
 try{return new Set<CommandCategory>(JSON.parse(localStorage.getItem(groupStorage)??'["navigation"]'))}
 catch{return new Set<CommandCategory>(['navigation'])}
}

export function Shortcuts({only,embedded=false}:{only?:Set<string>;embedded?:boolean}={}){
 const locale=useLocale(),lang=locale==='en'?1:0
 const local=(pt:string,en:string)=>lang?en:pt
 const actions=useShortcutActions()
 const [query,setQueryState]=useState(''),[categoryFilter,setCategories]=useState<CommandCategory[]>([])
 const [scope,setScope]=useState<Scope>(),[origin,setOrigin]=useState<CommandOrigin>(),[state,setState]=useState<ShortcutState>(),[editability,setEditability]=useState<'editable'|'readonly'>()
 const [expanded,setExpanded]=useState(initialGroups)
 const [searchExpanded,setSearchExpanded]=useState(()=>new Set(categoryOrder))
 function setQuery(value:string){setQueryState(value);setSearchExpanded(new Set(categoryOrder))}
 const [editing,setEditing]=useState<Editing>(),[draft,setDraft]=useState<Rule>(),[pending,setPending]=useState<Editing>(),[busy,setBusy]=useState(false)
 const [captureSearch,setCaptureSearch]=useState(false)
 const [resetConfirm,setResetConfirm]=useState(false)
 const [restoreConflict,setRestoreConflict]=useState<{action:ShortcutAction;item?:Assignment;op:'enable'|'restore';conflicts:{action:ShortcutAction;item:Assignment}[]}>()
 const [undo,setUndo]=useState<{base:{settings:string;keys:string};next:{settings:string;keys:string}}>()
 const [dragged,setDragged]=useState<{command:string;id:string}>()
 const [saved,setSaved]=useState(''),[error,setError]=useState(''),[diagnostic,setDiagnostic]=useState<{summary:string;detail:string}>()
 const search=useRef<HTMLInputElement>(null),searchCapture=useRef<HTMLInputElement>(null)
 useEffect(()=>{if(captureSearch)searchCapture.current?.focus()},[captureSearch])
 const filters:ShortcutFilters={query,categories:categoryFilter,scope,origin,state,editable:editability}
 const states:Record<ShortcutState,string>={modified:t('modified'),default:local('Padrão','Default'),unassigned:local('Sem atribuição','Unassigned'),disabled:local('Desativado','Disabled'),conflict:local('Conflito','Conflict')}
 function expandAll(open:boolean){const next=new Set(open?categoryOrder:[]);if(query){setSearchExpanded(next);return}setExpanded(next);localStorage.setItem(groupStorage,JSON.stringify([...next]))}
 function toggleGroup(category:CommandCategory,open:boolean){
  const update=(previous:Set<CommandCategory>)=>{const next=new Set(previous);if(open)next.add(category);else next.delete(category);if(!query)localStorage.setItem(groupStorage,JSON.stringify([...next]));return next}
  if(query)setSearchExpanded(update);else setExpanded(update)
 }
 function beginEditor(next:Editing){
  setEditing(next);setDraft({command:next.action.id,key:next.item?.rule.key??'',when:next.item?next.item.rule.when:baseRules([next.action.row])[0]?.when,args:next.item?.rule.args})
  setPending(undefined);setError('')
 }
 const changed=!!(editing&&draft&&(!editing.item||editing.duplicate||assignmentId(draft)!==editing.item.id))
 function openEditor(action:ShortcutAction,item:Assignment|undefined,opener:HTMLElement,duplicate=false){
  const next={action,item,opener,duplicate}
  if(editing&&changed){setPending(next);return}
  beginEditor(next)
 }
 function closeEditor(){const opener=editing?.opener;setEditing(undefined);setDraft(undefined);setPending(undefined);requestAnimationFrame(()=>opener?.focus())}
 const knownContexts=new Set(['editorTextFocus','editorFocus','editorReadonly','editorLangId','terminalFocus','inputFocus','filesExplorerFocus','markdownFocus','mirai.markdownFocus','mirai.menuVisible','mirai.dialogVisible',...Object.keys(scopes).map(scope=>'mirai.scope.'+scope),...baseRules(commandRows()).flatMap(rule=>conditionKeys(rule.when)??[])])
 const condition=draft?conditionKeys(draft.when):undefined
 const conditionValid=!!condition&&condition.every(key=>knownContexts.has(key))
 const duplicate=!!(editing&&draft&&duplicateAssignment(editing.action,draft,editing.duplicate?undefined:editing.item?.id))
 function conflictsFor(owner:ShortcutAction,rule:Rule){
  return actions.flatMap(action=>{
   if(action.id===owner.id)return []
   return action.items.filter(item=>{
    const key=normalizeKey(item.rule.key),candidate=normalizeKey(rule.key)
    const prefix=key.startsWith(candidate+' ')||candidate.startsWith(key+' ')
    return !item.disabled&&(prefix&&overlaps(action.row,owner.row,rule.key)||key===candidate&&action.row.scope===owner.row.scope)&&conditionsOverlap(item.rule.when,rule.when,possibleShortcutFocus)
   }).map(item=>({action,item}))
  })
 }
 const conflicts=editing&&draft?.key?conflictsFor(editing.action,draft):[]
 const conflictIds=new Set(conflicts.flatMap(item=>[item.action.id,editing?.action.id]))
 const visibleActions=actions.map(action=>({...action,conflict:action.conflict||conflictIds.has(action.id)}))
 const matching=visibleActions.filter(action=>(!only||only.has(action.id))&&matchesShortcut(action,filters))
 const groups=groupShortcuts(matching)
 const categoryCounts=groupShortcuts(visibleActions.filter(action=>(!only||only.has(action.id))&&matchesShortcut(action,{...filters,categories:[]})))
 const valid=!!draft?.key&&conditionValid&&!duplicate
 async function save(reassign=false,switchTo?:Editing){
  if(!editing||!draft||!valid||!changed||conflicts.length&&!reassign)return
  setBusy(true)
  const before=documents()
  try{
   const ok=await changeAssignment(editing.action.id,editing.item&&!editing.duplicate?'edit':'add',editing.duplicate?undefined:editing.item,draft,undefined,reassign?conflicts.map(conflict=>conflict.item):undefined)
   if(ok){setSaved(editing.action.row.label);setUndo({base:before,next:documents()});if(switchTo)beginEditor(switchTo);else closeEditor()}
   else setError(t('settingsSaveFailed'))
  }finally{setBusy(false)}
 }
 function documents(){return {settings:profile().settings,keys:profile().keys}}
 async function operate(action:ShortcutAction,item:Assignment|undefined,op:'primary'|'disable'|'enable'|'remove'|'restore',reassign?:Assignment[]){
  setError('')
  if(!reassign&&(op==='enable'||op==='restore')){
   const defaults=baseRules(action.rows)
   const candidates=op==='enable'&&item?[item.rule]:item?[defaultForAssignment(action.id,item)].filter(rule=>!!rule):defaults
   const conflicts=candidates.flatMap(rule=>conflictsFor(action,rule))
   const unique=[...new Map(conflicts.map(conflict=>[conflict.item.id,conflict])).values()]
   if(unique.length){setRestoreConflict({action,item,op,conflicts:unique});return}
  }
  const before=documents()
  if(await changeAssignment(action.id,op,item,undefined,undefined,reassign)){setSaved(action.row.label);setUndo({base:before,next:documents()});return true}
  setError(t('settingsSaveFailed'));return false
 }
 async function reorder(action:ShortcutAction,id:string,destination:number){
  const order=action.items.map(item=>item.id),from=order.indexOf(id)
  if(from<0||destination<0||destination>=order.length||destination===from)return
  order.splice(from,1);order.splice(destination,0,id)
  if(await changeAssignment(action.id,'reorder',undefined,undefined,order))setSaved(action.row.label)
 }
 function diagnose(action:ShortcutAction,item:Assignment|undefined,target:Element){
  const combo=item?.rule.key??'',result=diagnoseShortcut(combo,target)
  setDiagnostic({summary:[action.row.label,scopes[action.row.scope].label,combo||t('noShortcut')].join(' · '),
   detail:[action.id,local('Vencedor: ','Winner: ')+(result.rule?.command??t('noShortcut')),
    ...Object.entries(result.ctx).map(([name,value])=>name+' = '+value),
    ...result.candidates.map(candidate=>[candidate.rule.command,candidate.rule.when??local('Sempre','Always'),String(candidate.active)].join(' · '))].join('\n')})
 }
 return <section className="shortcut-settings">
  {!embedded&&<>
   <div className="shortcut-search">
    <label>{t('searchCommands')}<input type="search" name="command-search" autoComplete="off" ref={search} value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <button type="button" className="icon-button" data-capture-search aria-label={local('Capturar combinação para busca','Record shortcut to search')} onClick={()=>setCaptureSearch(true)}><Icon name="search"/></button>
    {captureSearch&&<input data-key-capture ref={searchCapture} readOnly aria-label={t('pressTheNewShortcut')} onKeyDown={event=>{event.preventDefault();event.stopPropagation();if(event.key!=='Escape'){const value=eventKey(event.nativeEvent);if(!value)return;setQuery(value)}setCaptureSearch(false);search.current?.focus()}}/>}
   </div>
   <details className="shortcut-filters"><summary>{local('Filtros','Filters')}</summary>
    <div className="shortcut-category-filters">{categoryOrder.map(category=><label key={category}><input type="checkbox" data-category-filter={category} checked={categoryFilter.includes(category)} onChange={e=>setCategories(e.target.checked?[...categoryFilter,category]:categoryFilter.filter(item=>item!==category))}/>{categories[category][lang]} <small>{categoryCounts.get(category)?.length??0}</small></label>)}</div>
    <div className="shortcut-filter-options">
     <label>{t('context')}<select data-filter-scope value={scope??''} onChange={e=>setScope((e.target.value||undefined) as Scope|undefined)}><option value="">{local('Todos','All')}</option>{Object.entries(scopes).map(([id,value])=><option key={id} value={id}>{value.label}</option>)}</select></label>
     <label>{local('Origem','Origin')}<select data-filter-origin value={origin??''} onChange={e=>setOrigin((e.target.value||undefined) as CommandOrigin|undefined)}><option value="">{local('Todos','All')}</option>{Object.entries(origins).map(([id,value])=><option key={id} value={id}>{value}</option>)}</select></label>
     <label>{local('Estado','State')}<select data-filter-state value={state??''} onChange={e=>setState((e.target.value||undefined) as ShortcutState|undefined)}><option value="">{local('Todos','All')}</option>{Object.entries(states).map(([id,value])=><option key={id} value={id}>{value}</option>)}</select></label>
     <label>{local('Editabilidade','Editability')}<select data-filter-editable value={editability??''} onChange={e=>setEditability((e.target.value||undefined) as 'editable'|'readonly'|undefined)}><option value="">{local('Todos','All')}</option><option value="editable">{local('Editável','Editable')}</option><option value="readonly">{local('Somente leitura','Read-only')}</option></select></label>
    </div>
   </details>
   <div className="settings-actions"><button type="button" onClick={()=>expandAll(true)}>{local('Expandir todos','Expand all')}</button><button type="button" onClick={()=>expandAll(false)}>{local('Recolher todos','Collapse all')}</button>
    <button type="button" data-reset-keys disabled={!actions.some(action=>action.modified)} aria-busy={busy} onClick={()=>setResetConfirm(true)}>{t('restoreDefaultShortcuts')}</button></div>
  </>}
  {saved&&<div className="settings-actions"><small data-saved-rule role="status">{t('settingsSaved')} · {saved}</small>{undo&&<button type="button" data-undo-shortcut onClick={async()=>{if(await savePreferencePair(undo.base,undo.next)){setUndo(undefined);setSaved('')}}}>{t('undoSetting')}</button>}</div>}
  {error&&<p role="alert">{error}</p>}
  {diagnostic&&<section data-diagnostic><p role="status">{diagnostic.summary}</p><details><summary>{t('technicalInfo')}</summary><pre>{diagnostic.detail}</pre></details></section>}
  <p className="shortcut-count" role="status">{matching.length===0?t('noCommandsFound'):matching.length===1?t('oneCommandFound'):t('commandsFoundCount',matching.length)}</p>
  {!actions.length&&<p role="status">{t('loadingShortcuts')}</p>}
  {!!actions.length&&!matching.length&&!embedded&&<button type="button" onClick={()=>{setQuery('');setCategories([]);setScope(undefined);setOrigin(undefined);setState(undefined);setEditability(undefined);search.current?.focus()}}>{t('clearSearch')}</button>}
  {[...groups].map(([category,entries])=><details key={category} data-shortcut-category={category} className="shortcut-group" open={embedded||(query?searchExpanded:expanded).has(category)} onToggle={event=>{if(!embedded)toggleGroup(category,event.currentTarget.open)}}>
   <summary>{categories[category][lang]} <small>({entries.length})</small></summary>
   {[...new Set(entries.map(action=>action.subcategory))].map(sub=><section className="shortcut-subcategory" key={sub}><h3>{subcategories[sub]?.[lang]??sub}</h3><div className="settings-card shortcut-card">
   {entries.filter(action=>action.subcategory===sub).map(action=>{
    const primary=effectivePrimary(action)
    const status=shortcutStates(action)
    return <div key={action.id} className="shortcut-row" data-command={action.row.id} data-command-id={action.id} title={action.id}>
     <div className="shortcut-row-copy"><strong>{action.row.label}</strong><small>{origins[action.origin]} · {scopes[action.row.scope].label}</small>
      <div className="shortcut-states">{status.filter(value=>value!=='default').map(value=><span key={value} data-shortcut-state={value}>{states[value]}</span>)}{action.readonly&&<span title={local('Somente leitura','Read-only')}><Icon name="lock"/><span className="sr-only">{local('Somente leitura','Read-only')}</span></span>}</div>
     </div>
     <div className="shortcut-assignments">
      {action.items.map(item=>{
       const binding=bindingForAssignment(action,item)
       // biome-ignore lint/a11y/noStaticElementInteractions: the row is a drop target; the dedicated reorder button offers a keyboard equivalent.
       return <div key={item.id} className="shortcut-assignment" data-binding-id={binding.id} data-command={binding.id===action.row.id?undefined:binding.id} data-assignment-id={item.id} data-disabled={item.disabled||undefined} onDragOver={event=>{if(dragged?.command===action.id)event.preventDefault()}} onDrop={event=>{event.preventDefault();if(dragged?.command===action.id)void reorder(action,dragged.id,action.items.indexOf(item));setDragged(undefined)}}>
        <div className="shortcut-assignment-main">
         {action.items.length>1&&!action.readonly&&<button type="button" className="shortcut-drag icon-button" draggable aria-label={local('Reordenar atalho (Alt + setas)','Reorder shortcut (Alt + arrows)')} title={local('Arraste ou use Alt + setas','Drag or use Alt + arrows')}
          onDragStart={event=>{event.dataTransfer.setData('text/plain',item.id);setDragged({command:action.id,id:item.id})}} onDragEnd={()=>setDragged(undefined)}
          onKeyDown={event=>{if(event.altKey&&['ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();event.stopPropagation();void reorder(action,item.id,action.items.indexOf(item)+(event.key==='ArrowUp'?-1:1))}}}>⠿</button>}
         {action.readonly?<KeyChips value={item.rule.key}/>:<button className="shortcut-chip" type="button" aria-label={t('changeNamedShortcut',action.row.label)+' · '+item.rule.key} onClick={e=>openEditor(action,item,e.currentTarget)}><KeyChips value={item.rule.key}/></button>}
         {item.disabled&&<small data-assignment-disabled>{states.disabled}</small>}
         {action.items.length>1&&primary?.id===item.id&&<small data-primary>{t('rulePrimary')}</small>}
        </div>
        <small className="shortcut-condition" title={item.rule.when}>{scopes[binding.scope].label} · {item.rule.when||local('Sempre','Always')}</small>
        {!action.readonly&&<div className="shortcut-row-actions"><MenuButton role="menu" label={action.row.label} buttonLabel={action.row.label} button="…" className="shortcut-actions">{close=><>
         {(['primary',item.disabled?'enable':'disable','remove'] as const).map(op=><button type="button" role="menuitem" key={op} data-rule-action={op} onClick={()=>{close();void operate(action,item,op)}}>{t(({primary:'rulePrimary',enable:'ruleEnable',disable:'ruleDisable',remove:'remove'} as const)[op])}</button>)}
         <button type="button" role="menuitem" data-rule-action="duplicate" onClick={event=>{close();openEditor(action,item,event.currentTarget.closest('[data-assignment-id]')?.querySelector<HTMLElement>('.shortcut-chip')??event.currentTarget,true)}}>{local('Duplicar','Duplicate')}</button>
         {action.items.length>1&&<>
          <button type="button" role="menuitem" data-move="up" disabled={action.items.indexOf(item)===0} onClick={()=>{close();void reorder(action,item.id,action.items.indexOf(item)-1)}}>{local('Mover para cima','Move up')}</button>
          <button type="button" role="menuitem" data-move="down" disabled={action.items.indexOf(item)===action.items.length-1} onClick={()=>{close();void reorder(action,item.id,action.items.indexOf(item)+1)}}>{local('Mover para baixo','Move down')}</button>
         </>}
         {action.rows.some(row=>row.defaultKey)&&<button type="button" role="menuitem" data-rule-action="restore" onClick={()=>{close();void operate(action,item,'restore')}}>{t('restorePreference')}</button>}
         <button type="button" role="menuitem" data-diagnose onClick={event=>{close();diagnose(action,item,event.currentTarget)}}>{t('shortcutDiagnostic')}</button>
        </>}</MenuButton></div>}
       </div>
      })}
      {!action.items.length&&<KeyChips value=""/>}
      {!action.readonly&&<div className="shortcut-row-actions shortcut-add-actions"><button type="button" data-add-shortcut className="ghost-button" onClick={event=>openEditor(action,undefined,event.currentTarget)}>{local('Adicionar atalho','Add shortcut')}</button>{action.modified&&<button type="button" data-restore-command className="icon-button" title={t('restorePreference')} aria-label={t('restorePreference')} onClick={()=>void operate(action,undefined,'restore')}><Icon name="restore"/></button>}</div>}
     </div>
     {editing?.action.id===action.id&&draft&&<ShortcutEditor key={editing.item?.id??'new'} rule={draft} onChange={setDraft} valid={valid} changed={changed} busy={busy}
       shared={draft?.key?actions.filter(other=>other.id!==action.id&&other.items.some(item=>normalizeKey(item.rule.key)===normalizeKey(draft.key))&&!conflicts.some(conflict=>conflict.action.id===other.id)).map(other=>other.row.label):[]} conflicts={conflicts.map(({action,item})=>action.row.label+' ('+scopes[action.row.scope].label+' · '+(item.rule.when??local('Sempre','Always'))+')')} error={!conditionValid?local('Condição inválida ou não suportada.','Invalid or unsupported condition.'):duplicate?local('Esta atribuição já existe.','This assignment already exists.'):error||undefined}
       onSave={()=>void save()} onReassign={()=>void save(true)} onCancel={closeEditor} onRestore={editing.item&&editing.action.rows.some(row=>row.defaultKey)?()=>{void operate(action,editing.item,'restore').then(ok=>{if(ok)closeEditor()})}:undefined}/>}
    </div>
   })}</div></section>)}
  </details>)}
  {restoreConflict&&<Dialog label={local('Conflito de atalhos','Shortcut conflict')} onClose={()=>setRestoreConflict(undefined)}>
   <h2>{local('Conflito de atalhos','Shortcut conflict')}</h2>
   <p role="alert">{t('shortcutAlreadyAssigned',restoreConflict.conflicts.map(({action,item})=>action.row.label+' · '+item.rule.key+' · '+(item.rule.when??local('Sempre','Always'))).join(', '))}</p>
   <div className="dialog-actions"><button type="button" onClick={()=>setRestoreConflict(undefined)}>{t('cancel')}</button><button type="button" className="primary" data-reassign-restore onClick={async()=>{const {action,item,op,conflicts}=restoreConflict;setRestoreConflict(undefined);if(await operate(action,item,op,conflicts.map(conflict=>conflict.item))&&editing?.action.id===action.id)closeEditor()}}>{local('Reatribuir','Reassign')}</button></div>
  </Dialog>}
  {resetConfirm&&<Dialog label={t('restoreDefaultShortcuts')} onClose={()=>setResetConfirm(false)}>
   <h2>{t('restoreDefaultShortcuts')}</h2><p>{t('restoreSettingsCount',actions.filter(action=>action.modified).length)}</p>
   <div className="dialog-actions"><button type="button" onClick={()=>setResetConfirm(false)}>{t('cancel')}</button><button type="button" className="primary" onClick={async()=>{setBusy(true);if(await savePreferencePair(resetShortcutText(knownCommands())))setSaved(t('settingsSaved'));setBusy(false);setResetConfirm(false)}}>{t('restoreDefaultShortcuts')}</button></div>
  </Dialog>}
  {pending&&<Dialog label={local('Alterações pendentes','Pending changes')} onClose={()=>setPending(undefined)}>
   <h2>{local('Salvar alterações do atalho?','Save shortcut changes?')}</h2>
   <div className="dialog-actions"><button type="button" onClick={()=>setPending(undefined)}>{local('Continuar editando','Continue editing')}</button>
    <button type="button" onClick={()=>beginEditor(pending)}>{local('Descartar','Discard')}</button>
    <button type="button" className="primary" disabled={!valid||busy||!!conflicts.length} onClick={()=>void save(false,pending)}>{t('save')}</button></div>
  </Dialog>}
 </section>
}
