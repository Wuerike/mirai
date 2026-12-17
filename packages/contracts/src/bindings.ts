import {matchesWhen,type Context} from './when'
export interface Rule{command:string;key:string;when?:string;args?:unknown}
export function validRule(v:unknown):v is Rule{
 return !!v&&typeof v==='object'&&'command'in v&&typeof v.command==='string'&&'key'in v&&typeof v.key==='string'&&(!('when'in v)||typeof v.when==='string')
}
export const normalizeKey=(value:string)=>value.toLowerCase().trim().replace(/\s+/g,' ').replace(/\besc\b/g,'escape').replace(/\barrow(left|right|up|down)\b/g,'$1')
export function effectiveRules(base:Rule[],rules:Rule[]){
 const remove=rules.filter(r=>r.command.startsWith('-'))
 return [...base.filter(b=>!remove.some(r=>r.command==='-'+b.command&&(!r.key||normalizeKey(r.key)===normalizeKey(b.key))&&(!r.when||b.when===r.when))),...rules.filter(r=>!r.command.startsWith('-'))]
}
export function resolveKeys(base:Rule[],rules:Rule[],keys:string,ctx:Context,known:Set<string>){
 const combo=normalizeKey(keys)
 const candidates=effectiveRules(base,rules).reverse().filter(r=>{
  const k=normalizeKey(r.key)
  return k===combo||k.startsWith(combo+' ')
 }).map(rule=>({rule,active:known.has(rule.command)&&matchesWhen(rule.when,ctx)}))
 const winner=candidates.find(r=>r.active)?.rule
 const pending=!!winner&&normalizeKey(winner.key)!==combo
 return {rule:pending?undefined:winner,pending,candidates}
}
