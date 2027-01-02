import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import type {Target} from '@mirai/contracts'
import {IconButton} from '../ui'
import {t} from '../settings/text'
import {Icon} from '../Icon'
import {loadImagePreview} from '../files/imageLoad'
import {AttachmentIssue} from './AttachmentIssue'
import {attachmentHeader,attachmentLimit,attachmentRefusal,checkedAttachments,readAttachment,type Attachment} from './attachmentRecovery'
import {composerImages,setComposerImages} from './composerImages'

export type {Attachment} from './attachmentRecovery'
export interface DraftImage {url:string;file:File;preview?:'ready'|'failed'}

export function imageDraftError(images:DraftImage[]){
  return attachmentLimit(images.length,images.reduce((total,image)=>total+image.file.size,0))
}

export function addImages(current:DraftImage[],files:File[]){
  const images=[...current],errors=new Set<string>()
  let total=current.reduce((sum,i)=>sum+i.file.size,0)
  for(const file of files){
    const cause=attachmentRefusal(file,images.length,total)
    if(cause){errors.add(cause);continue}
    try{
      images.push({file,url:URL.createObjectURL(file)})
      total+=file.size
    }catch{errors.add('invalidImages')}
  }
  return {images,errors:[...errors]}
}

export function encodeImages(images:DraftImage[]){
  return Promise.all(images.map(({file})=>new Promise<{name:string;mediaType:string;data:string}>((resolve,reject)=>{
    const reader=new FileReader()
    const timer=setTimeout(()=>{reject(Error());reader.abort()},45000)
    const fail=()=>{clearTimeout(timer);reject(Error())}
    reader.onload=()=>{
      clearTimeout(timer)
      const prefix='data:'+file.type+';base64,'
      if(typeof reader.result!=='string'||!reader.result.startsWith(prefix))return fail()
      const data=reader.result.slice(prefix.length)
      if(!data||data.length!==4*Math.ceil(file.size/3))return fail()
      resolve({name:file.name,mediaType:file.type,data})
    }
    reader.onerror=reader.onabort=fail
    try{reader.readAsDataURL(file)}catch{fail()}
  })))
}

async function decode(src:string){
  const image=new Image()
  image.src=src
  await image.decode()
}

function DraftThumbnail({target,image,remove}:{target:Target;image:DraftImage;remove:(image:DraftImage)=>void}){
  const scope=JSON.stringify(target)
  useEffect(()=>{
    if(image.preview)return
    let active=true
    const area=JSON.parse(scope) as Target
    function resolve(preview:'ready'|'failed'){
      const images=composerImages(area)
      if(active&&images.includes(image))setComposerImages(area,images.map(item=>item===image?{...item,preview}:item))
    }
    async function check(){
      try{
        const header=await image.file.slice(0,12).arrayBuffer()
        if(!attachmentHeader(new Uint8Array(header),image.file.type))return resolve('failed')
        await decode(image.url)
        resolve('ready')
      }catch{resolve('failed')}
    }
    void check()
    return ()=>{active=false}
  },[image,scope])
  return <li className="attachment" data-preview={image.preview??'loading'}>
    {image.preview==='ready'?<img src={image.url} alt={image.file.name}/>:
      <span className="attachment-missing" aria-busy={!image.preview}><Icon name="image"/></span>}
    <IconButton variant="overlay" icon="x" size="xs" data-attachment-remove label={t('removeNamedAttachment',image.file.name)} title={t('remove')} onClick={()=>remove(image)}/>
  </li>
}

export function DraftImages({images,remove,target}:{images:DraftImage[];remove:(image:DraftImage)=>void;target:Target}){
  if(!images.length)return null
  const failed=images.find(i=>i.preview==='failed')
  return <>
    <ul className="attachments" aria-label={t('attachedImages')}>{images.map(image=>
      <DraftThumbnail key={image.url} target={target} image={image} remove={remove}/>)}</ul>
    {failed&&<AttachmentIssue operation="attachment.preview" cause="invalidImages" index={images.indexOf(failed)+1} recover={()=>remove(failed)}/>}
  </>
}

function Thumbnail({scope,index}:{scope:string;index:number}){
  const [attempt,retry]=useState(1)
  const [src,setSrc]=useState<string>()
  const [cause,setCause]=useState<string>()
  const [loading,setLoading]=useState(true)
  const owner=useRef<HTMLLIElement>(null)
  const focus=useRef(false)
  const [,attachment]=JSON.parse(scope) as [Target,Attachment]
  // biome-ignore lint/correctness/useExhaustiveDependencies: A manual retry reads the same attachment again.
  useEffect(()=>{
    const [area,item]=JSON.parse(scope) as [Target,Attachment]
    return loadImagePreview(async()=>{
      const blob=await readAttachment(request=>window.mirai!.command(request),area,item)
      return {url:URL.createObjectURL(blob)}
    },decode,url=>{
      setCause(undefined)
      setSrc(url)
      setLoading(false)
    },(code,decoding)=>{
      setCause(decoding?'invalidImages':code)
      setLoading(false)
    })
  },[scope,attempt])
  useLayoutEffect(()=>{
    if(loading||!focus.current)return
    focus.current=false
    if(document.activeElement===document.body)owner.current?.focus({preventScroll:true})
  },[loading])
  return <li ref={owner} tabIndex={-1} className={cause?'attachment attachment-unavailable':'attachment'} aria-busy={loading}>
    {cause?<AttachmentIssue operation="chat.attachment" cause={cause} attempts={attempt} index={index} busy={loading}
      recover={()=>{focus.current=true;setLoading(true);retry(n=>n+1)}}/>:
      src?<img src={src} alt={attachment.name}/>:<span className="attachment-missing"><Icon name="image"/></span>}
  </li>
}

export function MessageImages({attachments,target}:{attachments:unknown;target:Target}){
  const {list,invalid}=checkedAttachments(attachments)
  if(!list.length&&!invalid)return null
  return <ul className="attachments" aria-label={t('images')}>
    {list.map((a,i)=>{
      const scope=JSON.stringify([target,a])
      return <Thumbnail key={scope} scope={scope} index={i+1}/>
    })}
    {invalid&&<li className="attachment-unavailable"><AttachmentIssue operation="chat.attachment" cause="invalidResponse"/></li>}
  </ul>
}
