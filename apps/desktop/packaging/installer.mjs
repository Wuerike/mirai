import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { macSigning } from './update-config.mjs'

const { platform, arch } = process
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const product = resolve('dist/packages', `Mirai-${platform}-${arch}`)
const output = resolve('dist/installers')
const recipes = resolve('apps/desktop/packaging/installers')
mkdirSync(output, { recursive: true })
const run = (tool, args) => execFileSync(tool, args, { stdio: 'inherit' })

if (platform === 'win32' && arch === 'x64') {
  const compiler = join(process.env['ProgramFiles(x86)'], 'Inno Setup 6', 'ISCC.exe')
  run(process.env.ISCC_PATH || (existsSync(compiler) ? compiler : 'ISCC.exe'), [
    '/DAppVersion=' + version, '/DSourceDir=' + product, '/DOutputDir=' + output,
    join(recipes, 'windows.iss'),
  ])
} else if (platform === 'darwin' && ['arm64','x64'].includes(arch)) {
  const { installer } = macSigning()
  run('productbuild', ['--component', join(product, 'Mirai.app'), '/Applications',
    ...(installer ? ['--sign',installer] : []),
    '--version', version, join(output, `Mirai-${version}-macos-${arch}.pkg`)])
} else if (platform === 'linux' && arch === 'x64') {
  run('sh', [join(recipes, 'linux.sh'), product, output, version])
} else {
  throw Error(`Sem instalador para ${platform} ${arch}`)
}
