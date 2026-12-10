import {useState} from 'react'
import {invoke} from './request'
import {Icon} from '../Icon'

interface Entry {path:string;name:string;branches:string[];reference:string;error?:string}

export function CloneForm({environmentId,onSaved}:{environmentId:string;onSaved:()=>Promise<void>}){
  const [entries,setEntries]=useState<Entry[]>([])
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const valid=entries.filter(entry=>!entry.error)
  const allBranches=[...new Set(valid.flatMap(entry=>entry.branches))].sort()
  const update=(path:string,change:Partial<Entry>)=>setEntries(current=>current.map(entry=>entry.path===path ? {...entry,...change} : entry))
  async function pick(){
    setError('')
    try {
      const picked=(await window.mirai!.pickFolders()).filter(path=>!entries.some(entry=>entry.path===path))
      const found=await Promise.all(picked.map(async (path):Promise<Entry>=>{
        try {
          const data=await invoke(environmentId,'project.branches',{path})
          return {path:String(data.path),name:String(data.name),branches:data.branches as string[],reference:String(data.current)}
        } catch(err) { return {path,name:path,branches:[],reference:'',error:String(err)} }
      }))
      setEntries(current=>[...current,...found.filter(entry=>!current.some(item=>item.path===entry.path))])
    } catch(err) { setError(String(err)) }
  }
  function applyToAll(reference:string){
    setEntries(current=>current.map(entry=>entry.branches.includes(reference) ? {...entry,reference} : entry))
  }
  async function save(event:React.FormEvent){
    event.preventDefault()
    if(busy)return
    setBusy(true);setError('')
    const remaining:Entry[]=[]
    for(const entry of entries){
      if(entry.error){remaining.push(entry);continue}
      try { await invoke(environmentId,'project.save',{path:entry.path,reference:entry.reference}) }
      catch(err) { remaining.push({...entry,error:String(err)}) }
    }
    setEntries(remaining)
    try { await onSaved() } finally { setBusy(false) }
  }
  return <form onSubmit={save}>    <button type="button" className="folder-trigger" disabled={busy} onClick={()=>void pick()}><Icon name="folder"/>Escolher pastas</button>
    {valid.length>1 && <label>Aplicar branch a todos<select value="" disabled={busy} onChange={e=>applyToAll(e.target.value)}>
      <option value="">Selecionar branch</option>{allBranches.map(branch=><option key={branch}>{branch}</option>)}</select></label>}
    {entries.map(entry=><div key={entry.path} className="clone-entry">
      <div><strong>{entry.name}</strong><code>{entry.path}</code></div>
      {entry.error ? <p role="alert">{entry.error}</p> :
        <label>Referência de {entry.name}<select required value={entry.reference} disabled={busy} onChange={e=>update(entry.path,{reference:e.target.value})}>
          <option value="">{entry.branches.length ? 'Selecionar branch' : 'Nenhuma branch disponível'}</option>
          {entry.branches.map(branch=><option key={branch}>{branch}</option>)}</select></label>}
      <button type="button" disabled={busy} onClick={()=>setEntries(current=>current.filter(item=>item.path!==entry.path))}>Remover</button>
    </div>)}
    {entries.length>0 && <button type="submit" disabled={busy || !valid.length || valid.some(entry=>!entry.reference)}>
      {valid.length>1 ? 'Salvar projetos' : 'Salvar projeto'}</button>}
    {error && <p role="alert">{error}</p>}
  </form>
}
