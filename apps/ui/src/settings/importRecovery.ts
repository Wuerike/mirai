import {applyPlan,type Item} from '../../../../packages/contracts/src/importPlan'
import {readConfig} from '../../../../packages/contracts/src/jsonc'
import {classify,type ActionReport} from '../tabs/tabRecovery'

type Doc='settings'|'keys'
type Input=Pick<File,'name'|'text'>
type Change={doc:Doc;base:string;next:string}
type Plan={doc:Doc;base:string;items:(Item&{id:string})[];next:string}
export type ImportKind='read'|'syntax'|'shape'|'preview'|'apply'|'undo'
type State={plan?:Plan;undo?:Change;busy?:boolean;issue?:ActionReport;kind?:ImportKind;position?:[number,number];done?:'undo'|'apply'}

export function importController(build:(doc:Doc,input:string)=>Promise<{base:string;items:Item[]}>,
 write:(change:Change,verify:boolean)=>Promise<boolean|ActionReport>){
 let state:State={}
 let source:Input|undefined
 const listeners=new Set<()=>void>()
 function set(next:State){
  state=next
  for(const listener of listeners)listener()
 }
 function fail(kind:ImportKind,error:unknown,position?:[number,number]){
  const writing=kind==='apply'||kind==='undo'
  const operation=writing?'preferences:save':'preferences:import'
  const issue:ActionReport={operation,intent:'settings',outcome:writing?'unknown':'unavailable',
    cause:position?'invalidResponse':classify(error),attempts:[{operation,result:'failed'}]}
  report(kind,issue,position)
 }
 function report(kind:ImportKind,issue:ActionReport,position?:[number,number]){
  const attempts=[...state.issue?.attempts.slice(-6)??[],...issue.attempts]
  set({...state,busy:false,kind,position,issue:{...issue,attempts}})
 }
 function blocked(){return state.busy||state.issue?.outcome==='unknown'}
 async function preview(file:Input){
  if(blocked())return
  const doc=file.name.toLowerCase()==='keybindings.json'?'keys':'settings'
  set({undo:state.undo,plan:state.plan,busy:true,issue:file===source?state.issue:undefined,kind:file===source?state.kind:undefined})
  source=file
  let input:string
  try{input=await file.text()}catch(error){return fail('read',error)}
  try{readConfig(input,doc==='keys')}
  catch(error){
   const match=error instanceof Error?/^(\d+):(\d+) (\w+)/.exec(error.message):undefined
   return fail(match?.[3]==='Expected'?'shape':'syntax',error,[Number(match?.[1]??1),Number(match?.[2]??1)])
  }
  try{
   const {base,items:rows}=await build(doc,input)
   const items=rows.map(row=>({...row,id:crypto.randomUUID()}))
   const next=applyPlan(doc,base,items)
   set({plan:{doc,base,items,next},undo:state.undo})
  }catch(error){fail('preview',error)}
 }
 function select(selected:boolean,item?:Item){
  const {plan,undo,kind}=state
  if(blocked()||!plan||kind&&kind!=='apply')return
  const items=plan.items.map(row=>(item?row===item:row.status==='conflict')&&row.status!=='unsupported'?{...row,selected}:row)
  try{set({plan:{...plan,items,next:applyPlan(plan.doc,plan.base,items)},undo})}
  catch(error){fail('preview',error)}
 }
 async function save(kind:'apply'|'undo'){
  const {busy,plan,undo,issue}=state
  if(busy||issue&&state.kind!==kind||kind==='undo'&&plan)return
  const change=kind==='apply'?plan:undo
  if(!change||change.base===change.next)return
  const {doc,base,next}=change
  set({...state,busy:true,kind})
  try{
   const result=await write({doc,base,next},issue?.outcome==='unknown')
   if(typeof result!=='boolean')return report(kind,result)
   // On conflict the profile owns the edit until the user resolves the comparison.
   source=undefined
   set(result?{done:kind,undo:kind==='apply'?{doc,base:next,next:base}:undefined}:{})
  }catch(error){fail(kind,error)}
 }
 function retry(){
  if(state.kind==='apply'||state.kind==='undo')return save(state.kind)
  if(source)return preview(source)
 }
 function cancel(){
  if(blocked())return
  source=undefined
  set({undo:state.undo,plan:state.issue?.operation==='preferences:import'?state.plan:undefined})
 }
 return {preview,select,save,retry,cancel,get:()=>state,subscribe:(listener:()=>void)=>{listeners.add(listener);return ()=>{listeners.delete(listener)}}}
}
