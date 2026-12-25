import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { macSigning } from './update-config.mjs'
import { installerCompiler,measureInstaller,targetId,writeProof } from './pack-evidence.ts'
import { installerFiles } from './targets.ts'

const { platform, arch } = process
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const product = resolve('dist/packages', `Mirai-${platform}-${arch}`)
const output = resolve('dist/installers')
const recipes = resolve('apps/desktop/packaging/installers')
const target = installerFiles(version).find(item=>item.platform===platform&&item.arch===arch)
if(!target)throw Error(`Sem instalador para ${platform} ${arch}`)
const installerFile=join(output,target.file)
const compiler=installerCompiler(platform)
mkdirSync(output, { recursive: true })
const run = (tool, args) => execFileSync(tool, args, { stdio: 'inherit' })

if (process.argv.includes('--appimage')) {
  if (platform !== 'linux' || arch !== 'x64') throw Error('AppImage requer Linux x64')
  run('sh', [join(recipes, 'appimage.sh'), product, output, version])
  process.exit(0)
}

if (platform === 'win32' && arch === 'x64') {
  run(compiler, [
    '/DAppVersion=' + version, '/DSourceDir=' + product, '/DOutputDir=' + output,
    join(recipes, 'windows.iss'),
  ])
} else if (platform === 'darwin' && ['arm64','x64'].includes(arch)) {
  const { installer } = macSigning()
  run(compiler, ['--component', join(product, 'Mirai.app'), '/Applications',
    ...(installer ? ['--sign',installer] : []),
    '--version', version, installerFile])
} else if (platform === 'linux' && arch === 'x64') {
  run('sh', [join(recipes, 'linux.sh'), product, output, version])
}

const measurement=await measureInstaller(resolve('.'),installerFile,product,compiler)
await writeProof(output,targetId(target),measurement)
console.log('Instalador medido:',target.file,measurement.installer.size,'bytes',measurement.installer.sha256)
