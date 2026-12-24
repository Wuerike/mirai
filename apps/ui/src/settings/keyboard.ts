import {useSyncExternalStore} from 'react'
import {profile,saveDocument,savePreferencePair,observeProfile} from './profile'
import {readConfig,editConfig} from '../../../../packages/contracts/src/jsonc'
import {validRule,effectiveRules,resolveKeys,normalizeKey,assignmentId,sameAssignment,presentAssignments,primaryAssignment,type KeyPresentation,type Rule,type Assignment} from '../../../../packages/contracts/src/bindings'
import {conditionKeys,matchesWhen,type Context} from '../../../../packages/contracts/src/when'
import {diffRules,mergeDocuments} from '../../../../packages/contracts/src/merge'
import {ChordState,GuidedChord} from '../../../../packages/contracts/src/chords'
import {appBindings,baseRules,commandId,platformKey,scopes,type Binding,type Scope,type Sidebar,type TabNavigation} from './keymap'

type Overrides=Record<string,string>
type Execute=(rule:Rule,row:Binding,target:Element)=>boolean
type ContextProvider=(target:Element,keys:string[])=>Context
const storage='mirai.shortcuts.v1'
let overrides:Overrides={}
let cache='',cached:Rule[]=[]
let canonicalCache:Rule[]|undefined,canonicalSource:Rule[]|undefined
let catalogCache:Binding[]|undefined,baseCache:Rule[]|undefined
let contextNames:string[]=[]
const subscribers=new Set<()=>void>()
const sources=new Map<string,{rows:Binding[],execute?:Execute,context?:ContextProvider}>()
const sequence=new ChordState()
const guidedSequence=new GuidedChord<Element>()
type GuidedMenu={open:(origin:Element)=>void;choose:(id:string)=>void}
const guidedMenus=new Map<HTMLElement,GuidedMenu>()
export function registerGuidedMenu(menu:HTMLElement,actions:GuidedMenu){
 guidedMenus.set(menu,actions)
 return ()=>{guidedMenus.delete(menu)}
}
export function cancelGuidedMenu(){guidedSequence.cancel()}
function guidedMenu(target:Element){
 const pane=target.closest<HTMLElement>('[data-pane]')?.dataset.pane
 const strip=[...document.querySelectorAll<HTMLElement>('.workspace-tabs')].find(strip=>pane?strip.dataset.pane===pane:strip.dataset.focused==='true')
 const menu=strip?.querySelector<HTMLElement>('.new-tab-menu')
 const actions=menu&&guidedMenus.get(menu)
 return menu&&actions?{menu,actions}:undefined
}
export function guidedMenuKey(id:string,origin:Element){
 const {ctx,available}=contextFor(origin,commandRows())
 const command=commandId(id),known=new Set(available.map(row=>commandId(row.id)))
 const candidates=assignments(command).filter(item=>!item.disabled&&resolveKeys(defaultRules(),canonicalRules(),item.rule.key,ctx,known).rule?.command===command)
 return primaryAssignment(candidates,keyPresentation()[command],ctx)?.rule.key??''
}
let toggleSidebar:((side:Sidebar,target:Element)=>boolean)|undefined
let navigateTabs:((navigation:TabNavigation,source:Element)=>boolean)|undefined
const forwarded=new WeakSet<Event>()
let forwarding=false
let lastContext:ReturnType<typeof contextFor>|undefined

