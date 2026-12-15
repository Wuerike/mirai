import {useSyncExternalStore} from 'react'
import {appBindings,platformKey,reservedForMarkdown,scopes,type Binding,type Sidebar,type TabNavigation} from './keymap'

type Overrides=Record<string,string>
const storage='mirai.shortcuts.v1'
let overrides:Overrides={}
const subscribers=new Set<()=>void>()
export const bindings=()=>overrides
export function observeBindings(fn:()=>void){subscribers.add(fn);return ()=>{subscribers.delete(fn)}}
export const useBindings=()=>useSyncExternalStore(observeBindings,bindings)
export const effective=(binding:Binding)=>overrides[binding.id]??binding.defaultKey
export const shortcut=(id:string,fallback:string)=>overrides[id]??platformKey(fallback)
function publish(next:Overrides){
  overrides=next
  for(const notify of subscribers)notify()
}
export async function saveBindings(value:Overrides){
  const native=Object.fromEntries(Object.entries(value).filter(([id])=>id.startsWith('native.')).map(([id,key])=>[id.slice(7),key]))
  await window.mirai?.setMenuBindings?.(native)
  localStorage.setItem(storage,JSON.stringify(value))
  publish(value)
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
const forwarded=new WeakSet<Event>()
// Let editors handle their shortcuts first, including Monaco's Ctrl+K Ctrl+B sequence.
export function registerSidebarToggle(toggle:(side:Sidebar,source:Element)=>boolean){
  const sidebars=appBindings().filter(b=>b.sidebar)
  function onKeyDown(event:KeyboardEvent){
    const target=event.target
    if(event.defaultPrevented || forwarded.has(event) || !(target instanceof Element) ||
      target.closest('.xterm,[data-key-capture],dialog[open],:popover-open'))return
    const combo=eventKey(event)
    if(!combo)return
    const binding=sidebars.find(b=>effective(b)===combo)
    if(!binding?.sidebar || (reservedForMarkdown(binding,combo) && target.closest(scopes.markdown.selector)))return
    if(event.repeat || toggle(binding.sidebar,target))event.preventDefault()
  }
  window.addEventListener('keydown',onKeyDown)
  return ()=>window.removeEventListener('keydown',onKeyDown)
}
let navigateTabs:((navigation:TabNavigation,source:Element)=>boolean)|undefined
export function registerTabNavigation(navigate:(navigation:TabNavigation,source:Element)=>boolean){
  navigateTabs=navigate
  return ()=>{if(navigateTabs===navigate)navigateTabs=undefined}
}

export function startKeyboard(){
  const read=()=>{try{
    const saved=JSON.parse(localStorage.getItem(storage)??'{}')
    publish(Object.fromEntries(Object.entries(saved).filter(([,v])=>typeof v==='string')) as Overrides)
  }catch{publish({})}}
  read()
  window.addEventListener('storage',e=>{if(e.key===storage||e.key===null)read()})
  const defaultRows=appBindings()
  const directBindings=defaultRows.filter(b=>b.sidebar||b.id==='app.close')
  const forwardedRows=defaultRows.filter(b=>!directBindings.includes(b)&&b.id!=='wrap.toggle')
  const terminalTabBindings=defaultRows.filter(b=>b.id==='app.tabNext'||b.id==='app.tabPrevious'||b.id==='app.reopen')
  const tabShortcuts=new Map(defaultRows.flatMap(binding=>binding.tabNavigation===undefined ? [] : [[binding.defaultKey,binding.tabNavigation] as const]))
  window.addEventListener('keydown',event=>{
    const target=event.target
    if(!(target instanceof Element)||forwarded.has(event))return
    const terminal=target.closest('.xterm')
    // Cancel browser focus traversal only. Editors and suggestion lists still receive the key.
    if(event.key==='Tab' && !event.ctrlKey && !event.altKey && !event.metaKey && !terminal)event.preventDefault()
    if(target.closest('[data-key-capture]'))return
    const combo=eventKey(event)
    if(!combo)return
    // Handle tab switching and reopening before xterm sends the keys to the shell.
    if(terminal && !terminalTabBindings.some(b=>effective(b)===combo))return
    if(directBindings.some(b=>effective(b)===combo))return
    const changed=forwardedRows.filter(b=>b.id in overrides&&target.closest(scopes[b.scope].selector))
    const binding=changed.find(b=>effective(b)===combo)
    const replaced=changed.some(b=>b.defaultKey===combo)
    const navigation=binding ? binding.tabNavigation : replaced ? undefined : tabShortcuts.get(combo)
    if(navigation!==undefined){
      if(target.closest('dialog[open],:popover-open') || !target.closest(scopes.app.selector) || !navigateTabs?.(navigation,target))return
      event.preventDefault();event.stopImmediatePropagation()
      return
    }
    if(!binding&&!replaced)return
    event.preventDefault();event.stopImmediatePropagation()
    if(binding){
      const original=asKeyboardEvent(binding.defaultKey)
      forwarded.add(original)
      if(target.dispatchEvent(original))browserAction(binding,target)
    }
  },true)
  let ignored=false
  const focus=(target:Element|null)=>{
    const next=!!target?.closest('.xterm,[data-key-capture]')
    if(next!==ignored){ignored=next;void window.mirai?.ignoreMenuKeys?.(next)}
  }
  document.addEventListener('focusin',e=>focus(e.target instanceof Element?e.target:null))
  document.addEventListener('focusout',e=>focus(e.relatedTarget instanceof Element?e.relatedTarget:null))
}
