import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import type {Target} from '@mirai/contracts'
import {t} from '../settings/text'
import {Button} from '../ui'
import {readImage} from './ImageView'
import {MarkdownIssue} from './MarkdownIssue'
import {loadImagePreview} from './imageLoad'

export function MarkdownImage({target,path,alt,title,source}:{
  target:Target;path?:string;alt:string;title:string;source:()=>void
}){
  const [url,setUrl]=useState<string>()
  const [cause,setCause]=useState<string>()
  const [busy,setBusy]=useState(false)
  const [revision,retry]=useState(0)
  const [expanded,expand]=useState(false)
  const [scaled,setScaled]=useState(false)
  const scope=JSON.stringify(target)
  const image=useRef<HTMLImageElement>(null)
  // The decoded URL may arrive before React has committed the replacement.
  // Wait for the node, and leave focus alone if the user has moved elsewhere.
  useLayoutEffect(()=>{
    if(revision&&url&&document.activeElement===document.body)image.current?.focus({preventScroll:true})
  },[revision,url])
  useEffect(()=>{
    if(!path)return
    if(!revision)setCause(undefined)
    setUrl(undefined)
    setBusy(true)
    return loadImagePreview(()=>readImage(JSON.parse(scope) as Target,path),async url=>{
      const picture=new Image()
      picture.src=url
      await picture.decode()
    },url=>{
      setUrl(url)
      setBusy(false)
      setCause(undefined)
    },cause=>{
      setBusy(false)
      setCause(cause)
    })
  },[scope,path,revision])
  // Keep a stable slot while resolving a missing image. A large replacement
  // can be expanded explicitly without moving the reader on a retry.
  if(url&&!revision)return <img ref={image} src={url} alt={alt} title={title||undefined} tabIndex={-1}/>
  return <div className="md-image-slot" data-expanded={expanded||undefined}>
    {url?<><img ref={image} src={url} alt={alt} title={title||undefined} tabIndex={-1}
      onLoad={({currentTarget:img})=>setScaled(img.naturalHeight>img.clientHeight)}/>
      {scaled&&<Button size="sm" aria-expanded={expanded} onClick={()=>expand(!expanded)}>
        {t(expanded?'fitToWindow':'actualSize')}
      </Button>}
    </>:path&&!cause?<span aria-busy="true">{t('loading')}</span>:
      <MarkdownIssue operation="files.readBinary" cause={cause??'invalidPath'} busy={busy}
        recover={()=>retry(previous=>previous+1)} source={source}/>}
  </div>
}
