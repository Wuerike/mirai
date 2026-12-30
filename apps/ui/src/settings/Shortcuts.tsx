import {loadGroups,storeGroups} from './shortcutGroups'
import {Notice,CopyAction,Recovery, Check, Select, Input, MenuItem, Button, IconButton, DialogFooter, MenuButton, Dialog } from '../ui'
import {Icon} from '../Icon'
import {pendingOutcome,restoreOutcome,shortcutRecovery,shortcutProblem,type ShortcutChange} from './shortcutRecovery'
import {PendingShortcutIssue,RestoreIssue,ShortcutIssue} from './ShortcutIssue'
import type {ActionReport} from '../tabs/tabRecovery'
import {useRef,useState,useSyncExternalStore} from 'react'
import {assignmentId,normalizeKey,validRule,type Assignment,type Rule} from '../../../../packages/contracts/src/bindings'
import {baseRules,overlaps,possibleShortcutFocus,scopes,type Binding,type CommandCategory,type CommandOrigin,type Scope} from './keymap'
import {canonicalCommand,canonicalRules,assignmentDocuments,commandRows,defaultForAssignment,diagnoseShortcut,eventKey,keyPresentation,resolvedRules,shortcutCatalogReady,useBindings} from './keyboard'
import {profile,savePreferencePair,useProfile} from './profile'
import {bindingForAssignment,categoryOrder,duplicateAssignment,effectivePrimary,groupShortcuts,matchesShortcut,shortcutActions,shortcutStates,type ShortcutAction,type ShortcutFilters,type ShortcutState} from './shortcutView'
import {t} from './text'
import {useLocale} from './locale'
import {locale as currentLocale} from './locale'
import {ShortcutEditor,shortcutConditions} from './ShortcutEditor'
import {readConflicts} from './preferenceConflict'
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
function shortcutContext(scope:Scope,when?:string){
 const label=scopes[scope].label
 if(!when||when==='mirai.scope.'+scope)return label
 const local=(pt:string,en:string)=>currentLocale()==='en'?en:pt
 if(when==='mirai.scope.app || terminalFocus')return label+local(' ou ',' or ')+t('interactiveTerminal')
 const {focusOptions,stateOptions}=shortcutConditions(local)
 const options=new Map([...focusOptions,...stateOptions].map(([key,text])=>[key,text]))
 const parts=when.split(' && ').map(key=>options.get(key))
 if(parts.some(part=>!part))return label+' · '+local('Condição avançada','Advanced condition')
 return [...new Set([label,...parts])].join(' · ')
}

