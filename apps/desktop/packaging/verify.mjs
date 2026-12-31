import { iconFolder, officialThemes } from '../../../packages/contracts/src/themes.ts'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { access,lstat,open,readdir,readFile } from 'node:fs/promises'
import { createHash, createPublicKey } from 'node:crypto'
import { keyId, verifyManifest } from '../src/updates/manifest.ts'
import { join } from 'node:path'
import { assertReturn } from './update-smoke.mjs'
import { verifyMeasurement, verifyInstalledProof } from './pack-evidence.ts'
import { packageRecord,verifyBinary as binary } from './file-record.ts'
import { releaseStatus } from '../src/updates/release.ts'
import { installerFiles, packageTarget } from './targets.ts'
import { verifyPackContents,verifyServiceRuntime } from './verify-service.ts'

export async function verifyUpdateBundle(desktop,platform,expected) {
  const config = JSON.parse(await readFile(join(desktop,'update.json'),'utf8'))
  assert.deepEqual(config,expected,'Configuração de atualização diferente da esperada')
  assert.equal(keyId(createPublicKey(config.publicKey)),config.keyId)
  const entries = ['helper.cjs']
  if (platform === 'linux') entries.push('linux-update.cjs')
  for (const file of entries) {
    const info = await lstat(join(desktop,file))
    assert.ok(info.isFile() && info.size > 0,file)
  }
}

export async function verifyPackage(product,platform,arch,version,nodeVersion,config) {
  const contents=platform==='darwin'?join(product,'Mirai.app','Contents'):product
  const resources=join(contents,platform==='darwin'?'Resources':'resources')
  const executable=platform==='darwin'?join(contents,'MacOS','Mirai'):join(product,platform==='win32'?'Mirai.exe':'Mirai')
  const service=join(resources,'service'),modules=join(service,'node_modules')
  await verifyPackContents(contents)
  await binary(executable,platform,arch)
  for(const file of ['package.json','desktop/main.cjs','desktop/preload.cjs','ui/index.html','ui/mirai.svg','ui/mirai.png']) await access(join(resources,'app',file))
  for (const theme of officialThemes) {
    for (const format of ['svg','png','ico']) await access(join(resources,'app/desktop/icons',iconFolder(theme),'mirai.'+format))
  }
  assert.equal(JSON.parse(await readFile(join(resources,'app','package.json'))).version,version)
  await verifyUpdateBundle(join(resources,'app','desktop'),platform,config)
  if (platform === 'darwin') {
    if (!config.manualInstall) {
      await binary(join(contents,'MacOS','MiraiUpdate'),platform,arch)
      await access(join(contents,'Library','LaunchDaemons','dev.mirai.desktop.update.plist'))
    }
    execFileSync('/usr/bin/codesign',['--verify','--strict',join(product,'Mirai.app')])
  }
  await access(join(service,'main.cjs'))
  const t=packageTarget(platform,arch)
  const node=join(resources,'runtimes',t.id,'bin',t.binary)
  await binary(node,platform,arch)
  if(platform==='win32')await binary(join(resources,'runtimes',`linux-${arch}`,'bin','node'),'linux',arch)
  const native=join(modules,t.pty,'prebuilds',t.id)
  const addons=(await readdir(native)).filter(name=>name.endsWith('.node'))
  assert.ok(addons.length,native)
  for(const addon of addons) await binary(join(native,addon),platform,arch)
  if(platform==='win32') for(const file of ['conpty.dll','OpenConsole.exe']) await binary(join(native,'conpty',file),platform,arch)
  if(platform==='darwin') await binary(join(native,'spawn-helper'),platform,arch)
  const library=platform==='darwin'?'libduckdb.dylib':platform==='win32'?'duckdb.dll':'libduckdb.so'
  for(const file of ['duckdb.node',library]) await binary(join(modules,t.duckdb,file),platform,arch)
  if(platform===process.platform && arch===process.arch) {
    await verifyServiceRuntime(node,service,version,nodeVersion)
    console.log('Executados Node, serviço, PTY e DuckDB',arch)
  }
}

const targets = installerFiles('0.0.0').map(({platform,arch})=>({platform,arch,id:platform+'-'+arch}))
const outcomes = platform => platform==='win32' ? ['success'] : ['success','denied']
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

export function verifyEvidenceSet(names,manualMac=false) {
  const expected=targets.filter(t=>!manualMac || t.platform!=='darwin').flatMap(({platform,id})=>outcomes(platform).map(result=>id+'-'+result+'.json'))
  assert.deepEqual(names.toSorted(),expected.toSorted(),'Faltam provas nativas ou há resultados duplicados')
}

