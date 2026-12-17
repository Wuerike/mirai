import { spawn } from 'node:child_process'
import type { AcpxAgent } from './acpx'
import type { AgentProgram } from './program'

export function acpxProgram(program:AgentProgram,args:string[],env=program.env):AcpxAgent{
  return {
    program,cwd:program.processCwd,argv:[program.command,...program.prefix,...args],mcpFromWindows:program.fromWindows,
    launchProcess:(command,args,options)=>spawn(command,args,{...options,cwd:program.processCwd,env,windowsHide:true}),
  }
}
