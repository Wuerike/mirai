import { appError, errorFields, type Message } from "@mirai/contracts"
import { execFile, spawn } from 'node:child_process'
import { isAbsolute, normalize } from 'node:path'

export function nativeTools(env:NodeJS.ProcessEnv=process.env) {
  return {
    cwd(value:string) {
      if(!isAbsolute(value)) throw appError('enterAnAbsolutePathInTheActivityEnvironment')
      return normalize(value)
    },
    git:'git',
    gh:'gh',
    shell:env.SHELL || (process.platform === 'win32' ? env.ComSpec || 'cmd.exe' : '/bin/sh'),
    editor:env.MIRAI_VSCODE_PATH || 'code',
    claude:env.MIRAI_CLAUDE_PATH || undefined,
  }
}

const run=(program:string,args:string[],env=process.env)=>new Promise<void>((resolve,reject)=>{
  execFile(program,args,{timeout:30_000,env,windowsHide:true},(error,_stdout,stderr)=>{
    if(!error) return resolve()
    const missing=(error as NodeJS.ErrnoException).code==='ENOENT'
    const detail=String(stderr ?? '').trim().split(/\r?\n/).pop()
    reject(Object.assign(Error(detail || error.message),{missing}))
  })
})

// PLATFORM(linux): gio trash. Windows: Recycle Bin via FileSystem. macOS: NSFileManager trash.
async function trash(path:string) {
  if (process.platform === 'darwin') {
    const script = `function run(args) {
      ObjC.import('Foundation')
      const url = $.NSURL.fileURLWithPath(args[0]), error = Ref()
      if (!$.NSFileManager.defaultManager.trashItemAtURLResultingItemURLError(url, null, error))
        throw Error(ObjC.unwrap(error[0].localizedDescription))
    }`
    await run('/usr/bin/osascript',['-l','JavaScript','-e',script,'--',path])
  } else if (process.platform === 'win32') {
    const script = `$ErrorActionPreference = 'Stop'
      Add-Type -AssemblyName Microsoft.VisualBasic
      $p = $env:MIRAI_TRASH_ITEM
      if ([IO.Directory]::Exists($p)) {
        [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p,'OnlyErrorDialogs','SendToRecycleBin','ThrowException')
      } else {
        [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p,'OnlyErrorDialogs','SendToRecycleBin','ThrowException')
      }`
    await run('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{...process.env,MIRAI_TRASH_ITEM:path})
  } else {
    await run('gio',['trash','--',path])
  }
}

/** Stops on the first failure and reports how many items have already moved. */
export async function trashPaths(paths:string[]):Promise<{count:number;error?:string;issue?:Message}> {
  for (const [count,path] of paths.entries()) {
    try { await trash(path) }
    catch(error) {
      if(process.platform==='linux' && (error as {missing?:boolean}).missing) {
        if(!count) throw appError('systemTrashIsUnavailableGio')
        return {count,...errorFields(appError('systemTrashIsUnavailableGio'))}
      }
      if(!count) throw appError('couldNotMoveToTrash', (error as Error).message)
      return {count,...errorFields(appError('couldNotMoveToTrash',(error as Error).message))}
    }
  }
  return {count:paths.length}
}

// PLATFORM(linux): xdg-open, then gio. Windows: Explorer. macOS: open routes the directory to Finder.
/** Starts the file manager with the calling process's desktop environment. */
export async function revealFolder(path:string) {
  try {
    if (process.platform === 'win32') {
      // Explorer hands the request to the shell and can return a non-zero exit code on success.
      await new Promise<void>((resolve,reject)=>{
        const explorer=spawn('explorer.exe',[path],{stdio:'ignore',detached:true})
        explorer.once('error',reject)
        explorer.once('spawn',()=>{explorer.unref();resolve()})
      })
    } else if (process.platform === 'darwin') {
      await run('/usr/bin/open',[path])
    } else {
      try {
        await run('xdg-open',[path])
      } catch (error) {
        if (!(error as {missing?:boolean}).missing) throw error
        await run('gio',['open','--',path])
      }
    }
  }
  catch(error) {
    if(process.platform==='linux' && (error as {missing?:boolean}).missing) throw appError('fileManagerUnavailableGio')
    throw appError('couldNotOpenTheFileManager', (error as Error).message)
  }
}

/** The system programs the service calls, in one object so tests replace them without touching the real trash. */
export const platform = { trash: trashPaths, reveal: revealFolder }
