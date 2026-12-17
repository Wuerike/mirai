import { monaco } from '../files/monaco'
import { bindings,observeBindings,userRules } from './keyboard'
import { mac } from './keymap'
import { KeyCodeUtils } from 'monaco-editor/esm/vs/base/common/keyCodes.js'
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
  return [...entries.values()]
}

let defaults:Binding[]|undefined
export function monacoBindings(){defaults??=originalBindings();return defaults}
function encode(key:string){
  const chords=key.split(' ').map(chord=>{
    const parts=chord.split('+'),main=parts.pop()||'+'
    return KeyCodeUtils.fromUserSettings(main) |
      (parts.includes('Ctrl')?(mac()?monaco.KeyMod.WinCtrl:monaco.KeyMod.CtrlCmd):0) |
      (parts.includes('Cmd')?(mac()?monaco.KeyMod.CtrlCmd:monaco.KeyMod.WinCtrl):0) |
      (parts.includes('Alt')?monaco.KeyMod.Alt:0) | (parts.includes('Shift')?monaco.KeyMod.Shift:0)
  })
  return chords.length===2?monaco.KeyMod.chord(chords[0],chords[1]):chords[0]
}
let active=false
export function installMonacoBindings(){
  if(active)return
  active=true
  let previous:monaco.IDisposable|undefined
  const update=()=>{
    previous?.dispose()
    const rules:monaco.editor.IKeybindingRule[]=[]
    for(const row of monacoBindings()){
      const value=bindings()[row.id]
      if(value===undefined||!row.command)continue
      rules.push({command:'-'+row.command,keybinding:encode(row.defaultKey),when:row.when})
      if(value)rules.push({command:row.command,keybinding:encode(value),when:row.when})
    }
    const available=new Set(monacoBindings().map(r=>r.command))
    for(const item of userRules()){
      if(!available.has(item.command.replace(/^-/,'') )||!item.key||item.key.split(' ').length>2)continue
      if(item.when&&!monacoBindings().some(r=>r.when===item.when)&&!['editorTextFocus','editorFocus','editorTextFocus && !editorReadonly'].includes(item.when))continue
      const key=encode(item.key.split(' ').map(platformKey).join(' '))
      if(key)rules.push({command:item.command,keybinding:key,when:item.when,commandArgs:item.args})
    }
    previous=rules.length?monaco.editor.addKeybindingRules(rules):undefined
  }
  update();observeBindings(update)
}
