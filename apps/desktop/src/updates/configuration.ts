import { createPublicKey } from 'node:crypto'
import type { UpdateSource } from './check.ts'
import { type Installation, keyId } from './manifest.ts'
import { stableVersion } from './release.ts'

export type Configuration = {
  mode:'test'|'production'
  version:string
  manualInstall?:boolean
  publicKey:string
  keyId:string
}

function testOrigin(config:Configuration, env:NodeJS.ProcessEnv) {
  if (config.mode !== 'test' || !env.MIRAI_UPDATE_TEST_ORIGIN) return
  const origin = env.MIRAI_UPDATE_TEST_ORIGIN
  if (!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(origin) || Number(new URL(origin).port) < 1024) {
    throw Error('Invalid test origin')
  }
  return origin
}

export function packagedSource(config:Configuration, installed:Installation, env=process.env, send=fetch):UpdateSource {
  const publicKey = createPublicKey(config.publicKey)
  if (!['production','test'].includes(config.mode) || keyId(publicKey) !== config.keyId ||
      config.version !== installed.version || !stableVersion('v'+config.version)) throw Error('Invalid update configuration')
  const origin = testOrigin(config,env)
  const transport:typeof fetch = origin
    ? (url,init) => send(origin + new URL(String(url)).pathname, init)
    : send
  return { installed,publicKey,transport,
    ...(['darwin','linux'].includes(installed.platform) && config.manualInstall ? {manualInstall:true} : {}) }
}

export function reopenOptions(config:Configuration, env=process.env) {
  const args:string[] = []
  const port = env.MIRAI_UPDATE_TEST_PORT
  if (testOrigin(config,env) && port !== undefined) {
    if (!/^[1-9]\d{3,4}$/.test(port) || Number(port) < 1024 || Number(port) > 65535) throw Error('Invalid test port')
    args.push('--remote-debugging-port='+port)
  }
  return { args, env:Object.fromEntries(Object.entries(env).filter(([name]) => !name.startsWith('MIRAI_UPDATE_TEST_') &&
    !['ELECTRON_RUN_AS_NODE','NODE_CHANNEL_FD','NODE_CHANNEL_SERIALIZATION_MODE'].includes(name.toUpperCase()))) }
}
