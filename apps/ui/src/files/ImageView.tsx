import {ImageIssue} from './ImageIssue'
import { readTabView, useTabScroll, writeTabView } from '../tabs/tabViewState'
import { t } from '../settings/text'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {detailCall} from '../projects/projectDetails'
import { appError, command, type Target } from '@mirai/contracts'
import {revealProblem,type FileProblem} from './fileRecovery'
import {loadImagePreview} from './imageLoad'
import { imageType } from './views'

/** A blob URL for an image of the activity, read through the service; the caller revokes it. */
export async function readImage(target:Target,path:string) {
  const result=await detailCall(request=>window.mirai!.command(request),command('files.readBinary',target,{path}))
  const bytes=imageBytes(result)
  return {url:URL.createObjectURL(new Blob([bytes],{type:imageType(path) ?? 'application/octet-stream'})),size:bytes.length}
}

export function imageBytes(result:{size?:unknown;base64?:unknown}){
  const {size,base64}=result
  if(typeof size!=='number'||!Number.isSafeInteger(size)||size<0||size>30*2**20||typeof base64!=='string'||
    base64.length!==4*Math.ceil(size/3))throw appError('invalidResponse')
  let decoded:string
  try{decoded=atob(base64)}catch{throw appError('invalidResponse')}
  if(decoded.length!==size)throw appError('invalidResponse')
  const bytes=new Uint8Array(size)
  for(let index=0;index<size;index++)bytes[index]=decoded.charCodeAt(index)
  return bytes
}

/** A path written in a document, such as `../img/a.png`, from the document's own folder; undefined when it leaves the area. */
export function relativePath(document:string,src:string) {
  let path:string
  try{path=decodeURIComponent(src.split(/[?#]/)[0])}catch{return undefined}
  if(!path||/^[a-z][a-z\d+.-]*:|^\/|[\\\0]/i.test(path))return undefined
  const parts=document.split('/').slice(0,-1)
  for(const part of path.split('/')) {
    if(part==='..') {if(!parts.length) return undefined;parts.pop()}
    else if(part && part!=='.') parts.push(part)
  }
  return parts.join('/')
}

function bytes(size:number) {
  return size<1024 ? `${size} B` : size<2**20 ? `${(size/1024).toFixed(1)} KB` : `${(size/2**20).toFixed(1)} MB`
}

/** An image file, fitted to the view; a click shows it at its real size. */
export function ImageView({target,path,onInfo,tab,revision=0}:{
  tab:string;target:Target;path:string;onInfo:(info:string)=>void;revision?:number
}){
  const [attempt,retry]=useState(0)
  const [image,setImage]=useState<{url:string;size:number}>()
  const [busy,setBusy]=useState(true)
  const [failure,setFailure]=useState<{operation:'image.decode'|'files.readBinary';cause:string}>()
  const [reveal,setReveal]=useState<FileProblem>()
  const [revealing,setRevealing]=useState(false)
  const launching=useRef(false)
  const [actual,setActual]=useState(()=>readTabView<boolean>(tab,'image-actual')??false)
  const scroller=useRef<HTMLDivElement>(null)
  const feedback=useRef<HTMLDivElement>(null)
  const trigger=useRef<Element|null>(null)
  const [loaded,setLoaded]=useState<string>()
  const key=JSON.stringify([target,path,revision,attempt])
  useTabScroll(scroller,tab,'image',actual&&!!image&&loaded===image.url)
  useEffect(()=>{
    const [area,file]=JSON.parse(key) as [Target,string]
    setBusy(true)
    setImage(undefined)
    setLoaded(undefined)
    onInfo('')
    let size=0
    return loadImagePreview(async()=>{
      const result=await readImage(area,file)
      size=result.size
      return result
    },async url=>{
      const decoder=new Image()
      decoder.src=url
      await decoder.decode()
    },url=>{
      setImage({url,size})
      setBusy(false)
      setFailure(undefined)
    },(cause,decoding)=>{
      setBusy(false)
      setFailure({cause,operation:decoding?'image.decode':'files.readBinary'})
    })
  },[key,onInfo])
  useLayoutEffect(()=>{
    const previous=trigger.current
    if(!previous||busy||revealing)return
    trigger.current=null
    if(document.activeElement!==document.body)return
    const next=(reveal&&feedback.current?.querySelector<HTMLButtonElement>('[data-operation="files.reveal"] button'))??
      feedback.current?.querySelector<HTMLButtonElement>('button:enabled')??
      scroller.current?.querySelector<HTMLButtonElement>('.image-frame')
    next?.focus({preventScroll:true})
  },[busy,revealing,reveal])
  async function showFolder(){
    if(launching.current)return
    trigger.current=document.activeElement
    if(reveal?.state==='unknown'){
      setReveal(undefined)
      return
    }
    launching.current=true
    setRevealing(true)
    try{
      const reply=await detailCall(send=>window.mirai!.command(send),command('files.reveal',target,{path}))
      if(!reply||typeof reply!=='object'||Array.isArray(reply)||Object.keys(reply).length)throw appError('invalidResponse')
      setReveal(undefined)
    }catch(error){setReveal(revealProblem(error))}
    finally{launching.current=false;setRevealing(false)}
  }
  return <>
    {!failure&&<div className="image-view" ref={scroller} data-actual={actual||undefined}>
      {(!image||loaded!==image.url)&&<p role="status">{t('loading')}</p>}
      {image&&<button type="button" className="image-frame" title={actual?t('fitToWindow'):t('actualSize')} onClick={()=>{
        setActual(!actual);writeTabView(tab,'image-actual',!actual)
      }}>
        <img key={image.url} src={image.url} alt={path.split('/').at(-1)} onError={()=>{
          onInfo('')
          setFailure({operation:'image.decode',cause:'invalidResponse'})
        }} onLoad={event=>{
          setLoaded(image.url)
          const el=event.currentTarget
          onInfo(`${el.naturalWidth} × ${el.naturalHeight} · ${bytes(image.size)}`)
        }}/>
      </button>}
    </div>}
    {(failure||reveal)&&<div className="image-feedback" ref={feedback}>
      {failure&&<ImageIssue {...failure} busy={busy} recover={()=>{
        trigger.current=document.activeElement
        retry(n=>n+1)
      }} reveal={()=>void showFolder()} revealDisabled={revealing||!!reveal}/>}
      {reveal&&<ImageIssue operation="files.reveal" cause={reveal.cause} unknown={reveal.state==='unknown'}
        busy={revealing} recover={()=>void showFolder()}/>}
    </div>}
  </>
}
