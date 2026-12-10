import { expect,test,vi } from 'vitest'
import { mkdtempSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { command,type Event,type Target } from '@mirai/contracts'
import { desktopEnvironments } from '../../apps/desktop/src/environments'
import { Gateway } from '../../apps/desktop/src/gateway'
import { openWslBridge } from '../../apps/desktop/src/wslBridge'

test('PORT-03 separa destinos Windows e WSL coexistentes',async()=>{
  const root=mkdtempSync(join(tmpdir(),'mirai ambientes ')),program=resolve('dist/service/main.cjs')
  vi.stubEnv('MIRAI_CODEX_PATH',resolve('tests/fixtures/codex.mjs'))
  vi.stubEnv('MIRAI_WORKSPACE_ROOT',join(root,'atividades'))
  const envs=await desktopEnvironments({platform:'win32',userData:root,program,runtime:process.execPath,wslProgram:program,wslRuntime:process.execPath},
    async options=>[{id:'wsl:Ubuntu',label:'Ubuntu (WSL)',connect:async()=>openWslBridge('Ubuntu',{...options,dataDir:join(root,'ubuntu')},
      (_exe,args)=>spawn(args[3],args.slice(4))).client}])
  const router=new Gateway(envs),pids:number[]=[],stops:(()=>void)[]=[],updates:Event[][]=[[],[]]
  const run=(action:string,target:Target,payload={})=>router.request(command(action,target,payload))
  try {
    const targets:Target[]=[]
    for(const [i,id] of ['native:win32','wsl:Ubuntu'].entries()) {
      const env={environmentId:id}
      pids.push(Number((await run('system.info',env)).pid))
      stops.push(router.subscribe(id,0,u=>updates[i].push(...u.events)))
      targets.push((await run('workspace.create',env,{title:'Entrega',selection:[]})).target as Target)
    }
    expect(pids[0]).not.toBe(pids[1])
    await run('navigation.select',targets[0])
    await run('navigation.select',targets[1])
    await run('workspace.rename',targets[0],{title:'Somente Windows'})
    await run('chat.send',targets[1],{text:'Somente Ubuntu'})
    await expect.poll(()=>updates[1].some(e=>e.payload.role==='assistant' && e.payload.text==='Somente Ubuntu')).toBe(true)
    await expect.poll(()=>updates[0].some(e=>e.kind==='workspace.renamed' && e.payload.title==='Somente Windows')).toBe(true)
    for(const [i,target] of targets.entries()) {
      expect(updates[i].every(e=>e.target.environmentId===target.environmentId)).toBe(true)
      expect((await run('workspace.list',target)).workspaces).toMatchObject([{id:target.workspaceId,title:i?'Entrega':'Somente Windows'}])
      expect(updates[i].filter(e=>e.kind==='session.opened')).toMatchObject([{target}])
    }
    await expect(run('chat.send',{...targets[0],environmentId:targets[1].environmentId},{text:'inválida'})).rejects.toThrow(/Destino/)
  } finally {for(const stop of stops) stop();router.dispose();for(const pid of pids)process.kill(pid);vi.unstubAllEnvs();rmSync(root,{recursive:true,force:true})}
})
