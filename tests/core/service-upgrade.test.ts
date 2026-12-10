import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { command, SERVICE_API_REVISION } from '@mirai/contracts'
import { desktopEnvironments } from '../../apps/desktop/src/environments'
import { connectService, LineClient } from '../../apps/service/src/client'
import { retireService } from '../../apps/service/src/upgrade'
import { Store } from '../../apps/service/src/storage/database'

function stopTestProcess(pid:number) {
  try { process.kill(pid) }
  catch(error){ if((error as NodeJS.ErrnoException).code!=='ESRCH') throw error }
}

test('atualização preserva o perfil e exige confirmação no serviço',async()=>{
    const root=mkdtempSync(join(tmpdir(),'mirai update '))
    const program=resolve('dist/service/main.cjs')
    const runtime=process.execPath
    const environmentId='local'
    const target={environmentId}
    const dataDir=join(root,'service')
    mkdirSync(dataDir,{recursive:true})
    const existing=new Store(join(dataDir,'mirai.sqlite'),environmentId)
    existing.append(command('fixture.seed',target),'fixture.saved',{marker:'persistido'})
    existing.close()
    const confirmRestart=vi.fn(async()=>false)
    const connect=async()=>{
      const envs=desktopEnvironments({userData:root,program,runtime,confirmRestart})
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
