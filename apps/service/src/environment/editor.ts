import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { promisify } from 'node:util'

function editorExecutable() {
  if (process.env.MIRAI_VSCODE_PATH) return process.env.MIRAI_VSCODE_PATH
  if (process.platform !== 'win32') {
    const mac = '/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code'
    return process.platform === 'darwin' && existsSync(mac) ? mac : 'code'
  }
  const roots = (process.env.PATH ?? '').split(delimiter).filter(Boolean)
  const candidates = roots.map(folder=>join(folder,'..','Code.exe'))
  if (process.env.LOCALAPPDATA) candidates.push(join(process.env.LOCALAPPDATA,'Programs','Microsoft VS Code','Code.exe'))
  if (process.env.ProgramFiles) candidates.push(join(process.env.ProgramFiles,'Microsoft VS Code','Code.exe'))
  return candidates.find(existsSync) ?? 'Code.exe'
}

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

export async function launchEditor(path:string,environmentId:string,launch = start) {
  const args = ['--new-window']
  if (environmentId.startsWith('wsl:')) args.push('--remote','wsl+'+environmentId.slice(4))
  args.push(path)
  try { await launch(editorExecutable(),args,path) }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw Error('VS Code não encontrado no ambiente da atividade')
    throw error
  }
  return {path}
}
