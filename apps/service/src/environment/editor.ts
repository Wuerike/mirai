import { execFile, spawn } from 'node:child_process'
import { nativeTools } from './native'
import { promisify } from 'node:util'

async function start(executable:string,args:string[],cwd:string) {
  if (process.platform === 'win32') {
    // The GUI can remain open for hours. Release it after Windows starts the executable.
    const child = spawn(executable,args,{cwd,detached:true,stdio:'ignore',windowsHide:true})
    await new Promise<void>((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject)})
    child.unref()
  } else {
    await promisify(execFile)(executable,args,{cwd,timeout:60000,windowsHide:true})
  }
}

export async function launchEditor(path:string,environmentId:string,launch = start,tools=nativeTools()) {
  path=tools.cwd(path)
  const args = ['--new-window']
  if (environmentId.startsWith('wsl:')) args.push('--remote','wsl+'+environmentId.slice(4))
  args.push(path)
  try { await launch(tools.editor,args,path) }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw Error('VS Code não encontrado no ambiente da atividade')
    throw error
  }
  return {path}
}
