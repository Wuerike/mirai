import { execFile,spawn } from 'node:child_process'
import { promisify } from 'node:util'
import type { AcpxAgent } from './acpx'
import type { AgentProgram } from './program'

const run=promisify(execFile)

export async function wslAcpPath(distribution:string,path:string){
  const {stdout}=await run('wsl.exe',['--distribution',distribution,'--exec','wslpath','-a','-u',path],
    {timeout:8000,encoding:'utf8',windowsHide:true})
  return stdout.trim()
}

export function acpxProgram(program:AgentProgram,args:string[],env=program.env):AcpxAgent{
  return {
    program,cwd:program.processCwd,argv:[program.command,...program.prefix,...args],mcpFromWindows:program.fromWindows,
    launchProcess:(command,args,options)=>spawn(command,args,{...options,cwd:program.processCwd,env,windowsHide:true}),
  }
}
