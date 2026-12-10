import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { expect, test, vi } from 'vitest'
import { command, SERVICE_API_REVISION } from '@mirai/contracts'
import { desktopEnvironments } from '../../apps/desktop/src/environments'
import { openWslBridge } from '../../apps/desktop/src/wslBridge'
import { connectService, LineClient } from '../../apps/service/src/client'
import { isWindowsServiceCommand, retireService } from '../../apps/service/src/upgrade'
import { Store } from '../../apps/service/src/storage/database'

test('identifica o processo Windows pelo comando de serviço e pelo perfil confirmado',()=>{
  const profile=String.raw`C:\Users\Pessoa São Paulo\AppData\Roaming\Mirai\service\win32`
  const line=String.raw`"C:\Mirai Beta\bin\node.exe" "C:\Mirai Beta\resources\service\main.cjs" --serve native:win32 "`+profile+'"'
  expect(isWindowsServiceCommand(line,'native:win32',profile.toLowerCase())).toBe(true)
  expect(isWindowsServiceCommand(line.replace('--serve','--bridge'),'native:win32',profile)).toBe(false)
  expect(isWindowsServiceCommand(line,'native:win32',profile+'-vizinho')).toBe(false)
  expect(isWindowsServiceCommand(line,'wsl:Ubuntu',profile)).toBe(false)
})

function stopTestProcess(pid:number) {
  try { process.kill(pid) }
  catch(error){ if((error as NodeJS.ErrnoException).code!=='ESRCH') throw error }
}

for (const useWsl of [false,true]) {
  test('atualização preserva o perfil e exige confirmação no serviço '+(useWsl?'WSL':'nativo'),async()=>{
    const root=mkdtempSync(join(tmpdir(),'mirai update '))
    const program=resolve('dist/service/main.cjs')
    const runtime=process.execPath
    const environmentId=useWsl ? 'wsl:Ubuntu Teste' : 'native:'+process.platform
    const target={environmentId}
    const dataDir=useWsl ? join(root,'WSL com espaço') : join(root,'service',process.platform)
    mkdirSync(dataDir,{recursive:true})
    const existing=new Store(join(dataDir,'mirai.sqlite'),environmentId)
    existing.append(command('fixture.seed',target),'fixture.saved',{marker:'persistido'})
    existing.close()
    const confirmRestart=vi.fn(async(_label:string)=>false)
    const connect=async()=>{
      const envs=await desktopEnvironments({platform:useWsl?'win32':process.platform,userData:root,program,runtime,wslProgram:program,wslRuntime:runtime,confirmRestart},
        async options=>[{id:environmentId,label:'Ubuntu Teste',connect:async(approvedPid?:number)=>
          openWslBridge('Ubuntu Teste',{...options,dataDir,approvedPid},(_exe,args)=>
            process.platform==='win32'
              ? spawn(runtime,[program,approvedPid?'--bridge-update':'--bridge',environmentId,dataDir,...(approvedPid?[String(approvedPid)]:[])])
              : spawn(args[3],args.slice(4))).client}])
      return envs.find(env=>env.id===environmentId)!
    }
    const pids=new Set<number>()
    const clients:LineClient[]=[]
    try {
      const socket=await connectService({environmentId,dataDir,runtime,program:resolve('tests/fixtures/legacy-service/main.cjs')})
      const legacy=new LineClient(socket,socket)
      clients.push(legacy)
      const oldPid=Number((await legacy.request(command('system.info',target))).pid)
      pids.add(oldPid)
      await expect(legacy.request(command('terminal.languages',target))).rejects.toThrow('Comando desconhecido')
      const declined=await connect()
      await expect(declined.connect()).rejects.toThrow('Reabra o Mirai')
      await expect(declined.connect()).rejects.toThrow('Reabra o Mirai')
      expect(confirmRestart).toHaveBeenCalledTimes(1)
      await expect(retireService({dataDir,environmentId},oldPid+1)).rejects.toThrow('mudou')
      expect((await legacy.request(command('system.info',target))).pid).toBe(oldPid)
      confirmRestart.mockResolvedValue(true)
      const current=await connect()
      const upgraded=await current.connect()
      clients.push(upgraded)
      const info=await upgraded.request(command('system.info',target))
      pids.add(Number(info.pid))
      expect(info.apiRevision).toBe(SERVICE_API_REVISION)
      expect(info.pid).not.toBe(oldPid)
      pids.delete(oldPid)
      expect(await upgraded.request(command('terminal.languages',target))).toHaveProperty('languages')
      expect((await upgraded.request(command('events.read',target))).events).toContainEqual(expect.objectContaining({payload:{marker:'persistido'}}))
      await retireService({dataDir,environmentId},oldPid)
      const reopened=await current.connect()
      clients.push(reopened)
      expect(await reopened.request(command('system.info',target))).toEqual(info)
      expect(confirmRestart).toHaveBeenCalledTimes(2)
    } finally {
      for(const client of clients)client.close()
      for(const pid of pids)stopTestProcess(pid)
      rmSync(root,{recursive:true,force:true})
    }
  },30000)
}
