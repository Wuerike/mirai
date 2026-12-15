import assert from 'node:assert/strict'
import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { stableVersion } from '../src/updates/release.ts'
import { keyId } from '../src/updates/manifest.ts'
import { signDistribution, verifyDistribution } from './manifest.mjs'
import { verifyTransitions } from './verify.mjs'

export function earlierVersion(version) {
  assert.ok(stableVersion('v'+version))
  const [major,minor,patch]=version.split('.').map(Number)
  if (patch) return [major,minor,patch-1].join('.')
  if (minor) return [major,minor-1,999].join('.')
  assert.ok(major,'A versão 0.0.0 não admite uma versão de ensaio anterior')
  return [major-1,999,999].join('.')
}

export async function prepareTrial({directory,destination,version}) {
  const signing={mode:'test',...generateKeyPairSync('ed25519')}
  await mkdir(destination,{recursive:true})
  const options={directory,destination,tag:'v'+version,verifyOnly:true,signing}
  await signDistribution(options)
  await verifyDistribution(options)
  await writeFile(join(destination,'public.pem'),signing.publicKey.export({format:'pem',type:'spki'}))
}

export async function finalizeDistribution({directory,root,version,revision,verifyOnly,manualMac=false,env=process.env}) {
  assert.equal(typeof verifyOnly,'boolean')
  const publicKey=verifyOnly ? undefined : createPublicKey(env.MIRAI_UPDATE_PUBLIC_KEY)
  const matrix=await verifyTransitions({installers:directory,root,version,revision,verifyOnly,manualMac,
    expectedKeyId:publicKey && keyId(publicKey)})
  const signing=verifyOnly ? {mode:'test',...generateKeyPairSync('ed25519')} :
    {mode:'production',publicKey,privateKey:createPrivateKey(env.MIRAI_UPDATE_PRIVATE_KEY)}
  const tested=Array.from(matrix.values(),record=>record.second)
  const options={directory,tag:'v'+version,verifyOnly,signing,tested}
  await signDistribution(options)
  await verifyDistribution(options)
}

if (import.meta.main) {
  const {version}=JSON.parse(await readFile('package.json','utf8'))
  const directory='dist/installers'
  const mode=process.argv[2]
  if (mode==='trial') {
    const id=process.platform+'-'+process.arch
    const destination=join('dist/update-evidence/test',id)
    await prepareTrial({directory,destination,version})
    const previous=earlierVersion(version)
    // Work only on the second, disposable checkout. Never change B's version or bytes.
    for (const workspace of ['','apps/service','apps/desktop','apps/ui','packages/contracts']) {
      const path=join('rehearsal',workspace,'package.json')
      const data=JSON.parse(await readFile(path,'utf8'))
      assert.equal(data.version,version)
      await writeFile(path,JSON.stringify({...data,version:previous},null,2)+'\n')
    }
  } else {
    assert.ok(mode==='verify-only' || mode==='publish')
    await finalizeDistribution({directory,version,revision:process.env.GITHUB_SHA,manualMac:process.env.MIRAI_MAC_MANUAL==='1',verifyOnly:mode==='verify-only'})
  }
}
