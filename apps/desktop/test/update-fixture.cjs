const {createHash,generateKeyPairSync,createPrivateKey,createPublicKey,sign} = require('node:crypto')
const {existsSync,readFileSync,writeFileSync} = require('node:fs')
const {join} = require('node:path')
const {installerFiles} = require('../packaging/targets.ts')
const {updateCache} = require('../src/updates/cache.ts')
const {updateController} = require('../src/updates/controller.ts')

const digest = bytes => createHash('sha256').update(bytes).digest('hex')

exports.updateFixture = function updateFixture(dir,profile) {
  const path = join(dir,'fixture.pem')
  if (!existsSync(path)) writeFileSync(path,generateKeyPairSync('ed25519').privateKey.export({type:'pkcs8',format:'pem'}))
  const privateKey = createPrivateKey(readFileSync(path)), publicKey = createPublicKey(privateKey)
  const keyId = digest(publicKey.export({type:'spki',format:'der'}))
  const log = join(dir,'fixture-installs.json')
  const installs = existsSync(log) ? JSON.parse(readFileSync(log,'utf8')) : []
  const metrics = {checks:0,downloads:0,notes:[],installs}
  const bytes = Buffer.alloc(4000000,7)
  const sha256 = digest(bytes)
  let version='0.2.0', manifest, signature, stream
  const tasks = new Map()
  let now = Date.now()
  const clock = {
    now:()=>now,
    after(fn,ms) {tasks.set(fn,now+ms);return ()=>tasks.delete(fn)},
  }
  const work = {turns:0,terminals:0,otherClient:false}
  const controller = updateController({
    cache:updateCache(profile,clock), packaged:true, clock, publicKey,
    installed:{platform:'win32',arch:'x64',version:'0.2.0'},
    status:async()=>work,
    openNotes:async url=>{metrics.notes.push(url)},
    prepare:async pkg=>{
      installs.push(pkg.offer.version)
      writeFileSync(log,JSON.stringify(installs))
    },
    async transport(url) {
      if (url.endsWith('/latest')) {
        metrics.checks++
        const packages = installerFiles(version).map(item=>({...item,size:bytes.length,sha256}))
        const tag = 'v'+version
        manifest = Buffer.from(JSON.stringify({schema:1,tag,keyId,packages}))
        signature = sign(null,manifest,privateKey)
        const assets = packages.map(({file,size})=>({name:file,size}))
        assets.push({name:'mirai-update.json',size:manifest.length},{name:'mirai-update.sig',size:signature.length})
        return Response.json({tag_name:tag,draft:false,prerelease:false,assets})
      }
      if (url.endsWith('.json')) return new Response(manifest)
      if (url.endsWith('.sig')) return new Response(signature)
      metrics.downloads++
      return new Response(new ReadableStream({start(value){
        stream=value
        stream.enqueue(bytes.subarray(0,1000000))
      }}))
    },
  })
  return {
    controller,
    async control(value={}) {
      if (value.advance) {
        now += value.advance
        for (const [fn,at] of [...tasks]) if (now>=at && tasks.delete(fn)) fn()
      }
      if (value.offer) {
        version=value.version ?? '0.3.0'
        await controller.act('check')
      }
      if (value.work) {
        Object.assign(work,value.work)
        await controller.refreshBlockers()
      }
      if (value.finish) {
        stream.enqueue(bytes.subarray(1000000))
        stream.close()
      }
      return metrics
    },
  }
}
