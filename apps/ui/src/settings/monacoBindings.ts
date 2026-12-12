import '../files/monaco'
import { StandaloneServices } from 'monaco-editor/esm/vs/editor/standalone/browser/standaloneServices.js'
import { IKeybindingService } from 'monaco-editor/esm/vs/platform/keybinding/common/keybinding.js'
import { EditorExtensionsRegistry } from 'monaco-editor/esm/vs/editor/browser/editorExtensions.js'
import { platformKey,type Binding } from './keymap'

export function monacoBindings():Binding[]{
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
