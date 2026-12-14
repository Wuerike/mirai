import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { installLinux } from '../../packaging/installers/linux-update.mjs'
import { packagedSource, reopenOptions } from './configuration.ts'
import { runHelper } from './helper.ts'
import { installMac } from './mac.ts'
import { recoveryDialog } from './recovery.ts'
import { installWindows } from './windows.ts'

async function receive(channel,signal) {
  const done = new AbortController()
  const options = { signal:AbortSignal.any([signal,done.signal]) }
  try {
    const [message] = await Promise.race([
      once(channel,'message',options),
      once(channel,'disconnect',options).then(() => { throw Error('Lost update channel') }),
    ])
    return message
  } finally { done.abort() }
}

async function reopen(config, { id,profile,executable },signal,handoff) {
  const { args,env } = reopenOptions(config)
  const child = spawn(executable,[`--user-data-dir=${profile}`,`--mirai-update=${id}`,...args],{
    env, cwd:profile, detached:true, stdio:['ignore','ignore','ignore','ipc'],
  })
  try {
    const request = await receive(child,signal)
    if (request.type !== 'desktop' || request.id !== id || request.profile !== profile) throw Error('Unexpected desktop')
    // The new desktop now holds its own lock. Only it may enter the cache.
    handoff()
    const reply = receive(child,signal)
    child.send({ type:'confirm', id, publicKey:config.publicKey })
    const opened = await reply
    if (opened.type !== 'opened' || opened.id !== id) throw Error('No update acknowledgement')
  } finally {
    if (child.connected) child.disconnect()
    child.unref()
  }
}

async function main() {
  if (!process.connected || process.getuid?.() === 0) throw Error('Missing user session')
  const config = JSON.parse(readFileSync(join(__dirname,'update.json'),'utf8'))
  const { platform,arch } = process
  const source = packagedSource(config,{ version:config.version, platform,arch })
  const { session,locale } = await receive(process,AbortSignal.timeout(15_000))
  if (session.desktopPid !== process.ppid || !isAbsolute(session.profile) || !isAbsolute(session.executable) ||
      !['en','pt-BR'].includes(locale)) throw Error('Invalid session')
  process.chdir(session.profile)
  await runHelper({
    source, session,
    async authorize() {
      const response = receive(process,AbortSignal.timeout(30_000))
      process.send({ type:'ready', id:session.id })
      const grant = await response
      process.disconnect()
      if (grant.type === 'authorize') return grant.id
    },
    async install(pkg) {
      if (platform === 'win32') return installWindows(session.executable,pkg,source)
      if (platform === 'darwin') return installMac(session.executable,pkg,source,locale)
      if (platform === 'linux' && session.executable === '/opt/mirai/Mirai') {
        const observe = config.mode==='test' && process.env.MIRAI_UPDATE_TEST_ORIGIN
          ? record => writeFileSync(join(session.profile,'updates','smoke-authorization.json'),
            JSON.stringify(record),{flag:'wx',mode:0o600})
          : undefined
        return installLinux(pkg,undefined,observe)
      }
      return 'failed'
    },
    reopen:(request,signal,handoff) => reopen(config,request,signal,handoff),
    recover:() => recoveryDialog({ ...source.installed, version:session.version },locale),
  })
}

main().catch(() => { process.exitCode = 1 }).finally(() => {
  if (process.connected) process.disconnect()
})
