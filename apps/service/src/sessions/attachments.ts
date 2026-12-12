import { appError } from "@mirai/contracts"
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isRecord, type Command } from '@mirai/contracts'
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
  if (bytes.subarray(0, 4).toString('latin1') === 'GIF8') return 'image/gif'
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
    const bytes = Buffer.from(image.data, 'base64'), mediaType = format(bytes)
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
export function saveImages(store: Store, sessionId: string, images: Image[]): Attachment[] {
  if (!images.length) return []
  const dir = join(store.dir, 'attachments')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  return images.map(({ name, mediaType, bytes }) => {
    const id = randomUUID()
    writeFileSync(join(dir, id), bytes, { mode: 0o600 })
    store.sql.prepare('INSERT INTO chat_attachments VALUES(?,?,?,?)').run(id, sessionId, name, mediaType)
    return { id, name, mediaType }
  })
}

/** The images to give Claude for saved attachments. */
export function loadImages(store: Store, attachments: Attachment[]) {
  return attachments.map(a => ({ mediaType: a.mediaType, data: readFileSync(join(store.dir, 'attachments', a.id)).toString('base64') }))
}

/** `chat.attachment {id}`: the image of one of the session's messages, in base64, for its thumbnail. */
export function attachment(store: Store, request: Command) {
  const id = String(request.payload.id ?? '')
  const row = store.sql.prepare('SELECT * FROM chat_attachments WHERE id=? AND session_id=?').get(id, request.target.sessionId ?? '')
  if (!row) throw appError('imageNotFound')
  const [image] = loadImages(store, [{ id, name: String(row.name), mediaType: String(row.media_type) }])
  return { name: String(row.name), ...image }
}

/** Attachments kept as JSON (queue rows, events). */
export function attachmentList(value: unknown): Attachment[] {
  return (Array.isArray(value) ? value : []).filter(isRecord)
    .map(a => ({ id: String(a.id), name: String(a.name), mediaType: String(a.mediaType) }))
}
