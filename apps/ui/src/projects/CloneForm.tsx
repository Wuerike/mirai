import { t } from '../settings/text'
import {useEffect,useState} from 'react'
import {invoke} from './request'
import {Icon} from '../Icon'
import {errorText} from '../ui/useAction'
import {BranchPicker} from './BranchPicker'

interface Entry {path:string;name:string;branches:string[];reference:string;error?:string}

export type CloneFormState={pending:boolean;canSubmit:boolean;busy:boolean}
export function CloneForm({environmentId,registered,onSaved,onCancel,formId,onStateChange}:{environmentId:string;registered:string[];onSaved:(paths:string[])=>Promise<void>;onCancel?:()=>void;formId?:string;onStateChange?:(state:CloneFormState)=>void}){
  const [entries,setEntries]=useState<Entry[]>([])
  const [savedPaths,setSavedPaths]=useState<string[]>([])
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [picking,setPicking]=useState(false)
  const valid=entries.filter(entry=>!entry.error)
  const ignored=entries.length-valid.length
  const pending=entries.length>0||savedPaths.length>0
  const canSubmit=pending&&!busy&&!picking&&(!entries.length||valid.length>0)&&valid.every(entry=>!!entry.reference)
  useEffect(()=>onStateChange?.({pending,canSubmit,busy:busy||picking}),[onStateChange,pending,canSubmit,busy,picking])
  const update=(path:string,change:Partial<Entry>)=>setEntries(current=>current.map(entry=>entry.path===path ? {...entry,...change} : entry))
  async function pick(){
    setError('');setPicking(true)
    try {
      const known=new Set([...registered,...savedPaths,...entries.map(entry=>entry.path)])
      const picked=(await window.mirai!.pickFolders()).filter(path=>!known.has(path))
      const found=await Promise.all(picked.map(async (path):Promise<Entry>=>{
        try {
          const data=await invoke(environmentId,'project.branches',{path})
          return {path:String(data.path),name:String(data.name),branches:data.branches as string[],reference:String(data.defaultBranch)}
        } catch(err) { return {path,name:path.split(/[\\/]/).filter(Boolean).at(-1)??path,branches:[],reference:'',error:errorText(err)} }
      }))
      setEntries(current=>{
        const seen=new Set([...registered,...savedPaths,...current.map(entry=>entry.path)])
        const added:Entry[]=[]
        for(const entry of found) if(!seen.has(entry.path)){seen.add(entry.path);added.push(entry)}
        return [...current,...added]
      })
    } catch(err) { setError(errorText(err)) } finally {setPicking(false)}
  }
  async function save(event:React.FormEvent){
    event.preventDefault()
    if(!canSubmit)return
    setBusy(true);setError('')
    const remaining:Entry[]=[],saved=[...savedPaths]
    for(const entry of entries){
      if(entry.error){remaining.push(entry);continue}
      try { await invoke(environmentId,'project.save',{path:entry.path,reference:entry.reference}); saved.push(entry.path) }
      catch(err) { remaining.push({...entry,error:errorText(err)}) }
    }
    setEntries(remaining);setSavedPaths(saved)
    try { await onSaved(remaining.length ? [] : saved) }
    catch(err) { setError(errorText(err)) } finally { setBusy(false) }
  }
  return <form id={formId} className="clone-form" onSubmit={save}>
    <button type="button" className="folder-trigger" disabled={busy||picking} onClick={()=>void pick()}><Icon name="folder"/>{t('chooseFolders')}</button>
    {entries.map(entry=><div key={entry.path} className="clone-entry">
      <div><strong>{entry.name}</strong>{entry.name!==entry.path&&<code>{entry.path}</code>}</div>
      {entry.error ? <p role="alert">{entry.error}</p> :
        <BranchPicker name={entry.name} branches={entry.branches} reference={entry.reference} disabled={busy}
          change={reference=>update(entry.path,{reference})}/>}
      <button type="button" className="ghost-button" disabled={busy} onClick={()=>setEntries(current=>current.filter(item=>item.path!==entry.path))}>{t('remove')}</button>
    </div>)}
    <div role="status">
      {!!savedPaths.length&&<p>{t('registeredCount',savedPaths.length)}</p>}
      {!!ignored&&<p>{ignored===1?t('skipFolder'):t('skipFolders',ignored)}</p>}
    </div>
    {!formId&&pending&&<button type="submit" className="primary" disabled={!canSubmit}>
      {busy?t('saving'):!entries.length?t('finishImport'):valid.length>1?t('saveProjectsCount',valid.length):t('saveProject')}</button>}
    {onCancel && <button type="button" disabled={busy} onClick={onCancel}>{t('cancel')}</button>}
    {error && <p role="alert">{error}</p>}
  </form>
}
