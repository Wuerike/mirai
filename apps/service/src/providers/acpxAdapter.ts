import { access } from 'node:fs/promises'
import { serviceAsset } from './acpx'
import { acpxProgram,wslAcpPath } from './acpxProgram'
import type { AgentProgram } from './program'

export async function acpxAdapter(program:AgentProgram,filename:string,configuration:Record<string,string>){
  const asset=serviceAsset(filename)
  const env={...program.env,...configuration}
  if(!program.distribution)
    return {...acpxProgram({...program,command:process.execPath,prefix:[asset]},[],env),program}

  const distribution=program.distribution
  const guestRuntime=serviceAsset(`../runtimes/linux-${process.arch}/bin/node`)
  const [guestAsset,node]=await Promise.all([
    wslAcpPath(distribution,asset),
    access(guestRuntime).then(()=>wslAcpPath(distribution,guestRuntime),()=> 'node'),
  ])
  const flags=[...program.prefix.slice(0,-1),node,guestAsset]
  const agent={...program,prefix:flags}
  env.WSLENV=[env.WSLENV,...Object.keys(configuration)].filter(Boolean).join(':')
  return {...acpxProgram(agent,[],env),program}
}
