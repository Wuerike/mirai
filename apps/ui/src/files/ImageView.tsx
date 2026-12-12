import { t } from '../settings/text'
import { useEffect, useState } from 'react'
import { command, type Target } from '@mirai/contracts'
import { errorText } from '../ui/useAction'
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
export function useImageUrl(target:Target,path:string|undefined) {
  const [state,setState]=useState<{url?:string;size?:number;error?:string}>({})
  useEffect(()=>{
    if(!path) return
    let active=true, url=''
    setState({})
    void readImage(target,path).then(result=>{
      url=result.url
      if(active) setState(result)
      else URL.revokeObjectURL(url)
    }).catch(error=>{if(active) setState({error:errorText(error)})})
    return ()=>{active=false;if(url) URL.revokeObjectURL(url)}
  },[target,path])
  return state
}

function bytes(size:number) {
  return size<1024 ? `${size} B` : size<2**20 ? `${(size/1024).toFixed(1)} KB` : `${(size/2**20).toFixed(1)} MB`
}

/** An image file, fitted to the view; a click shows it at its real size. */
export function ImageView({target,path,onInfo}:{target:Target;path:string;onInfo:(info:string)=>void}) {
  const {url,size,error}=useImageUrl(target,path)
  const [actual,setActual]=useState(false)
  if(error) return <p className="file-error" role="alert">{error}</p>
  return <div className="image-view" data-actual={actual || undefined}>
    {url && <button type="button" className="image-frame" title={actual ? t("Ajustar à janela") : t("Tamanho real")} onClick={()=>setActual(!actual)}>
      <img src={url} alt={path.split('/').at(-1)} onLoad={event=>{
        const image=event.currentTarget
        onInfo(`${image.naturalWidth} × ${image.naturalHeight}${size ? ` · ${bytes(size)}` : ''}`)
      }}/>
    </button>}
  </div>
}