export function userRules(){
 if(cache!==profile().keys){
  cache=profile().keys
  cached=(readConfig(cache,true) as unknown[]).filter(validRule)
 }
 return cached
}
export function canonicalCommand(command:string){
 const removal=command.startsWith('-')?'-':''
 const id=command.slice(removal.length)
 if(id.startsWith('mirai.')){
  const legacy=id.slice(6)
  return removal+commandId(legacy)
 }
 return command
}
export function canonicalRules(rules=userRules()){
 if(rules===canonicalSource&&canonicalCache)return canonicalCache
 canonicalSource=rules
 canonicalCache=rules.map(rule=>({...rule,command:canonicalCommand(rule.command),key:platformKey(rule.key)}))
 return canonicalCache
}
export function shortcutCatalogReady(){return sources.has('monaco')&&sources.has('markdown')&&(!window.mirai?.menuBindings||sources.has('native'))}
export function commandRows(){
 catalogCache??=[...appBindings(),...Array.from(sources.values()).flatMap(source=>source.rows)]
 return catalogCache
}
function defaultRules(){baseCache??=baseRules(commandRows());return baseCache}
export function registerShortcutRows(source:string,rows:Binding[],execute?:Execute,context?:ContextProvider){
 sources.set(source,{rows,execute,context})
 catalogCache=undefined;baseCache=undefined
 refreshBindings()
}
export function resolvedRules(rows=commandRows()){return effectiveRules(rows===commandRows()?defaultRules():baseRules(rows),canonicalRules())}
export const bindings=()=>overrides
export function observeBindings(fn:()=>void){subscribers.add(fn);return ()=>{subscribers.delete(fn)}}
export const useBindings=()=>useSyncExternalStore(observeBindings,bindings)
export const effective=(binding:Binding)=>overrides[binding.id]??binding.defaultKey
export function shortcut(id:string,fallback:string){
 if(forwarding)return platformKey(fallback)
 const command=commandId(id),meta=keyPresentation()[command]
 if(meta?.primary&&lastContext){
  const active=primaryAssignment(assignments(command),meta,lastContext.ctx)
  if(active)return active.rule.key
  const row=commandRows().find(item=>item.id===id)
  const standard=assignments(command).find(item=>!item.disabled&&normalizeKey(item.rule.key)===normalizeKey(row?.defaultKey??fallback))
  return standard?.rule.key??''
 }
 return overrides[id]??platformKey(fallback)
}
function publish(next:Overrides){
 overrides=next
 for(const notify of subscribers)notify()
}

export async function writeRules(next:Rule[]){return saveDocument('keys',ruleText(next))}

export async function saveBindings(value:Overrides){
 const rows=commandRows()
 const changed=new Set([...Object.keys(value),...Object.keys(overrides)].filter(id=>value[id]!==overrides[id]))
 let next=userRules()
 for(const id of changed){
  const row=rows.find(item=>item.id===id)
  if(!row)continue
  const command=commandId(id)
  next=next.filter(r=>canonicalCommand(r.command)!==command&&canonicalCommand(r.command)!=='-'+command)
  const key=value[id]
  if(key!==undefined&&key!==row.defaultKey){
   if(row.defaultKey)next.push({command:'-'+command,key:row.defaultKey})
   if(key)next.push({command,key})
  }
 }
 if(!await writeRules(next))throw Error('Não foi possível salvar os atalhos')
}

