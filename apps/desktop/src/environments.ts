import { appError } from "@mirai/contracts"
import { join } from 'node:path'
import { command, SERVICE_API_REVISION } from '@mirai/contracts'
import { connectService,LineClient } from '../../service/src/client'
import { retireService } from '../../service/src/upgrade'
import { buildOf } from '../../service/src/build'
import { revealFolder } from '../../service/src/environment/native'
import type { Environment } from './gateway'

interface DesktopPaths {
  userData:string;program:string;runtime:string
  confirmRestart?:()=>Promise<boolean>
}
export interface ServiceEnvironment extends Environment {
  connect:(approvedPid?:number)=>Promise<LineClient>
}

function compatible(env:ServiceEnvironment,confirm:DesktopPaths['confirmRestart'],program:string):Environment {
  let declinedPid:number|undefined
  return {...env,connect:async()=>{
    let client=await env.connect()
    const status=()=>client.request(command('system.info',{environmentId:env.id}))
    // The program on disk now: a service started from an earlier build of the same API revision is also outdated.
    const build=buildOf(program)
    const current=(info:Record<string,unknown>)=>info.apiRevision===SERVICE_API_REVISION && (!build || info.build===build)
    try {
      const info=await status()
      if (info.environmentId!==env.id) throw appError('theServiceRespondedForADifferentEnvironment')
      if (current(info)) return client
      if (info.apiRevision!==SERVICE_API_REVISION && info.apiRevision!==undefined && !(typeof info.apiRevision==='number' && info.apiRevision<SERVICE_API_REVISION))
        throw appError('thisServiceVersionRequiresANewerMirai')
      const pid=info.pid
      if (typeof pid!=='number' || !Number.isSafeInteger(pid) || pid<=1) throw appError('serviceIdentificationUnavailable')
      if (declinedPid===pid || !confirm || !await confirm()) {
        declinedPid=pid
        throw appError('reopenMiraiToRestartTheServiceAndApply')
      }
      client.close()
      client=await env.connect(pid)
      const updated=await status()
      if (updated.environmentId!==env.id || !current(updated))
        throw appError('theServiceHasNotAppliedTheUpdateYet')
      return client
    } catch(error) {client.close();throw error}
  }}
}

export function desktopEnvironments(paths:DesktopPaths):Environment[] {
  const {program,runtime,userData}=paths
  const id='local'
  const options={environmentId:id,dataDir:join(userData,'service'),program,runtime,desktop:true}
  // The detached service can outlive a Linux graphical session. Launch from the desktop that received the gesture.
  const native:ServiceEnvironment={id,...(process.platform==='linux' && {reveal:revealFolder}),connect:async approvedPid=>{
    if (approvedPid!==undefined) await retireService(options,approvedPid,buildOf(program))
    const socket=await connectService(options)
    return new LineClient(socket,socket)
  }}
  return [compatible(native,paths.confirmRestart,program)]
}
