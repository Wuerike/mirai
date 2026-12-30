import {categoryOrder} from './shortcutView'
import type {CommandCategory} from './keymap'

const storageKey='mirai.shortcutGroups'
type Groups={open:Set<CommandCategory>;problem?:'read'|'write'}

export function loadGroups(temporary=false):Groups{
 if(temporary)return {open:new Set(categoryOrder)}
 try{
  const keys:unknown=JSON.parse(localStorage.getItem(storageKey)??'["navigation"]')
  if(Array.isArray(keys)&&keys.every(key=>categoryOrder.includes(key)))return {open:new Set(keys)}
 }catch{/* The view stays usable while storage is unavailable. */}
 return {open:new Set(['navigation']),problem:'read'}
}
export function storeGroups(open:Set<CommandCategory>):Groups{
 try{
  localStorage.setItem(storageKey,JSON.stringify([...open]))
  return {open}
 }catch{return {open,problem:'write'}}
}