export const presentationKey='mirai.keybindingsPresentation'
export function keyPresentation():KeyPresentation{
 const value=profile().values[presentationKey]
 return value&&typeof value==='object'&&!Array.isArray(value)?value as KeyPresentation:{}
}
export function assignments(command:string){
 const rules=resolvedRules().filter(rule=>rule.command===command)
 return presentAssignments(rules,keyPresentation()[command])
}
export function actionModified(command:string){
 const meta=keyPresentation()[command]
 return !!(meta?.primary||meta?.order?.length||meta?.disabled?.length||meta?.unassigned||canonicalRules().some(rule=>rule.command===command||rule.command==='-'+command))
}
export function knownCommands(){return new Set(commandRows().map(row=>commandId(row.id)))}
export function ruleText(next:Rule[]){
 const text=profile().keys
 const original=readConfig(text,true) as unknown[]
 const indices=original.flatMap((rule,index)=>validRule(rule)?[index]:[])
 const desired=[...original]
 for(const edit of diffRules(original.filter(validRule),next).reverse()){
  if(edit.end-edit.start===edit.values.length){
   for(let i=0;i<edit.values.length;i++)desired[indices[edit.start+i]]=edit.values[i]
  }else{
   const start=indices[edit.start]??desired.length
   for(let i=edit.end-1;i>=edit.start;i--)desired.splice(indices[i],1)
   desired.splice(start,0,...edit.values)
  }
 }
 return mergeDocuments('keys',text,JSON.stringify(desired),text).text
}
export function resetShortcutText(commands:Set<string>){
 const next=userRules().filter(rule=>!commands.has(canonicalCommand(rule.command).replace(/^-/,'')))
 const meta={...keyPresentation()}
 for(const command of commands)delete meta[command]
 return {keys:ruleText(next),settings:editConfig(profile().settings,[presentationKey],Object.keys(meta).length?meta:undefined)}
}
export function defaultForAssignment(command:string,item:Assignment){
 const defaults=defaultRules().filter(rule=>rule.command===command)
 const origin=keyPresentation()[command]?.origins?.[item.id]
 return defaults.find(rule=>assignmentId(rule)===origin)||defaults.find(rule=>sameAssignment(rule,item.rule))||defaults.find(rule=>rule.when===item.rule.when)||defaults.find(rule=>normalizeKey(rule.key)===normalizeKey(item.rule.key))||defaults[0]
}
export type RuleAction='primary'|'disable'|'enable'|'remove'|'restore'|'add'|'edit'|'reorder'
export async function changeAssignment(command:string,action:RuleAction,item?:Assignment,replacement?:Rule,order?:string[],reassign?:Assignment[]){
 const raw=userRules()
 let next=[...raw]
 const meta={...keyPresentation()}
 const previous=meta[command]??{}
 let state={...previous,origins:{...previous.origins},disabled:[...(previous.disabled??[])]}
 const remove=(target:Assignment)=>{
  if(target.disabled){
   state.disabled=state.disabled.filter(rule=>assignmentId(rule)!==target.id)
   return
  }
  const existing=next.findIndex(rule=>assignmentId(canonicalRules([rule])[0])===target.id)
  if(existing>=0)next.splice(existing,1)
  else next.push({command:'-'+target.rule.command,key:target.rule.key,when:target.rule.when})
 }
 if(action==='primary'&&item)state.primary=item.id
 else if(action==='reorder'&&order)state.order=order
 else if(action==='restore'&&!item){
  next=next.filter(rule=>canonicalCommand(rule.command).replace(/^-/,'')!==command)
  state={origins:{},disabled:[]}
 }else if(action==='restore'&&item){
  remove(item)
  const defaultRule=defaultForAssignment(command,item)
  delete state.origins[item.id]
  if(defaultRule){
   if(state.primary===item.id)state.primary=assignmentId(defaultRule)
   if(state.order)state.order=state.order.map(id=>id===item.id?assignmentId(defaultRule):id)
   next=next.filter(rule=>canonicalCommand(rule.command)!=='-'+command||!!rule.key&&(normalizeKey(rule.key)!==normalizeKey(defaultRule.key)||rule.when!==undefined&&rule.when!==defaultRule.when))
  }
  state.unassigned=false
 }else if(action==='enable'&&item){
  state.disabled=state.disabled.filter(rule=>assignmentId(rule)!==item.id)
  const standard=defaultRules().some(rule=>assignmentId(rule)===item.id)
  next=next.filter(rule=>canonicalCommand(rule.command)!=='-'+command||!rule.key||normalizeKey(rule.key)!==normalizeKey(item.rule.key)||rule.when!==undefined&&rule.when!==item.rule.when)
  if(!standard||next.some(rule=>canonicalCommand(rule.command)==='-'+command&&!rule.key))next.push(item.rule)
  state.unassigned=false
 }else if(action==='disable'&&item){
  remove(item);state.disabled.push(item.rule)
 }else if(action==='remove'&&item){
  remove(item)
  delete state.origins[item.id]
  if(assignments(command).filter(assignment=>assignment.id!==item.id).length===0){
   next=next.filter(rule=>canonicalCommand(rule.command)!==command&&canonicalCommand(rule.command)!=='-'+command)
   next.push({command:'-'+command,key:''});state.unassigned=true
  }
 }else if(replacement&&(action==='add'||action==='edit')){
  const id=assignmentId(replacement)
  if(assignments(command).some(assignment=>sameAssignment(assignment.rule,replacement)&&assignment.id!==item?.id))return false
  let index=-1
  if(item&&!item.disabled)index=next.findIndex(rule=>assignmentId(canonicalRules([rule])[0])===item.id)
  if(item&&index<0)remove(item)
  // A command without assignments still suppresses new defaults. Explicit
  // additions are evaluated after the removal rule.
  const standard=defaultRules().find(rule=>assignmentId(rule)===id)
  if(item?.disabled&&action==='edit'){
   state.disabled.push(replacement)
  }else if(standard&&!next.some(rule=>canonicalCommand(rule.command)==='-'+command&&!rule.key)){
   if(index>=0)next.splice(index,1)
   next=next.filter(rule=>canonicalCommand(rule.command)!=='-'+command||normalizeKey(rule.key)!==normalizeKey(standard.key)||rule.when!==undefined&&rule.when!==standard.when)
  }else if(index>=0)next[index]=replacement
  else next.push(replacement)
  if(!item?.disabled||action!=='edit')state.unassigned=false
  if(item&&action==='edit'){
   const origin=state.origins[item.id]??(defaultRules().some(rule=>assignmentId(rule)===item.id)?item.id:undefined)
   delete state.origins[item.id]
   if(origin&&origin!==id)state.origins[id]=origin
  }
  if(item?.id===state.primary)state.primary=id
  if(state.order&&item)state.order=state.order.map(value=>value===item.id?id:value)
 }
 const removed=new Set((reassign??[]).map(item=>item.id))
 for(const conflict of reassign??[]){
  const rival=next.findIndex(rule=>assignmentId(canonicalRules([rule])[0])===conflict.id)
  if(rival>=0)next.splice(rival,1)
  else next.push({command:'-'+conflict.rule.command,key:conflict.rule.key,when:conflict.rule.when})
  if(assignments(conflict.rule.command).every(item=>removed.has(item.id))){
   next=next.filter(rule=>canonicalCommand(rule.command)!=='-'+conflict.rule.command)
   next.push({command:'-'+conflict.rule.command,key:''})
   meta[conflict.rule.command]={...meta[conflict.rule.command],unassigned:true}
  }
 }
 if(!Object.keys(state.origins).length)delete (state as {origins?:Record<string,string>}).origins
 if(!state.disabled.length)delete (state as {disabled?:Rule[]}).disabled
 if(!state.primary&&!state.order?.length&&!state.disabled?.length&&!state.unassigned&&!state.origins)delete meta[command]
 else meta[command]=state
 const settings=editConfig(profile().settings,[presentationKey],Object.keys(meta).length?meta:undefined)
 return savePreferencePair({settings,keys:ruleText(next)})
}
export async function modifyRule(row:Binding,action:string){
 const command=commandId(row.id),items=assignments(command)
 const item=items.find(assignment=>normalizeKey(assignment.rule.key)===normalizeKey(effective(row)))??items[0]
 if(action==='enable')return changeAssignment(command,'enable',items.find(assignment=>assignment.disabled))
 if(!item)return false
 return changeAssignment(command,action as RuleAction,item)
}
function refreshBindings(){
 const rows=commandRows(),rules=resolvedRules(rows),explicit=canonicalRules()
 contextNames=[...new Set([...defaultRules(),...explicit].flatMap(rule=>conditionKeys(rule.when)??[]))]
 const next:Overrides={}
 for(const row of rows){
  const command=commandId(row.id)
  const assigned=rules.filter(rule=>rule.command===command)
  const custom=assigned.filter(rule=>explicit.some(item=>item.command===rule.command&&normalizeKey(item.key)===normalizeKey(rule.key)&&item.when===rule.when))
  const same=assigned.find(rule=>normalizeKey(rule.key)===normalizeKey(row.defaultKey))
  const primary=primaryAssignment(presentAssignments(assigned,keyPresentation()[command]),keyPresentation()[command])
  const value=(keyPresentation()[command]?.primary?primary?.rule.key:undefined)??custom[0]?.key??same?.key??assigned[0]?.key??''
  if(value!==row.defaultKey)next[row.id]=value
 }
 publish(next)
 if(typeof document!=='undefined')syncMenuBindings(document.activeElement)
 if(typeof localStorage!=='undefined')localStorage.setItem(storage,JSON.stringify(next))
}
let menuSignature=''
function syncMenuBindings(target:Element|null){
 const native=sources.get('native')?.rows
 if(!native)return
 const rows=commandRows()
 const ctx=target?contextFor(target,rows).ctx:{}
 const rules=resolvedRules(rows)
 const keys:Record<string,string>={}
 for(const row of native){
  const candidates=rules.filter(rule=>rule.command===commandId(row.id)&&rule.key&&!rule.key.includes(' '))
  const command=commandId(row.id)
  const rule=primaryAssignment(presentAssignments(candidates,keyPresentation()[command]),keyPresentation()[command],ctx)?.rule
  if(rule&&rule.key!==row.defaultKey)keys[row.command??'']=rule.key
  else if(!rule&&row.defaultKey)keys[row.command??'']=''
 }
 const signature=JSON.stringify(keys)
 if(signature===menuSignature)return
 menuSignature=signature
 void window.mirai?.setMenuBindings?.(keys)
}
function contextFor(target:Element,rows:Binding[]){
 const terminal=!!target.closest('.xterm'),modal=!!target.closest('dialog[open],:popover-open')
 const ctx:Context={
  'mirai.markdownFocus':!!target.closest('.md-document'),markdownFocus:!!target.closest('.md-document'),
  editorTextFocus:!!target.closest('.monaco-editor,.md-document'),editorFocus:!!target.closest('.monaco-editor,.md-document'),
  editorReadonly:!!target.closest('[aria-readonly=true],[contenteditable=false].md-document'),
  terminalFocus:terminal,inputFocus:!!target.closest('input,textarea,[contenteditable=true]'),
  filesExplorerFocus:!!target.closest('.right-sidebar'),editorLangId:target.closest('[data-mode-id]')?.getAttribute('data-mode-id')??'',
  'mirai.menuVisible':!!target.closest(':popover-open'),'mirai.dialogVisible':!!target.closest('dialog[open]'),
 }
 for(const [scope,definition] of Object.entries(scopes)){
  ctx['mirai.scope.'+scope]=!!target.closest(definition.selector)&&(!(terminal||modal)||!['app','native'].includes(scope))
 }
 for(const source of sources.values())if(source.context)Object.assign(ctx,source.context(target,contextNames))
 ctx['mirai.scope.creation']=!!guidedMenu(target)&&!modal&&!document.querySelector('dialog[open]')
 const available=rows.filter(row=>{
  if(row.scope==='creation')return !!ctx['mirai.scope.creation']
  if(terminal)return row.scope==='terminal'||['app.tabNext','app.tabPrevious','app.reopen'].includes(row.id)
  if(modal&&['app','native'].includes(row.scope))return false
  return !!ctx['mirai.scope.'+row.scope]
 })
 // Context definitions are available even when false, so unsupported keys
 // remain distinguishable from supported but inactive contexts.
 return {ctx,available}
}
export function inspectShortcut(key:string,target:Element){
 const rows=commandRows(),{ctx,available}=contextFor(target,rows)
 const known=new Set(available.map(row=>commandId(row.id)))
 const result=resolveKeys(defaultRules(),canonicalRules(),key,ctx,known)
 return {...result,ctx,rows:available}
}
export function diagnoseShortcut(key:string,target:Element){
 const rows=commandRows(),{ctx,available}=lastContext??contextFor(target,rows)
 const result=resolveKeys(defaultRules(),canonicalRules(),key,ctx,new Set(available.map(row=>commandId(row.id))))
 return {...result,ctx,rows:available}
}
export function registerSidebarToggle(toggle:(side:Sidebar,source:Element)=>boolean){
 toggleSidebar=toggle
 return ()=>{if(toggleSidebar===toggle)toggleSidebar=undefined}
}
export function registerTabNavigation(navigate:(navigation:TabNavigation,source:Element)=>boolean){
 navigateTabs=navigate
 return ()=>{if(navigateTabs===navigate)navigateTabs=undefined}
}
export function eventKey(event:KeyboardEvent){
  if(event.isComposing||event.keyCode===229||['Shift','Control','Alt','Meta','Dead','Unidentified'].includes(event.key))return ''
  let key=event.key===' '?'Space':event.key
  if(/^Key[A-Z]$/.test(event.code)&&event.key.length===1&&/[a-z]/i.test(event.key))key=event.code.slice(3)
  if(/^Digit\d$/.test(event.code))key=event.code.slice(5)
  const mods=[event.ctrlKey&&'Ctrl',event.altKey&&'Alt',event.shiftKey&&'Shift',event.metaKey&&'Cmd'].filter(Boolean)
  return platformKey([...mods,key].join('+'))
}
export function asKeyboardEvent(chord:string){
  const parts=chord.split('+'),name=parts.pop()||'+'
  const names:Record<string,string>={Up:'ArrowUp',Down:'ArrowDown',Left:'ArrowLeft',Right:'ArrowRight',Space:' '}
  const key=names[name]??(name.length===1&&!parts.includes('Shift')?name.toLowerCase():name)
  const numbers:Record<string,number>={Escape:27,Enter:13,Tab:9,Backspace:8,Delete:46,Home:36,End:35,Left:37,Up:38,Right:39,Down:40,Space:32,ContextMenu:93}
  const keyCode=numbers[name]??(/^F\d+$/.test(name)?111+Number(name.slice(1)):name.toUpperCase().charCodeAt(0))
  const code=/^[A-Z]$/.test(name)?'Key'+name:/^\d$/.test(name)?'Digit'+name:key
  return new KeyboardEvent('keydown',{key,code,keyCode,which:keyCode,ctrlKey:parts.includes('Ctrl'),shiftKey:parts.includes('Shift'),
    altKey:parts.includes('Alt'),metaKey:parts.includes('Cmd'),bubbles:true,cancelable:true,composed:true})
}
function browserAction(b:Binding,target:Element){
  if(b.id.endsWith('.newline')&&target instanceof HTMLTextAreaElement){document.execCommand('insertText',false,'\n');return}
  if(b.id==='rename.confirm'){target.closest('form')?.requestSubmit();return}
  if(b.scope==='menu'){
    if(b.id.startsWith('menu.choose')){target.closest('button')?.click();return}
    if(b.id==='menu.close'){target.closest<HTMLElement>('[popover]')?.hidePopover();return}
  }
  if(b.id==='dialog.close'){
    const dialog=target.closest('dialog')
    if(dialog?.dispatchEvent(new Event('cancel',{cancelable:true})))dialog.close()
  }
}

