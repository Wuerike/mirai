import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import manifest from '../package.json'
import { serve } from './server'

async function main() {
  const [mode, environmentId = 'local', profile] = process.argv.slice(2)
  const dataDir=profile || join(homedir(), '.mirai', createHash('sha256').update(environmentId).digest('hex').slice(0,24))
  if (mode === '--version') { console.log(`mirai-service ${manifest.version}`); return }
  if (mode !== '--serve') throw Error('Uso: mirai-service --serve [ambiente] [diretório]')
  await serve(environmentId, dataDir)
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
