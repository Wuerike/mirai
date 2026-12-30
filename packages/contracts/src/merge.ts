import type {Settings} from './catalog'
import {editConfig,readConfig} from './jsonc'
const palette='mirai.colors'
const theme='workbench.colorTheme'
const colors=(value:unknown):value is Settings=>!!value&&typeof value==='object'&&!Array.isArray(value)

// A preset replaces the palette. Only merge independent edits under the same preset.
function mergePalette(base:Settings,local:Settings,disk:Settings){
 if(base[theme]!==local[theme]||base[theme]!==disk[theme])return
 const before=base[palette]??{},next=local[palette],current=disk[palette]
 if(!colors(before)||!colors(next)||!colors(current))return
 const result={...current}
 for(const key of new Set([...Object.keys(before),...Object.keys(next)])){
  if(before[key]===next[key]||next[key]===current[key])continue
  if(current[key]!==before[key])return
  if(!Object.hasOwn(next,key))delete result[key]
  else Object.defineProperty(result,key,{value:next[key],writable:true,configurable:true,enumerable:true})
 }
 return result
}
export function mergeSettings(base:Settings,local:Settings,disk:Settings){
 const value={...disk},conflicts:string[]=[]
 for(const key of new Set([...Object.keys(base),...Object.keys(local)])){
  const before=JSON.stringify(base[key]),next=JSON.stringify(local[key]),current=JSON.stringify(disk[key])
  if(before===next||next===current)continue
  if(key===palette&&base[theme]!==disk[theme]&&local[theme]!==disk[theme]){conflicts.push(key);continue}
  if(current!==before){
   const combined=key===palette&&mergePalette(base,local,disk)
   if(combined)value[key]=combined
   else conflicts.push(key)
   continue
  }
  if(Object.hasOwn(local,key))Object.defineProperty(value,key,{value:local[key],enumerable:true,writable:true,configurable:true})
  else delete value[key]
 }
 return {value,conflicts}
}

// Diff the ordered array rather than indexing by command. A command can have
// several rules, including repeated rules from an external configuration.
interface RuleEdit {
 start:number
 end:number
 values:unknown[]
}
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)

export function diffRules(before:unknown[],after:unknown[]):RuleEdit[]{
 const left=before.map(value=>JSON.stringify(value))
 const right=after.map(value=>JSON.stringify(value))
 const lengths=Array.from({length:left.length+1},()=>new Uint32Array(right.length+1))
 for(let i=left.length-1;i>=0;i--){
  for(let j=right.length-1;j>=0;j--){
   lengths[i][j]=left[i]===right[j]?1+lengths[i+1][j+1]:Math.max(lengths[i+1][j],lengths[i][j+1])
  }
 }
 const edits:RuleEdit[]=[]
 let i=0,j=0
 while(i<left.length||j<right.length){
  if(i<left.length&&j<right.length&&left[i]===right[j]){i++;j++;continue}
  const start=i,from=j
  while(i<left.length||j<right.length){
   if(i<left.length&&j<right.length&&left[i]===right[j])break
   if(j<right.length&&(i===left.length||lengths[i][j+1]>lengths[i+1][j]))j++
   else i++
  }
  // A replacement of consecutive entries can be reconciled one rule at a
  // time when neither side changed the length of the span.
  if(j===from){
   for(let offset=start;offset<i;offset++)edits.push({start:offset,end:offset+1,values:[]})
  }else if(i-start===j-from){
   for(let offset=0;offset<i-start;offset++)edits.push({start:start+offset,end:start+offset+1,values:[after[from+offset]]})
  }else edits.push({start,end:i,values:after.slice(from,j)})
 }
 return edits
}

