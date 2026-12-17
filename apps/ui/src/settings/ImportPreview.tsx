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
 const [plan,setPlan]=useState<{doc:Doc,base:string,items:Item[]}>()
 const [undo,setUndo]=useState<{doc:Doc,base:string,next:string}>()
 const [error,setError]=useState('')
 async function preview(file:File){
  setError('');setPlan(undefined)
  try{
   const input=await file.text()
   const doc=file.name.toLowerCase()==='keybindings.json'?'keys':'settings'
   const base=profile()[doc]
   setPlan({doc,base,items:planImport(doc,base,input,doc==='keys'?await commands():[])})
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
 <summary>Importar e exportar</summary>
 <label>Importar settings.json ou keybindings.json<input data-import-file type="file" accept=".json,.jsonc" onChange={e=>{const file=e.target.files?.[0];if(file)void preview(file)}}/></label>
 {error&&<p role="alert">{error}</p>}
 {plan&&<section><h3>Revisar alterações</h3>
 <div className="settings-actions"><button type="button" data-keep-all onClick={()=>select(false)}>Manter atuais</button>
 <button type="button" data-replace-all onClick={()=>select(true)}>Substituir conflitos</button></div>
 <div className="import-list">{plan.items.map((item,i)=><label className="import-choice" key={item.name+JSON.stringify(item.value)}>
 <input type="checkbox" data-import-item disabled={item.status==='unsupported'} checked={item.selected} onChange={e=>select(e.target.checked,i)}/>
 <span>{item.name} · {item.status==='unsupported'?'Sem suporte':item.status==='conflict'?'Conflito':'Compatível'}
 <small>{JSON.stringify(item.current)??'—'} → {JSON.stringify(item.value)}</small></span></label>)}</div>
 <div className="settings-actions"><button type="button" onClick={()=>setPlan(undefined)}>Cancelar</button>
 <button type="button" className="primary" data-apply-import onClick={()=>void apply()}>Importar</button></div></section>}
 {undo&&<button type="button" data-undo-import onClick={async()=>{if(await saveDocument(undo.doc,undo.base,undo.next))setUndo(undefined)}}>Desfazer importação</button>}
 <ExportSettings commands={commands}/>
 </details>
}
