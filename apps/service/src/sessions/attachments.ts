import { appError } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import { closeSync,constants,fstatSync,mkdirSync,openSync,readFileSync,unlinkSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isRecord, type Command,type Data } from '@mirai/contracts'
import type { Store } from '../storage/database'

/** An image of a message: the bytes stay in `<dataDir>/attachments/<id>`, the log keeps this. */
export interface Attachment { id: string; name: string; mediaType: string }
export interface Image { name: string; mediaType: string; data: string; bytes: Buffer }

const mb = 1 << 20, maxImage = 50 * mb, maxImages = 20, maxTotal = 64 * mb

export function initAttachments(store: Store) {
  store.sql.exec(`CREATE TABLE IF NOT EXISTS chat_attachments (id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES chat_sessions(id),
    name TEXT NOT NULL, media_type TEXT NOT NULL)`)
}

/** The format the bytes start with: PNG, JPEG, GIF or WebP. */
function format(bytes: Buffer) {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (['GIF87a','GIF89a'].includes(bytes.subarray(0,6).toString('latin1'))) return 'image/gif'
  if (bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp'
  return undefined
}

/** `chat.send` images `[{name, mediaType, data}]` checked as the composer checks them: format, 50 MB each, 20, 64 MB in all. */
export function readImages(value: unknown): Image[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw appError('invalidImages')
  if (value.length > maxImages) throw appError('upToImagesPerMessage')
  let total = 0
  return value.map(image => {
    if (!isRecord(image) || typeof image.data !== 'string') throw appError('invalidImages')
    const name = typeof image.name === 'string' && image.name.trim() ? image.name : 'imagem'
    if(image.data.length>4*Math.ceil(maxImage/3))throw appError('largerThanMb',name)
    const bytes = Buffer.from(image.data, 'base64'), mediaType = format(bytes)
    if(bytes.toString('base64')!==image.data)throw appError('invalidImages')
    if(mediaType&&image.mediaType!==undefined&&image.mediaType!==mediaType)throw appError('invalidImages')
    if (!mediaType) throw appError('unsupportedFormat', name)
    if (bytes.length > maxImage) throw appError('largerThanMb', name)
    total += bytes.length
    if (total > maxTotal) throw appError('imagesExceedMb')
    return { name, mediaType, data: image.data, bytes }
  })
}

/** The request as the operation log keeps it: each image by name, type and size, never its bytes. */
export function withoutImages(request: Command, images: Image[]): Command {
  if (!images.length) return request
  return { ...request, payload: { ...request.payload, images: images.map(i => ({ name: i.name, mediaType: i.mediaType, size: i.bytes.length })) } }
}

/** Writes the images of a message; call inside the message's operation so a repeated send writes once. */
export function saveImages(store: Store, sessionId: string, images: Image[], created:string[]=[]): Attachment[] {
  if (!images.length) return []
  const dir = join(store.dir, 'attachments')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  return images.map(({ name, mediaType, bytes }) => {
    const id = randomUUID()
    const path=join(dir,id)
    const fd=openSync(path,'wx',0o600)
    created.push(path)
    try{writeFileSync(fd,bytes)}finally{closeSync(fd)}
    store.sql.prepare('INSERT INTO chat_attachments VALUES(?,?,?,?)').run(id, sessionId, name, mediaType)
    return { id, name, mediaType }
  })
}

// Filesystem writes are not rolled back by SQLite if a later image or the operation receipt fails.
export function saveImageMessage(store:Store,request:Command,sessionId:string,images:Image[],apply:(attachments:Attachment[])=>Data){
  const created:string[]=[]
  try{return store.once(request,()=>apply(saveImages(store,sessionId,images,created)))}
  catch(error){
    for(const path of created)try{unlinkSync(path)}catch{ /* Preserve the original write failure. */ }
    throw error
  }
}

/** The images to give Claude for saved attachments. */
export function loadImages(store: Store, attachments: Attachment[]) {
  return attachments.map(a=>{
    if(!/^[a-f0-9-]{36}$/i.test(a.id))throw appError('imageNotFound')
    try{
      const fd=openSync(join(store.dir,'attachments',a.id),constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0))
      try{
        const stat=fstatSync(fd)
        if(!stat.isFile()||stat.size>maxImage)throw appError('invalidImages')
        const bytes=readFileSync(fd)
        if(bytes.length!==stat.size||format(bytes)!==a.mediaType)throw appError('invalidImages')
        return {mediaType:a.mediaType,data:bytes.toString('base64')}
      }finally{closeSync(fd)}
    }catch(error){
      const code=(error as NodeJS.ErrnoException).code
      if(code==='ENOENT'||code==='ELOOP')throw appError('imageNotFound')
      if(code==='EACCES'||code==='EPERM')throw appError('fileReadDenied')
      throw error
    }
  })
}

/** `chat.attachment {id}`: the image of one of the session's messages, in base64, for its thumbnail. */
export function attachment(store: Store, request: Command) {
  const {id,inspectAttachment}=request.payload
  const {environmentId,workspaceId,sessionId,conversationId}=request.target
  if(typeof id!=='string'||!id)throw appError('imageNotFound')
  if(inspectAttachment===true){
    if(environmentId!==store.environmentId||!conversationId||!workspaceId||!sessionId)throw appError('invalidConversationTarget')
    const found=store.sql.prepare(`SELECT 1 FROM events e, json_each(e.payload,'$.attachments') a
      WHERE e.kind='chat.message' AND json_extract(e.target,'$.workspaceId')=? AND json_extract(e.target,'$.sessionId')=?
      AND json_extract(e.target,'$.conversationId')=? AND json_extract(a.value,'$.id')=? LIMIT 1`)
      .get(workspaceId,sessionId,conversationId,id)
    if(!found&&!store.sql.prepare(`SELECT 1 FROM chat_queue q JOIN chat_sessions s ON s.id=q.session,json_each(q.attachments) a
      WHERE s.workspace=? AND q.session=? AND q.conversation=? AND json_extract(a.value,'$.id')=? LIMIT 1`)
      .get(workspaceId,sessionId,conversationId,id))throw appError('imageNotFound')
  }
  const row = store.sql.prepare('SELECT * FROM chat_attachments WHERE id=? AND session_id=?').get(id, request.target.sessionId ?? '')
  if (!row) throw appError('imageNotFound')
  const [image] = loadImages(store, [{ id, name: String(row.name), mediaType: String(row.media_type) }])
  return { name: String(row.name), ...image,...inspectAttachment===true&&{id,conversationId} }
}

/** Attachments kept as JSON (queue rows, events). */
export function attachmentList(value: unknown): Attachment[] {
  return (Array.isArray(value) ? value : []).filter(isRecord)
    .map(a => ({ id: String(a.id), name: String(a.name), mediaType: String(a.mediaType) }))
}