const terminalRow=():Binding=>({id:'terminal.input',scope:'terminal',label:t('shellInput'),defaultKey:'',when:t('shellTextAndCommands'),readonly:true})
export function useShortcutActions(){
 useBindings();const {conflicts}=useProfile();useLocale()
 if(!shortcutCatalogReady())return []
 const rows=[...commandRows(),terminalRow()]
 const actions=shortcutActions(rows,resolvedRules(),canonicalRules(),keyPresentation())
 const keyConflicts=Object.values(conflicts).flatMap(conflict=>conflict?.doc==='keys'?readConflicts(conflict)??[]:[])
 if(!keyConflicts.length)return actions
 const ids=new Set(keyConflicts.flatMap(item=>[item.local,item.disk].flat().filter(validRule).map(rule=>canonicalCommand(rule.command).replace(/^-/,''))))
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
function documents(){return {settings:profile().settings,keys:profile().keys}}
function staleRestore(issue?:ActionReport):ActionReport{
 return {intent:'settings',operation:'preferences:pair',cause:'treeItemChanged',outcome:'changed',
  attempts:issue?.attempts??[]}
}
const writes=shortcutRecovery(async({base,next,catalog},verify)=>{
 if(catalog&&!verify&&restoreOutcome(base,documents(),catalog===commandRows())==='changed')return staleRestore()
 let failure:ActionReport|undefined
 const ok=await savePreferencePair(next,base,'shortcuts',(_,issue)=>{failure=issue},verify,undefined,!!catalog)
 return failure??ok
})
type SwitchEditor=Editing&{base:ReturnType<typeof documents>;catalog:object}
type Editing={action:ShortcutAction;item?:Assignment;opener:HTMLElement;duplicate?:boolean}
export function Shortcuts({only,embedded=false,searchable=!embedded,filters,setFilters}:{only?:Set<string>;embedded?:boolean;searchable?:boolean;filters:ShortcutFilters;setFilters:(value:ShortcutFilters)=>void}){
 const locale=useLocale(),lang=locale==='en'?1:0
 const local=(pt:string,en:string)=>lang?en:pt
 const actions=useShortcutActions()
 const {categories:categoryFilter,scope,origin,state,editable:editability}=filters
 const [groupsState,updateGroups]=useState(()=>loadGroups(embedded))
 const [searchExpanded,setSearchExpanded]=useState(()=>new Set(categoryOrder))
 const [capturing,setCapturing]=useState(false)
 const searchInput=useRef<HTMLInputElement>(null)
 const searchControls=useRef<HTMLDivElement>(null)
 const captureSequence=useRef('')
 const queryActive=!!filters.query.trim()
 const temporaryGroups=embedded||queryActive
 const openGroups=temporaryGroups?searchExpanded:groupsState.open
 const searchLabel=local('Buscar comandos ou atalhos','Search commands or shortcuts')
 const captureLabel=local('Capturar combinação para busca','Record shortcut to search')
 function search(value:string,keyQuery?:ShortcutFilters['keyQuery']){
  setFilters({...filters,query:value,keyQuery})
  setSearchExpanded(new Set(categoryOrder))
 }
 function finishCapture(){
  setCapturing(false)
  captureSequence.current=''
  if(filters.keyQuery==='prefix')search(filters.query,'exact')
 }
 function record(next:string){
  const sequence=captureSequence.current?`${captureSequence.current} ${next}`:next
  const normalized=normalizeKey(sequence)
  const prefix=actions.some(action=>action.items.some(item=>normalizeKey(item.rule.key).startsWith(normalized+' ')))
  search(sequence,prefix?'prefix':'exact')
  captureSequence.current=prefix?sequence:''
  if(!prefix)setCapturing(false)
 }
 const [editing,setEditing]=useState<Editing>(),[draft,setDraft]=useState<Rule>(),[pending,setPending]=useState<SwitchEditor>()
 const operation=useSyncExternalStore(writes.subscribe,writes.get)
 const busy=!!operation
 const [cleared,clear]=useState(false)
 const [restoreConflict,setRestoreConflict]=useState<{change:ShortcutChange;opener:Element|null;command:string;conflicts:{action:ShortcutAction;item:Assignment}[]}>()
 const [undo,setUndo]=useState<{base:{settings:string;keys:string};next:{settings:string;keys:string}}>()
 const [dragged,setDragged]=useState<{command:string;id:string}>()
 const [saved,setSaved]=useState(''),[diagnostic,setDiagnostic]=useState<{summary:string;detail:string}>()
 const states:Record<ShortcutState,string>={modified:t('modified'),default:local('Padrão','Default'),unassigned:local('Sem atribuição','Unassigned'),disabled:local('Desativado','Disabled'),conflict:local('Conflito','Conflict')}
 function changeGroups(next:Set<CommandCategory>){
  if(temporaryGroups)setSearchExpanded(next)
  else if(groupsState.problem==='read')updateGroups({open:next,problem:'read'})
  else updateGroups(storeGroups(next))
 }
 function expandAll(open:boolean){changeGroups(new Set(open?categoryOrder:[]))}
 function toggleGroup(category:CommandCategory,open:boolean){
  const next=new Set(openGroups)
  if(open)next.add(category)
  else next.delete(category)
  changeGroups(next)
 }
 function beginEditor(next:Editing){
  setEditing(next);setDraft({command:next.action.id,key:next.item?.rule.key??'',when:next.item?next.item.rule.when:baseRules([next.action.row])[0]?.when,args:next.item?.rule.args})
  setPending(undefined);clear(false)
 }
 const changed=!!(editing&&draft&&(!editing.item||editing.duplicate||assignmentId(draft)!==editing.item.id))
 function openEditor(action:ShortcutAction,item:Assignment|undefined,opener:HTMLElement,duplicate=false){
  if(busy){focusIssue();return}
  const next={action,item,opener,duplicate}
  if(editing&&changed){
   if(editing.action.id===action.id&&editing.item?.id===item?.id&&!!editing.duplicate===duplicate){focusDraft();return}
   setPending({...next,base:documents(),catalog:commandRows()});return
  }
  beginEditor(next)
 }
 function closeEditor(){const opener=editing?.opener;setEditing(undefined);setDraft(undefined);setPending(undefined);requestAnimationFrame(()=>{
   if(opener?.isConnected)opener.focus()
   else (document.querySelector<HTMLElement>(`[data-command-id="${CSS.escape(editing?.action.id??'')}"] .shortcut-chip`)??searchInput.current)?.focus()
  })}
 const knownContexts=new Set(['editorTextFocus','editorFocus','editorReadonly','editorLangId','terminalFocus','inputFocus','filesExplorerFocus','markdownFocus','mirai.markdownFocus','mirai.menuVisible','mirai.dialogVisible',...Object.keys(scopes).map(scope=>'mirai.scope.'+scope),...baseRules(commandRows()).flatMap(rule=>conditionKeys(rule.when)??[])])
 const condition=draft?conditionKeys(draft.when):undefined
 const conditionValid=!!condition&&condition.every(key=>knownContexts.has(key))
 const duplicate=!!(editing&&draft&&duplicateAssignment(actions.find(action=>action.id===editing.action.id)??editing.action,draft,editing.duplicate?undefined:editing.item?.id))
 function conflictsFor(owner:ShortcutAction,rule:Rule){
  return actions.flatMap(action=>{
   if(action.id===owner.id)return []
   return action.items.filter(item=>{
    const key=normalizeKey(item.rule.key),candidate=normalizeKey(rule.key)
    const prefix=key.startsWith(candidate+' ')||candidate.startsWith(key+' ')
    return !item.disabled&&(prefix&&overlaps(action.row,owner.row)||key===candidate&&action.row.scope===owner.row.scope)&&conditionsOverlap(item.rule.when,rule.when,possibleShortcutFocus)
   }).map(item=>({action,item}))
  })
 }
 const conflicts=editing&&draft?.key?conflictsFor(editing.action,draft):[]
 const conflictIds=new Set(conflicts.flatMap(item=>[item.action.id,editing?.action.id]))
 const visibleActions=actions.map(action=>({...action,conflict:action.conflict||conflictIds.has(action.id)}))
 const matching=visibleActions.filter(action=>(!only||only.has(action.id))&&matchesShortcut(action,filters))
 const groups=groupShortcuts(matching)
 const categoryCounts=groupShortcuts(visibleActions.filter(action=>(!only||only.has(action.id))&&matchesShortcut(action,{...filters,categories:[]})))
 const problem=draft&&shortcutProblem(draft.key,conditionValid,duplicate)
 const source=editing&&actions.find(action=>action.id===editing.action.id)
 const stale=!!editing&&(!source||source.readonly||!!editing.item&&!source.items.some(item=>item.id===editing.item?.id&&item.disabled===editing.item?.disabled))
 const valid=!!draft&&!problem&&!stale
 const inline=!!(operation?.change.editor&&editing&&editing.action.id===operation.change.editor.command&&matching.some(row=>row.id===editing.action.id&&openGroups.has(row.category)))
 function focusIssue(){requestAnimationFrame(()=>document.querySelector<HTMLElement>('.pending-shortcut-issue button, .restore-issue button, .shortcut-issue button')?.focus())}
 function focusDraft(){
  requestAnimationFrame(()=>(document.querySelector<HTMLElement>('.shortcut-inline [data-key-capture]')??searchInput.current)?.focus())
 }
 function dismiss(){
  writes.dismiss()
  focusDraft()
 }
 const pendingState=pending&&pendingOutcome(pending.base,documents(),pending.catalog===commandRows()&&!stale,valid,!!conflicts.length,operation?.issue)
 const pendingIssue=pendingState==='changed'?staleRestore(operation?.issue):operation?.issue
 function continueEditing(){
  if(operation?.busy)return
  setPending(undefined)
  if(operation?.issue?.outcome==='unknown')focusIssue()
  else dismiss()
 }
 function discardAndSwitch(){
  if(!pending||operation?.busy||pendingState==='changed'||pendingState==='unknown')return
  writes.dismiss()
  beginEditor(pending)
  focusDraft()
 }
 function recoverSwitch(){
  if(operation?.busy||!pending)return
  if(pendingState==='changed'){continueEditing();return}
  if(operation)void submit(operation.change,pending)
 }
 async function submit(change:ShortcutChange,switchTo?:Editing){
  if(await writes.run(change)){
   setSaved(change.undo?'':change.label)
   setUndo(change.undo?undefined:{base:change.base,next:documents()})
   if(switchTo){beginEditor(switchTo);focusDraft()}
   else if(change.editor&&editing)closeEditor()
   else if(document.activeElement===document.body)searchInput.current?.focus()
   return true
  }
  if(writes.get()?.issue)focusIssue()
  else setPending(undefined)
  return false
 }
 const recovery=!pending&&!restoreConflict&&operation?.issue&&<ShortcutIssue issue={operation.issue} editing={inline} busy={operation.busy} dismiss={dismiss}
   label={operation.change.label} recover={()=>{if(operation.issue?.outcome==='changed')dismiss();else void submit(operation.change)}}/>
 async function save(reassign=false,switchTo?:SwitchEditor){
  if(busy||!editing||!draft||!valid||!changed||conflicts.length&&!reassign||switchTo&&pendingState!=='ready')return
  const next=assignmentDocuments(editing.action.id,editing.item&&!editing.duplicate?'edit':'add',editing.duplicate?undefined:editing.item,draft,undefined,reassign?conflicts.map(conflict=>conflict.item):undefined)
  if(next)await submit({next,base:switchTo?.base??documents(),label:editing.action.row.label,catalog:switchTo?.catalog??(reassign?commandRows():undefined),editor:{command:editing.action.id,draft}},switchTo)
 }
 const restoring=restoreConflict?.change
 const restoreState=restoring&&restoreOutcome(restoring.base,documents(),restoring.catalog===commandRows(),operation?.issue)
 const restoreIssue=restoreState==='changed'?staleRestore(operation?.issue):operation?.issue
 function cancelRestore(){
  if(operation?.busy||!restoreConflict)return
  const {command,opener}=restoreConflict
  setRestoreConflict(undefined)
  writes.dismiss()
  if(writes.get()?.issue){focusIssue();return}
  requestAnimationFrame(()=>{
   const row=document.querySelector<HTMLElement>(`[data-command-id="${CSS.escape(command)}"]`)
   const dest=opener instanceof HTMLElement&&opener.isConnected&&opener!==document.body?opener:
    row?.querySelector<HTMLElement>('[data-restore-command],.shortcut-chip')??searchInput.current
   dest?.focus()
  })
 }
 async function confirmRestore(){
  if(!restoring||operation?.busy)return
  if(restoreState==='changed'){cancelRestore();return}
  if(await submit(restoring)||!writes.get())setRestoreConflict(undefined)
 }
 async function operate(action:ShortcutAction,item:Assignment|undefined,op:'primary'|'disable'|'enable'|'remove'|'restore'){
  if(busy){focusIssue();return false}
  let rivals:{action:ShortcutAction;item:Assignment}[]=[]
  if(op==='enable'||op==='restore'){
   const defaults=baseRules(action.rows)
   const candidates=op==='enable'&&item?[item.rule]:item?[defaultForAssignment(action.id,item)].filter(rule=>!!rule):defaults
   const conflicts=candidates.flatMap(rule=>conflictsFor(action,rule))
   rivals=[...new Map(conflicts.map(conflict=>[conflict.item.id,conflict])).values()]
  }
  const next=assignmentDocuments(action.id,op,item,undefined,undefined,rivals.map(conflict=>conflict.item))
  if(!next)return false
  const change={next,base:documents(),label:action.row.label,editor:editing?.action.id===action.id&&draft?{command:action.id,draft}:undefined}
  if(rivals.length){
   setRestoreConflict({command:action.id,opener:document.activeElement,change:{...change,catalog:commandRows()},conflicts:rivals})
   return
  }
  return submit(change)
 }
 async function reorder(action:ShortcutAction,id:string,destination:number){
  if(busy){focusIssue();return}
  const order=action.items.map(item=>item.id),from=order.indexOf(id)
  if(from<0||destination<0||destination>=order.length||destination===from)return
  order.splice(from,1);order.splice(destination,0,id)
  const next=assignmentDocuments(action.id,'reorder',undefined,undefined,order)
  if(next)await submit({next,base:documents(),label:action.row.label})
 }
 function diagnose(action:ShortcutAction,item:Assignment|undefined,target:Element){
  const combo=item?.rule.key??'',result=diagnoseShortcut(combo,target)
  setDiagnostic({summary:[action.row.label,scopes[action.row.scope].label,combo||t('noShortcut')].join(' · '),
   detail:[action.id,local('Vencedor: ','Winner: ')+(result.rule?.command??t('noShortcut')),
    ...Object.entries(result.ctx).map(([name,value])=>name+' = '+value),
    ...result.candidates.map(candidate=>[candidate.rule.command,candidate.rule.when??local('Sempre','Always'),String(candidate.active)].join(' · '))].join('\n')})
 }
 const categoryLabel=local('Categoria','Category')
 const originLabel=local('Origem','Origin')
 const stateLabel=local('Estado','State')
 const editableLabel=local('Editabilidade','Editability')
 const filterLabel=local('Filtrar atalhos','Filter shortcuts')
 const clearLabel=local('Limpar filtros','Clear filters')
 const activeFilters=[
  ...categoryFilter.map(category=>({id:`category-${category}`,label:`${categoryLabel}: ${categories[category][lang]}`,remove:()=>setFilters({...filters,categories:categoryFilter.filter(value=>value!==category)})})),
  ...(scope?[{id:'scope',label:`${t('context')}: ${scopes[scope].label}`,remove:()=>setFilters({...filters,scope:undefined})}]:[]),
  ...(origin?[{id:'origin',label:`${originLabel}: ${origins[origin]}`,remove:()=>setFilters({...filters,origin:undefined})}]:[]),
  ...(state?[{id:'state',label:`${stateLabel}: ${states[state]}`,remove:()=>setFilters({...filters,state:undefined})}]:[]),
  ...(editability?[{id:'editable',label:`${editableLabel}: ${editability==='editable'?local('Editável','Editable'):local('Somente leitura','Read-only')}`,remove:()=>setFilters({...filters,editable:undefined})}]:[]),
 ]
 function clearFilters(){setFilters({query:filters.query,keyQuery:filters.keyQuery,categories:[]})}
 const filterMenu=<MenuButton label={filterLabel} buttonLabel={activeFilters.length?`${filterLabel} (${activeFilters.length})`:filterLabel}
  title={filterLabel} role="dialog" className={`icon-button shortcut-filter-trigger${activeFilters.length?' active':''}`}
  menuClassName="shortcut-filter-menu" button={<Icon name="filter"/>}>
  {close=><>
    <fieldset className="shortcut-category-filters">
     <legend>{categoryLabel}</legend>
     <div className="shortcut-category-options">
      {categoryOrder.map(category=><label key={category}>
       <Check data-menu-focus data-category-filter={category} checked={categoryFilter.includes(category)} onChange={e=>setFilters({...filters,categories:e.target.checked?[...categoryFilter,category]:categoryFilter.filter(item=>item!==category)})}/>
       <span>{categories[category][lang]}</span>
       <small>{categoryCounts.get(category)?.length??0}</small>
      </label>)}
     </div>
    </fieldset>
    <div className="shortcut-filter-options">
     <label>{t('context')}<Select data-filter-scope value={scope??''} onChange={e=>setFilters({...filters,scope:(e.target.value||undefined) as Scope|undefined})}><option value="">{local('Todos','All')}</option>{Object.entries(scopes).map(([id,value])=><option key={id} value={id}>{value.label}</option>)}</Select></label>
     <label>{originLabel}<Select data-filter-origin value={origin??''} onChange={e=>setFilters({...filters,origin:(e.target.value||undefined) as CommandOrigin|undefined})}><option value="">{local('Todos','All')}</option>{Object.entries(origins).map(([id,value])=><option key={id} value={id}>{value}</option>)}</Select></label>
     <label>{stateLabel}<Select data-filter-state value={state??''} onChange={e=>setFilters({...filters,state:(e.target.value||undefined) as ShortcutState|undefined})}><option value="">{local('Todos','All')}</option>{Object.entries(states).filter(([id])=>id!=='modified').map(([id,value])=><option key={id} value={id}>{value}</option>)}</Select></label>
     <label>{editableLabel}<Select data-filter-editable value={editability??''} onChange={e=>setFilters({...filters,editable:(e.target.value||undefined) as 'editable'|'readonly'|undefined})}><option value="">{local('Todos','All')}</option><option value="editable">{local('Editável','Editable')}</option><option value="readonly">{local('Somente leitura','Read-only')}</option></Select></label>
    </div>
    <div className="shortcut-filter-actions">
     <Button variant="ghost" data-clear-shortcut-filters disabled={!activeFilters.length} onClick={clearFilters}>{clearLabel}</Button>
     <Button data-close-shortcut-filters onClick={close}>{local('Concluir','Done')}</Button>
    </div>
  </>}
 </MenuButton>
 return <section className="shortcut-settings">
   <div className="shortcut-search">
    <div className="shortcut-search-controls" ref={searchControls}>
     {searchable&&<>
     <Input type="search" name="command-search" data-shortcut-search ref={searchInput} autoComplete="off"
      aria-label={capturing?local('Pressione a combinação para buscar','Press the key combination to search'):searchLabel}
      placeholder={capturing?local('Pressione as teclas…','Press keys…'):searchLabel}
      value={capturing&&!captureSequence.current?'':filters.query} readOnly={capturing} data-key-capture={capturing?'search':undefined}
      onChange={event=>search(event.target.value)} onBlur={()=>{if(capturing)finishCapture()}}
      onKeyDown={event=>{
       if(!capturing)return
       event.preventDefault();event.stopPropagation()
       if(event.key==='Escape'&&!event.ctrlKey&&!event.altKey&&!event.shiftKey&&!event.metaKey){finishCapture();return}
       const next=eventKey(event.nativeEvent)
       if(next&&!event.repeat)record(next)
      }}/>
     <IconButton icon="keyboard" data-capture-search label={captureLabel} title={captureLabel} aria-pressed={capturing} onPointerDown={event=>{if(capturing)event.preventDefault()}} onClick={()=>{if(capturing)finishCapture();else{captureSequence.current='';setCapturing(true);searchInput.current?.focus()}}}/>
     </>}
     {filterMenu}
    </div>
    {capturing&&<small role="status" className="field-hint">{captureSequence.current?local('Pressione a próxima combinação ou Esc para concluir.','Press the next combination or Esc to finish.'):local('Pressione o atalho que deseja localizar. Esc para cancelar.','Press the shortcut to find. Esc to cancel.')}</small>}
    {!!activeFilters.length&&<div className="shortcut-active-filters">
     {activeFilters.map(filter=><button key={filter.id} type="button" className="shortcut-filter-chip" data-remove-filter={filter.id}
      aria-label={`${local('Remover filtro','Remove filter')} · ${filter.label}`} onClick={()=>{filter.remove();searchControls.current?.querySelector<HTMLButtonElement>('.shortcut-filter-trigger')?.focus()}}>
      <span>{filter.label}</span><Icon name="close"/>
     </button>)}
    </div>}
   </div>
   <div className="settings-actions"><Button onClick={()=>expandAll(true)}>{local('Expandir todos','Expand all')}</Button><Button onClick={()=>expandAll(false)}>{local('Recolher todos','Collapse all')}</Button>
   </div>
  {!temporaryGroups&&groupsState.problem&&<Recovery><div className="shortcut-groups-issue save-failure settings-issue">
    <Notice tone="warn" actions={<>
     <Button size="sm" onClick={()=>updateGroups(groupsState.problem==='read'?loadGroups():storeGroups(groupsState.open))}>{t('tryAgain')}</Button>
   {groupsState.problem==='read'&&<Button size="sm" onClick={()=>updateGroups(storeGroups(groupsState.open))}>{local('Usar grupos atuais','Use current groups')}</Button>}
    </>}>
     <span role="alert">{groupsState.problem==='read'
     ?local('Não foi possível ler os grupos abertos. Os atalhos continuam disponíveis.','Could not read the expanded groups. Shortcuts are still available.')
     :local('A expansão dos grupos vale só nesta tela. Tente salvar de novo.','Group expansion applies only to this view. Try saving again.')}</span>
    </Notice>
   </div></Recovery>}
  {saved&&<div className="settings-actions"><small data-saved-rule role="status">{t('settingsSaved')} · {saved}</small>{undo&&<Button data-undo-shortcut disabled={busy} onClick={()=>void submit({base:undo.next,next:undo.base,label:t('undoSetting'),undo:true})}>{t('undoSetting')}</Button>}</div>}
  {!inline&&recovery}
  {diagnostic&&<section data-diagnostic><p role="status">{diagnostic.summary}</p><details><summary>{t('technicalInfo')}</summary><pre>{diagnostic.detail}</pre></details></section>}
  <p className="shortcut-count" role="status">{matching.length===0?t('noCommandsFound'):matching.length===1?t('oneCommandFound'):t('commandsFoundCount',matching.length)}</p>
  {!actions.length&&<p role="status">{t('loadingShortcuts')}</p>}
  {!!actions.length&&!matching.length&&<Button onClick={()=>{finishCapture();setFilters({query:'',categories:[]});searchInput.current?.focus()}}>{filters.query?t('clearSearch'):local('Limpar filtros','Clear filters')}</Button>}
  {[...groups].map(([category,entries])=><details key={category} data-shortcut-category={category} className="shortcut-group" open={openGroups.has(category)} onToggle={event=>{toggleGroup(category,event.currentTarget.open)}}>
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
        <small className="shortcut-condition" title={item.rule.when}>{shortcutContext(binding.scope,item.rule.when)}</small>
        {!action.readonly&&<div className="shortcut-row-actions"><MenuButton role="menu" label={action.row.label} buttonLabel={action.row.label} button="…" className="shortcut-actions">{close=><>
         {(['primary',item.disabled?'enable':'disable','remove'] as const).map(op=><MenuItem key={op} data-rule-action={op} onClick={()=>{close();void operate(action,item,op)}}>{t(({primary:'rulePrimary',enable:'ruleEnable',disable:'ruleDisable',remove:'remove'} as const)[op])}</MenuItem>)}
         <MenuItem data-rule-action="duplicate" onClick={event=>{close();openEditor(action,item,event.currentTarget.closest('[data-assignment-id]')?.querySelector<HTMLElement>('.shortcut-chip')??event.currentTarget,true)}}>{local('Duplicar','Duplicate')}</MenuItem>
         {action.items.length>1&&<>
          <MenuItem data-move="up" disabled={action.items.indexOf(item)===0} onClick={()=>{close();void reorder(action,item.id,action.items.indexOf(item)-1)}}>{local('Mover para cima','Move up')}</MenuItem>
          <MenuItem data-move="down" disabled={action.items.indexOf(item)===action.items.length-1} onClick={()=>{close();void reorder(action,item.id,action.items.indexOf(item)+1)}}>{local('Mover para baixo','Move down')}</MenuItem>
         </>}
         {action.rows.some(row=>row.defaultKey)&&<MenuItem data-rule-action="restore" onClick={()=>{close();void operate(action,item,'restore')}}>{t('restorePreference')}</MenuItem>}
         <MenuItem data-diagnose onClick={event=>{close();diagnose(action,item,event.currentTarget)}}>{t('shortcutDiagnostic')}</MenuItem>
        </>}</MenuButton></div>}
       </div>
      })}
      {!action.items.length&&<KeyChips value=""/>}
      {!action.readonly&&<div className="shortcut-row-actions shortcut-add-actions"><Button variant="ghost" data-add-shortcut onClick={event=>openEditor(action,undefined,event.currentTarget)}>{local('Adicionar atalho','Add shortcut')}</Button>{action.modified&&<IconButton icon="restore" data-restore-command title={t('restorePreference')} label={t('restorePreference')} onClick={()=>void operate(action,undefined,'restore')}/>}</div>}
     </div>
     {editing?.action.id===action.id&&draft&&<ShortcutEditor key={editing.item?.id??'new'} rule={draft} recovery={inline?recovery:stale?<Recovery><Notice tone="warn" actions={<CopyAction text={draft.key} label={t('copyShortcut')}/>}>
       <p role="alert" data-stale-shortcut>{t('shortcutSourceChanged')}</p></Notice></Recovery>:null} onChange={value=>{clear(!value.key);setDraft(value)}} valid={valid} changed={changed} busy={busy}
       shared={draft?.key?actions.filter(other=>other.id!==action.id&&other.items.some(item=>normalizeKey(item.rule.key)===normalizeKey(draft.key))&&!conflicts.some(conflict=>conflict.action.id===other.id)).map(other=>other.row.label):[]} conflicts={conflicts.map(({action,item})=>action.row.label+' ('+shortcutContext(action.row.scope,item.rule.when)+')')} problem={problem==='empty'&&!cleared?undefined:problem}
       onSave={()=>void save()} onReassign={()=>void save(true)} onCancel={()=>{if(operation?.busy)return;if(inline&&operation?.issue?.outcome!=='unknown')writes.dismiss();closeEditor()}} stale={stale} onRestore={editing.item&&editing.action.rows.some(row=>row.defaultKey)?()=>{void operate(action,editing.item,'restore')}:undefined}/>}
    </div>
   })}</div></section>)}
  </details>)}
  {restoreConflict&&<Dialog label={local('Conflito de atalhos','Shortcut conflict')} onClose={cancelRestore}>
   <h2>{local('Conflito de atalhos','Shortcut conflict')}</h2>
   <p>{t('shortcutAlreadyAssigned',restoreConflict.conflicts.map(({action,item})=>action.row.label+' · '+item.rule.key+' · '+shortcutContext(action.row.scope,item.rule.when)).join(', '))}</p>
   <p>{t('shortcutReassignTo',restoreConflict.change.label)}</p>
   {restoreIssue&&<RestoreIssue issue={restoreIssue} busy={operation?.busy} recover={()=>void confirmRestore()}/>}
   <DialogFooter>
    <Button data-cancel-restore disabled={operation?.busy} onClick={cancelRestore}>{t(restoreState==='unknown'?'close':'cancel')}</Button>
    <Button variant="primary" data-reassign-restore disabled={busy||!!restoreIssue} onClick={()=>void confirmRestore()}>{local('Reatribuir','Reassign')}</Button>
   </DialogFooter>
  </Dialog>}
  {pending&&editing&&<Dialog label={local('Alterações pendentes','Pending changes')} onClose={continueEditing}>
   <h2>{local('Salvar alterações do atalho?','Save shortcut changes?')}</h2>
   <p>{t('shortcutSwitchTo',editing.action.row.label,pending.action.row.label)}</p>
   {draft?.key&&<KeyChips value={draft.key}/>}
   {(pendingState==='invalid'||pendingState==='conflict')&&<p role="alert" data-pending-problem={pendingState}>
    {t(pendingState==='invalid'?'shortcutSwitchInvalid':'shortcutSwitchConflict')}
   </p>}
   {pendingIssue&&<PendingShortcutIssue issue={pendingIssue} busy={operation?.busy} recover={recoverSwitch}/>}
   <DialogFooter>
    <Button data-pending-continue disabled={operation?.busy} onClick={continueEditing}>{t(pendingState==='unknown'?'close':'shortcutContinueEdit')}</Button>
    <Button data-pending-discard disabled={operation?.busy||pendingState==='unknown'||pendingState==='changed'} onClick={discardAndSwitch}>{local('Descartar','Discard')}</Button>
    <Button data-pending-save variant="primary" disabled={busy||pendingState!=='ready'} onClick={()=>void save(false,pending)}>{t('save')}</Button>
   </DialogFooter>
  </Dialog>}
 </section>
}
