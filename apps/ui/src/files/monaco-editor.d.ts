declare module 'monaco-editor/esm/vs/editor/edcore.main.js' {
  export * from 'monaco-editor/esm/vs/editor/editor.api.js'
}
declare module 'monaco-editor/esm/vs/editor/standalone/browser/standaloneServices.js' {
  interface Rule {command:string;when?:{serialize():string};isDefault:boolean;resolvedKeybinding?:{getUserSettingsLabel():string|null}}
  export const StandaloneServices:{get(id:unknown):{getKeybindings():Rule[];getContext(target:Element):{getValue(key:string):unknown}}}
}
declare module 'monaco-editor/esm/vs/platform/keybinding/common/keybinding.js' {export const IKeybindingService:unknown}
declare module 'monaco-editor/esm/vs/editor/browser/editorExtensions.js' {
  export const EditorExtensionsRegistry:{getEditorActions():{id:string;label:string|{value:string}}[]}
}
declare module 'monaco-editor/esm/vs/base/common/keyCodes.js' {export const KeyCodeUtils:{fromUserSettings(key:string):number}}

declare module 'monaco-editor/esm/vs/platform/actions/common/actions.js' {
  export const MenuId:{EditorContext:unknown;SimpleEditorContext:unknown}
  export const MenuRegistry:{getMenuItems(menu:unknown):{command?:{id:string;title:string}}[]}
}

declare module 'monaco-editor/esm/vs/platform/contextkey/common/contextkey.js' {export const IContextKeyService:unknown}
