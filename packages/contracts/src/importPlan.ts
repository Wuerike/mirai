import {defaults,invalidSetting,isOfficialTheme,type Settings} from './catalog'
import {type Rule,validRule,validShortcut,normalizeKey,resolveKeys} from './bindings'
import {conditionKeys,type Context} from './when'
import {readConfig,editConfig} from './jsonc'

export type Item={name:string,value:unknown,current:unknown,status:'conflict'|'unsupported'|'ready',selected:boolean}
const publicContexts=['editorTextFocus','editorFocus','editorReadonly','editorLangId','terminalFocus','inputFocus','filesExplorerFocus','markdownFocus','mirai.markdownFocus','mirai.menuVisible','mirai.dialogVisible']
export function supportedRule(r:unknown,commands:string[],contexts:readonly string[]=publicContexts):r is Rule{
 if(!validRule(r)||!commands.includes(r.command.replace(/^-/,'')))return false
 if(!(r.command.startsWith('-')&&r.key==='')&&!validShortcut(r.key))return false
 const keys=conditionKeys(r.when)
 return !!keys&&keys.every(key=>contexts.includes(key))
}
function relevant(a:string,b:string){
 const left=normalizeKey(a),right=normalizeKey(b)
 return left===right||left.startsWith(right+' ')||right.startsWith(left+' ')
}
function* possibleContexts(rules:Rule[],known:readonly string[]){
 const expressions=rules.map(rule=>rule.when??'').join(' ')
 const keys=[...new Set(rules.flatMap(rule=>conditionKeys(rule.when)??[]).filter(key=>known.includes(key)))]
 const values=keys.map(key=>{
  const comparisons=[...expressions.matchAll(/([\w.:-]+)\s*(?:==|!=)\s*('[^']*'|"[^"]*"|[\w.:-]+)/g)].filter(match=>match[1]===key).map(match=>match[2].replace(/^['"]|['"]$/g,''))
  return [...new Set<boolean|string>([false,true,...comparisons])]
 })
 const initial=Object.fromEntries(known.map(key=>[key,false])) as Context
 function* combinations(index:number,ctx:Context):Generator<Context>{
  if(index===keys.length){
   if(ctx.terminalFocus&&(ctx.editorFocus||ctx.editorTextFocus||ctx['mirai.markdownFocus']))return
   yield ctx;return
  }
  for(const value of values[index])yield* combinations(index+1,{...ctx,[keys[index]]:value})
 }
 yield* combinations(0,initial)
}
export function planImport(doc:'settings'|'keys',base:string,input:string,commands:string[],standard:Rule[]=[]):Item[]{
 const keys=doc==='keys'
 const current=readConfig(base,keys) as Settings
 const incoming=readConfig(input,keys)
 const currentRules=keys?Object.values(current).filter(validRule):[]
 const commandSet=new Set(commands)
 const known=[...new Set([...publicContexts,...standard.flatMap(rule=>conditionKeys(rule.when)??[])])]
 return Object.entries(incoming).map(([key,value])=>{
  const rule=keys&&validRule(value)?value:undefined
  const name=rule?rule.command+' · '+rule.key:key
  const supported=keys?supportedRule(value,commands,known):
   key==='workbench.colorTheme'?isOfficialTheme(value):Object.hasOwn(defaults,key)&&!invalidSetting({[key]:value})
  const same=(item:unknown)=>JSON.stringify(item)===JSON.stringify(value)
  let old:unknown=keys?currentRules.find(same):Object.hasOwn(current,key)?current[key]:undefined
  if(rule&&supported&&old===undefined){
   const target=rule.command.replace(/^-/,'')
   const relevantRules=[...standard,...currentRules].filter(candidate=>relevant(candidate.key,rule.key)||rule.command.startsWith('-')&&candidate.command===target)
   // Compare the actual winning command and arguments in each applicable context.
   const combinations=[...new Set([rule.key,...relevantRules.map(candidate=>candidate.key)].filter(Boolean))]
   let evaluated=0
   for(const context of possibleContexts([...relevantRules,rule],known)){
    // If a complex condition set exceeds the preview budget, require an explicit choice.
    if(++evaluated>4096){old=relevantRules.find(candidate=>candidate.command!==rule.command);break}
    for(const combo of combinations){
     const before=resolveKeys(standard,currentRules,combo,context,commandSet)
     const after=resolveKeys(standard,[...currentRules,rule],combo,context,commandSet)
     if(before.pending&&!after.pending){
      old=before.candidates.find(candidate=>candidate.active)?.rule
      break
     }
     if(before.rule&&(before.rule.command!==after.rule?.command||JSON.stringify(before.rule.args)!==JSON.stringify(after.rule?.args)||before.pending!==after.pending)){
      old=before.rule;break
     }
    }
    if(old!==undefined)break
   }
  }
  const conflict=old!==undefined&&!same(old)
  const selected=supported&&old===undefined
  // Later shortcuts also compete with the proposed defaults from this file.
  if(rule&&selected)currentRules.push(rule)
  return {name,value,current:old,status:!supported?'unsupported':conflict?'conflict':'ready',selected}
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
