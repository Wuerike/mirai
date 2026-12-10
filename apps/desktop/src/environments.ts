import { join } from 'node:path'
import { command, SERVICE_API_REVISION } from '@mirai/contracts'
import { connectService,LineClient } from '../../service/src/client'
import { retireService } from '../../service/src/upgrade'
import type { Environment } from './gateway'

interface DesktopPaths {
  userData:string;program:string;runtime:string
  confirmRestart?:()=>Promise<boolean>
}
export interface ServiceEnvironment extends Environment {
  connect:(approvedPid?:number)=>Promise<LineClient>
}

function compatible(env:ServiceEnvironment,confirm:DesktopPaths['confirmRestart']):Environment {
  let declinedPid:number|undefined
  return {...env,connect:async()=>{
    let client=await env.connect()
    const status=()=>client.request(command('system.info',{environmentId:env.id}))
    try {
      const info=await status()
      if (info.environmentId!==env.id) throw Error('O serviço respondeu por outro ambiente.')
      if (info.apiRevision===SERVICE_API_REVISION) return client
      if (info.apiRevision!==undefined && !(typeof info.apiRevision==='number' && info.apiRevision<SERVICE_API_REVISION))
        throw Error('A versão do serviço exige um Mirai atualizado.')
      const pid=info.pid
      if (typeof pid!=='number' || !Number.isSafeInteger(pid) || pid<=1) throw Error('Identificação do serviço indisponível.')
      if (declinedPid===pid || !confirm || !await confirm()) {
        declinedPid=pid
        throw Error('Reabra o Mirai para reiniciar o serviço e aplicar a atualização.')
      }
      client.close()
      client=await env.connect(pid)
      const updated=await status()
      if (updated.environmentId!==env.id || updated.apiRevision!==SERVICE_API_REVISION)
        throw Error('O serviço ainda não aplicou a atualização.')
      return client
    } catch(error) {client.close();throw error}
  }}
}

export function desktopEnvironments(paths:DesktopPaths):Environment[] {
  const {program,runtime,userData}=paths
  const id='local'
  const options={environmentId:id,dataDir:join(userData,'service'),program,runtime}
  const native:ServiceEnvironment={id,connect:async approvedPid=>{
    if (approvedPid!==undefined) await retireService(options,approvedPid)
    const socket=await connectService(options)
    return new LineClient(socket,socket)
  }}
  return [compatible(native,paths.confirmRestart)]
}
