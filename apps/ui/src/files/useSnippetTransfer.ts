import {tabKey,type Target} from '@mirai/contracts'
import {useEffect,useRef,useState} from 'react'
import type {Session} from '../navigation'
import {workspacePath} from '../chat/mentions'
import {sameSession} from '../workspaces/renameRecovery'
import {placeSnippet,snippetFailure,type SnippetFailure} from './snippetRecovery'
import {formatSnippet,type Snippet} from './snippets'
import type {SelectionAnchor} from './editorTypes'
import type {OpenFile} from './FileView'

type Pick={point:SelectionAnchor;selection:Snippet;actions:boolean}
type Transfer={pick:Pick;target?:Target;block?:string;failure:SnippetFailure}
const uncertain=new Map<string,Transfer>()

export function useSnippetTransfer(file:OpenFile,absolute:string,available:()=>Session[],open:(session:Session)=>void){
  const key=tabKey(file)
  const [picker,setPicker]=useState<Pick>()
  const [transfer,setTransfer]=useState(()=>uncertain.get(key))
  const [busy,setBusy]=useState(false)
  const [copied,setCopied]=useState(false)
  const [waiting,setWaiting]=useState(false)
  const [copying,setCopying]=useState(false)
  const epoch=useRef(0)
  const locked=useRef(false)
  const sessions=useRef(available)
  sessions.current=available
  const navigate=useRef(open)
  navigate.current=open
  const source=useRef<HTMLElement|null>(null)
  useEffect(()=>()=>{epoch.current++},[])
  useEffect(()=>{
    if(!busy)return
    const timer=setTimeout(()=>setWaiting(true),400)
    return ()=>{clearTimeout(timer);setWaiting(false)}
  },[busy])
  useEffect(()=>{
    if(!copied)return
    const timer=setTimeout(()=>setCopied(false),3000)
    return ()=>clearTimeout(timer)
  },[copied])
  function choose(pick:Pick){
    if(locked.current||transfer)return
    source.current=document.activeElement instanceof HTMLElement?document.activeElement:null
    setCopied(false)
    setPicker(pick)
  }
  function cancel(){
    epoch.current++
    locked.current=false
    setBusy(false)
    setTransfer(undefined)
    uncertain.delete(key)
    source.current?.focus()
  }
  function start(clipboard=false){
    setCopying(clipboard)
    locked.current=true
    setBusy(true)
    setPicker(undefined)
    return ++epoch.current
  }
  async function copy(pick:Pick){
    if(locked.current)return
    const id=start(true)
    try{
      await navigator.clipboard.writeText(pick.selection.text)
      if(epoch.current!==id)return
      cancel()
      setCopied(true)
    }catch{
      if(epoch.current===id){
        setTransfer({pick,failure:{issue:snippetFailure('clipboard.writeText','clipboardUnavailable','unavailable')}})
        locked.current=false
        setBusy(false)
      }
    }
  }
  async function deliver(pick:Pick,target:Target,block:string,previous?:SnippetFailure){
    if(locked.current)return
    const id=start()
    const current=()=>sessions.current().find(session=>!session.ended&&sameSession(session.target,target))
    const failure=await placeSnippet(target,block,req=>window.mirai!.command(req),
      ()=>epoch.current===id&&!!current(),previous)
    if(epoch.current!==id)return
    setBusy(false)
    locked.current=false
    const destination=current()
    if(failure){
      const next={pick,target,block,failure}
      if(failure.attempt||failure.review)uncertain.set(key,next)
      else uncertain.delete(key)
      setTransfer(next)
    }else if(destination){
      uncertain.delete(key)
      setTransfer(undefined)
      navigate.current(destination)
    }
  }
  function send(pick:Pick,session:Session){
    const path=file.target.worktreeId?workspacePath(absolute,session.cwd??''):file.path
    void deliver(pick,session.target,formatSnippet(path,pick.selection))
  }
  function recover(){
    if(!transfer||locked.current)return
    const {pick,failure,target,block}=transfer
    const {operation,outcome}=failure.issue
    if(operation==='clipboard.writeText'){void copy(pick);return}
    if(operation==='session.lifecycle'&&outcome==='changed'){
      if(!available().length){setTransfer({pick,failure:{issue:snippetFailure(operation,'noSessions','changed')}});return}
      setTransfer(undefined)
      uncertain.delete(key)
      setPicker({...pick,actions:false})
      return
    }
    if(target&&block)void deliver(pick,target,block,failure)
  }
  return {picker,setPicker,choose,send,copy,issue:transfer?.failure.issue,recover,cancel,busy,copied,waiting,copying}
}
