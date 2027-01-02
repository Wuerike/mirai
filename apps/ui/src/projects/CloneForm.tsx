import {useLayoutEffect,useRef,useState} from 'react'
import {formatMessage,type Command,type Data} from '@mirai/contracts'
import {Notice,Recovery,Button} from '../ui'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {t} from '../settings/text'
import {locale} from '../settings/locale'
import {BranchPicker} from './BranchPicker'
import {createFolderRegistry,createInitialCommit,folderIssue,prepareFolder,selectedFolders,type Folder} from './guideFolders'

export function CloneIdentity({name,path}:{name:string;path:string}){
  return <div><strong>{name}</strong>{name!==path&&<code>{path}</code>}</div>
}

export function CloneSummary({saved,ignored}:{saved:number;ignored:number}){
  return <div role="status">
      {!!saved&&<p>{t('registeredCount',saved)}</p>}
      {!!ignored&&<p>{ignored===1?t('skipFolder'):t('skipFolders',ignored)}</p>}
    </div>
}

export type CloneFormState={pending:boolean;canSubmit:boolean;busy:boolean}

const registry=createFolderRegistry()

function guidance({operation,cause,outcome}:ActionReport){
  if(operation==='project.initialCommit')
    return formatMessage({code:cause==='initialCommitIdentity'?cause:'initialCommitFailed',args:[]},locale())
  if(operation==='catalog.list')return t('guideFolderCatalog')
  if(operation==='mirai:pickFolders'){
    switch(cause){
      case 'installZenityToSelectFolders':return t('guideFolderPickerLinux')
      case 'windowsPowershellUnavailable':return t('folderPickerWindows')
      case 'unknownWindow':return t('folderPickerWindow')
      case 'invalidFolders':return t('folderPickerInvalid')
      case 'EACCES':return t('folderPickerDenied')
      default:return t('guideFolderPicker')
    }
  }
  if(outcome==='unknown')return t('guideFolderUnknown')
  if(outcome==='changed')return t('guideFolderChanged')
  switch(cause){
    case 'EACCES':return t('guideFolderDenied')
    case 'ENOSPC':return t('guideFolderStorage')
    case 'ENOENT':case 'ENOTDIR':return t('guideFolderMissing')
    case 'enterTheAbsoluteClonePath':case 'enterTheGitCloneRoot':case 'notAGitRepository':return t('guideFolderRoot')
    case 'invalidProject':case 'unknownProject':return t('folderInvalidProject')
    case 'noBranchesAvailable':return t('guideFolderEmpty')
    case 'projectBranchUnavailable':case 'selectAnAvailableBranchInTheClone':return t('guideFolderBranch')
    default:return t(operation==='project.save'?'guideFolderSave':'guideFolderRead')
  }
}

