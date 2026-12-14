import assert from 'node:assert/strict'
import { createHash, sign } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { keyId, verifyManifest } from '../src/updates/manifest.ts'
import { stableVersion } from '../src/updates/release.ts'
import { installerFiles } from './targets.ts'

async function distribution({ directory, tag, verifyOnly, signing }) {
  const version = stableVersion(tag)
  assert.ok(version, 'Tag inválida')
  assert.equal(typeof verifyOnly, 'boolean')
  assert.equal(signing.mode, verifyOnly ? 'test' : 'production', 'Chave de outro ambiente')
  const expected = installerFiles(version)
  const files = (await readdir(directory, { withFileTypes:true })).filter(entry => /\.(deb|pkg|exe)$/i.test(entry.name))
  assert.equal(files.length, expected.length, 'Conjunto de instaladores divergente')
  const packages = []
  for (const target of expected) {
    assert.ok(files.some(entry => entry.name === target.file && entry.isFile()), target.file)
    const digest = createHash('sha256')
    let size = 0
    for await (const chunk of createReadStream(join(directory, target.file))) {
      size += chunk.length
      digest.update(chunk)
    }
    assert.ok(size > 0 && Number.isSafeInteger(size), target.file)
    packages.push({ ...target, size, sha256:digest.digest('hex') })
  }
  return { schema:1, tag, keyId:keyId(signing.publicKey), packages }
}

export async function signDistribution(options) {
  const { directory, signing, destination=directory } = options
  const manifest = await distribution(options)
  if (options.tested) {
    const sorted = items => items.toSorted((a,b)=>a.file.localeCompare(b.file))
    const records = manifest.packages.map(({file,size,sha256})=>({file,size,sha256}))
    assert.deepEqual(sorted(records),sorted(options.tested),'O pacote mudou após o ensaio')
  }
  const bytes = Buffer.from(JSON.stringify(manifest))
  const signature = sign(null, bytes, signing.privateKey)
  assert.deepEqual(verifyManifest(bytes, signature, signing.publicKey), manifest, 'Chave de assinatura inválida')
  await writeFile(join(destination, 'mirai-update.json'), bytes)
  await writeFile(join(destination, 'mirai-update.sig'), signature)
}

export async function verifyDistribution(options) {
  const bytes = await readFile(join(options.destination ?? options.directory, 'mirai-update.json'))
  const signature = await readFile(join(options.destination ?? options.directory, 'mirai-update.sig'))
  const manifest = verifyManifest(bytes, signature, options.signing.publicKey)
  assert.ok(manifest, 'Manifesto sem assinatura válida')
  assert.deepEqual(manifest, await distribution(options), 'Instaladores divergentes do manifesto')
  return manifest
}