export interface RuleConflict {
 id:string
 before:unknown[]
 local:unknown[]
 disk:unknown[]
}
function overlaps(a:RuleEdit,b:RuleEdit){
 if(a.start===a.end&&b.start===b.end)return a.start===b.start
 if(a.start===a.end)return a.start>b.start&&a.start<b.end
 if(b.start===b.end)return b.start>a.start&&b.start<a.end
 return a.start<b.end&&b.start<a.end
}
function applyRuleEdits(base:unknown[],edits:RuleEdit[]){
 const values=[...base]
 for(const {start,end,values:replacement} of [...edits].sort((a,b)=>b.start-a.start||b.end-a.end))values.splice(start,end-start,...replacement)
 return values
}
export function mergeRules(base:unknown[],local:unknown[],disk:unknown[],choices:Record<string,boolean>={}){
 const order=(values:unknown[])=>values.map(value=>JSON.stringify(value))
 const baseOrder=order(base),localOrder=order(local),diskOrder=order(disk)
 const common=new Set(baseOrder.filter(value=>localOrder.includes(value)&&diskOrder.includes(value)))
 const shared=(values:string[])=>values.filter(value=>common.has(value))
 const beforeOrder=shared(baseOrder),localShared=shared(localOrder),diskShared=shared(diskOrder)
 if(!equal(beforeOrder,localShared)&&!equal(beforeOrder,diskShared)&&!equal(localShared,diskShared)){
  const id='rules:order'
  return {value:choices[id]?local:disk,conflicts:Object.hasOwn(choices,id)?[]:[{id,before:base,local,disk}]}
 }
 const left=diffRules(base,local),right=diffRules(base,disk)
 const edits:RuleEdit[]=[],conflicts:RuleConflict[]=[]
 // Group intersecting edits before resolving them. Insertions at the same
 // boundary are compatible and retain disk order followed by local order.
 const pending=[...right.map(edit=>({edit,side:'disk'})),...left.map(edit=>({edit,side:'local'}))]
 while(pending.length){
  const group=pending.splice(0,1)
  for(let i=0;i<pending.length;){
   if(group.some(item=>overlaps(item.edit,pending[i].edit))){
    group.push(...pending.splice(i,1));i=0
   }else i++
  }
  const start=Math.min(...group.map(({edit})=>edit.start)),end=Math.max(...group.map(({edit})=>edit.end))
  const localEdits=group.filter(item=>item.side==='local').map(item=>item.edit)
  const diskEdits=group.filter(item=>item.side==='disk').map(item=>item.edit)
  if(!localEdits.length||!diskEdits.length){edits.push(...group.map(item=>item.edit));continue}
  const before=base.slice(start,end)
  const within=(items:RuleEdit[])=>applyRuleEdits(before,items.map(edit=>({...edit,start:edit.start-start,end:edit.end-start})))
  const l=within(localEdits),d=within(diskEdits)
  if(equal(l,d))edits.push({start,end,values:d})
  else if(start===end)edits.push({start,end,values:[...d,...l.filter(rule=>!d.some(existing=>equal(existing,rule)))]})
  else {
   const id=`rules:${start}:${end}`
   if(!Object.hasOwn(choices,id))conflicts.push({id,before,local:l,disk:d})
   edits.push({start,end,values:choices[id]?l:d})
  }
 }
 return {value:applyRuleEdits(base,edits),conflicts}
}

export function mergeDocuments(doc:'settings'|'keys',base:string,local:string,disk:string,choices:Record<string,boolean>={}){
 if(doc==='keys'){
  const before=readConfig(base,true) as unknown[],next=readConfig(local,true) as unknown[],current=readConfig(disk,true) as unknown[]
  const merged=mergeRules(before,next,current,choices)
  let text=disk
  for(const {start,end,values} of diffRules(current,merged.value).reverse()){
   if(end-start===1&&values.length===1&&current[start]&&values[0]&&typeof current[start]==='object'&&typeof values[0]==='object'&&!Array.isArray(current[start])&&!Array.isArray(values[0])){
    const previous=current[start] as Settings,replacement=values[0] as Settings
    for(const key of new Set([...Object.keys(previous),...Object.keys(replacement)])){
     if(!equal(previous[key],replacement[key]))text=editConfig(text,[start,key],replacement[key])
    }
   }else{
    for(let i=end-1;i>=start;i--)text=editConfig(text,[i],undefined)
    for(let i=0;i<values.length;i++)text=editConfig(text,[start+i],values[i],true)
   }
  }
  return {text,conflicts:merged.conflicts}
 }
 const before=readConfig(base) as Settings,next=readConfig(local) as Settings,current=readConfig(disk) as Settings
 const {value,conflicts}=mergeSettings(before,next,current)
 const pending=[]
 for(const id of conflicts){
  if(!Object.hasOwn(choices,id))pending.push({id,before:before[id],local:next[id],disk:current[id]})
  else if(choices[id]){
   if(Object.hasOwn(next,id))Object.defineProperty(value,id,{value:next[id],enumerable:true,writable:true,configurable:true})
   else delete value[id]
  }
 }
 let text=disk
 for(const key of new Set([...Object.keys(current),...Object.keys(value)])){
  if(equal(current[key],value[key]))continue
  const previous=current[key],updated=value[key]
  if(key===palette&&colors(previous)&&colors(updated)){
   for(const slot of new Set([...Object.keys(previous),...Object.keys(updated)]))
    if(previous[slot]!==updated[slot])text=editConfig(text,[key,slot],updated[slot])
  }else text=editConfig(text,[key],updated)
 }
 return {text,conflicts:pending}
}
