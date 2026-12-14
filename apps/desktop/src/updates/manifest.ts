import { createHash, type KeyObject, verify } from 'node:crypto'
import { installerFiles } from '../../packaging/targets.ts'
import { type Release, releaseStatus, stableVersion } from './release.ts'

export type Installation = { platform:string; arch:string; version:string }
type Installer = { platform:string; arch:string; file:string; size:number; sha256:string }
export type Offer = Installer & { tag:string; version:string; offerId:string }
export type PublishedRelease = Release & { assets:{ name:string; size:number; digest?:string|null }[] }
export type SignedRelease = { release:PublishedRelease; manifest:string; signature:string }

export function keyId(publicKey: KeyObject) {
  if (publicKey.type !== 'public' || publicKey.asymmetricKeyType !== 'ed25519') throw Error('Expected an Ed25519 public key')
  return createHash('sha256').update(publicKey.export({ type:'spki', format:'der' })).digest('hex')
}

export function verifyManifest(bytes: Buffer, signature: Buffer, publicKey: KeyObject) {
  if (signature.length !== 64 || publicKey.asymmetricKeyType !== 'ed25519' || !verify(null, bytes, publicKey, signature)) return
  let manifest: { schema:number; tag:string; keyId:string; packages:Installer[] }
  try {
    manifest = JSON.parse(new TextDecoder('utf-8', { fatal:true }).decode(bytes))
  } catch { return }
  const version = stableVersion(manifest?.tag)
  if (!version || manifest.schema !== 1 || manifest.keyId !== keyId(publicKey)) return
  const expected = installerFiles(version)
  const items = manifest.packages
  if (!Array.isArray(items) || items.length !== expected.length) return
  for (const { platform, arch, file } of expected) {
    const item = items.find(entry => entry?.platform === platform && entry.arch === arch)
    if (!item || item.file !== file || !Number.isSafeInteger(item.size) || item.size <= 0 ||
        typeof item.sha256 !== 'string' || !/^[a-fA-F0-9]{64}$/.test(item.sha256)) return
  }
  return manifest
}

export function readOffer(signed: SignedRelease, publicKey: KeyObject, installed: Installation): Offer | undefined {
  const { release, manifest, signature } = signed
  if (releaseStatus(release, installed.version) !== 'newer' || !Array.isArray(release.assets) ||
      typeof manifest !== 'string' || typeof signature !== 'string') return
  const bytes = Buffer.from(manifest, 'base64')
  const verified = verifyManifest(bytes, Buffer.from(signature, 'base64'), publicKey)
  if (!verified || verified.tag !== release.tag_name) return
  for (const item of verified.packages) {
    const assets = release.assets.filter(asset => asset?.name === item.file)
    const digest = assets[0]?.digest
    if (assets.length !== 1 || assets[0].size !== item.size ||
        (digest != null && digest !== 'sha256:' + item.sha256.toLowerCase())) return
  }
  const item = verified.packages.find(entry => entry.platform === installed.platform && entry.arch === installed.arch)
  if (!item) return
  const { platform, arch, file, size } = item
  const offerId = createHash('sha256').update(bytes).update('\0' + file).digest('hex')
  return { offerId, tag:verified.tag, version:verified.tag.slice(1), platform, arch, file, size, sha256:item.sha256.toLowerCase() }
}
