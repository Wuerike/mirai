import {useEffect,useRef,useState,type FormEvent} from 'react'
import {invoke} from './request'
import {Icon} from '../Icon'

type Directory={path:string;parent:string;directories:{name:string;path:string}[]}
function FolderPicker({environmentId,initial,choose,close}:{environmentId:string;initial:string;choose:(path:string)=>void;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null)
  const [address,setAddress]=useState(initial)
  const [requested,visit]=useState(initial)
  const [directory,setDirectory]=useState<Directory>()
  const [error,setError]=useState('')
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close()},[])
  useEffect(()=>{
    let active=true
    setDirectory(undefined);setError('')
    void invoke(environmentId,'project.folders',{path:requested}).then(data=>{
      if(active){setDirectory(data as Directory);setAddress(String(data.path))}
    }).catch(err=>{if(active)setError(String(err))})
    return ()=>{active=false}
  },[requested,environmentId])
  return <dialog ref={dialog} aria-label="Selecionar pasta do clone" className="folder-picker" onCancel={close}>
    <h3>Selecionar pasta do clone</h3>
    <form onSubmit={e=>{e.preventDefault();visit(address)}}><label>Ir para pasta<input value={address} onChange={e=>setAddress(e.target.value)}/></label>
      <button type="submit">Ir</button></form>
    {directory && <div className="directory-list">
      {directory.parent!==directory.path && <button type="button" onClick={()=>visit(directory.parent)}>↑ Pasta superior</button>}
      {directory.directories.map(entry=><button type="button" key={entry.path} onClick={()=>visit(entry.path)}><Icon name="folder"/>{entry.name}</button>)}
    </div>}
    {error && <p role="alert">{error}</p>}
    <div className="dialog-actions"><button type="button" onClick={close}>Cancelar</button>
      <button type="button" disabled={!directory} onClick={()=>directory && choose(directory.path)}>Selecionar esta pasta</button></div>
  </dialog>
}
export function CloneForm({environmentId,onSaved}:{environmentId:string;onSaved:()=>Promise<void>}){
  const [path,setPath]=useState('')
  const [picker,setPicker]=useState(false)
  const [lookup,setLookup]=useState<{path:string;branches:string[]}>()
  const [reference,setReference]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  useEffect(()=>{
    let active=true
    setError('');setLookup(undefined);setReference('')
    if(!path.trim())return
    const timer=setTimeout(()=>{
      void invoke(environmentId,'project.branches',{path}).then(data=>{
        if(active)setLookup({path,branches:data.branches as string[]})
      }).catch(err=>{if(active)setError(String(err))})
    },160)
    return ()=>{active=false;clearTimeout(timer)}
  },[environmentId,path])
  const branches=lookup?.path===path?lookup.branches:[]
  async function save(e:FormEvent){
    e.preventDefault()
    if(busy || !branches.includes(reference))return
    setBusy(true)
    try{
      await invoke(environmentId,'project.save',{path,reference})
      setPath('');await onSaved()
    }catch(err){setError(String(err))}finally{setBusy(false)}
  }
  return <><form onSubmit={save}>
    <label>Caminho do clone<input required value={path} onChange={e=>setPath(e.target.value)}/></label>
    <button type="button" className="folder-trigger" onClick={()=>setPicker(true)}><Icon name="folder"/>Escolher pasta</button>
    <label>Referência padrão<select required value={reference} disabled={!branches.length} onChange={e=>setReference(e.target.value)}>
      <option value="">{lookup?.path===path && !branches.length?'Nenhuma branch disponível':'Selecionar branch'}</option>
      {branches.map(branch=><option key={branch}>{branch}</option>)}</select></label>
    <button type="submit" disabled={busy || !branches.includes(reference)}>Salvar projeto</button>
    {error && <p role="alert">{error}</p>}
  </form>{picker && <FolderPicker environmentId={environmentId} initial={path} close={()=>setPicker(false)}
    choose={value=>{setPath(value);setPicker(false)}}/>}</>
}
