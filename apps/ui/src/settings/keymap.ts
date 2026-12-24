import { t } from "./text"
import type {Context} from '../../../../packages/contracts/src/when'
export const scopes={
  app:{get label(){return t('activityWindow')},selector:"body:has(.workspace-tabs)",parent:""},
  namedItem:{get label(){return t("namedItem")},selector:".nav-activity-row:has([data-rename-item]:not(:disabled)) .nav-activity-link,.session-row:has([data-rename-item]:not(:disabled)) .nav-session,[data-rename-item]:not(:disabled),.workspace-tab[data-renameable=true] [role=tab]",parent:"app"},
  activity:{get label(){return t("activityItem")},selector:".nav-activity-link",parent:"app"},
  creation:{get label(){return t("activityWindow")},selector:"body:has(.new-tab-menu)",parent:"app"},
  tabs:{get label(){return t('activityTabs')},selector:".workspace-tab [role=tab]",parent:"app"},
  file:{get label(){return t('fileView')},selector:".file-view",parent:"app"},
  sql:{get label(){return t('sqlQuery')},selector:".data-query .monaco-editor",parent:"monaco"},
  panel:{get label(){return t('filesPanel')},selector:".right-sidebar:has(.tree-root),.right-sidebar:has(.explorer-search)",parent:"app"},
  search:{get label(){return t('fileSearch')},selector:".explorer-search input",parent:"panel"},
  panelTabs:{get label(){return t('explorerTabs')},selector:".explorer-tab",parent:"panel"},
  root:{get label(){return t('fileRoot')},selector:".tree-head-toggle",parent:"panel"},
  tree:{get label(){return t('fileTree')},selector:".tree-rows:not(:has(input:focus))",parent:"panel"},
  name:{get label(){return t('entryName')},selector:".tree-field input",parent:"panel"},
  commit:{get label(){return t('commitMessage')},selector:".changes-commit textarea,.changes-commit input",parent:"app"},
  composer:{get label(){return t('chatMessage')},selector:".composer-field textarea",parent:"app"},
  suggest:{get label(){return t('chatSuggestions')},selector:".chat-composer:has([role=listbox]:not([popover])) .composer-field textarea",parent:"composer"},
  queue:{get label(){return t('queuedMessage')},selector:".queue-row textarea",parent:"app"},
  question:{get label(){return t('questionPending')},selector:".request-card.question",parent:"app"},
  review:{get label(){return t('terminalReview')},selector:".terminal-review textarea",parent:"app"},
  rename:{get label(){return t('sessionOrTerminalName')},selector:".session-rename input",parent:"app"},
  catalog:{get label(){return t('projectSearch')},selector:".project-picker input[type=search]",parent:"app"},
  branch:{get label(){return t('branchPicker')},selector:".branch-field input",parent:"app"},
  menu:{get label(){return t('openMenu')},selector:".menu:popover-open",parent:"app"},
  resize:{get label(){return t('sidebarSeparator')},selector:".sidebar-resizer,.explorer-resizer,.pane-divider",parent:"app"},
  dialog:{get label(){return t('dialog')},selector:"dialog[open]",parent:"app"},
  drawer:{get label(){return t('sideDrawer')},selector:"body:has(.drawer-backdrop)",parent:"app"},
  wrap:{get label(){return t('textEditorAndDiffs')},selector:".code-editor,.diff-view,.diff-card",parent:"app"},
  monaco:{get label(){return t('codeEditor')},selector:".monaco-editor",parent:"file"},
  markdown:{get label(){return t('markdownDocument')},selector:".md-document",parent:"file"},
  slash:{get label(){return t('markdownBlockMenu')},selector:".md-editor:has(.md-slash) .md-document",parent:"markdown"},
  native:{get label(){return t('windowMenu')},selector:"body",parent:"app"},
  terminal:{get label(){return t('interactiveTerminal')},selector:".xterm",parent:""},
} as const
export type Scope=keyof typeof scopes
export type Sidebar='navigation'|'explorer'
export type TabNavigation='next'|'previous'|'last'|'reopen'|number
export interface Binding {
  id:string;scope:Scope;label:string;defaultKey:string;when?:string;command?:string;native?:boolean;readonly?:boolean
  guided?:boolean
  sidebar?:Sidebar
  tabNavigation?:TabNavigation
}
export function appBindings():Binding[]{
  return [
    {id:"wrap.toggle",scope:"wrap",label:t('toggleWordWrap'),defaultKey:"Alt+Z"},
    {id:"app.resetLayout",scope:"app",label:t('resetLayout'),defaultKey:platformKey("Mod+Alt+0")},
    {id:"app.toggleNavigation",scope:"app",label:t('toggleLeftSidebar'),defaultKey:platformKey("Mod+B"),sidebar:"navigation"},
    {id:"app.toggleExplorer",scope:"app",label:t('toggleRightSidebar'),defaultKey:platformKey("Mod+Alt+B"),sidebar:"explorer"},
    {id:"item.rename",scope:"namedItem",label:t("renameFocusedItem"),defaultKey:"F2"},
    {id:"activity.menu",scope:"activity",label:t("openContextMenu"),defaultKey:"Shift+F10"},
    {id:"activity.menu.2",scope:"activity",label:t("openContextMenu"),defaultKey:"ContextMenu"},
    {id:"app.newSession",scope:"creation",label:t("newSession"),defaultKey:platformKey("Mod+N 1"),guided:true},
    {id:"app.newTerminal",scope:"creation",label:t("newTerminal"),defaultKey:platformKey("Mod+N 2"),guided:true},
    {id:"app.newFile",scope:"creation",label:t("newFile"),defaultKey:platformKey("Mod+N 3"),guided:true},
    {id:"app.close",scope:"app",label:t('closeTab'),defaultKey:platformKey("Mod+W")},
    {id:"app.reopen",scope:"app",label:t('reopenClosedTab'),defaultKey:platformKey("Mod+Shift+T"),tabNavigation:"reopen"},
    {id:"app.tabNext",scope:"app",label:t('nextTab'),defaultKey:"Ctrl+Tab",tabNavigation:"next"},
    {id:"app.tabPrevious",scope:"app",label:t('previousTab'),defaultKey:"Ctrl+Shift+Tab",tabNavigation:"previous"},
    {id:"app.tabNextNeighbor",scope:"app",label:t('nextTab'),defaultKey:platformKey(mac()?"Cmd+Alt+Right":"Ctrl+PageDown"),tabNavigation:"next"},
    {id:"app.tabPreviousNeighbor",scope:"app",label:t('previousTab'),defaultKey:platformKey(mac()?"Cmd+Alt+Left":"Ctrl+PageUp"),tabNavigation:"previous"},
    ...Array.from({length:8},(_,index)=>{
      const position=index+1
      return {id:`app.tabPosition.${position}`,scope:"app" as const,label:t('selectTabPosition',position),
        defaultKey:platformKey(`Mod+${position}`),tabNavigation:position}
    }),
    {id:"app.tabLast",scope:"app",label:t('lastTab'),defaultKey:platformKey("Mod+9"),tabNavigation:"last"},
    {id:"tabs.prev",scope:"tabs",label:t('previousTab'),defaultKey:platformKey("Left")},
    {id:"tabs.next",scope:"tabs",label:t('nextTab'),defaultKey:platformKey("Right")},
    {id:"tabs.first",scope:"tabs",label:t('firstTab'),defaultKey:platformKey("Home")},
    {id:"tabs.last",scope:"tabs",label:t('lastTab'),defaultKey:platformKey("End")},
    {id:"tabs.remove",scope:"tabs",label:t('closeThisTab'),defaultKey:platformKey("Delete")},
    {id:"file.save",scope:"file",label:t('saveFile'),defaultKey:platformKey("Mod+S")},
    {id:"file.sendSelection",scope:"file",label:t('sendSelection'),defaultKey:platformKey("Mod+Shift+J")},
    {id:"file.mode",scope:"file",label:t('switchViewMode'),defaultKey:platformKey("Mod+Shift+V")},
    {id:"sql.submit",scope:"sql",label:t('runQuery'),defaultKey:platformKey("Mod+Enter")},
    {id:"panel.find",scope:"panel",label:t('searchFiles'),defaultKey:platformKey("Mod+F")},
    {id:"search.close",scope:"search",label:t('closeSearch'),defaultKey:platformKey("Escape")},
    {id:"panelTabs.prev",scope:"panelTabs",label:t('previousExplorerTab'),defaultKey:platformKey("Left")},
    {id:"panelTabs.next",scope:"panelTabs",label:t('nextExplorerTab'),defaultKey:platformKey("Right")},
    {id:"root.up",scope:"root",label:t('previous'),defaultKey:platformKey("Up")},
    {id:"root.down",scope:"root",label:t('next'),defaultKey:platformKey("Down")},
    {id:"root.left",scope:"root",label:t('collapseOrMoveToParent'),defaultKey:platformKey("Left")},
    {id:"root.right",scope:"root",label:t('expandOrEnter'),defaultKey:platformKey("Right")},
    {id:"root.menu",scope:"root",label:t('openContextMenu'),defaultKey:platformKey("Shift+F10")},
    {id:"root.menu.2",scope:"root",label:t('openContextMenu'),defaultKey:platformKey("ContextMenu")},
    {id:"tree.up",scope:"tree",label:t('previous'),defaultKey:platformKey("Up")},
    {id:"tree.down",scope:"tree",label:t('next'),defaultKey:platformKey("Down")},
    {id:"tree.left",scope:"tree",label:t('collapseOrMoveToParent'),defaultKey:platformKey("Left")},
    {id:"tree.right",scope:"tree",label:t('expandOrEnter'),defaultKey:platformKey("Right")},
    {id:"tree.menu",scope:"tree",label:t('openContextMenu'),defaultKey:platformKey("Shift+F10")},
    {id:"tree.menu.2",scope:"tree",label:t('openContextMenu'),defaultKey:platformKey("ContextMenu")},
    {id:"tree.undo",scope:"tree",label:t('undoFileOperation'),defaultKey:platformKey("Mod+Z")},
    {id:"tree.redo",scope:"tree",label:t('redoFileOperation'),defaultKey:platformKey("Mod+Shift+Z")},
    {id:"tree.redo.2",scope:"tree",label:t('redoFileOperation'),defaultKey:platformKey("Mod+Y")},
    {id:"tree.copy",scope:"tree",label:t('copy'),defaultKey:platformKey("Mod+C")},
    {id:"tree.cut",scope:"tree",label:t('cutSelection'),defaultKey:platformKey("Mod+X")},
    {id:"tree.paste",scope:"tree",label:t('paste'),defaultKey:platformKey("Mod+V")},
    {id:"tree.all",scope:"tree",label:t('selectAll'),defaultKey:platformKey("Mod+A")},
    {id:"tree.rename",scope:"tree",label:t('renameEntry'),defaultKey:platformKey("F2")},
    {id:"tree.delete",scope:"tree",label:t('deleteSelection'),defaultKey:platformKey("Delete")},
    {id:"tree.cancel",scope:"tree",label:t('cancelCut'),defaultKey:platformKey("Escape")},
    {id:"tree.first",scope:"tree",label:t('firstEntry'),defaultKey:platformKey("Home")},
    {id:"tree.last",scope:"tree",label:t('lastEntry'),defaultKey:platformKey("End")},
    {id:"tree.open",scope:"tree",label:t('openEntry'),defaultKey:platformKey("Enter")},
    {id:"name.save",scope:"name",label:t('confirmName'),defaultKey:platformKey("Enter")},
    {id:"name.cancel",scope:"name",label:t('cancelEditing'),defaultKey:platformKey("Escape")},
    {id:"commit.submit",scope:"commit",label:t('createCommit'),defaultKey:platformKey("Mod+Enter")},
    {id:"composer.send",scope:"composer",label:t('sendMessage'),defaultKey:platformKey("Enter")},
    {id:"composer.newline",scope:"composer",label:t('lineBreak'),defaultKey:platformKey("Shift+Enter")},
    {id:"suggest.up",scope:"suggest",label:t('previousOption'),defaultKey:platformKey("Up")},
    {id:"suggest.down",scope:"suggest",label:t('nextOption'),defaultKey:platformKey("Down")},
    {id:"suggest.choose",scope:"suggest",label:t('chooseOption'),defaultKey:platformKey("Enter")},
    {id:"suggest.choose.2",scope:"suggest",label:t('chooseOption'),defaultKey:platformKey("Tab")},
    {id:"suggest.close",scope:"suggest",label:t('closeSuggestions'),defaultKey:platformKey("Escape")},
    {id:"queue.save",scope:"queue",label:t('saveMessage'),defaultKey:platformKey("Enter")},
    {id:"queue.newline",scope:"queue",label:t('lineBreak'),defaultKey:platformKey("Shift+Enter")},
    {id:"queue.cancel",scope:"queue",label:t('cancelEditing'),defaultKey:platformKey("Escape")},
    {id:"question.1",scope:"question",label:t('chooseOptionOne'),defaultKey:platformKey("1")},
    {id:"question.2",scope:"question",label:t('chooseOptionTwo'),defaultKey:platformKey("2")},
    {id:"question.3",scope:"question",label:t('chooseOptionThree'),defaultKey:platformKey("3")},
    {id:"question.4",scope:"question",label:t('chooseOptionFour'),defaultKey:platformKey("4")},
    {id:"question.5",scope:"question",label:t('chooseOptionFive'),defaultKey:platformKey("5")},
    {id:"question.6",scope:"question",label:t('chooseOptionSix'),defaultKey:platformKey("6")},
    {id:"question.7",scope:"question",label:t('chooseOptionSeven'),defaultKey:platformKey("7")},
    {id:"question.8",scope:"question",label:t('chooseOptionEight'),defaultKey:platformKey("8")},
    {id:"question.9",scope:"question",label:t('chooseOptionNine'),defaultKey:platformKey("9")},
    {id:"review.submit",scope:"review",label:t('runReviewedCommand'),defaultKey:platformKey("Enter")},
    {id:"review.newline",scope:"review",label:t('lineBreak'),defaultKey:platformKey("Shift+Enter")},
    {id:"rename.confirm",scope:"rename",label:t('confirmName'),defaultKey:platformKey("Enter")},
    {id:"rename.cancel",scope:"rename",label:t('cancelEditing'),defaultKey:platformKey("Escape")},
    {id:"catalog.choose",scope:"catalog",label:t('addFirstProject'),defaultKey:platformKey("Enter")},
    {id:"branch.choose",scope:"branch",label:t('confirmBranch'),defaultKey:platformKey("Enter")},
    {id:"branch.close",scope:"branch",label:t('closeSuggestions'),defaultKey:platformKey("Escape")},
    {id:"menu.up",scope:"menu",label:t('previousOption'),defaultKey:platformKey("Up")},
    {id:"menu.down",scope:"menu",label:t('nextOption'),defaultKey:platformKey("Down")},
    {id:"menu.first",scope:"menu",label:t('firstOption'),defaultKey:platformKey("Home")},
    {id:"menu.last",scope:"menu",label:t('lastOption'),defaultKey:platformKey("End")},
    {id:"menu.close",scope:"menu",label:t('closeMenu'),defaultKey:platformKey("Escape")},
    {id:"menu.choose",scope:"menu",label:t('activateOption'),defaultKey:platformKey("Enter")},
    {id:"menu.choose.2",scope:"menu",label:t('activateOption'),defaultKey:platformKey("Space")},
    {id:"resize.left",scope:"resize",label:t('moveSeparatorLeft'),defaultKey:platformKey("Left")},
    {id:"resize.right",scope:"resize",label:t('moveSeparatorRight'),defaultKey:platformKey("Right")},
    {id:"resize.first",scope:"resize",label:t('leftLimit'),defaultKey:platformKey("Home")},
    {id:"resize.last",scope:"resize",label:t('rightLimit'),defaultKey:platformKey("End")},
    {id:"dialog.close",scope:"dialog",label:t('closeDialog'),defaultKey:platformKey("Escape")},
    {id:"drawer.close",scope:"drawer",label:t('closeDrawer'),defaultKey:platformKey("Escape")},
    {id:"slash.up",scope:"slash",label:t('previousOption'),defaultKey:platformKey("Up")},
    {id:"slash.down",scope:"slash",label:t('nextOption'),defaultKey:platformKey("Down")},
    {id:"slash.choose",scope:"slash",label:t('chooseOption'),defaultKey:platformKey("Enter")},
    {id:"slash.choose.2",scope:"slash",label:t('chooseOption'),defaultKey:platformKey("Tab")},
    {id:"slash.close",scope:"slash",label:t('closeSuggestions'),defaultKey:platformKey("Escape")},
  ]
}
export const mac=()=>/Mac/.test(navigator.platform)
export function platformKey(value:string){if(!value.trim())return '';return value.trim().split(/\s+/).map(chord=>{
  const parts=chord.toLowerCase().replace(/cmdorctrl|commandorcontrol|ctrlcmd|mod/g,mac()?'cmd':'ctrl')
    .replace(/command|meta/g,'cmd').replace(/control/g,'ctrl').replace(/option/g,'alt').split('+')
  const raw=parts.pop()||'+'
  const aliases:Record<string,string>={arrowleft:'Left',arrowright:'Right',arrowup:'Up',arrowdown:'Down',esc:'Escape',return:'Enter',contextmenu:'ContextMenu',pageup:'PageUp',pagedown:'PageDown',backspace:'Backspace'}
  const key=aliases[raw]??raw.charAt(0).toUpperCase()+raw.slice(1)
  return [...['ctrl','alt','shift','cmd'].filter(m=>parts.includes(m)).map(m=>m.charAt(0).toUpperCase()+m.slice(1)),key].join('+')
}).join(' ')}
export function possibleShortcutFocus(ctx:Context){
 const terminal=ctx.terminalFocus||ctx['mirai.scope.terminal']
 const explorer=ctx.filesExplorerFocus||ctx['mirai.scope.tree']||ctx['mirai.scope.panel']
 const markdown=ctx['mirai.markdownFocus']||ctx.markdownFocus||ctx['mirai.scope.markdown']
 const editor=ctx.editorTextFocus||ctx.editorFocus||ctx['mirai.scope.monaco']||markdown
 const isolated=terminal||ctx['mirai.menuVisible']||ctx['mirai.dialogVisible']
 const named=ctx['mirai.scope.namedItem']||ctx['mirai.scope.activity']
 return !(named&&(isolated||explorer||editor)||terminal&&(explorer||editor)||explorer&&editor||markdown&&ctx['mirai.scope.monaco']||isolated&&ctx['mirai.scope.app'])
}
export function overlaps(a:Binding,b:Binding,key=''){
  const ancestors=(scope:Scope)=>{const result:Scope[]=[scope];while(scopes[scope].parent){scope=scopes[scope].parent as Scope;result.push(scope)}return result}
  if(a.scope==='creation'||b.scope==='creation')return true
  if(a.scope==='namedItem'||b.scope==='namedItem')return ['namedItem','activity','tabs','app','native'].includes(a.scope==='namedItem'?b.scope:a.scope)
  if(a.scope==='terminal'||b.scope==='terminal')return a.scope===b.scope
  if(a.scope==='wrap'||b.scope==='wrap')return ['wrap','app','native','file','monaco','sql'].includes(a.scope==='wrap'?b.scope:a.scope)
  if(a.scope==='native'||b.scope==='native')return true
  if(a.scope===b.scope && a.when && b.when){
    const left=a.when.split(' && '),right=b.when.split(' && ')
    if(left.some(x=>right.includes('!'+x)||(x.startsWith('!')&&right.includes(x.slice(1)))))return false
  }
  return ancestors(a.scope).includes(b.scope)||ancestors(b.scope).includes(a.scope)
}

