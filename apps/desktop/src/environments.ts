import { join } from 'node:path'
import { command, SERVICE_API_REVISION } from '@mirai/contracts'
import { connectService,LineClient } from '../../service/src/client'
import { retireService } from '../../service/src/upgrade'
import { discoverWsl } from './wslBridge'
import type { Environment } from './gateway'

interface DesktopPaths {
  platform:NodeJS.Platform;userData:string;program:string;runtime:string;wslProgram:string;wslRuntime:string
  confirmRestart?:(label:string)=>Promise<boolean>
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
        throw Error('A versão do serviço de '+env.label+' exige um Mirai atualizado.')
      const pid=info.pid
      if (typeof pid!=='number' || !Number.isSafeInteger(pid) || pid<=1) throw Error('Identificação do serviço indisponível.')
      if (declinedPid===pid || !confirm || !await confirm(env.label)) {
        declinedPid=pid
        throw Error('Reabra o Mirai para reiniciar o serviço de '+env.label+' e aplicar a atualização.')
      }
      client.close()
      client=await env.connect(pid)
      const updated=await status()
      if (updated.environmentId!==env.id || updated.apiRevision!==SERVICE_API_REVISION)
        throw Error('O serviço de '+env.label+' ainda não aplicou a atualização.')
      return client
    } catch(error) {client.close();throw error}
  }}
}

export async function desktopEnvironments(paths:DesktopPaths,discover=discoverWsl):Promise<Environment[]> {
  const {platform,program,runtime,userData}=paths
  const id='native:'+platform,label={win32:'Windows',linux:'Linux',darwin:'macOS'}[platform as 'win32'|'linux'|'darwin'] ?? platform
  const options={environmentId:id,dataDir:join(userData,'service',platform),program,runtime}
  const native:ServiceEnvironment={id,label,connect:async approvedPid=>{
    if (approvedPid!==undefined) await retireService(options,approvedPid)
    const socket=await connectService(options)
    return new LineClient(socket,socket)
  }}
  const environments=[native]
  if (platform==='win32') environments.push(...await discover({program:paths.wslProgram,runtime:paths.wslRuntime}))
  return environments.map(env=>compatible(env,paths.confirmRestart))
}
