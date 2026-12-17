import {defaults,invalidSetting,type Settings} from './catalog'
import {type Rule,validRule,normalizeKey} from './bindings'
import {readConfig,editConfig} from './jsonc'

export type Item={name:string,value:unknown,current:unknown,status:'conflict'|'unsupported'|'ready',selected:boolean}
export function supportedRule(r:unknown,commands:string[]):r is Rule{
 return validRule(r)&&commands.includes(r.command.replace(/^-/,''))
}
export function planImport(doc:'settings'|'keys',base:string,input:string,commands:string[]):Item[]{
 const keys=doc==='keys'
 const current=readConfig(base,keys) as Settings
 const incoming=readConfig(input,keys)
 return Object.entries(incoming).map(([key,value])=>{
  const rule=keys&&validRule(value)?value:undefined
  const name=rule?rule.command+' · '+rule.key:key
  const supported=keys?supportedRule(value,commands):Object.hasOwn(defaults,key)&&!invalidSetting({[key]:value})
  const old=rule?Object.values(current).filter(validRule).find(r=>normalizeKey(r.key)===normalizeKey(rule.key)):current[key]
  const conflict=old!==undefined&&JSON.stringify(old)!==JSON.stringify(value)
  return {name,value,current:old,status:!supported?'unsupported':conflict?'conflict':'ready',selected:supported&&!conflict}
 })
}
export function applyPlan(doc:'settings'|'keys',base:string,items:Item[]){
 let text=base
 for(const item of items){
  if(!item.selected||item.status==='unsupported'||JSON.stringify(item.current)===JSON.stringify(item.value))continue
  if(doc==='keys'){
   const existing=readConfig(text,true) as Rule[]
   if(existing.some(r=>JSON.stringify(r)===JSON.stringify(item.value)))continue
  }
  text=editConfig(text,[doc==='keys'?-1:item.name],item.value)
 }
 return text
}
