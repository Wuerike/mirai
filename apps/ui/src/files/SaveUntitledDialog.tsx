import { Select, Input, DialogFooter, Button, Dialog } from '../ui'
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { command, fileNameIssue, type Target, type UntitledTab } from '@mirai/contracts'
import { t } from '../settings/text'
import { useAction, errorText } from '../ui/useAction'
import { saveUntitledFile, untitledTitle } from './editorDrafts'
import type { OpenFile } from './FileView'

type Area = {target:Target;name:string}
type Entry = {name:string;directory:boolean}
type Listing = {entries:Entry[];path:string}

export function SaveUntitledDialog({file,onClose,onSaved}:{file:UntitledTab;onClose:()=>void;onSaved:(file:OpenFile)=>void}) {
  const {environmentId,workspaceId}=file.target
  const [areas,setAreas]=useState<Area[]>(()=>[
    {target:{environmentId,workspaceId},name:t('drafts')},
    ...file.target.worktreeId ? [{target:file.target,name:file.target.worktreeId}] : [],
  ])
  const [area,setArea]=useState(file.target.worktreeId??'')
  const target=areas.find(item=>(item.target.worktreeId??'')===area)?.target
  const [directory,setDirectory]=useState('')
  const [listing,setListing]=useState<Listing>()
  const [listingError,setListingError]=useState('')
  const [name,setName]=useState('')
  const [initialized,setInitialized]=useState(false)
  const [nameError,setNameError]=useState('')
  const input=useRef<HTMLInputElement>(null)
  const {busy,error,setError,run}=useAction()
  useEffect(()=>{
    let active=true
    void window.mirai!.command(command('workspace.projects',{environmentId,workspaceId})).then(result=>{
      if(!active)return
      const projects=(result.projects as Record<string,unknown>[]).filter(item=>item.state==='Pronta' && typeof item.worktreeId==='string')
      setAreas(previous=>[
        previous[0],
        ...projects.map(project=>({target:{environmentId,workspaceId,projectId:String(project.projectId),worktreeId:String(project.worktreeId)},name:String(project.name)})),
        ...previous.slice(1).filter(item=>!projects.some(project=>project.worktreeId===item.target.worktreeId)),
      ])
    }).catch(()=>{})
    return ()=>{active=false}
  },[environmentId,workspaceId])
  const worktreeId=target?.worktreeId,projectId=target?.projectId
  const suggestName=useEffectEvent((entries:Entry[])=>{
    if(!initialized){
      const names=new Set(entries.map(entry=>entry.name.toLowerCase()))
      const title=untitledTitle(file)
      let number=file.number, suggestion=title && !/[<>:"|?*]/.test(title) && !fileNameIssue(title,!worktreeId&&!directory) && !names.has(title.toLowerCase())
        ? title : t('untitledFileName',number)
      while(names.has(suggestion.toLowerCase()))suggestion=t('untitledFileName',++number)
      setName(suggestion);setInitialized(true)
    }
  })
  useEffect(()=>{
    let active=true
    setListing(undefined);setListingError('')
    void window.mirai!.command(command('files.list',{environmentId,workspaceId,...projectId&&{projectId},...worktreeId&&{worktreeId}},{path:directory})).then(result=>{
      if(!active)return
      const entries=result.entries as Entry[]
      setListing({entries,path:String(result.path)})
      suggestName(entries)
    }).catch(error=>{if(active)setListingError(errorText(error))})
    return ()=>{active=false}
  },[environmentId,workspaceId,projectId,worktreeId,directory])
  useLayoutEffect(()=>{
    if(initialized){input.current?.focus();input.current?.select()}
  },[initialized])
  async function save(){
    if(busy || !listing || !target)return
    const issue=fileNameIssue(name,!target.worktreeId&&!directory)
    setError('')
    if(issue){setNameError(errorText(issue));return}
    setNameError('')
    const saved=await run(async()=>{
      try{return await saveUntitledFile(file,target,directory?directory+'/'+name:name)}
      catch(err){if(/EEXIST/.test(String(err))){setNameError(t('takenFileName',name));return}throw err}
    })
    if(saved)onSaved(saved)
  }
  function changeDirectory(value:string){
    setListing(undefined);setListingError('');setError('');setNameError('');setDirectory(value)
  }
  return <Dialog label={t('saveUntitledAs')} onClose={()=>{if(!busy)onClose()}}>
    <form className="stack new-file-form" onSubmit={event=>{event.preventDefault();void save()}}>
      <h2>{t('saveUntitledAs')}</h2>
      {listing&&<p>{t('createOnDisk')} <code>{listing.path}</code></p>}
      <label htmlFor="new-file-name">{t('newFileName')}<Input id="new-file-name" aria-invalid={!!nameError}
        aria-describedby={nameError?'new-file-error':undefined} ref={input} required disabled={busy||!initialized} value={name}
        onFocus={event=>event.currentTarget.select()} onChange={event=>{setError('');setNameError('');setName(event.target.value)}}/></label>
      {nameError&&<p id="new-file-error" role="alert">{nameError}</p>}
      {areas.length>1&&<label>{t('saveFileLocation')}<Select disabled={busy} value={area} onChange={event=>{
        setArea(event.target.value);setListing(undefined);setListingError('');setError('');setNameError('');setDirectory('')
      }}>{areas.map(item=><option key={item.target.worktreeId??''} value={item.target.worktreeId??''}>{item.name}</option>)}</Select></label>}
      <label>{t('folder')}<Select value="" disabled={busy||!listing} onChange={event=>{
        const child=event.target.value
        changeDirectory(child==='..' ? directory.split('/').slice(0,-1).join('/') : directory?directory+'/'+child:child)
      }}>
        <option value="">/ {directory}</option>
        {directory&&<option value="..">..</option>}
        {listing?.entries.filter(entry=>entry.directory).map(entry=><option key={entry.name} value={entry.name}>{entry.name}/</option>)}
      </Select></label>
      {(error||listingError)&&<p role="alert">{error||listingError}</p>}
      <DialogFooter>
        <Button disabled={busy} onClick={onClose}>{t('cancel')}</Button>
        <Button variant="primary" type="submit" disabled={busy||!listing||!name}>{busy?t('saving'):t('save')}</Button>
      </DialogFooter>
    </form>
  </Dialog>
}
