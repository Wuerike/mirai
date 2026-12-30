const {createHash,generateKeyPairSync,createPrivateKey,createPublicKey,sign} = require('node:crypto')
const {existsSync,readFileSync,writeFileSync} = require('node:fs')
const {join} = require('node:path')
const {SERVICE_API_REVISION} = require('@mirai/contracts')
const {updateAttempts} = require('../src/updates/attempt.ts')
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
  const pathResult = join(dir,'fixture-outcome.json')
  const previous = existsSync(pathResult) ? JSON.parse(readFileSync(pathResult,'utf8')) : undefined
  const published=join(dir,'fixture-version')
  let version=existsSync(published) ? readFileSync(published,'utf8') : '0.2.0', manifest, signature, stream, attempt, response, release
  const pending=join(dir,'fixture-pending')
  if (existsSync(pending)) response='hold'
  let sent=0,prepareError
  const tasks = new Map()
  let now = Date.now()
  const clock = {
    now:()=>now,
    after(fn,ms) {tasks.set(fn,now+ms);return ()=>tasks.delete(fn)},
  }
  const work = {turns:0,terminals:0,otherClient:false}
  const cache = updateCache(profile,clock)
  const installed = {platform:'win32',arch:'x64',version:previous?.installed ?? '0.2.0'}
  const attempts = updateAttempts(cache,{publicKey,installed})
  const outcome = previous && attempts.reconcile({
    id:previous.id,expectedBuild:'matching',
    service:previous.service==='offline' ? null : {environmentId:'local',apiRevision:SERVICE_API_REVISION,build:previous.service,pid:process.pid},
  })
  const controller = updateController({
    cache, packaged:true, clock, publicKey, installed, attempt:outcome,
    status:async()=>existsSync(pending) ? new Promise(()=>{}) : work,
    availableSpace:async()=>response==='space'?0:Number.MAX_SAFE_INTEGER,
    openNotes:async url=>{metrics.notes.push(url)},
    prepare:async pkg=>{
      if (prepareError) return prepareError
      if (attempt) {
        const {id} = attempts.begin(pkg)
        attempts.shutdown(id)
        attempts.claim(id)
        attempts.installing(id)
        attempts.reopen(id,attempt.result)
        writeFileSync(pathResult,JSON.stringify({...attempt,id}))
      }
      installs.push(pkg.offer.version)
      writeFileSync(log,JSON.stringify(installs))
    },
    async transport(url) {
      if (url.endsWith('/latest')) {
        metrics.checks++
        if (response==='error') throw Error('offline')
        if (response==='check-certificate') throw Object.assign(Error('SECRET /private-folder/'),{code:'CERT_HAS_EXPIRED'})
        if (response==='check-invalid') return new Response('{SECRET')
        if (response==='check-limited') {
          // Align the test deadline with the renderer's wall clock.
          now=Date.now()
          return new Response(null,{status:429,headers:{'Retry-After':'4'}})
        }
        if (response==='hold') await new Promise(resolve=>{release=resolve})
        const packages = installerFiles(version).map(item=>({...item,size:bytes.length,sha256}))
        const tag = 'v'+version
        manifest = Buffer.from(JSON.stringify({schema:1,tag,keyId,packages}))
        signature = sign(null,manifest,privateKey)
        const assets = packages.map(({file,size})=>({name:file,size}))
        assets.push({name:'mirai-update.json',size:manifest.length},{name:'mirai-update.sig',size:signature.length})
        if (response==='missing') assets.shift()
        return Response.json({tag_name:tag,draft:false,prerelease:false,assets})
      }
      if (url.endsWith('.json')) return new Response(manifest)
      if (url.endsWith('.sig')) return new Response(signature)
      metrics.downloads++
      if (response==='offline') throw Error('offline')
      if (response==='limited') return new Response(null,{status:429,headers:{'Retry-After':'420'}})
      return new Response(new ReadableStream({start(value){
        stream=value
        sent=1000000
        stream.enqueue(bytes.subarray(0,sent))
      }}))
    },
  })
  return {
    controller,
    async control(value={}) {
      if (Object.hasOwn(value,'prepareError')) prepareError=value.prepareError
      if (value.attempt) attempt=value.attempt
      if (value.version) version=value.version
      if (value.response) {
        response=value.response
        if (response==='release') release()
      }
      if (value.advance) {
        now += value.advance
        for (const [fn,at] of [...tasks]) if (now>=at && tasks.delete(fn)) fn()
      }
      if (value.offer) {
        version=value.version ?? '0.3.0'
        writeFileSync(published,version)
        await controller.act('check')
      }
      if (value.work) {
        Object.assign(work,value.work)
        await controller.refreshBlockers()
      }
      if (value.received || value.finish) {
        const next=value.received ?? bytes.length
        const chunk=Buffer.from(bytes.subarray(sent,next))
        if(value.corrupt&&chunk.length)chunk[0]^=1
        stream.enqueue(chunk)
        sent=next
        if (value.finish) stream.close()
      }
      return metrics
    },
  }
}