export const sharedCommands:Record<string,string>={
 'app.toggleNavigation':'workbench.action.toggleSidebarVisibility',
 'app.toggleExplorer':'workbench.action.toggleAuxiliaryBar',
 'app.close':'workbench.action.closeActiveEditor',
 'app.reopen':'workbench.action.reopenClosedEditor',
 'app.tabNext':'workbench.action.nextEditor',
 'app.tabPrevious':'workbench.action.previousEditor',
 'app.tabNextNeighbor':'workbench.action.nextEditor',
 'app.tabPreviousNeighbor':'workbench.action.previousEditor',
 'file.save':'workbench.action.files.save',
 'wrap.toggle':'editor.action.toggleWordWrap',
}
const alternateIds:Record<string,string>={
 'activity.menu.2':'activity.menu','root.menu.2':'root.menu','tree.menu.2':'tree.menu','tree.redo.2':'tree.redo',
 'suggest.choose.2':'suggest.choose','menu.choose.2':'menu.choose','slash.choose.2':'slash.choose',
}
const markdownFormats=new Set(['bold','italic','strike','code','bulletList','orderedList','taskList','blockquote','codeBlock'])
export function commandId(id:string){
 if(id.startsWith('monaco:'))return id.split(':')[1]
 if(id.startsWith('markdown:')){
  const name=id.slice('markdown:'.length).split('.')[0]
  return markdownFormats.has(name)?'mirai.markdown.'+name:'mirai.'+id
 }
 const canonical=alternateIds[id]??id
 return sharedCommands[canonical]??'mirai.'+canonical
}
export function bindingId(command:string){
 return Object.keys(sharedCommands).find(id=>sharedCommands[id]===command)??command.replace(/^mirai\./,'')
}
export type CommandCategory='navigation'|'activities'|'chat'|'files'|'code'|'markdown'|'terminal'|'git'
export type CommandOrigin='mirai'|'monaco'|'tiptap'|'electron'
export function describeBinding(binding:Binding){
 const {scope,id,command}=binding
 const origin:CommandOrigin=scope==='monaco'?'monaco':scope==='markdown'?'tiptap':scope==='native'?'electron':'mirai'
 let category:CommandCategory='navigation',subcategory='window'
 if(scope==='terminal'||scope==='review'){
  category='terminal';subcategory=scope==='review'||id==='terminal.input'?'execution':/copy/i.test(id)?'copy':/paste/i.test(id)?'paste':/select/i.test(id)?'selection':'navigation'
 }else if(scope==='commit'||scope==='branch'){category='git';subcategory=scope==='commit'?'commits':'branch'}
 else if(scope==='monaco'||scope==='sql'||scope==='wrap'){
  category='code'
  const name=command??id
  subcategory=scope==='sql'?'sql':/diff/i.test(name)?'diff':/find|search|replace/i.test(name)?'search':/rename|refactor|codeAction|organizeImports/i.test(name)?'refactor':/select|selection|cursor.*select/i.test(name)?'selection':/cursor|goto|reveal|scroll|navigate|fold|peek|definition/i.test(name)?'navigation':'editing'
 }else if(scope==='markdown'||scope==='slash'){
  category='markdown'
  const name=command??id
  subcategory=scope==='slash'?'blocks':/table/i.test(name)?'tables':/list/i.test(name)?'lists':/cursor|arrow|gap|ProseMirror/i.test(name)?'navigation':/heading|paragraph|blockquote|codeBlock|hardBreak/i.test(name)?'blocks':'formatting'
 }else if(['panel','search','panelTabs','root','tree','name','file'].includes(scope)){
  category='files';subcategory=scope==='search'||id==='panel.find'?'search':scope==='file'||scope==='name'||/undo|redo|copy|cut|paste|rename|delete/.test(id)?'fileOperations':'tree'
 }else if(['composer','suggest','queue','question'].includes(scope)){category='chat';subcategory=scope==='composer'&&id.endsWith('newline')?'editing':scope}
 else if(['namedItem','activity','creation','rename','catalog'].includes(scope)){category='activities';subcategory=scope==='catalog'?'creation':scope==='namedItem'?'rename':scope==='activity'?'catalog':scope}
 else if(id.startsWith('app.tab')||id==='app.close'||id==='app.reopen'||scope==='tabs'){subcategory='tabs'}
 else if(id==='app.resetLayout'||id.startsWith('app.toggle')||scope==='drawer'||scope==='resize'){subcategory='panels'}
 else if(scope==='menu'||scope==='dialog'){subcategory=scope}
 return {id:commandId(id),origin,category,subcategory,description:binding.label+' · '+scopes[scope].label,technical:command??commandId(id)}
}
export function defaultCondition(binding:Binding){
 const focus='mirai.scope.'+binding.scope
 if(binding.scope==='monaco')return binding.when??focus
 if(binding.scope==='markdown')return 'mirai.markdownFocus && !editorReadonly'
 if(binding.scope==='app'&&binding.tabNavigation!==undefined&&(binding.id==='app.tabNext'||binding.id==='app.tabPrevious'||binding.id==='app.reopen'))return 'mirai.scope.app || terminalFocus'
 return focus
}
export function baseRules(rows:Binding[]){
 const depth=(scope:Scope):number=>scopes[scope].parent?1+depth(scopes[scope].parent as Scope):0
 return [...rows].sort((a,b)=>(a.scope==='native'?-1:depth(a.scope))-(b.scope==='native'?-1:depth(b.scope))).filter(row=>row.defaultKey&&!row.readonly).map(row=>({
  command:commandId(row.id),key:row.defaultKey,when:defaultCondition(row)
 }))
}
