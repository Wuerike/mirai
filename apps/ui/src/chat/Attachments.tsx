import { IconButton } from '../ui'
import { t } from '../settings/text'
import { useEffect, useState } from 'react'
import { command, isRecord, type Target } from '@mirai/contracts'
import { Icon } from '../Icon'

/** An image picked for the next message, shown from its object URL. */
export interface DraftImage { url: string; file: File }
export interface Attachment { id: string; name: string; mediaType: string }

const types = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']
const mb = 1 << 20
const maxImages = 20
const maxBytes = 64 * mb

export function imageDraftError(images:DraftImage[]) {
  if(images.length>maxImages)return t('attachmentCountLimit')
  if(images.reduce((total,image)=>total+image.file.size,0)>maxBytes)return t('totalAttachmentSizeLimit')
}


/** Adds pasted or dropped files to the message, refusing what the service would refuse. */
export function addImages(current: DraftImage[], files: File[]) {
  const images = [...current], errors: string[] = []
  let total = current.reduce((sum, i) => sum + i.file.size, 0)
  for (const file of files) {
    if (!types.includes(file.type)) errors.push(t('unsupportedAttachmentFormat', file.name))
    else if (file.size > 50 * mb) errors.push(t('attachmentExceedsSizeLimit', file.name))
    else if (images.length >= maxImages) errors.push(t('attachmentCountLimit'))
    else if (total + file.size > maxBytes) errors.push(t('totalAttachmentSizeLimit'))
    else { images.push({ file, url: URL.createObjectURL(file) }); total += file.size }
  }
  return { images, errors: [...new Set(errors)] }
}

/** The images as `chat.send` takes them. */
export function encodeImages(images: DraftImage[]) {
  return Promise.all(images.map(({ file }) => new Promise<{ name: string; mediaType: string; data: string }>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve({ name: file.name, mediaType: file.type, data: String(reader.result).replace(/^data:[^,]*,/, '') })
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })))
}

/** Thumbnails of the message being written, each with a remove button. */
export function DraftImages({ images, remove }: { images: DraftImage[]; remove: (image: DraftImage) => void }) {
  if (!images.length) return null
  return <ul className="attachments" aria-label={t('attachedImages')}>{images.map(image => <li key={image.url} className="attachment">
    <img src={image.url} alt={image.file.name}/>
    <IconButton icon="x" size="xs" data-attachment-remove label={t('removeNamedAttachment', image.file.name)} title={t('remove')} onClick={() => remove(image)}/>
  </li>)}</ul>
}

/** Images already fetched, kept while the window lives so scrolling back does not ask again. */
const loaded = new Map<string, string>()

function Thumbnail({ attachment, target }: { attachment: Attachment; target: Target }) {
  const [src, setSrc] = useState(loaded.get(attachment.id))
  useEffect(() => {
    if (src) return
    let active = true
    void window.mirai!.command(command('chat.attachment', target, { id: attachment.id })).then(result => {
      const url = `data:${String(result.mediaType)};base64,${String(result.data)}`
      loaded.set(attachment.id, url)
      if (active) setSrc(url)
    }, () => {})
    return () => { active = false }
  }, [attachment.id, target, src])
  return <li className="attachment">{src ? <img src={src} alt={attachment.name}/> : <span className="attachment-missing"><Icon name="image"/></span>}</li>
}

/** Thumbnails of a sent or queued message. */
export function MessageImages({ attachments, target }: { attachments: unknown; target: Target }) {
  const list = (Array.isArray(attachments) ? attachments : []).filter(isRecord)
    .map(a => ({ id: String(a.id), name: String(a.name), mediaType: String(a.mediaType) }))
  if (!list.length) return null
  return <ul className="attachments" aria-label={t('images')}>{list.map(a => <Thumbnail key={a.id} attachment={a} target={target}/>)}</ul>
}
