import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const { arch } = process
if (process.platform !== 'linux' || arch !== 'x64') throw Error(`Sem instalador para ${process.platform} ${arch}`)
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const product = resolve('dist/packages', `Mirai-linux-${arch}`)
const output = resolve('dist/installers')
mkdirSync(output, { recursive: true })
execFileSync('sh', [join(resolve('apps/desktop/packaging/installers'), 'linux.sh'), product, output, version], { stdio: 'inherit' })
