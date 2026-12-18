import {sameAssignment,presentAssignments,normalizeKey,type Rule,type KeyPresentation,type Assignment} from '../../../../packages/contracts/src/bindings'
import {normalizePreferenceSearch} from '../../../../packages/contracts/src/catalog'
import {conditionKeys,conditionsOverlap} from '../../../../packages/contracts/src/when'
import {commandId,defaultCondition,describeBinding,possibleShortcutFocus,scopes,type Binding,type CommandCategory,type CommandOrigin,type Scope} from './keymap'

export type ShortcutAction={
 id:string
 row:Binding
 rows:Binding[]
 category:CommandCategory
 subcategory:string
 origin:CommandOrigin
 description:string
 items:Assignment[]
 modified:boolean
 readonly:boolean
 primary?:string
 conflict?:boolean
}
export const categoryOrder:CommandCategory[]=['navigation','activities','chat','files','code','markdown','terminal','git']
export function shortcutActions(rows:Binding[],active:Rule[],explicit:Rule[],meta:KeyPresentation):ShortcutAction[]{
 const grouped=new Map<string,Binding[]>()
 for(const row of rows){
  const id=commandId(row.id)
  const group=grouped.get(id)??[]
  group.push(row);grouped.set(id,group)
 }
 const rules=new Map<string,Rule[]>()
 for(const rule of active){
  const group=rules.get(rule.command)??[]
  group.push(rule);rules.set(rule.command,group)
 }
 const altered=new Set(explicit.map(rule=>rule.command.replace(/^-/,'')))
 return [...grouped].map(([id,rows])=>{
  const row=rows[0],details=describeBinding(row),presentation=meta[id]??{}
  const items=presentAssignments(rules.get(id)??[],presentation)
  return {id,row,rows,category:details.category,subcategory:details.subcategory,origin:details.origin,description:details.description,items,
   modified:altered.has(id)||!!(presentation.primary||presentation.order?.length||presentation.disabled?.length||presentation.unassigned),
   readonly:!!row.readonly||['dialog.close','menu.close'].includes(row.id),primary:presentation.primary}
 })
}
export type ShortcutState='modified'|'default'|'unassigned'|'disabled'|'conflict'
export function shortcutStates(action:ShortcutAction):ShortcutState[]{
 const states:ShortcutState[]=[action.modified?'modified':'default']
 if(action.conflict)states.push('conflict')
 if(!action.items.length&&!action.readonly)states.push('unassigned')
 if(action.items.length&&action.items.every(item=>item.disabled))states.push('disabled')
 return states
}
export interface ShortcutFilters{
 query:string
 keyQuery?:'exact'|'prefix'
 categories:CommandCategory[]
 scope?:Scope
 origin?:CommandOrigin
 state?:ShortcutState
 editable?:'editable'|'readonly'
}
const focusAliases:Record<string,string[]>={terminal:['terminalFocus'],markdown:['mirai.markdownFocus','markdownFocus'],monaco:['editorTextFocus','editorFocus'],panel:['filesExplorerFocus']}
export function matchesShortcut(action:ShortcutAction,filter:ShortcutFilters){
 if(filter.categories.length&&!filter.categories.includes(action.category))return false
 if(filter.scope){
  const explicitScopes=action.items.flatMap(item=>Object.keys(scopes).filter(scope=>{
   const keys=conditionKeys(item.rule.when)??[]
   return ['mirai.scope.'+scope,...(focusAliases[scope]??[])].some(key=>keys.includes(key)&&conditionsOverlap(item.rule.when,key,possibleShortcutFocus))
  }))
  if(explicitScopes.length?!explicitScopes.includes(filter.scope):!action.rows.some(row=>row.scope===filter.scope))return false
 }
 if(filter.origin&&action.origin!==filter.origin)return false
 if(filter.state&&!shortcutStates(action).includes(filter.state))return false
 if(filter.editable&&(filter.editable==='readonly')!==action.readonly)return false
 if(filter.keyQuery){
  const key=normalizeKey(filter.query)
  return action.items.some(item=>{
   const assigned=normalizeKey(item.rule.key)
   return assigned===key||filter.keyQuery==='prefix'&&assigned.startsWith(key+' ')
  })
 }
 const term=normalizePreferenceSearch(filter.query.trim())
 const haystack=normalizePreferenceSearch([action.row.label,action.id,action.description,...action.rows.map(row=>scopes[row.scope].label),...action.items.flatMap(item=>[item.rule.key,item.rule.when??''])].join(' '))
 return term.split(/\s+/).every(part=>haystack.includes(part))||action.items.some(item=>normalizeKey(item.rule.key)===normalizeKey(filter.query))
}
export function groupShortcuts(actions:ShortcutAction[]){
 const groups=new Map<CommandCategory,ShortcutAction[]>()
 for(const category of categoryOrder){
  const entries=actions.filter(action=>action.category===category)
  if(entries.length)groups.set(category,entries)
 }
 return groups
}
export function bindingForAssignment(action:ShortcutAction,item:Assignment){
 return action.rows.find(row=>normalizeKey(row.defaultKey)===normalizeKey(item.rule.key)&&defaultCondition(row)===item.rule.when)??action.rows.find(row=>normalizeKey(row.defaultKey)===normalizeKey(item.rule.key))??action.rows[0]
}
export function effectivePrimary(action:ShortcutAction){
 const active=action.items.filter(item=>!item.disabled)
 return active.find(item=>item.id===action.primary)??active[0]
}
export function duplicateAssignment(action:ShortcutAction,rule:Rule,editing?:string){
 return action.items.some(item=>item.id!==editing&&sameAssignment(item.rule,rule))
}