function dispatchRule(rule:Rule,row:Binding,event:KeyboardEvent,target:Element,explicit:boolean){
 const combo=eventKey(event)
 if(row.id==='item.rename'){
  const button=target.closest('.nav-activity-row,.session-row')?.querySelector<HTMLButtonElement>('[data-rename-item]:not(:disabled)')
  if(button){if(!event.repeat)button.click();return true}
 }
 if(row.guided){
  const guided=guidedMenu(target)
  if(!guided)return false
  if(!event.repeat)guided.actions.choose(row.id)
  return true
 }
 if(row.id==='app.resetLayout'){
  const reset=document.querySelector<HTMLButtonElement>('[data-reset-layout]:enabled')
  if(!reset)return false
  if(!event.repeat)reset.click()
  return true
 }
 if(row.sidebar){if(!event.repeat)toggleSidebar?.(row.sidebar,target);return true}
 if(row.tabNavigation!==undefined)return navigateTabs?.(row.tabNavigation,target)??false
 // Native default keyboard handling owns editor-specific semantics (selection,
 // suggestions, and plugin predicates). User rules invoke the registered command.
 if(row.scope==='monaco'&&rule.command==='editor.action.selectAll')return sources.get('monaco')?.execute?.(rule,row,target)??false
 if(!explicit&&normalizeKey(row.defaultKey)===normalizeKey(combo)&&(row.scope!=='native'||['selectall','copy','cut','paste','undo','redo','delete'].includes(row.command??'')))return false
 if(row.id==='wrap.toggle'&&normalizeKey(rule.key)===normalizeKey(combo))return false
 const source=Array.from(sources.values()).find(item=>item.rows.includes(row))
 if(source?.execute)return source.execute(rule,row,target)
 if(!row.defaultKey)return false
 const original=asKeyboardEvent(row.defaultKey)
 forwarded.add(original)
 forwarding=true
 try{if(target.dispatchEvent(original))browserAction(row,target)}
 finally{forwarding=false}
 return true
}
function loadNativeRows(){
 void window.mirai?.menuBindings?.().then(items=>{
  registerShortcutRows('native',items.map(item=>({
   id:'native.'+item.role,scope:'native',command:item.role,label:item.label,
   defaultKey:item.accelerator?platformKey(item.accelerator):'',native:item.registered
  })),(_rule,row)=>{void window.mirai?.runMenuCommand?.(row.command!);return true})
 })
}
export function startKeyboard(){
 refreshBindings()
 try{
  const old=JSON.parse(localStorage.getItem('mirai.keyPresentation')??'{}') as Record<string,{primary?:string;saved?:Rule[]}>
  if(Object.keys(old).length&&!Object.keys(keyPresentation()).length){
   const meta:KeyPresentation={}
   for(const [command,value] of Object.entries(old)){
    const rule=resolvedRules().find(rule=>rule.command===command&&normalizeKey(rule.key)===normalizeKey(value.primary??''))
    meta[command]={primary:rule?assignmentId(rule):undefined,disabled:value.saved}
   }
   void savePreferencePair({settings:editConfig(profile().settings,[presentationKey],meta),keys:profile().keys}).then(ok=>{if(ok)localStorage.removeItem('mirai.keyPresentation')})
  }
 }catch{/* Invalid legacy metadata is ignored. */}
 window.addEventListener('mirai-keys',refreshBindings)
 let presentationRevision=profile().values[presentationKey]
 observeProfile(()=>{const next=profile().values[presentationKey];if(next!==presentationRevision){presentationRevision=next;refreshBindings()}})
 window.addEventListener('mirai-locale',()=>{catalogCache=undefined;baseCache=undefined;refreshBindings();loadNativeRows()})
 loadNativeRows()
 window.addEventListener('keydown',event=>{
  const target=event.target
  if(!(target instanceof Element)||forwarded.has(event)||target.closest('[data-key-capture]'))return
  if(target instanceof HTMLSelectElement&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&['Home','End','ArrowUp','ArrowDown','PageUp','PageDown','Enter',' '].includes(event.key))return
  const combo=eventKey(event)
  if(!combo)return
  const terminal=target.closest('.xterm')
  const stop=()=>{event.preventDefault();event.stopImmediatePropagation()}
  const menu=document.querySelector<HTMLElement>('.new-tab-menu:popover-open')
  if(menu&&normalizeKey(combo)==='escape'){
   guidedSequence.cancel();menu.hidePopover();stop();return
  }
  const keys=sequence.next(combo,target)
  const guided=guidedSequence.resolve(defaultRules(),canonicalRules(),combo,target)
  if(!guided&&menu&&(menu.contains(target)||target===menu.previousElementSibling)){
   const options=[...menu.querySelectorAll<HTMLButtonElement>('button[data-shortcut]:not(:disabled)')]
     .filter(button=>button.dataset.shortcut&&normalizeKey(button.dataset.shortcut)===normalizeKey(combo))
   if(options.length===1){
    guidedSequence.cancel()
    if(!event.repeat)options[0].click()
    stop();return
   }
  }
  const origin=guided?.origin??target
  const inspected=inspectShortcut(keys,origin)
  const {rows,ctx}=inspected
  const {rule,pending,candidates}=guided??inspected
  if(ctx['mirai.scope.app']||ctx.terminalFocus||ctx.editorTextFocus||ctx.filesExplorerFocus){lastContext={ctx,available:rows}}
  if(pending){
   if(!guided){
    const winner=candidates.find(candidate=>candidate.active)?.rule
    const row=rows.find(row=>commandId(row.id)===winner?.command)
    const open=row?.guided?guidedMenu(target):undefined
    if(open){
     const {menu,actions}=open
     actions.open(target)
     guidedSequence.begin(keys,target,ctx,new Set(rows.map(row=>commandId(row.id))),focus=>menu.contains(focus),()=>menu.isConnected&&menu.matches(':popover-open'))
    }
    else sequence.begin(keys,target)
   }
   stop();return
  }
  if(rule){
   const candidates=rows.filter(row=>commandId(row.id)===rule.command)
   const row=candidates.find(row=>normalizeKey(row.defaultKey)===normalizeKey(rule.key))??candidates[0]
   const explicit=canonicalRules().some(item=>item.command===rule.command&&normalizeKey(item.key)===normalizeKey(rule.key)&&item.when===rule.when)
   if(row&&dispatchRule(rule,row,event,origin,explicit)){stop();return}
  }else{
   // A removed assignment must not leak through to a legacy component handler.
   const old=resolveKeys(baseRules(rows),[],combo,ctx,new Set(rows.map(row=>commandId(row.id))))
   const removed=canonicalRules().some(rule=>rule.command==='-'+old.rule?.command&&(!rule.key||normalizeKey(rule.key)===normalizeKey(combo)))
   if(removed){stop();return}
  }
  if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==='a'&&!terminal&&!target.closest('.chat-view,input,textarea,[contenteditable=true],.monaco-editor,.tree-rows'))event.preventDefault()
  if(event.key==='Tab'&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&!terminal&&!target.closest('.chat-composer,.title-suggestion,.session-rename,.settings-detail,.settings-navigation,.window-titlebar,dialog[open],:popover-open'))event.preventDefault()
 },true)
 let ignored=false
 const focus=(target:Element|null)=>{
  if(target&&!target.closest('.settings-detail,.nav-group,.activity-rail,.window-titlebar,dialog[open],:popover-open')){
   const context=contextFor(target,commandRows())
   if(context.ctx['mirai.scope.app']||context.ctx.terminalFocus||context.ctx.editorTextFocus||context.ctx.filesExplorerFocus){lastContext=context;if(Object.values(keyPresentation()).some(meta=>meta.primary))publish({...overrides})}
  }
  syncMenuBindings(target)
  const next=!!target
  if(next!==ignored){ignored=next;void window.mirai?.ignoreMenuKeys?.(next)}
 }
 document.addEventListener('focusin',e=>focus(e.target instanceof Element?e.target:null))
 window.addEventListener('focus',()=>focus(document.activeElement))
 window.addEventListener('blur',()=>focus(null))
 focus(document.activeElement)
}
