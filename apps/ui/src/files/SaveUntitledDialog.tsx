import {Select, Input, DialogFooter, Button, Dialog, Notice, Recovery} from '../ui'
import {useEffect,useEffectEvent,useLayoutEffect,useRef,useState} from 'react'
import {command,fileNameIssue,tabKey,type UntitledTab} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {detailCall} from '../projects/projectDetails'
import {t} from '../settings/text'
import {SaveConfirmation,type Loaded,saveUntitledFile,untitledTitle} from './editorDrafts'
import type {OpenFile} from './FileView'
import {fieldCause,returnToDraft,saveAreas,saveListing,saveProblem,type Area,type Entry,type Listing} from './saveAsRecovery'
import {DraftRecovery} from './DraftRecovery'
import {SaveAsIssue} from './SaveAsIssue'

const pending=new Map<string,SaveConfirmation>()
const operation='draft.saveUntitled'
const listeners=new Set<()=>void>()
export function pendingSaveAs(file:UntitledTab){
  return pending.get(tabKey(file))
}
export function subscribeSaveAs(receive:()=>void){
  listeners.add(receive)
  return ()=>{listeners.delete(receive)}
}
function markPending(key:string,value?:SaveConfirmation){
  if(pending.get(key)===value)return
  if(value)pending.set(key,value)
  else pending.delete(key)
  for(const receive of listeners)receive()
}


export function SaveAsConflict({file,text,onClose,onDiscard}:{
  file:OpenFile;text:string;onClose:()=>void;onDiscard:()=>void
}){
  const [busy,setBusy]=useState(false)
  const [pendingCopy,setPendingCopy]=useState(false)
  const [copy,setCopy]=useState<string>()
  const back=useRef<HTMLButtonElement>(null)
  useLayoutEffect(()=>{back.current?.focus()},[])
  return <Dialog className="save-as-conflict" label={t('saveAsDiverged')} onClose={()=>{if(!busy)onClose()}}>
    <h2>{t('saveAsDiverged')}</h2>
    <p><code>{file.path}</code></p>
    {copy?<p role="status">{t('saveAsCopied',copy)}</p>:<p role="alert">{t('saveAsLocal')}</p>}
    <DraftRecovery file={file} text={text} canCompare onBusy={setBusy} onPending={setPendingCopy} onCopied={setCopy}/>
    <DialogFooter>
      <Button ref={back} disabled={busy} onClick={onClose}>{t('saveAsBack')}</Button>
      <Button variant={copy?'primary':'danger'} disabled={busy||pendingCopy} onClick={onDiscard}>{t(copy?'saveAsUseDisk':'saveAsDiscard')}</Button>
    </DialogFooter>
  </Dialog>
}

