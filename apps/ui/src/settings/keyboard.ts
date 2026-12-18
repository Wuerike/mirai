import {useSyncExternalStore} from 'react'
import {profile,saveDocument} from './profile'
import {readConfig,editConfig} from '../../../../packages/contracts/src/jsonc'
import {validRule,effectiveRules,resolveKeys,normalizeKey,type Rule} from '../../../../packages/contracts/src/bindings'
import {conditionKeys,matchesWhen,type Context} from '../../../../packages/contracts/src/when'
import {ChordState} from '../../../../packages/contracts/src/chords'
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
export function commandRows(){return catalogCache??=[...appBindings(),...Array.from(sources.values()).flatMap(source=>source.rows)]}
function defaultRules(){return baseCache??=baseRules(commandRows())}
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
 return overrides[id]??platformKey(fallback)
}
function publish(next:Overrides){
 overrides=next
 for(const notify of subscribers)notify()
}

export async function writeRules(next:Rule[]){
 let text=profile().keys
 const original=readConfig(text,true) as unknown[]
 // Use the same ordered edit operation as concurrent JSONC merging.
 for(let i=original.length-1;i>=0;i--){
  const row=original[i]
  if(validRule(row)&&!next.some(r=>JSON.stringify(r)===JSON.stringify(row)))text=editConfig(text,[i],undefined)
 }
 for(const row of next)if(!original.some(r=>JSON.stringify(r)===JSON.stringify(row)))text=editConfig(text,[-1],row)
 return saveDocument('keys',text)
}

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

export async function modifyRule(row:Binding,action:string){
 const command=commandId(row.id)
 const rules=userRules()
 const meta=JSON.parse(localStorage.getItem('mirai.keyPresentation')??'{}')
 if(action==='primary')meta[command]={primary:effective(row)}
 else{
  const saved=rules.filter(r=>canonicalCommand(r.command)===command)
  const next=rules.filter(r=>canonicalCommand(r.command)!==command&&canonicalCommand(r.command)!=='-'+command)
  if(action==='enable')next.push(...(meta[command]?.saved??[]))
  else next.push({command:'-'+command,key:''})
  if(!await writeRules(next))return false
  meta[command]=action==='disable'?{saved}:undefined
 }
 localStorage.setItem('mirai.keyPresentation',JSON.stringify(meta))
 return true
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
  const value=custom[0]?.key??same?.key??assigned[0]?.key??''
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
  const rule=[...candidates].reverse().find(rule=>matchesWhen(rule.when,ctx))
  if(rule&&rule.key!==row.defaultKey)keys[row.command??'']=rule.key
  else if(!candidates.length&&row.defaultKey)keys[row.command??'']=''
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
 const available=rows.filter(row=>{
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
 if(row.sidebar){if(!event.repeat)toggleSidebar?.(row.sidebar,target);return true}
 if(row.tabNavigation!==undefined)return navigateTabs?.(row.tabNavigation,target)??false
 // Native default keyboard handling owns editor-specific semantics (selection,
 // suggestions, and plugin predicates). User rules invoke the registered command.
 if(!explicit&&normalizeKey(row.defaultKey)===normalizeKey(combo)&&row.scope!=='native')return false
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
export function startKeyboard(){
 refreshBindings()
 window.addEventListener('mirai-keys',refreshBindings)
 window.addEventListener('mirai-locale',()=>{catalogCache=undefined;baseCache=undefined;refreshBindings()})
 // Catalog loading stays off the first renderer paint, while each editor also
 // registers its commands when constructed.
 void import('./monacoBindings').then(module=>module.installMonacoBindings())
 void import('./markdownBindings').then(module=>module.installMarkdownBindings())
 void window.mirai?.menuBindings?.().then(items=>{
  registerShortcutRows('native',items.map(item=>({
   id:'native.'+item.role,scope:'native',command:item.role,label:item.label,
   defaultKey:item.accelerator?platformKey(item.accelerator):'',native:item.registered
  })),(_rule,row)=>{void window.mirai?.runMenuCommand?.(row.command!);return true})
 })
 window.addEventListener('keydown',event=>{
  const target=event.target
  if(!(target instanceof Element)||forwarded.has(event)||target.closest('[data-key-capture]'))return
  const combo=eventKey(event)
  if(!combo)return
  const terminal=target.closest('.xterm')
  const keys=sequence.next(combo,target)
  const {rule,pending,rows,ctx}=inspectShortcut(keys,target)
  const stop=()=>{event.preventDefault();event.stopImmediatePropagation()}
  if(pending){sequence.begin(keys,target);stop();return}
  if(rule){
   const candidates=rows.filter(row=>commandId(row.id)===rule.command)
   const row=candidates.find(row=>normalizeKey(row.defaultKey)===normalizeKey(rule.key))??candidates[0]
   const explicit=canonicalRules().some(item=>item.command===rule.command&&normalizeKey(item.key)===normalizeKey(rule.key)&&item.when===rule.when)
   if(row&&dispatchRule(rule,row,event,target,explicit)){stop();return}
  }else{
   // A removed assignment must not leak through to a legacy component handler.
   const old=resolveKeys(baseRules(rows),[],combo,ctx,new Set(rows.map(row=>commandId(row.id))))
   const removed=canonicalRules().some(rule=>rule.command==='-'+old.rule?.command&&(!rule.key||normalizeKey(rule.key)===normalizeKey(combo)))
   if(removed){stop();return}
  }
  if(event.key==='Tab'&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&!terminal&&!target.closest('.settings-detail,dialog[open],:popover-open'))event.preventDefault()
 },true)
 let ignored=false
 const focus=(target:Element|null)=>{
  if(target&&!target.closest('.settings-detail,.nav-group,dialog[open],:popover-open'))lastContext=contextFor(target,commandRows())
  syncMenuBindings(target)
  const next=!!target
  if(next!==ignored){ignored=next;void window.mirai?.ignoreMenuKeys?.(next)}
 }
 document.addEventListener('focusin',e=>focus(e.target instanceof Element?e.target:null))
 window.addEventListener('focus',()=>focus(document.activeElement))
 window.addEventListener('blur',()=>focus(null))
 focus(document.activeElement)
}
