import {appError,command,isRecord,type Command,type Data,type Target} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'

export interface Attachment {id:string;name:string;mediaType:string}
const formats=['image/png','image/jpeg','image/gif','image/webp']
const mb=1<<20,maxImage=50*mb,maxCount=20,maxTotal=64*mb

export function attachmentLimit(count:number,total:number){
  if(count>maxCount)return 'upToImagesPerMessage'
  if(total>maxTotal)return 'imagesExceedMb'
}
export function attachmentRefusal(file:Pick<File,'type'|'size'>,count:number,total:number){
  if(!formats.includes(file.type))return 'unsupportedFormat'
  if(file.size>maxImage)return 'largerThanMb'
  if(!Number.isSafeInteger(file.size)||file.size<=0)return 'invalidImages'
  return attachmentLimit(count+1,total+file.size)
}

export function attachmentHeader(bytes:Uint8Array,mediaType:string){
  const header=String.fromCharCode(...bytes.subarray(0,12))
  switch(mediaType){
    case 'image/png':return header.startsWith('\x89PNG\r\n\x1a\n')
    case 'image/jpeg':return header.startsWith('\xff\xd8\xff')
    case 'image/gif':return header.startsWith('GIF87a')||header.startsWith('GIF89a')
    case 'image/webp':return header.startsWith('RIFF')&&header.slice(8)==='WEBP'
    default:return false
  }
}

export function checkedAttachments(value:unknown){
  const list:Attachment[]=[]
  let invalid=false
  if(value===undefined||value===null)return {list,invalid}
  if(!Array.isArray(value)||value.length>maxCount)return {list,invalid:true}
  for(const item of value){
    if(!isRecord(item)||typeof item.id!=='string'||!item.id.trim()||item.id.length>256||list.some(a=>a.id===item.id)||
      typeof item.name!=='string'||!item.name.trim()||typeof item.mediaType!=='string'||!formats.includes(item.mediaType)){
      invalid=true
      continue
    }
    list.push({id:item.id,name:item.name,mediaType:item.mediaType})
  }
  return {list,invalid}
}

export async function readAttachment(send:(request:Command)=>Promise<Data>,target:Target,attachment:Attachment){
  const {id,name,data,mediaType,conversationId}=await detailCall(send,command('chat.attachment',target,{id:attachment.id,inspectAttachment:true}))
  if(!target.conversationId||conversationId!==target.conversationId||id!==attachment.id||mediaType!==attachment.mediaType||
    name!==attachment.name||typeof data!=='string'||!data.length||data.length>4*Math.ceil(maxImage/3)||data.length%4||
    /[^a-zA-Z0-9+/=]/.test(data))throw appError('invalidResponse')
  let decoded:string
  try{decoded=atob(data)}catch{throw appError('invalidResponse')}
  if(decoded.length>maxImage)throw appError('invalidResponse')
  const bytes=new Uint8Array(decoded.length)
  for(let i=0;i<bytes.length;i++)bytes[i]=decoded.charCodeAt(i)
  if(!attachmentHeader(bytes,mediaType))throw appError('invalidImages')
  return new Blob([bytes],{type:mediaType})
}
