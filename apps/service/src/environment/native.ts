import { appError, errorFields, type Message } from "@mirai/contracts"
import { execFile } from 'node:child_process'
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

const run=(program:string,args:string[])=>new Promise<void>((resolve,reject)=>{
  execFile(program,args,{timeout:30_000},(error,_stdout,stderr)=>{
    if(!error) return resolve()
    const missing=(error as NodeJS.ErrnoException).code==='ENOENT'
    const detail=String(stderr ?? '').trim().split(/\r?\n/).pop()
    reject(Object.assign(Error(detail || error.message),{missing}))
  })
})

/**
 * Moves absolute paths to the system trash in order, stopping at the first failure: `count` items went to the trash,
 * and `error` says why the next one did not. A missing trash program fails before anything moves.
 * PLATFORM(linux): `gio trash` from GLib, present on GNOME desktops (the Debian/Ubuntu target). Windows: `shell.trashItem`
 * from Electron or the Shell API (IFileOperation with FOFX_RECYCLEONDELETE). macOS: `shell.trashItem` or
 * `NSFileManager.trashItemAtURL`.
 */
export async function trashPaths(paths:string[]):Promise<{count:number;error?:string;issue?:Message}> {
  for (const [count,path] of paths.entries()) {
    try { await run('gio',['trash','--',path]) }
    catch(error) {
      if((error as {missing?:boolean}).missing) {
        if(!count) throw appError('systemTrashIsUnavailableGio')
        return {count,...errorFields(appError('systemTrashIsUnavailableGio'))}
      }
      if(!count) throw appError('couldNotMoveToTrash', (error as Error).message)
      return {count,...errorFields(appError('couldNotMoveToTrash',(error as Error).message))}
    }
  }
  return {count:paths.length}
}

/**
 * Opens a folder in the system file manager.
 * PLATFORM(linux): `gio open` (the desktop's default handler for folders). Windows: `explorer.exe /select,<path>` or
 * Electron's `shell.showItemInFolder`. macOS: `open -R <path>` or `shell.showItemInFolder`.
 */
export async function revealFolder(path:string) {
  try { await run('gio',['open','--',path]) }
  catch(error) {
    if((error as {missing?:boolean}).missing) throw appError('fileManagerUnavailableGio')
    throw appError('couldNotOpenTheFileManager', (error as Error).message)
  }
}

/** The system programs the service calls, in one object so tests replace them without touching the real trash. */
export const platform = { trash: trashPaths, reveal: revealFolder }
