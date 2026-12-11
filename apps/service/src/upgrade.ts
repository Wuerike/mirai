import { readFile } from 'node:fs/promises'
import { once } from 'node:events'
import { command, SERVICE_API_REVISION } from '@mirai/contracts'
import { discover, LineClient, type ConnectionOptions } from './client'

async function ownsServiceProcess(pid:number, environmentId:string, dataDir:string) {
  const args=(await readFile(`/proc/${pid}/cmdline`,'utf8')).split('\0')
  return args.length===6 && args[1].endsWith('/main.cjs') && args[2]==='--serve' &&
    args[3]===environmentId && args[4]===dataDir
}

/** Stops the approved service when it runs an older API revision, or the same revision from another build (`build`). */
export async function retireService(options:Pick<ConnectionOptions,'dataDir'|'environmentId'>, approvedPid:number, build?:string) {
  const {dataDir,environmentId}=options
  if (!Number.isSafeInteger(approvedPid) || approvedPid<=1 || approvedPid===process.pid) throw Error('Processo do serviço inválido')
  const socket=await discover(dataDir)
  if (!socket) return
  const client=new LineClient(socket,socket)
  try {
    const status=await client.request(command('system.info',{environmentId}))
    const sameRevision=status.apiRevision===SERVICE_API_REVISION
    if (sameRevision && (!build || status.build===build)) return
    if (status.environmentId!==environmentId || status.pid!==approvedPid ||
        (!sameRevision && status.apiRevision!==undefined && !(typeof status.apiRevision==='number' && status.apiRevision<SERVICE_API_REVISION)) ||
        !await ownsServiceProcess(approvedPid,environmentId,dataDir))
      throw Error('O serviço mudou desde a confirmação. Reabra o Mirai e tente novamente.')
    if (client.disconnected) return
    const closed=once(socket,'close',{signal:AbortSignal.timeout(10000)})
    try { process.kill(approvedPid,'SIGTERM') }
    catch(error) {
      if ((error as NodeJS.ErrnoException).code!=='ESRCH') {
        client.close()
        await closed
        throw error
      }
    }
    await closed
  } finally {client.close()}
}
