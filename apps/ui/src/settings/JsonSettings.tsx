import {ImportPreview} from "./ImportPreview"
import {lazy,Suspense,useState} from 'react'
import {choices,defaults,findPreferences,labels} from '../../../../packages/contracts/src/catalog'
import {saveDocument,updateSettings,useProfile} from './profile'
const Editor=lazy(()=>import('../files/CodeEditor'))
function Property({name,value}:{name:string,value:unknown}){
 const [draft,setDraft]=useState(typeof value==='object'?JSON.stringify(value):String(value))
 const title=labels[name]??name
 const options=choices[name]??(typeof value==='boolean'?['true','false']:undefined)
 const [err,setErr]=useState('')
 function apply(){
  try{
   const input=typeof value==='number'?Number(draft):name==='workbench.colorCustomizations'?JSON.parse(draft):draft
   setErr('')
   void updateSettings({[name]:input})
  }catch(error){setErr(String(error))}
 }
 return <div className="preference-row">
 <label htmlFor={name}>{title}{labels[name]&&<small>{name}</small>}</label>
 {options?<select id={name} name={name} autoComplete="off" spellCheck={false} value={String(value)} onChange={e=>void updateSettings({[name]:typeof value==='boolean'?e.target.value==='true':e.target.value})}>
 {options.map(o=><option key={o}>{o==='true'||o==='on'?'Ativado':o==='false'||o==='off'?'Desativado':o}</option>)}</select>:
 <input id={name} name={name} autoComplete="off" spellCheck={false} type={typeof value==='number'?'number':'text'} value={draft} onChange={e=>setDraft(e.target.value)} onBlur={()=>{if(draft!==(typeof value==='object'?JSON.stringify(value):String(value)))apply()}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/>}
 {err&&<span role="alert">{err}</span>}
 {JSON.stringify(value)!==JSON.stringify(defaults[name as keyof typeof defaults])&&<button data-restore={name} type="button" onClick={()=>void updateSettings({[name]:undefined})}>Restaurar padrão</button>}
 </div>
}
export function JsonSettings(){
 const state=useProfile()
 const [query,search]=useState('')
 const [file,setFile]=useState<{doc:'settings'|'keys',base:string,text:string}>()
 const matches=findPreferences(query)
 if(file)return <section className="settings-file">
 <h3>{file.doc==='keys'?'keybindings.json':'settings.json'}</h3>
 <div style={{height:'50vh',position:'relative'}}><Suspense fallback="…"><Editor path="settings.json" value={file.text} onChange={text=>setFile({...file,text})}/></Suspense></div>
 <div className="settings-actions"><button data-close-json type="button" onClick={()=>setFile(undefined)}>Cancelar</button>
 <button type="button" className="primary" onClick={async()=>{if(await saveDocument(file.doc,file.text,file.base))setFile(undefined)}}>Salvar</button></div>
 </section>
 return <section className="preferences-panel">
 <div className="settings-actions">{(['settings','keys'] as const).map(doc=><button data-json={doc} key={doc} type="button" onClick={()=>setFile({doc,base:state[doc],text:state[doc]})}>{doc==='settings'?'settings.json':'keybindings.json'}</button>)}</div>
 <ImportPreview/>
 <label>Buscar configuração<input type="search" name="preference-search" autoComplete="off" placeholder="Ex. editor.fontSize…" value={query} list="preference-keys" onChange={e=>search(e.target.value)}/></label>
 <datalist id="preference-keys">{matches.map(key=><option key={key} value={key}/>)}</datalist>
 {!matches.length&&<p role="status">Nenhuma configuração encontrada.</p>}
 {matches.map(key=><Property name={key} key={key+JSON.stringify(state.values[key])} value={state.values[key]}/>)}
 </section>
}
