import { appError } from "@mirai/contracts"
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile } from 'node:fs/promises'
import { once } from 'node:events'
import { command, SERVICE_API_REVISION } from '@mirai/contracts'
import { discover, LineClient, type ConnectionOptions } from './client'

const exec = promisify(execFile)

function isWindowsServiceCommand(commandLine:string, environmentId:string, dataDir:string) {
  // Node launches this daemon directly. Its paths cannot contain a double quote on Windows.
  const args=commandLine.trim().match(/"[^"]*"|[^\s"]+/g)?.map(arg=>arg.replace(/^"|"$/g,''))
  return !!args && args.length===5 && /(?:^|[\\/])node(?:\.exe)?$/i.test(args[0]) &&
    /[\\/]main\.cjs$/i.test(args[1]) && args[2]==='--serve' && args[3]===environmentId &&
    args[4].toLowerCase()===dataDir.toLowerCase()
}

// Legacy services have no shutdown command. Verify their launch arguments in the
// target OS as well as their authenticated response before acting on a PID.
async function ownsServiceProcess(pid:number, environmentId:string, dataDir:string, program:string, runtime:string) {
  if (process.platform==='win32') {
    const {stdout}=await exec('powershell.exe',['-NoProfile','-NonInteractive','-Command',
      `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; (Get-CimInstance Win32_Process -Filter "ProcessId = ${pid}").CommandLine`],{windowsHide:true,timeout:10000})
    return isWindowsServiceCommand(stdout,environmentId,dataDir)
  }
  if (process.platform==='darwin') {
    // macOS exposes process details via ps. Match the full executable and invocation.
    const query=async (field:string)=>(await exec('/bin/ps',['-ww','-p',String(pid),'-o',field+'='])).stdout.trim()
    const executable=await query('comm')
    return executable.endsWith('/node') && (runtime==='node' || executable===runtime) &&
      await query('command')===[executable,program,'--serve',environmentId,dataDir].join(' ')
  }
  const args=(await readFile(`/proc/${pid}/cmdline`,'utf8')).split('\0')
  return args.length===6 && args[1].endsWith('/main.cjs') && args[2]==='--serve' &&
    args[3]===environmentId && args[4]===dataDir
}

/** Stops the approved service when it runs an older API revision, or the same revision from another build (`build`). */
export async function retireService(options:ConnectionOptions, approvedPid:number, build?:string) {
  const {dataDir,environmentId}=options
  if (!Number.isSafeInteger(approvedPid) || approvedPid<=1 || approvedPid===process.pid) throw appError('invalidServiceProcess')
  const socket=await discover(dataDir)
  if (!socket) return
  const client=new LineClient(socket,socket)
  try {
    const status=await client.request(command('system.info',{environmentId}))
    const sameRevision=status.apiRevision===SERVICE_API_REVISION
    if (sameRevision && (!build || status.build===build)) return
    if (status.environmentId!==environmentId || status.pid!==approvedPid ||
        (!sameRevision && status.apiRevision!==undefined && !(typeof status.apiRevision==='number' && status.apiRevision<SERVICE_API_REVISION)) ||
        !await ownsServiceProcess(approvedPid,environmentId,dataDir,options.program,options.runtime ?? process.execPath))
      throw appError('theServiceChangedSinceConfirmationReopenMiraiAnd')
    if (client.disconnected) return
    const closed=once(socket,'close',{signal:AbortSignal.timeout(10000)})
    try { process.kill(approvedPid,'SIGTERM') }
    catch(error) {
      if ((error as NodeJS.ErrnoException).code!=='ESRCH') {
        client.close()
        await closed
        throw error
      }
    }
    await closed
  } finally {client.close()}
}