export function GuideFolderIssue({issue,retry,initialize,busy=false}:{
  issue:ActionReport;retry:()=>void;initialize?:()=>void;busy?:boolean
}){
  const [details,show]=useState(false)
  const footer=issue.operation==='catalog.list'||issue.operation==='mirai:pickFolders'
  const verify=issue.outcome==='unknown'||issue.outcome==='changed'
  return <div className={footer?'guide-folders-issue':'guide-folder-issue'} data-operation={issue.operation} data-outcome={issue.outcome}>
    <Notice tone="warn" actions={<>
      {initialize&&<Button size="sm" data-initial-commit disabled={busy} onClick={initialize}>{t('createInitialCommit')}</Button>}
      <Button size="sm" data-retry-folder variant={initialize?'ghost':'secondary'} disabled={busy} onClick={retry}>{t(verify?'guideFolderVerify':'tryAgain')}</Button>
      <Button variant="ghost" size="sm" disabled={busy} onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="alert">{initialize&&issue.cause==='noBranchesAvailable'?t('initialCommitHint'):guidance(issue)}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div>
}

async function call(request:Command){
  let timer:ReturnType<typeof setTimeout>|undefined
  try{
    return await Promise.race([window.mirai!.command(request),new Promise<Data>((_,reject)=>{
      timer=setTimeout(()=>reject(Object.assign(Error(),{code:'ETIMEDOUT'})),request.action==='catalog.list'?15000:40000)
    })])
  }finally{clearTimeout(timer)}
}

type CloneProps={
  environmentId:string;registered:string[];onSaved:(paths:string[])=>Promise<void>
  formId?:string;onStateChange?:(state:CloneFormState)=>void;onCancel?:()=>void
}

export function CloneForm(props:CloneProps){
  return <FolderBatch key={props.environmentId} {...props}/>
}

function FolderBatch({environmentId,registered,onSaved,formId,onStateChange,onCancel}:CloneProps){
  const report=(issue:ActionReport):ActionReport=>formId?issue:{...issue,intent:'projectFolder'}
  const [entries,setEntries]=useState<Folder[]>(()=>registry.entries(environmentId))
  const [saved,setSaved]=useState<string[]>([])
  const [footer,setFooter]=useState<ActionReport>()
  const [duplicate,setDuplicate]=useState(false)
  const [busy,setBusy]=useState(false)
  const lock=useRef(false),alive=useRef(false),form=useRef<HTMLFormElement>(null)
  const valid=entries.filter(entry=>!entry.issue)
  const pending=!!(entries.length||saved.length)
  const waiting=footer?.operation==='catalog.list'
  const canSubmit=pending&&!busy&&!waiting&&(!entries.length||valid.length>0)&&valid.every(entry=>!!entry.reference)
  useLayoutEffect(()=>{alive.current=true;return ()=>{alive.current=false}},[])
  useLayoutEffect(()=>onStateChange?.({pending,canSubmit,busy}),[onStateChange,pending,canSubmit,busy])
  useLayoutEffect(()=>{
    if(busy||document.activeElement!==document.body)return
    const root=form.current
    const focus=root?.querySelector<HTMLButtonElement>('[data-folder-trigger]')
    focus?.focus()
  },[busy])
  async function run(action:()=>Promise<void>){
    if(lock.current)return
    lock.current=true
    setBusy(true)
    try{await action()}
    finally{lock.current=false;if(alive.current)setBusy(false)}
  }
  async function pick(){
    setDuplicate(false)
    try{
      const known=new Set([...registered,...saved,...entries.map(entry=>entry.path)])
      const raw=await window.mirai!.pickFolders()
      if(!alive.current)return
      const found=await Promise.all(selectedFolders(raw,known).map(path=>prepareFolder(call,environmentId,path)))
      if(!alive.current)return
      const added=found.filter(entry=>{
        if(known.has(entry.path))return false
        known.add(entry.path)
        return true
      })
      setDuplicate(raw.length>0&&!added.length)
      setEntries([...entries,...added])
      setFooter(undefined)
    }catch(error){if(alive.current)setFooter(folderIssue('mirai:pickFolders',error,footer))}
  }
  async function sync(rest:Folder[],paths:string[]){
    try{
      await onSaved(rest.length?[]:paths)
      if(alive.current)setFooter(undefined)
    }catch(error){
      if(alive.current)setFooter(folderIssue('catalog.list',error,footer))
    }
  }
  async function save(only?:Folder){
    const rest:Folder[]=[],paths=[...saved]
    for(const entry of entries){
      if(only?entry!==only:entry.issue){rest.push(entry);continue}
      const failed=await registry.save(call,environmentId,entry)
      if(!alive.current)return
      if(failed)rest.push(failed)
      else paths.push(entry.path)
    }
    setEntries(rest)
    setSaved(paths)
    if(paths.length>saved.length||!rest.length)await sync(rest,paths)
  }
  async function retry(entry:Folder,initialize=false){
    const issue=entry.issue
    if(!issue)return
    if(issue.operation==='project.save'&&(issue.outcome!=='unchanged'||
      !['projectBranchUnavailable','selectAnAvailableBranchInTheClone','notAGitRepository'].includes(issue.cause)))return save(entry)
    const next=initialize?await createInitialCommit(call,environmentId,entry):await prepareFolder(call,environmentId,entry.path,entry)
    if(!alive.current)return
    const other=entries.filter(item=>item!==entry)
    if([...registered,...saved,...other.map(item=>item.path)].includes(next.path)){
      setEntries(other);setDuplicate(true)
    }else setEntries(entries.map(item=>item===entry?next:item))
  }
  return <form id={formId} className="clone-form guide-folder-form" ref={form} aria-busy={busy}
    onSubmit={event=>{event.preventDefault();if(canSubmit)void run(()=>save())}}>
    <Button data-folder-trigger disabled={busy||waiting} onClick={()=>void run(pick)}>{t('chooseFolders')}</Button>
    {entries.map(entry=><div key={entry.path} className="clone-entry" data-invalid={!!entry.issue||undefined}>
      <CloneIdentity name={entry.name} path={entry.path}/>
      {!entry.issue&&<BranchPicker name={entry.name} branches={entry.branches} reference={entry.reference} disabled={busy||waiting}
        change={reference=>setEntries(current=>current.map(item=>item===entry?{...item,reference,request:undefined}:item))}/>}
      <Button variant="ghost" disabled={busy||waiting||entry.issue?.outcome==='unknown'} onClick={()=>{
        setEntries(current=>current.filter(item=>item!==entry));setDuplicate(false)
      }}>{t('remove')}</Button>
      {entry.issue&&<Recovery source={entry.name}><GuideFolderIssue issue={report(entry.issue)} busy={busy||waiting}
        initialize={entry.initialSelection?()=>void run(()=>retry(entry,true)):undefined}
        retry={()=>void run(()=>retry(entry))}/></Recovery>}
    </div>)}
    <CloneSummary saved={saved.length} ignored={valid.length?entries.filter(entry=>entry.issue&&entry.issue.outcome!=='unknown').length:0}/>
    {duplicate&&<p role="status">{t('guideFolderDuplicate')}</p>}
    {footer&&<Recovery><GuideFolderIssue issue={report(footer)} busy={busy} retry={()=>void run(waiting?()=>sync(entries,saved):pick)}/></Recovery>}
    {!formId&&pending&&<Button variant="primary" type="submit" disabled={!canSubmit}>
      {busy?t('saving'):!entries.length?t('finishImport'):valid.length>1?t('saveProjectsCount',valid.length):t('saveProject')}
    </Button>}
    {onCancel&&<Button disabled={busy} onClick={onCancel}>{t('cancel')}</Button>}
  </form>
}
