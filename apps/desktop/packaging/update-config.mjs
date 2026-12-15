import assert from 'node:assert/strict'
import { createPublicKey, generateKeyPairSync } from 'node:crypto'
import { stableVersion } from '../src/updates/release.ts'
import { keyId } from '../src/updates/manifest.ts'

export function macSigning(env=process.env) {
  const application = env.MIRAI_MAC_APPLICATION_IDENTITY
  const installer = env.MIRAI_MAC_INSTALLER_IDENTITY
  if (!application && !installer && (env.MIRAI_UPDATE_PUBLIC_KEY === undefined || env.MIRAI_MAC_MANUAL === '1')) return { application:'-' }
  const teamID = /^Developer ID Application: .+ \(([A-Z0-9]{10})\)$/.exec(application)?.[1]
  assert.ok(teamID && /^Developer ID Installer: .+ \(([A-Z0-9]{10})\)$/.exec(installer)?.[1] === teamID,
    'Configure as duas identidades Developer ID da mesma equipe')
  return { application,installer,teamID }
}

export function updateConfiguration(version,platform,env=process.env) {
  assert.ok(stableVersion('v'+version))
  const production = env.MIRAI_UPDATE_PUBLIC_KEY !== undefined
  if (production) assert.ok(!Object.keys(env).some(name => name.startsWith('MIRAI_UPDATE_TEST_')), 'Insumo de teste na produção')
  const input = production ? env.MIRAI_UPDATE_PUBLIC_KEY : env.MIRAI_UPDATE_TEST_PUBLIC_KEY
  const key = input === undefined ? generateKeyPairSync('ed25519').publicKey : createPublicKey(input)
  const publicKey = key.export({ type:'spki', format:'pem' })
  if (input !== undefined) assert.ok(input.trim().replaceAll('\r','') === publicKey.trim(),'Use somente a chave pública PEM')
  const config = { mode:production ? 'production' : 'test', version, publicKey, keyId:keyId(key) }
  if (platform === 'darwin') {
    config.teamID = macSigning(env).teamID ?? null
    if (env.MIRAI_MAC_MANUAL === '1') {
      assert.equal(config.teamID,null,'Escolha instalação manual ou Developer ID')
      config.manualInstall = true
    }
  }
  return config
}
