import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import manifest from '../package.json'
import { connectService } from './client'
import { serve } from './server'

async function main() {
  const [mode, environmentId = process.platform, dataDir = join(homedir(), '.mirai', createHash('sha256').update(environmentId).digest('hex').slice(0,24))] = process.argv.slice(2)
  if (mode === '--version') { console.log(`mirai-service ${manifest.version}`); return }
  if (mode === '--serve') { await serve(environmentId, dataDir); return }
  if (mode !== '--bridge') throw Error('Uso: mirai-service --serve|--bridge <ambiente> [diretório]')
  const socket = await connectService({ environmentId, dataDir, program: __filename })
  process.stdin.pipe(socket).pipe(process.stdout)
  socket.on('close', () => { process.stdin.destroy() })
  socket.on('error', error => { console.error(error.message); process.exitCode = 1 })
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
