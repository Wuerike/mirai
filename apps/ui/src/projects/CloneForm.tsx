import { t } from '../settings/text'
import {useState} from 'react'
import {invoke} from './request'
import {Icon} from '../Icon'
import {errorText} from '../ui/useAction'

const branchWidth=210
let context:CanvasRenderingContext2D|null=null
export function clip(text:string){
  context??=document.createElement('canvas').getContext('2d')
  if(!context)return text
  context.font=getComputedStyle(document.body).font
  if(context.measureText(text).width<=branchWidth)return text
  let end=text.length
  while(end>1 && context.measureText(text.slice(0,end)+'…').width>branchWidth)end--
  return text.slice(0,end)+'…'
}

interface Entry {path:string;name:string;branches:string[];reference:string;error?:string}

export function CloneForm({environmentId,registered,onSaved,onCancel}:{environmentId:string;registered:string[];onSaved:(paths:string[])=>Promise<void>;onCancel?:()=>void}){
  const [entries,setEntries]=useState<Entry[]>([])
  const [savedPaths,setSavedPaths]=useState<string[]>([])
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const valid=entries.filter(entry=>!entry.error)
  const update=(path:string,change:Partial<Entry>)=>setEntries(current=>current.map(entry=>entry.path===path ? {...entry,...change} : entry))
  async function pick(){
    setError('')
    try {
      const known=new Set([...registered,...savedPaths,...entries.map(entry=>entry.path)])
      const picked=(await window.mirai!.pickFolders()).filter(path=>!known.has(path))
      const found=await Promise.all(picked.map(async (path):Promise<Entry>=>{
        try {
          const data=await invoke(environmentId,'project.branches',{path})
          return {path:String(data.path),name:String(data.name),branches:data.branches as string[],reference:String(data.defaultBranch)}
        } catch(err) { return {path,name:path,branches:[],reference:'',error:errorText(err)} }
      }))
      setEntries(current=>{
        const seen=new Set([...registered,...savedPaths,...current.map(entry=>entry.path)])
        const added:Entry[]=[]
        for(const entry of found) if(!seen.has(entry.path)){seen.add(entry.path);added.push(entry)}
        return [...current,...added]
      })
    } catch(err) { setError(errorText(err)) }
  }
  async function save(event:React.FormEvent){
    event.preventDefault()
    if(busy)return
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
  return <form className="clone-form" onSubmit={save}>
    <button type="button" className="folder-trigger" disabled={busy} onClick={()=>void pick()}><Icon name="folder"/>{t('chooseFolders')}</button>
    {entries.map(entry=><div key={entry.path} className="clone-entry">
      <div><strong>{entry.name}</strong><code>{entry.path}</code></div>
      {entry.error ? <p role="alert">{entry.error}</p> :
        <select aria-label={t('referenceForProject')+entry.name} title={entry.reference} required value={entry.reference} disabled={busy} onChange={e=>update(entry.path,{reference:e.target.value})}>
          <option value="">{entry.branches.length ? t('selectBranch') : t('noBranchesAvailable')}</option>
          {entry.branches.map(branch=><option key={branch} value={branch} title={branch}>{clip(branch)}</option>)}</select>}
      <button type="button" className="ghost-button" disabled={busy} onClick={()=>setEntries(current=>current.filter(item=>item.path!==entry.path))}>{t('remove')}</button>
    </div>)}
    {(entries.length>0 || savedPaths.length>0) && <button type="submit" className="primary" disabled={busy || (entries.length>0 && !valid.length) || valid.some(entry=>!entry.reference)}>
      {valid.length>1 ? t('saveProjects') : t('saveProject')}</button>}
    {onCancel && <button type="button" disabled={busy} onClick={onCancel}>{t('cancel')}</button>}
    {error && <p role="alert">{error}</p>}
  </form>
}
