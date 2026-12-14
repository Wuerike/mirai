import { execFileSync, spawn } from 'node:child_process'
import { createPublicKey } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdtemp, open, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { readOffer } from '../../src/updates/manifest.ts'
import { verifyPackage } from '../../src/updates/download.ts'

const desktop = '/opt/mirai/resources/app/desktop'
const helper = desktop + '/linux-update.cjs'

async function* input({ signed, path }) {
  yield Buffer.from(JSON.stringify(signed)+'\n')
  yield* createReadStream(path)
}

async function authorize(file,args,data,observe) {
  const child = spawn(file,args,{ stdio:['pipe','ignore','ignore'] })
  const exit = new Promise((resolve,reject) => {
    child.once('error',reject)
    child.once('exit',resolve)
  })
  // pkexec can close its pipe before reading anything if the system prompt was dismissed.
  const [code,error] = await Promise.all([exit,pipeline(data,child.stdin).catch(error => error)])
  if (error && code === 0) throw error
  if (observe && child.spawnfile==='/usr/bin/pkexec' && child.spawnargs.length===3 &&
      child.spawnargs[1]==='--disable-internal-agent' && child.spawnargs[2]===helper &&
      [0,126,127].includes(code)) {
    observe({mechanism:'pkexec',result:code===0?'success':'denied'})
  }
  return code
}

export async function installLinux(pkg,run=authorize,observe) {
  const code = await run('/usr/bin/pkexec',['--disable-internal-agent',helper],input(pkg),observe)
  if (code === 0) return 'success'
  return code === 126 || code === 127 ? 'denied' : 'failed'
}

// The elevated process never resolves a caller-supplied filename, program, key or user.
export async function applyDeb({ uid, directory, source, account, apt }, data) {
  if (typeof uid !== 'string' || !/^[1-9]\d{0,9}$/.test(uid)) throw Error('Invalid uid')
  const [name,,id] = account(uid).split(':')
  if (id !== uid || name === 'root' || !/^[a-zA-Z_][a-zA-Z0-9._-]*\$?$/.test(name)) throw Error('Invalid account')
  const stage = await mkdtemp(join(directory,'mirai-'))
  const path = join(stage,'mirai.deb')
  try {
    let header = Buffer.alloc(0), signed, offer, size = 0
    const file = await open(path,'wx',0o600)
    try {
      for await (let chunk of data) {
        if (!offer) {
          const end = chunk.indexOf(10)
          header = Buffer.concat([header,end < 0 ? chunk : chunk.subarray(0,end)])
          if (header.length > 2*1024*1024) throw Error('Oversized release')
          if (end < 0) continue
          signed = JSON.parse(header.toString('utf8'))
          offer = readOffer(signed,source.publicKey,source.installed)
          if (offer?.platform !== 'linux' || offer.arch !== 'x64') throw Error('Invalid release')
          chunk = chunk.subarray(end+1)
        }
        size += chunk.length
        if (size > offer.size) throw Error('Oversized DEB')
        await file.writeFile(chunk)
      }
    } finally { await file.close() }
    if (!offer || !await verifyPackage(path,offer,signed,source)) throw Error('Invalid DEB')
    await apt('/usr/bin/apt-get',['--assume-yes','--no-remove','install',path],{
      PATH:'/usr/sbin:/usr/bin:/sbin:/bin', DEBIAN_FRONTEND:'noninteractive', MIRAI_SERVICE_USER:name,
    })
  } finally {
    await rm(stage,{ recursive:true,force:true })
  }
}

export async function linuxMain() {
  if (process.argv.length !== 2 || process.argv[1] !== helper || process.getuid() !== 0 ||
      process.platform !== 'linux' || process.arch !== 'x64') throw Error('Invalid invocation')
  const { publicKey,version } = JSON.parse(await readFile(join(desktop,'update.json'),'utf8'))
  await applyDeb({
    uid:process.env.PKEXEC_UID, directory:'/var/cache',
    source:{ publicKey:createPublicKey(publicKey), installed:{ platform:'linux', arch:'x64', version } },
    account:uid => execFileSync('/usr/bin/getent',['passwd',uid],{ encoding:'utf8' }),
    apt:(file,args,env) => execFileSync(file,args,{ env, stdio:'ignore' }),
  },process.stdin)
}
