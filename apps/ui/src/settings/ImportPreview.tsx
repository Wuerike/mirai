import {validRule} from '../../../../packages/contracts/src/bindings'
import {t} from './text'
import {useState} from 'react'
import {applyPlan,planImport,type Item} from '../../../../packages/contracts/src/importPlan'
import {appBindings,commandId} from './keymap'
import {profile,saveDocument} from './profile'
import {ExportSettings} from './ExportSettings'
type Doc='settings'|'keys'
export async function commands(){
 const {monacoBindings}=await import('./monacoBindings')
 return [...appBindings().map(b=>commandId(b.id)),...monacoBindings().map(b=>b.command??''),'mirai.markdown.bold']
}
export function ImportPreview(){
 const [plan,setPlan]=useState<{doc:Doc,base:string,items:(Item&{id:string})[]}>()
 const conflicts=plan?.items.filter(item=>item.status==='conflict')??[]
 const replacing=conflicts.filter(item=>item.selected).length
 const labels=new Map(appBindings().map(row=>[commandId(row.id),row.label]))
 function describe(value:unknown){
   if(!validRule(value))return JSON.stringify(value)??'—'
   const id=value.command.replace(/^-/,'')
   return [value.key,labels.get(id)??id].filter(Boolean).join(' · ')
 }
 const [undo,setUndo]=useState<{doc:Doc,base:string,next:string}>()
 const [error,setError]=useState('')
 async function preview(file:File){
  setError('');setPlan(undefined)
  try{
   const input=await file.text()
   const doc=file.name.toLowerCase()==='keybindings.json'?'keys':'settings'
   const base=profile()[doc]
   setPlan({doc,base,items:planImport(doc,base,input,doc==='keys'?await commands():[]).map(item=>({...item,id:crypto.randomUUID()}))})
  }catch(e){setError(String(e))}
 }
 function select(selected:boolean,index?:number){
  if(plan)setPlan({...plan,items:plan.items.map((item,i)=>(index===undefined?item.status==='conflict':index===i)?{...item,selected}:item)})
 }
 async function apply(){
  if(!plan)return
  const {doc,base,items}=plan
  if(await saveDocument(doc,applyPlan(doc,base,items),base)){
   setUndo({doc,base,next:profile()[doc]});setPlan(undefined)
  }
 }
 return <details open={!!plan||!!undo||!!error} className="preference-transfer">
 <summary>{t('transferSettings')}</summary>
 <label>{t('importSettingsOrKeys')}<input data-import-file type="file" accept=".json,.jsonc" onChange={e=>{const file=e.target.files?.[0];if(file)void preview(file)}}/></label>
 {error&&<div role="alert">{t('importInvalid')}<details><summary>{t('technicalInfo')}</summary>{error}</details></div>}
 {plan&&<section><h3>{t('reviewImport')}</h3>
 <p role="status">{t('importConflictCount',conflicts.length,replacing)}</p>
 {!!conflicts.length&&<div className="settings-actions"><button type="button" data-keep-all onClick={()=>select(false)}>{t('keepCurrentValues')}</button>
 <button type="button" data-replace-all onClick={()=>select(true)}>{t('replaceConflicts')}</button></div>}
 <div className="import-list">{plan.items.map((item,i)=><div className="import-choice" key={item.id}><label>
 <input type="checkbox" data-import-item disabled={item.status==='unsupported'} checked={item.selected} onChange={e=>select(e.target.checked,i)}/>
 <span>{plan.doc==='keys'?describe(item.value):item.name} · {item.status==='unsupported'?t('unsupportedItem'):item.status==='conflict'?t('conflictingItem'):t('supportedItem')}
 {plan.doc==='keys'?(item.current!==undefined&&<small>{t('currentShortcut',describe(item.current))}</small>):
    <small>{JSON.stringify(item.current)??'—'} → {JSON.stringify(item.value)}</small>}</span></label>
 {plan.doc==='keys'&&<details><summary>JSON</summary><pre>{JSON.stringify({current:item.current,value:item.value},null,2)}</pre></details>}
 </div>)}</div>
 <div className="settings-actions"><button type="button" onClick={()=>setPlan(undefined)}>{t('cancel')}</button>
 <button type="button" className="primary" data-apply-import onClick={()=>void apply()}>{t('applyImport')}</button></div></section>}
 {undo&&<button type="button" data-undo-import onClick={async()=>{if(await saveDocument(undo.doc,undo.base,undo.next))setUndo(undefined)}}>{t('undoImport')}</button>}
 <ExportSettings commands={commands}/>
 </details>
}
