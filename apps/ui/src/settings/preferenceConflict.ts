import {mergeDocuments} from '../../../../packages/contracts/src/merge'
import {preferenceCatalog} from '../../../../packages/contracts/src/catalog'
import {validRule} from '../../../../packages/contracts/src/bindings'
import type {Conflict} from './profile'
import {classify,type ActionReport} from '../tabs/tabRecovery'

export type ConflictItem={id:string;before:unknown;local:unknown;disk:unknown}
export function readConflicts({doc,base,next,disk}:Conflict):ConflictItem[]|undefined{
 try{
  const {conflicts}=mergeDocuments(doc,base,next,disk)
  if(!conflicts.length||new Set(conflicts.map(item=>item.id)).size!==conflicts.length)return
  return conflicts
 }catch{return}
}

export function protectedConflict(doc:Conflict['doc'],item:ConflictItem){
 const values=[item.before,item.local,item.disk].filter(value=>value!==undefined)
 if(doc==='keys')return values.some(value=>!Array.isArray(value)||value.some(row=>
   !validRule(row)||Object.keys(row).some(key=>!['key','command','when'].includes(key))))
 if(!Object.hasOwn(preferenceCatalog,item.id))return true
 return values.some(value=>typeof value==='object'&&(item.id!=='mirai.colors'||!value||
  !Object.entries(value).every(([slot,color])=>/^(background|text|accent|navigation|modified|added|deleted|renamed|untracked|conflict)$/.test(slot)&&
   typeof color==='string'&&/^#[a-f\d]{6}$/i.test(color))))
}

export type ConflictAction='apply'|'verify'|'refresh'|'discard'
type Choices=Record<string,boolean>
type ConflictState={choices:Choices;busy?:boolean;issue?:ActionReport}
function unreadable():ActionReport{
 return {operation:'preferences:open',intent:'settings',outcome:'unavailable',cause:'invalidResponse',attempts:[{operation:'preferences:open',result:'failed'}]}
}
let nextConflictId=0
export function conflictController(conflict:Conflict,perform:(action:ConflictAction,choices:Choices)=>Promise<ActionReport|undefined>){
 const items=readConflicts(conflict)
 let state:ConflictState={choices:{},issue:items?undefined:unreadable()}
 const listeners=new Set<()=>void>()
 function update(value:ConflictState){
  state=value
  for(const listener of listeners)listener()
 }
 function choose(id:string,local:boolean){
  if(state.busy||state.issue&&state.issue.outcome!=='unchanged'||!items?.some(item=>item.id===id))return
  update({choices:{...state.choices,[id]:local}})
 }
 async function run(discard=false){
  const {issue,choices,busy}=state
  if(busy||discard&&issue?.outcome==='unknown')return
  const action:ConflictAction=discard?'discard':issue?.outcome==='unknown'?'verify':
   issue?.outcome==='changed'||issue?.outcome==='unavailable'?'refresh':'apply'
  if(action==='apply'&&(!items||items.some(item=>!Object.hasOwn(choices,item.id))))return
  update({choices,busy:true,issue})
  let failure:ActionReport|undefined
  try{failure=await perform(action,choices)}
  catch(error){
   const write=action==='apply'||action==='verify'
   const operation=write?(conflict.pair?'preferences:pair':'preferences:save'):'preferences:open'
   failure={operation,intent:'settings',outcome:write?'unknown':'unavailable',cause:classify(error),attempts:[{operation,result:'failed'}]}
  }
  if(failure)failure={...failure,attempts:[...issue?.attempts.slice(-6)??[],...failure.attempts]}
  update({choices,issue:failure})
 }
 return {key:++nextConflictId,items,choose,run,get:()=>state,subscribe:(listener:()=>void)=>{listeners.add(listener);return ()=>{listeners.delete(listener)}}}
}
