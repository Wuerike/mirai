import {ApplicationError,appError,type AgentClient,type ProviderName} from '@mirai/contracts'
import {execFile} from 'node:child_process'
import {chmod,lstat,mkdir,mkdtemp,rename,rm} from 'node:fs/promises'
import {homedir} from 'node:os'
import {dirname,join,relative} from 'node:path'
import {promisify} from 'node:util'
import {inspectAgent,type AgentEnvironment} from './inventory'
import {downloadOfficialAgent,officialAgentSource} from './installSources'
import {managedAgentRoot,wslLocation} from './program'

const exec=promisify(execFile)
const usable=(client:AgentClient)=>client.status==='ready'||client.status==='login'

interface InstallationTarget {
  platform:string
  arch:string
  root:string
  guest?:{distribution:string;root:string}
}

export interface InstallationOptions {
  target?:(environment:AgentEnvironment,signal:AbortSignal)=>Promise<InstallationTarget>
  stage?:(source:ReturnType<typeof officialAgentSource>,target:InstallationTarget,directory:string,signal:AbortSignal)=>Promise<void>
  inspect?:typeof inspectAgent
}

const wslExec=(distribution:string,args:string[],signal:AbortSignal)=>exec('wsl.exe',['--distribution',distribution,'--exec',...args],
  {signal,timeout:120_000,windowsHide:true})

async function installTarget(environment:AgentEnvironment,signal:AbortSignal):Promise<InstallationTarget>{
  const distribution=wslLocation(environment.cwd)?.[1]
  if(distribution){
    const {stdout}=await wslExec(distribution,['/bin/sh','-c','printf "%s\\n" "$HOME"; uname -m'],signal)
    const [home,machine]=stdout.trim().split(/\r?\n/)
    if(!home?.startsWith('/')||!machine)throw appError('agentInstallSourceUnavailable')
    const root=home+'/.local/share/mirai/agents'
    return {platform:'linux',arch:machine==='x86_64'?'x64':machine,root:join('\\\\wsl.localhost\\'+distribution,root.replaceAll('/','\\')),
      guest:{distribution,root}}
  }
  const env=environment.env??process.env
  const home=(process.platform==='win32'?env.USERPROFILE:env.HOME)||homedir()
  return {platform:process.platform,arch:process.arch,root:managedAgentRoot(home)}
}

export async function installationPreview(provider:ProviderName,environment:AgentEnvironment){
  const {root,guest,platform}=await installTarget(environment,AbortSignal.timeout(15000))
  return {environment:guest?'WSL · '+guest.distribution:platform+' · '+environment.id,
    destination:guest?guest.root+'/'+provider:join(root,provider)}
}

async function unpackAgent(provider:ProviderName,target:InstallationTarget,directory:string,signal:AbortSignal){
  const {guest}=target
  const asset=join(dirname(directory),'download')
  const source=await downloadOfficialAgent(provider,target.platform,target.arch,asset,signal)
  const guestPath=(path:string)=>guest?.root+'/'+relative(target.root,path).replaceAll('\\','/')
  if(source.format==='binary'){
    const path=join(directory,source.entry)
    await rename(asset,path)
    if(guest)await wslExec(guest.distribution,['/bin/chmod','700',guestPath(path)],signal)
    else if(target.platform!=='win32')await chmod(path,0o700)
  }else if(guest){
    await wslExec(guest.distribution,['/usr/bin/tar','-xf',guestPath(asset),'-C',guestPath(directory)],signal)
  }else{
    const tar=target.platform==='win32'?join(process.env.SystemRoot??'C:\\Windows','System32','tar.exe'):'/usr/bin/tar'
    await exec(tar,['-xf',asset,'-C',directory],{signal,timeout:120_000,windowsHide:true})
  }
  if(provider==='antigravity'&&source.format==='tar')await rename(join(directory,'antigravity'),join(directory,source.entry))
}

export async function installAgent(provider:ProviderName,environment:AgentEnvironment,confirmed:boolean,abort:AbortSignal,options:InstallationOptions={}){
  if(confirmed!==true)throw appError('agentInstallConfirmationRequired')
  const signal=AbortSignal.any([abort,AbortSignal.timeout(600_000)])
  const inspect=options.inspect??inspectAgent
  try {
    signal.throwIfAborted()
    const existing=await inspect(provider,environment)
    signal.throwIfAborted()
    if(usable(existing))return {client:existing,reused:true}
    const target=await (options.target??installTarget)(environment,signal)
    const source=officialAgentSource(provider,target.platform,target.arch)
    await mkdir(target.root,{recursive:true,mode:0o700})
    const staging=await mkdtemp(join(target.root,'.install-'))
    const directory=join(staging,'package'), destination=join(target.root,provider), previous=join(staging,'previous')
    let replaced=false,published=false,keepBackup=false
    try{
      await mkdir(directory)
      if(options.stage)await options.stage(source,target,directory,signal)
      else await unpackAgent(provider,target,directory,signal)
      signal.throwIfAborted()
      if(!await lstat(join(directory,source.entry)).then(result=>result.isFile(),()=>false))throw appError('agentInstallUnusable')
      replaced=await rename(destination,previous).then(()=>true,error=>{if(error.code==='ENOENT')return false;throw error})
      await rename(directory,destination)
      published=true
      const client=await inspect(provider,environment)
      signal.throwIfAborted()
      if(!usable(client))throw appError('agentInstallUnusable')
      return {client,reused:false}
    }catch(error){
      keepBackup=replaced
      if(published)await rm(destination,{recursive:true,force:true})
      if(replaced){await rename(previous,destination);keepBackup=false}
      throw error
    }finally{if(!keepBackup)await rm(staging,{recursive:true,force:true})}
  }catch(error){
    if(signal.aborted)throw appError('agentInstallInterrupted')
    if(error instanceof ApplicationError)throw error
    throw appError('agentInstallFailed')
  }
}
