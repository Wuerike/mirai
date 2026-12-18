import {defaultFiles} from './defaultFiles'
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
export function JsonSettings({advanced=false}:{advanced?:boolean}){
 const state=useProfile()
 const [query,search]=useState('')
 const [problem,setProblem]=useState('')
 const [loading,setLoading]=useState(false)
 const [file,setFile]=useState<{reference?:boolean,doc:'settings'|'keys',base:string,text:string}>()
 async function showDefaults(doc:'settings'|'keys'){
  setLoading(true)
  setProblem('')
  try{
   const files=await defaultFiles()
   setFile({doc,reference:true,text:files[doc],base:files[doc]})
  }catch(error){setProblem(String(error))}
  finally{setLoading(false)}
 }
 const matches=findPreferences(query).filter(key=>key.startsWith('editor.')||key.startsWith('terminal.integrated.'))
 if(file)return <section className="settings-file">
 <header className="settings-file-heading">
 <h3>{file.reference?'default-':''}{file.doc==='keys'?'keybindings.json':'settings.json'}</h3>
 {file.reference?<p>Somente leitura · Padrões do Mirai para esta plataforma. Copie apenas os itens que deseja personalizar para o seu arquivo.</p>:<p>{file.doc==='keys'?'Edite seus atalhos personalizados. Uma lista vazia [] mantém os atalhos padrão.':'Edite as mesmas preferências das telas de configurações. Um objeto vazio {} mantém os valores padrão.'}</p>}
 <p>{file.reference?'Ctrl+F para pesquisar':'JSON com comentários (JSONC) · Ctrl+Espaço para sugestões'}</p>
 </header>
 <div className="settings-code"><Suspense fallback="Carregando editor…"><Editor readOnly={file.reference} path={file.doc==='keys'?'keybindings.json':'settings.json'} value={file.text} onChange={text=>setFile({...file,text})}/></Suspense></div>
 <div className="settings-actions"><button data-close-json type="button" onClick={()=>setFile(undefined)}>{file.reference?'Voltar':'Cancelar'}</button>
 {!file.reference&&<button type="button" className="primary" onClick={async()=>{if(await saveDocument(file.doc,file.text,file.base))setFile(undefined)}}>Salvar</button>}</div>
 </section>
 if(advanced)return <section className="settings-file">
 <p className="page-lede">Seus arquivos guardam personalizações e valores migrados. Consulte os padrões separadamente para ver o que o Mirai usa quando uma opção não foi definida.</p>
 {(['settings','keys'] as const).map(doc=><div className="settings-document" key={doc}>
 <div><h2>{doc==='settings'?'Preferências':'Atalhos de teclado'}</h2>
 <p>{doc==='settings'?'Ajustes de editor, terminal, aparência e sessões.':'Combinações de teclas, comandos e condições de foco.'}</p></div>
 <div className="settings-actions">
 <button type="button" disabled={loading} data-defaults={doc} onClick={()=>void showDefaults(doc)}>Ver padrões</button>
 <button type="button" disabled={loading} data-json={doc} onClick={()=>setFile({doc,base:state[doc],text:state[doc]})}>Editar {doc==='settings'?'settings.json':'keybindings.json'}</button></div>
 </div>)}
 {loading&&<p role="status">Carregando padrões…</p>}
 {problem&&<p role="alert">{problem}</p>}
 <ImportPreview/>
 </section>
 return <section className="preferences-panel">
 <label>Buscar configuração<input type="search" name="preference-search" autoComplete="off" placeholder="Ex. editor.fontSize…" value={query} list="preference-keys" onChange={e=>search(e.target.value)}/></label>
 <datalist id="preference-keys">{matches.map(key=><option key={key} value={key}/>)}</datalist>
 {!matches.length&&<p role="status">Nenhuma configuração encontrada.</p>}
 {matches.map(key=><Property name={key} key={key+JSON.stringify(state.values[key])} value={state.values[key]}/>)}
 </section>
}
