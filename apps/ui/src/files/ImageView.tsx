import { Button } from '../ui'
import { readTabView, useTabScroll, writeTabView } from '../tabs/tabViewState'
import { t } from '../settings/text'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { command, type Target } from '@mirai/contracts'
import { errorText, useAction } from '../ui/useAction'
import { imageType } from './views'

/** A blob URL for an image of the activity, read through the service; the caller revokes it. */
export async function readImage(target:Target,path:string) {
  const result=await window.mirai!.command(command('files.readBinary',target,{path}))
  const bytes=Uint8Array.from(atob(String(result.base64)),char=>char.charCodeAt(0))
  return {url:URL.createObjectURL(new Blob([bytes],{type:imageType(path) ?? 'application/octet-stream'})),size:Number(result.size)}
}

/** A path written in a document, such as `../img/a.png`, from the document's own folder; undefined when it leaves the area. */
export function relativePath(document:string,src:string) {
  if(/^[a-z][a-z\d+.-]*:|^\/|^#/i.test(src)) return undefined
  const parts=document.split('/').slice(0,-1)
  for(const part of decodeURI(src.split(/[?#]/)[0]).split('/')) {
    if(part==='..') {if(!parts.length) return undefined;parts.pop()}
    else if(part && part!=='.') parts.push(part)
  }
  return parts.join('/')
}

/** A blob URL for an image of the activity, revoked when the caller lets go of it. */
export function useImageUrl(target:Target,path:string|undefined,revision=0) {
  const [state,setState]=useState<{url?:string;size?:number;error?:string}>({})
  const read=useEffectEvent((path:string)=>readImage(target,path))
  const {environmentId,workspaceId,projectId,worktreeId}=target
  // biome-ignore lint/correctness/useExhaustiveDependencies: only file area IDs and the path identify an image.
  useEffect(()=>{
    if(!path) return
    let active=true, url=''
    setState({})
    void read(path).then(result=>{
      url=result.url
      if(active) setState(result)
      else URL.revokeObjectURL(url)
    }).catch(error=>{if(active) setState({error:errorText(error)})})
    return ()=>{active=false;if(url) URL.revokeObjectURL(url)}
  },[environmentId,workspaceId,projectId,worktreeId,path,revision])
  return state
}

function bytes(size:number) {
  return size<1024 ? `${size} B` : size<2**20 ? `${(size/1024).toFixed(1)} KB` : `${(size/2**20).toFixed(1)} MB`
}

/** An image file, fitted to the view; a click shows it at its real size. */
export function ImageView({target,path,onInfo,tab}:{tab:string;target:Target;path:string;onInfo:(info:string)=>void}) {
  const [revision,retry]=useState(0)
  const [broken,setBroken]=useState<string>()
  const reveal=useAction()
  const {url,size,error}=useImageUrl(target,path,revision)
  const [actual,setActual]=useState(()=>readTabView<boolean>(tab,'image-actual') ?? false)
  const scroller=useRef<HTMLDivElement>(null)
  const [loaded,setLoaded]=useState<string>()
  useTabScroll(scroller,tab,'image',actual && !!url && loaded===url)
  if(error||url&&broken===url)return <div className="file-no-preview">
    <p role="alert">{t('unreadableImage')}</p>
    {error&&<details><summary>{t('technicalInfo')}</summary>{error}</details>}
    <Button onClick={()=>{reveal.setError('');retry(value=>value+1)}}>{t('retryQuery')}</Button>
    <Button disabled={reveal.busy} onClick={()=>void reveal.run(()=>
      window.mirai!.command(command('files.reveal',target,{path})))}>{t('revealInFileManager')}</Button>
    {reveal.error&&<p role="alert">{reveal.error}</p>}
  </div>
  return <div className="image-view" ref={scroller} data-actual={actual || undefined}>
    {(!url||loaded!==url)&&<p role="status">{t('loading')}</p>}
    {url && <button type="button" className="image-frame" title={actual ? t('fitToWindow') : t('actualSize')} onClick={()=>{
      setActual(!actual);writeTabView(tab,'image-actual',!actual)
    }}>
      <img key={url} src={url} onError={()=>{setBroken(url);onInfo('')}} alt={path.split('/').at(-1)} onLoad={event=>{
        setLoaded(url)
        const image=event.currentTarget
        onInfo(`${image.naturalWidth} × ${image.naturalHeight}${size ? ` · ${bytes(size)}` : ''}`)
      }}/>
    </button>}
  </div>
}
