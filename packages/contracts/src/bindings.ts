import {conditionKeys,matchesWhen,type Context} from './when'
export interface Rule{command:string;key:string;when?:string;args?:unknown}
export function validRule(v:unknown):v is Rule{
 return !!v&&typeof v==='object'&&'command'in v&&typeof v.command==='string'&&'key'in v&&typeof v.key==='string'&&(!('when'in v)||typeof v.when==='string')
}
export function normalizeKey(value:string){
 return value.toLowerCase().trim().replace(/\s+/g,' ').split(' ').map(chord=>{
  const mods:string[]=[]
  let key=chord.replace(/^(?:(?:ctrl|control|alt|shift|cmd|command|meta|win)\+)+/,prefix=>{
   const aliases:Record<string,string>={control:'ctrl',command:'cmd',meta:'cmd',win:'cmd'}
   mods.push(...prefix.slice(0,-1).split('+').map(mod=>aliases[mod]??mod))
   return ''
  })
  key=key.replace(/^esc$/,'escape').replace(/^arrow(left|right|up|down)$/,'$1')
  return [...['ctrl','alt','shift','cmd'].filter(mod=>mods.includes(mod)),key].join('+')
 }).join(' ')
}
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

export interface CommandPresentation {
 order?:string[]
 primary?:string
 origins?:Record<string,string>
 disabled?:Rule[]
 unassigned?:boolean
}
export type KeyPresentation=Record<string,CommandPresentation>
export const assignmentId=(rule:Rule)=>JSON.stringify([rule.command,normalizeKey(rule.key),rule.when??'',rule.args??null])
export const sameAssignment=(left:Rule,right:Rule)=>left.command===right.command&&normalizeKey(left.key)===normalizeKey(right.key)&&(left.when??'')===(right.when??'')
export interface Assignment {id:string;rule:Rule;disabled:boolean}
export function presentAssignments(active:Rule[],meta:CommandPresentation={}):Assignment[]{
 const merged=[...active.map(rule=>({id:assignmentId(rule),rule,disabled:false})),...(meta.disabled??[]).map(rule=>({id:assignmentId(rule),rule,disabled:true}))]
 const unique=[...new Map(merged.map(item=>[item.id,item])).values()]
 const position=(id:string)=>{const index=meta.order?.indexOf(id)??-1;return index<0?Infinity:index}
 return unique.sort((a,b)=>position(a.id)-position(b.id))
}
export function primaryAssignment(assignments:Assignment[],meta:CommandPresentation={},context?:Context){
 const active=assignments.filter(item=>!item.disabled&&(!context||matchesWhen(item.rule.when,context)))
 return active.find(item=>item.id===meta.primary)??active[0]
}

// Keep '+' usable as a key, both alone and at the end of a shortcut such as Ctrl++.
export function validShortcut(key:string){
 if(!key.trim()||key!==key.trim()||Array.from(key).some(char=>char.charCodeAt(0)<32))return false
 return key.split(/ +/).every(chord=>{
  const parts=chord.toLowerCase().split('+')
  let name=parts.pop()
  if(!name&&parts.at(-1)===''){parts.pop();name='+'}
  if(!name||/^(ctrl|control|alt|shift|cmd|command|meta|win|dead|unidentified|altgraph)$/.test(name))return false
  const mods=new Set<string>()
  for(const part of parts){
   if(!/^(ctrl|control|alt|shift|cmd|command|meta|win)$/.test(part))return false
   const modifier=normalizeKey(part+'+x')
   if(mods.has(modifier))return false
   mods.add(modifier)
  }
  return true
 })
}

export function invalidBindingIndex(rules:unknown[]){
 return rules.findIndex(rule=>!validRule(rule)||!rule.command.trim()||rule.command==='-'||
  !(rule.command.startsWith('-')&&rule.key==='')&&!validShortcut(rule.key)||!conditionKeys(rule.when))
}
