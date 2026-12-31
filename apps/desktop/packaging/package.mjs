import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { packager } from '@electron/packager'
import { execFileSync } from 'node:child_process'
import { packageTarget,servicePackages } from './targets.ts'
import { verifyPackage } from './verify.mjs'
import { macSigning, updateConfiguration } from './update-config.mjs'

const { platform, arch } = process
const target=packageTarget(platform,arch)
const root=resolve('.'),manifest=JSON.parse(await readFile('package.json')),lock=JSON.parse(await readFile('package-lock.json'))
const update=updateConfiguration(manifest.version,platform)
const temp=await mkdtemp(join(tmpdir(),'mirai-package-'))
const app=join(temp,'app'),service=join(temp,'service'),modules=join(service,'node_modules'),runtimes=join(temp,'runtimes')
const nodeVersion='24.21.0'

async function prepareMacUpdate({buildPath}) {
  const contents=join(buildPath,'Mirai.app','Contents')
  const daemons=join(contents,'Library','LaunchDaemons')
  const recipes=join(root,'apps/desktop/packaging/installers')
  const plist='dev.mirai.desktop.update.plist'
  await mkdir(daemons,{recursive:true})
  await cp(join(recipes,plist),join(daemons,plist))
  const target=(arch==='arm64'?'arm64':'x86_64')+'-apple-macosx13.0'
  execFileSync('/usr/bin/xcrun',['swiftc','-O','-target',target,join(recipes,'MiraiUpdate.swift'),
    '-o',join(contents,'MacOS','MiraiUpdate')])
}

async function extract(spec,destination,expectedIntegrity) {
  // npm handles registry policy, caching and verification of the downloaded tarball.
  const args=['pack',spec,'--json','--ignore-scripts','--pack-destination',temp]
  const npm=process.env.npm_execpath
  const packed=execFileSync(npm ? process.execPath : 'npm',npm ? [npm,...args] : args,{encoding:'utf8'})
  const [archive]=JSON.parse(packed)
  if(expectedIntegrity && archive.integrity!==expectedIntegrity) throw Error('Integridade diferente do lockfile: '+spec)
  await mkdir(destination,{recursive:true})
  // Git Bash's GNU tar treats the colon in C:\ as a remote host separator.
  const tar=platform==='win32' ? join(process.env.SystemRoot,'System32','tar.exe') : 'tar'
  execFileSync(tar,['-xf',join(temp,archive.filename),'-C',destination,'--strip-components','1'])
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
  await writeFile(join(app,'desktop/update.json'),JSON.stringify(update))
  await cp('dist/ui',join(app,'ui'),{recursive:true})
  await mkdir(service)
  await cp('dist/service/main.cjs',join(service,'main.cjs'))
  await cp('dist/service/acpx-runtime.mjs',join(service,'acpx-runtime.mjs'))
  await cp('dist/service/codex-acp.mjs',join(service,'codex-acp.mjs'))
  await cp('dist/service/claude-acp.mjs',join(service,'claude-acp.mjs'))
  await cp('dist/service/prepare-root.cjs',join(service,'prepare-root.cjs'))
  for(const name of servicePackages(target))await install(name)
  const archive=join(temp,'node-runtime')
  await extract(target.runtimePackage+'@'+nodeVersion,archive)
  const destination=join(runtimes,target.id)
  await mkdir(join(destination,'bin'),{recursive:true})
  await cp(join(archive,'bin',target.binary),join(destination,'bin',target.binary))
  // The Windows npm runtime contains only node.exe. Use the license from the same Node release.
  const licenseSource=platform==='win32' ? join(temp,'node-wsl') : archive
  if (platform==='win32') {
    const guest=packageTarget('linux',arch)
    await extract(guest.runtimePackage+'@'+nodeVersion,licenseSource)
    const guestDestination=join(runtimes,guest.id)
    await mkdir(join(guestDestination,'bin'),{recursive:true})
    await cp(join(licenseSource,'bin',guest.binary),join(guestDestination,'bin',guest.binary))
    await cp(join(licenseSource,'LICENSE'),join(guestDestination,'LICENSE'))
  }
  await cp(join(licenseSource,'LICENSE'),join(destination,'LICENSE'))
  const [product]=await packager({dir:app,out:join(root,'dist','packages'),name:'Mirai',platform,arch,
    electronVersion:manifest.devDependencies.electron,appVersion:manifest.version,appBundleId:'dev.mirai.desktop',
    ...(platform==='linux' ? {} : {icon:join(root,'apps/desktop/packaging/icons/midori-dark/mirai')}),
    ...(platform==='darwin' ? {
      afterCopyExtraResources:update.manualInstall ? [] : [prepareMacUpdate],
      osxSign:{identity:macSigning().application,identityValidation:!!update.teamID,continueOnError:false,
        optionsForFile:file=>file.endsWith('/MacOS/MiraiUpdate')
          ? {entitlements:[],additionalArguments:['--identifier','MiraiUpdate']} : {}},
    } : {}),
    overwrite:true,asar:false,prune:false,extraResource:[service,runtimes]})
  await verifyPackage(product,platform,arch,manifest.version,nodeVersion,update)
  console.log('Distribuição:',product)
} finally {await rm(temp,{recursive:true,force:true})}
