import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { packager } from '@electron/packager'
import { execFileSync } from 'node:child_process'
import { packageTargets } from './targets.ts'
import { verifyPackage } from './verify.mjs'

const [platform=process.platform,arch=process.arch]=process.argv.slice(2)
const targets=packageTargets(platform,arch)
const root=resolve('.'),manifest=JSON.parse(await readFile('package.json')),lock=JSON.parse(await readFile('package-lock.json'))
const temp=await mkdtemp(join(tmpdir(),'mirai-package-'))
const app=join(temp,'app'),service=join(temp,'service'),modules=join(service,'node_modules'),runtimes=join(temp,'runtimes')
const nodeVersion='24.21.0'

async function extract(spec,destination,expectedIntegrity) {
  // npm handles registry policy, caching and verification of the downloaded tarball.
  const args=['pack',spec,'--json','--ignore-scripts','--pack-destination',temp]
  const npm=process.env.npm_execpath
  const packed=execFileSync(npm ? process.execPath : 'npm',npm ? [npm,...args] : args,{encoding:'utf8'})
  const [archive]=JSON.parse(packed)
  if(expectedIntegrity && archive.integrity!==expectedIntegrity) throw Error('Integridade diferente do lockfile: '+spec)
  await mkdir(destination,{recursive:true})
  execFileSync('tar',['-xf',join(temp,archive.filename),'-C',destination,'--strip-components','1'])
}

async function install(name) {
  const entry=lock.packages['node_modules/'+name]
  if(!entry?.integrity) throw Error('Pacote ausente do lockfile: '+name)
  const destination=join(modules,name)
  await mkdir(dirname(destination),{recursive:true})
  await extract(entry.resolved,destination,entry.integrity)
}

try {
  await mkdir(app)
  await writeFile(join(app,'package.json'),JSON.stringify({name:'mirai',productName:'Mirai',author:'Mirai',version:manifest.version,main:'desktop/main.cjs'}))
  await cp('dist/desktop',join(app,'desktop'),{recursive:true})
  await cp('dist/ui',join(app,'ui'),{recursive:true})
  await mkdir(service)
  await cp('dist/service/main.cjs',join(service,'main.cjs'))
  // The SDK root entry embeds its JS peers. Its CLI and the PTY addon resolve their native packages at runtime.
  for(const name of ['@lydell/node-pty','@anthropic-ai/claude-agent-sdk']) await install(name)
  for(const target of targets) {
    console.log('Preparando serviço',target.platform,target.arch)
    for(const name of [target.pty,target.sdk]) await install(name)
    const archive=join(temp,'node-'+target.platform)
    await extract(target.runtimePackage+'@'+nodeVersion,archive)
    const destination=join(runtimes,target.platform+'-'+arch)
    await mkdir(join(destination,'bin'),{recursive:true})
    await cp(join(archive,'bin',target.binary),join(destination,'bin',target.binary))
    if(target.platform!=='win32') await cp(join(archive,'LICENSE'),join(destination,'LICENSE'))
  }
  if(platform==='win32') await cp(join(runtimes,'linux-'+arch,'LICENSE'),join(runtimes,'win32-'+arch,'LICENSE'))
  const [product]=await packager({dir:app,out:join(root,'dist','packages'),name:'Mirai',platform,arch,
    electronVersion:manifest.devDependencies.electron,appVersion:manifest.version,appBundleId:'dev.mirai.desktop',
    overwrite:true,asar:false,prune:false,extraResource:[service,runtimes],
    ...(platform==='darwin' && process.platform==='darwin'?{osxSign:{identity:'-',identityValidation:false}}:{})})
  await verifyPackage(product,platform,arch,manifest.version,nodeVersion)
  console.log('Distribuição:',product)
} finally {await rm(temp,{recursive:true,force:true})}
