import { join } from 'node:path'
import { connectService,LineClient } from '../../service/src/client'
import { discoverWsl } from './wslBridge'
import type { Environment } from './gateway'

interface DesktopPaths {
  platform:NodeJS.Platform;userData:string;program:string;runtime:string;wslProgram:string;wslRuntime:string
}
export async function desktopEnvironments(paths:DesktopPaths,discover=discoverWsl):Promise<Environment[]> {
  const {platform,program,runtime,userData}=paths
  const id='native:'+platform,label={win32:'Windows',linux:'Linux',darwin:'macOS'}[platform as 'win32'|'linux'|'darwin'] ?? platform
  const native={id,label,connect:async()=>{
    const socket=await connectService({environmentId:id,dataDir:join(userData,'service',platform),program,runtime})
    return new LineClient(socket,socket)
  }}
  if(platform!=='win32') return [native]
  return [native,...await discover({program:paths.wslProgram,runtime:paths.wslRuntime})]
}
