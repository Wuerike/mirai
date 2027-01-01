import {foldBindings} from './foldBindings'
import {foldCodeLevel} from '../files/codeFolding'
import { monaco } from '../files/monaco'
import { registerShortcutRows } from './keyboard'
import { IContextKeyService } from 'monaco-editor/esm/vs/platform/contextkey/common/contextkey.js'
import type {Context} from '../../../../packages/contracts/src/when'
import { StandaloneServices } from 'monaco-editor/esm/vs/editor/standalone/browser/standaloneServices.js'
import { IKeybindingService } from 'monaco-editor/esm/vs/platform/keybinding/common/keybinding.js'
import { EditorExtensionsRegistry } from 'monaco-editor/esm/vs/editor/browser/editorExtensions.js'
import { platformKey,type Binding } from './keymap'

function originalBindings():Binding[]{
  const labels=new Map(EditorExtensionsRegistry.getEditorActions().map(a=>[a.id,typeof a.label==='string'?a.label:a.label?.value]))
  const entries=new Map<string,Binding>()
  for(const rule of StandaloneServices.get(IKeybindingService).getKeybindings()){
    const key=rule.resolvedKeybinding?.getUserSettingsLabel()
    if(!rule.isDefault || !key || !rule.command)continue
    const command=rule.command,when=rule.when?.serialize(),id=['monaco',command,key,when??''].join(':')
    entries.set(id,{id,command,scope:'monaco',when,defaultKey:platformKey(key),label:labels.get(command)??command})
  }
  for(const [command,label] of labels)if(![...entries.values()].some(row=>row.command===command)){
    const id='monaco:'+command+'::'
    entries.set(id,{id,command,scope:'monaco',defaultKey:'',label:label??command})
  }
  if(![...entries.values()].some(row=>row.command==='cursorMove'))entries.set('monaco:cursorMove::',{id:'monaco:cursorMove::',command:'cursorMove',scope:'monaco',defaultKey:'',label:'cursorMove'})
  const rows=[...entries.values()]
  for(const binding of foldBindings('monaco',9)){
    if(!rows.some(row=>row.command===binding.command&&row.defaultKey===binding.defaultKey))rows.push(binding)
  }
  return rows
}

let defaults:Binding[]|undefined
export function monacoBindings(){defaults??=originalBindings();return defaults}
let active=false
export function installMonacoBindings(){
 if(active)return
 active=true
 registerShortcutRows('monaco',monacoBindings(),(rule,_row,target)=>{
  const editor=monaco.editor.getEditors().find(item=>item.getDomNode()?.contains(target))
  if(!editor)return false
  if(rule.command==='editor.action.selectAll'){const model=editor.getModel();if(model)editor.setSelection(model.getFullModelRange())}
  else if(/^editor\.foldLevel[1-9]$/.test(rule.command))void foldCodeLevel(editor,Number(rule.command.at(-1)))
  else editor.trigger('keyboard',rule.command,rule.args)
  return true
 },(target,keys)=>{
  if(!target.closest('.monaco-editor'))return {}
  const service=StandaloneServices.get(IContextKeyService)
  const ctx=service.getContext(target),values:Context={}
  for(const key of keys){
   const value=ctx.getValue(key)
   if(typeof value==='boolean'||typeof value==='string'||typeof value==='number')values[key]=value
  }
  return values
 })
}
