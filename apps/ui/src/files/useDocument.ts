import {useEffect,useRef,useState} from 'react'
import {visibleFiles} from '../explorer/visibleFiles'
import {classify} from '../tabs/tabRecovery'
import {releaseEditor,reserveEditor} from './ReleaseIssue'
import type {FileDraftEditor} from './editorDrafts'
import type {OpenFile} from './FileView'

export function useDocument(editor:FileDraftEditor<OpenFile>,needsText:boolean){
  const {target,path}=editor.file
  const [imageRevision,refreshImage]=useState(0)
  const [held,setHeld]=useState(!target.worktreeId)
  const [reservation,setReservation]=useState<string>()
  const [watch,setWatch]=useState<string>()
  const reserve=useRef<()=>Promise<boolean>>(async()=>true)
  const retryWatch=useRef<()=>void>(()=>{})
  useEffect(()=>{
    if(!target.worktreeId)return
    const editorId=crypto.randomUUID()
    let active=true,job:Promise<boolean>|undefined
    function acquire(){
      if(job)return job
      job=reserveEditor(target,path,editorId).then(()=>{
        if(active){setHeld(true);setReservation(undefined)}
        return active
      },error=>{
        if(active){setHeld(false);setReservation(classify(error))}
        return false
      }).finally(()=>{job=undefined})
      return job
    }
    reserve.current=acquire
    void acquire()
    function release(){
      if(!active)return
      active=false
      // A refused or lost reply can still have acquired the lease.
      const free=()=>releaseEditor(target,path,editorId)
      if(job)void job.then(free)
      else free()
    }
    window.addEventListener('pagehide',release)
    return ()=>{window.removeEventListener('pagehide',release);release()}
  },[target,path])
  useEffect(()=>{
    if(!held)return
    let active=true,disconnected=false,checking=false
    let first=true
    function refresh(){
      if(needsText)void editor.refresh()
      else if(!first)refreshImage(value=>value+1)
      first=false
    }
    const handle=visibleFiles.observe(target,'files',[path],()=>{
      if(active&&!disconnected&&!checking)refresh()
    },issue=>{
      if(!active)return
      setWatch(issue?.cause)
      if(issue){disconnected=true;return}
      if(disconnected){
        disconnected=false
        checking=true
        void reserve.current().then(confirmed=>{
          checking=false
          if(confirmed&&active&&!disconnected)refresh()
        })
      }
    })
    retryWatch.current=handle.retry
    return ()=>{active=false;handle.close();editor.cancelReads()}
  },[target,path,editor,held,needsText])
  return {held,reservation,watch,imageRevision,reserve:()=>reserve.current(),retryWatch:()=>retryWatch.current()}
}
