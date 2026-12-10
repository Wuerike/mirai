import { existsSync } from 'node:fs'
import { posix,win32 } from 'node:path'

export function nativeTools(platform:NodeJS.Platform=process.platform,env:NodeJS.ProcessEnv=process.env,
  exists:(path:string)=>boolean=existsSync,runtime=process.execPath) {
  const windows=platform==='win32',path=windows ? win32 : posix
  const folders=(env.PATH ?? env.Path ?? '').split(path.delimiter).filter(Boolean)
  const inProgramFiles=(...parts:string[])=>env.ProgramFiles && path.join(env.ProgramFiles,...parts)
  const first=(files:(string|undefined)[],fallback:string)=>files.find((file):file is string=>!!file && exists(file)) ?? fallback
  const code=windows ? first([...folders.map(bin=>path.join(bin,'..','Code.exe')),
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA,'Programs','Microsoft VS Code','Code.exe'),
    inProgramFiles('Microsoft VS Code','Code.exe')],'Code.exe') :
    platform==='darwin' ? first(['/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code'],'code') : 'code'
  const npmRoots=[...folders,...(env.APPDATA ? [path.join(env.APPDATA,'npm')] : [])]
  const codexFile=env.MIRAI_CODEX_PATH ?? (windows ? first([
    ...folders.map(dir=>path.join(dir,'codex.exe')),
    ...npmRoots.map(dir=>path.join(dir,'node_modules','@openai','codex','bin','codex.js')),
  ],'codex.exe') : 'codex')
  return {
    cwd(value:string) {
      if(!path.isAbsolute(value)) throw Error('Informe um caminho absoluto no ambiente da atividade')
      return path.normalize(value)
    },
    git:windows ? first([inProgramFiles('Git','cmd','git.exe')],'git.exe') : 'git',
    shell:windows ? 'powershell.exe' : env.SHELL || '/bin/sh',
    editor:env.MIRAI_VSCODE_PATH || code,
    codex:/\.m?js$/i.test(codexFile) ? {file:runtime,args:[codexFile]} : {file:codexFile,args:[]},
    claude:env.MIRAI_CLAUDE_PATH || undefined, // Otherwise the SDK selects its own platform binary.
  }
}