export function verifyTransition(record,expected) {
  const {platform,arch,version,revision,first,second,manifestHash,result,testKeyId,serviceBuild}=expected
  const {before,after,history}=record
  const proof=platform==='win32' ? {} : {authorization:{mechanism:platform==='linux'?'pkexec':'SMAppService',result}}
  assert.deepEqual(record,{schema:1,platform,arch,revision,first,second,manifestHash,before,after,history,result,downloads:1,...proof})
  assert.equal(before.mode,'test')
  assert.equal(before.keyId,testKeyId)
  assert.match(before.account,/^[a-f0-9]{64}$/)
  assert.equal(releaseStatus({tag_name:'v'+version,prerelease:false,draft:false},before.version),'newer')
  const denied=result==='denied'
  assertReturn(before,after,denied ? before.version : version)
  assert.equal(after.serviceBuild,denied ? before.serviceBuild : serviceBuild)
  if (denied) {
    assert.equal(after.mode,'test')
    assert.equal(after.keyId,before.keyId)
  } else {
    assert.match(after.keyId,/^[a-f0-9]{64}$/)
    assert.notEqual(after.keyId,before.keyId)
    assert.ok(['production','test'].includes(after.mode))
    if (expected.verifyOnly!==undefined) assert.equal(after.mode,expected.verifyOnly?'test':'production')
    if (expected.expectedKeyId) assert.equal(after.keyId,expected.expectedKeyId)
  }
  let previous=0
  const steps=['prepare','shutdown','verify','install','reopen',...denied?[]:['confirm']]
  assert.equal(history.length,steps.length)
  for (const [i,step] of steps.entries()) {
    const {at}=history[i]
    assert.ok(Number.isSafeInteger(at) && at>=previous && at>0)
    previous=at
    assert.deepEqual(history[i],{step,from:before.version,to:version,result:i<4?'started':result,at})
  }
}

async function installerRecord(directory,file) {
  const path=join(directory,file)
  const header=file.endsWith('.deb') ? '!<arch>\n' : file.endsWith('.exe') ? 'MZ' : 'xar!'
  const handle=await open(path)
  try {
    const data=Buffer.alloc(header.length)
    await handle.read(data)
    assert.equal(data.toString('ascii'),header,'Instalador nativo inválido '+file)
  } finally { await handle.close() }
  return packageRecord(path)
}

export async function verifyTransitions({revision,version,verifyOnly,expectedKeyId,manualMac=false,
  root=process.env.MIRAI_UPDATE_EVIDENCE ?? 'dist/update-evidence',
  installers=process.env.MIRAI_UPDATE_INSTALLERS ?? 'dist/installers'}) {
  assert.match(revision,/^[a-f0-9]{40}$/)
  const results=join(root,'results')
  verifyEvidenceSet(await readdir(results),manualMac)
  const serviceBuild=hash(await readFile('dist/service/main.cjs')).slice(0,16)
  const packages=[]
  for (const item of installerFiles(version)) {
    packages.push({...item,...await installerRecord(installers,item.file)})
  }
  const records=new Map()
  for (const {platform,arch,id} of targets) {
    const {file,size,sha256}=packages.find(item=>item.platform===platform && item.arch===arch)
    const second={file,size,sha256}
    if (manualMac && platform==='darwin') {
      const read=async folder=>JSON.parse(await readFile(join(root,folder,id+'.json'),'utf8'))
      const measured=await read('measured'), installed=await read('installed')
      verifyMeasurement(measured,{platform,arch,file},version,revision,second)
      verifyInstalledProof(installed,measured,revision)
      const config=await read('config')
      assert.equal(config.version,version)
      assert.equal(config.manualInstall,true)
      assert.equal(config.teamID,null)
      assert.equal(config.keyId,keyId(createPublicKey(config.publicKey)))
      if (verifyOnly!==undefined) assert.equal(config.mode,verifyOnly?'test':'production')
      if (expectedKeyId) assert.equal(config.keyId,expectedKeyId)
      records.set(id,{installed,second})
      continue
    }
    const directory=join(root,'test',id)
    const key=createPublicKey(await readFile(join(directory,'public.pem')))
    const manifest=await readFile(join(directory,'mirai-update.json'))
    const signature=await readFile(join(directory,'mirai-update.sig'))
    const testKeyId=keyId(key)
    assert.deepEqual(verifyManifest(manifest,signature,key),{schema:1,tag:'v'+version,keyId:testKeyId,packages})
    const readResult=async result=>{
      const path=join(results,id+'-'+result+'.json')
      assert.ok((await lstat(path)).isFile())
      return JSON.parse(await readFile(path,'utf8'))
    }
    const success=await readResult('success')
    const source=installerFiles(success.before.version).find(item=>item.platform===platform && item.arch===arch)
    assert.equal(releaseStatus({tag_name:'v'+version,prerelease:false,draft:false},success.before.version),'newer')
    const first=await installerRecord(join(root,'from'),source.file)
    const expected={platform,arch,version,revision,first,second,manifestHash:hash(manifest),serviceBuild,
      testKeyId,verifyOnly,expectedKeyId}
    verifyTransition(success,{...expected,result:'success'})
    if (platform!=='win32') {
      const denied=await readResult('denied')
      verifyTransition(denied,{...expected,result:'denied'})
      for (const field of ['version','account','serviceBuild']) assert.equal(denied.before[field],success.before[field])
      assert.notEqual(denied.before.profile,success.before.profile)
      success.denied=denied
    }
    records.set(id,success)
  }
  return records
}
