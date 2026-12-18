import {defaults} from './catalog'
import {readConfig} from './jsonc'
import {supportedRule} from './importPlan'
import {conditionKeys} from './when'
export function exportSettings(doc:'settings'|'keys',source:string,commands:string[],contexts?:string[]){
 const omitted:string[]=[]
 const values=readConfig(source,doc==='keys')
 const selected=Object.entries(values).filter(([key,v])=>{
  const ok=doc==='keys'?supportedRule(v,commands,contexts)&&!!v.key&&!v.command.replace(/^-/,'').startsWith('mirai.')&&!conditionKeys(v.when)?.some(key=>key.startsWith('mirai.')):Object.hasOwn(defaults,key)&&!key.startsWith('mirai.')
  if(!ok)omitted.push(doc==='keys'?String(v?.command??key):key)
  return ok
 })
 return {omitted,text:JSON.stringify(doc==='keys'?selected.map(([,item])=>item):Object.fromEntries(selected),null,2)}
}