export function SaveUntitledDialog({file,expected,onClose,onSaved}:{file:UntitledTab;expected?:Loaded;onClose:()=>void;onSaved:(file:OpenFile)=>void}) {
  const {environmentId,workspaceId}=file.target
  const key=tabKey(file)
  const [resume]=useState(()=>pending.get(key))
  const [confirmation,confirm]=useState(resume)
  const [areas,setAreas]=useState<Area[]>(()=>[{target:{environmentId,workspaceId},name:t('drafts')}])
  const [area,setArea]=useState((resume?.destination.target??file.target).worktreeId??'')
  const target=areas.find(item=>(item.target.worktreeId??'')===area)?.target
  const [directory,setDirectory]=useState(resume?.destination.path.split('/').slice(0,-1).join('/')??'')
  const [listing,setListing]=useState<Listing>()
  const [listingError,setListingError]=useState<ActionReport>()
  const [areasError,setAreasError]=useState<ActionReport>()
  const [saveError,setSaveError]=useState<ActionReport|undefined>(()=>resume&&saveProblem(operation,resume.cause,resume.operation))
  const [folders,reloadFolder]=useState(0)
  const [projects,reloadProjects]=useState(0)
  const [readingProjects,setReadingProjects]=useState(true)
  const [readingFolder,setReadingFolder]=useState(true)
  const [name,setName]=useState(resume?.destination.path.split('/').at(-1)??'')
  const [initialized,setInitialized]=useState(!!resume)
  const [nameError,setNameError]=useState<string>()
  const input=useRef<HTMLInputElement>(null)
  const lock=useRef(false)
  const [busy,setBusy]=useState(false)
  const focusName=useRef(true)
  const diverged=confirmation?.diverged
  const selected=useEffectEvent(()=>area)
  useEffect(()=>{
    if(diverged)return
    let active=true
    setReadingProjects(true)
    const root={target:{environmentId,workspaceId},name:t('drafts')}
    void detailCall(send=>window.mirai!.command(send),command('workspace.projects',root.target)).then(result=>{
      if(!active)return
      const next=saveAreas(root,result.projects)
      if(projects)focusName.current=true
      setAreas(next)
      setAreasError(selected()&&!next.some(item=>item.target.worktreeId===selected())?
        saveProblem('workspace.projects',Object.assign(Error(),{code:'worktreeUnavailableInThisActivity'})):undefined)
    }).catch(error=>{if(active)setAreasError(saveProblem('workspace.projects',error))})
      .finally(()=>{if(active)setReadingProjects(false)})
    return ()=>{active=false}
  },[environmentId,workspaceId,projects,diverged])
  const suggestName=useEffectEvent((entries:Entry[])=>{
    if(!initialized){
      const names=new Set(entries.map(entry=>entry.name.toLowerCase()))
      const title=untitledTitle(file)
      let number=file.number,suggestion=title&&!/[<>:"|?*]/.test(title)&&!fileNameIssue(title,!area&&!directory)&&!names.has(title.toLowerCase())
        ?title:t('untitledFileName',number)
      while(names.has(suggestion.toLowerCase()))suggestion=t('untitledFileName',++number)
      setName(suggestion)
      setInitialized(true)
    }
  })
  const projectId=target?.projectId
  useEffect(()=>{
    if(diverged||area&&!projectId)return
    let active=true
    setReadingFolder(true)
    const location={environmentId,workspaceId,...projectId&&{projectId},...area&&{worktreeId:area}}
    void detailCall(send=>window.mirai!.command(send),command('files.list',location,{path:directory,directoryIdentity:true})).then(result=>{
      if(!active)return
      const next=saveListing(result,!area&&!directory)
      if(folders)focusName.current=true
      setListing(next)
      setListingError(undefined)
      suggestName(next.entries)
    }).catch(error=>{if(active)setListingError(saveProblem('files.list',error))})
      .finally(()=>{if(active)setReadingFolder(false)})
    return ()=>{active=false}
  },[environmentId,workspaceId,projectId,area,directory,folders,diverged])
  const problem=saveError??listingError??areasError
  const blocked=!!saveError&&returnToDraft(saveError.cause)&&!confirmation
  useLayoutEffect(()=>{
    if(initialized&&!busy&&!confirmation&&focusName.current){
      focusName.current=false
      input.current?.focus()
      input.current?.select()
    }
  })
  function clearConfirmation(){
    markPending(key)
    confirm(undefined)
  }
  async function save(){
    if(lock.current||blocked)return
    if(!confirmation){
      if(!listing||!target||saveError)return
      const issue=fileNameIssue(name,!area&&!directory)
      if(issue){
        setNameError(classify(issue))
        input.current?.focus()
        input.current?.select()
        return
      }
    }
    lock.current=true
    setBusy(true)
    try{
      const saved=confirmation?await confirmation.check():
        await saveUntitledFile(file,target!,directory?directory+'/'+name:name,expected,listing!.directoryIdentity)
      clearConfirmation()
      if(saved)onSaved(saved)
      else setSaveError(saveProblem(operation,confirmation?.cause))
    }catch(error){
      const cause=classify(error)
      const field=fieldCause(cause)
      if(error instanceof SaveConfirmation||confirmation&&!field&&cause!=='draftDestinationCreated'){
        const check=error instanceof SaveConfirmation?error:confirmation!
        markPending(key,check)
        confirm(check)
        setSaveError(saveProblem(operation,error instanceof SaveConfirmation?error.cause:error,check.operation))
      }else{
        clearConfirmation()
        if(field){
          setNameError(field)
          setSaveError(undefined)
          focusName.current=true
        }else setSaveError(saveProblem(operation,error))
      }
    }finally{lock.current=false;setBusy(false)}
  }
  function changeDirectory(value:string){
    setListing(undefined)
    setListingError(undefined)
    setSaveError(undefined)
    setNameError(undefined)
    setDirectory(value)
  }
  function recover(){
    if(!problem||lock.current)return
    if(confirmation){void save();return}
    if(returnToDraft(problem.cause)){onClose();return}
    if(problem===areasError)reloadProjects(n=>n+1)
    else{
      changeDirectory(directory)
      reloadFolder(n=>n+1)
    }
  }
  if(confirmation?.diverged)return <SaveAsConflict file={confirmation.destination} text={confirmation.content}
    onClose={onClose} onDiscard={()=>{
      clearConfirmation()
      onSaved(confirmation.acceptDestination())
    }}/>
  const frozen=busy||!!confirmation||blocked
  return <Dialog label={t('saveUntitledAs')} onClose={()=>{if(!lock.current)onClose()}}>
    <form className="stack new-file-form" onSubmit={event=>{event.preventDefault();void save()}}>
      <h2>{t('saveUntitledAs')}</h2>
      {listing&&<p>{t('createOnDisk')} <code>{listing.path}</code></p>}
      <label htmlFor="new-file-name">{t('newFileName')}<Input id="new-file-name" aria-invalid={!!nameError}
        aria-describedby={nameError?'new-file-error':undefined} ref={input} disabled={frozen||!initialized} value={name}
        onFocus={event=>event.currentTarget.select()} onChange={event=>{
          if(saveError?.cause!=='treeItemChanged')setSaveError(undefined)
          setNameError(undefined)
          setName(event.target.value)
        }}/></label>
      {nameError&&<Recovery><Notice tone="error"><p id="new-file-error" data-cause={nameError} role="alert">
        {t(nameError==='invalidName'?'nameInvalid':nameError==='reservedFileName'?'nameReserved':nameError==='invalidTabSelection'?'saveAsOpen':'nameOccupied')}
      </p></Notice></Recovery>}
      {(areas.length>1||!!area)&&<label>{t('saveFileLocation')}<Select disabled={frozen} value={area} onChange={event=>{
        setArea(event.target.value)
        changeDirectory('')
      }}>
        {!target&&<option value={area} disabled>{t('saveAsUnavailable')}</option>}
        {areas.map(item=><option key={item.target.worktreeId??''} value={item.target.worktreeId??''}>{item.name}</option>)}
      </Select></label>}
      <label>{t('folder')}<Select value="" disabled={frozen||!target||!listing&&!directory} onChange={event=>{
        const child=event.target.value
        if(child)changeDirectory(child==='..'?directory.split('/').slice(0,-1).join('/'):directory?directory+'/'+child:child)
      }}>
        <option value="">/ {directory}</option>
        {directory&&<option value="..">..</option>}
        {listing?.entries.filter(entry=>entry.directory).map(entry=><option key={entry.name} value={entry.name}>{entry.name}/</option>)}
      </Select></label>
      {problem&&<SaveAsIssue issue={problem} recover={recover} busy={busy||problem===areasError&&readingProjects||problem===listingError&&readingFolder}/>}
      <DialogFooter>
        <Button disabled={busy} onClick={onClose}>{t(confirmation?'saveAsBack':'cancel')}</Button>
        {!confirmation&&<Button variant="primary" type="submit" disabled={busy||!listing||!target||!!saveError||!!nameError}>
          {t(busy?'saving':'save')}
        </Button>}
      </DialogFooter>
    </form>
  </Dialog>
}
