import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { serviceAsset } from './acpx'
import { acpxProgram } from './acpxProgram'
import type { AgentProgram } from './program'

const run=promisify(execFile)

export async function acpxAdapter(program:AgentProgram,filename:string,configuration:Record<string,string>){
  const asset=serviceAsset(filename)
  const env={...program.env,...configuration}
  if(!program.distribution)
    return {...acpxProgram({...program,command:process.execPath,prefix:[asset]},[],env),program}

  const {stdout}=await run('wsl.exe',['--distribution',program.distribution,'--exec','wslpath','-a','-u',asset],
    {timeout:8000,encoding:'utf8',windowsHide:true})
  const flags=[...program.prefix.slice(0,-1),'node',stdout.trim()]
  const agent={...program,prefix:flags}
  env.WSLENV=[env.WSLENV,...Object.keys(configuration)].filter(Boolean).join(':')
  return {...acpxProgram(agent,[],env),program}
}
