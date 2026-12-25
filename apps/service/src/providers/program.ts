import { appError, isRecord, wslPath } from '@mirai/contracts'
import { execFile, spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, readFile, stat } from 'node:fs/promises'
import { homedir, userInfo } from 'node:os'
import { basename, delimiter, isAbsolute, join, posix, relative, win32 } from 'node:path'
import { promisify } from 'node:util'
import type { ProviderId } from './provider'

const exec = promisify(execFile)
const names = {codex:'Codex',claude:'Claude Code',copilot:'GitHub Copilot',opencode:'OpenCode',antigravity:'Google Antigravity'}
const packages = {
  antigravity:[],
  codex:['@openai/codex'],
  claude:['@anthropic-ai/claude-code'],
  copilot:['@github/copilot'],
  opencode:['@opencode/cli','opencode-ai'],
}

export interface AgentProgram {
  binary:string
  command:string
  prefix:string[]
  cwd:string
  processCwd:string
  env:NodeJS.ProcessEnv
  fromWindows:boolean
  distribution?:string
}

// Keep detecting clients installed by earlier Mirai versions.
const managedAgentRoot=(home:string)=>join(home,'.local','share','mirai','agents')
const executableName=(id:ProviderId)=>id==='antigravity'?'agy':id
const managedAgentEntry=(id:ProviderId,platform:string)=>(id==='codex'?'bin/':'')+executableName(id)+(platform==='win32'?'.exe':'')
export const wslLocation=(cwd:string)=>process.platform==='win32'?wslPath(cwd):null

// Ask the guest user's login profile for PATH. Its banner must stay off the RPC stream.
export const wslProfile = `login_shell=$(getent passwd "$(id -un)" | cut -d: -f7)
case "$login_shell" in
  */bash|*/zsh|*/fish) flags=-ilc ;;
  *) login_shell=/bin/sh; flags=-lc ;;
esac
profile_path=$("$login_shell" "$flags" 'printenv PATH' </dev/null | tail -n 1)
if [ -n "$profile_path" ]; then export PATH="$profile_path"; fi
export PATH="$PATH:$HOME/.local/bin:$HOME/.opencode/bin"
managed="$HOME/.local/share/mirai/agents/$2"
if [ -n "$2" ] && [ -f "$managed" ] && [ -x "$managed" ]; then
  binary="$managed"
else
  binary=$(command -v "$1") || exit 43
fi
printf '%s\\n' "$binary" "$PATH"`

const pendingLoginPaths=new WeakMap<NodeJS.ProcessEnv,Promise<string[]>>()

function loginPaths(environment:NodeJS.ProcessEnv,home:string) {
  const pending=pendingLoginPaths.get(environment)
  if(pending)return pending
  const probe=(async()=>{
    const shell=environment.SHELL || (environment===process.env?userInfo().shell:null)
    if(!shell||!isAbsolute(shell))return []
    const run=exec(shell,['-ilc',`printf '\\n__mirai_path__\\n'; /usr/bin/printenv PATH`],{
      cwd:home,env:environment,timeout:5000,
    })
    run.child.stdin?.end()
    const {stdout}=await run
    const path=stdout.split('\n__mirai_path__\n').at(-1)
    return path===stdout?[]:(path?.split('\n')[0]??'').split(delimiter).filter(isAbsolute)
  })().catch(()=>[]).finally(()=>pendingLoginPaths.delete(environment))
  pendingLoginPaths.set(environment,probe)
  return probe
}

async function executable(path:string) {
  try {
    await access(path,process.platform==='win32'?constants.F_OK:constants.X_OK)
    return (await stat(path)).isFile()
  } catch { return false }
}

// npm's Windows .cmd shims require a shell. Resolve their official package entry
// points directly so every argument reaches the CLI unchanged.
async function npmProgram(directory:string,id:ProviderId,onlyExe:boolean) {
  for (const name of packages[id]) {
    const root=join(directory,'node_modules',name)
    try {
      const pkg:unknown=JSON.parse(await readFile(join(root,'package.json'),'utf8'))
      const bin=isRecord(pkg)&&pkg.name===name&&isRecord(pkg.bin)?pkg.bin[id]:null
      if(typeof bin!=='string'||isAbsolute(bin))continue
      const target=join(root,bin)
      if(relative(root,target).startsWith('..')||!await executable(target))continue
      if(/\.exe$/i.test(target))return {binary:target,command:target,prefix:[]}
      if(!onlyExe&&/\.[cm]?js$/i.test(target))return {binary:target,command:process.execPath,prefix:[target]}
    } catch {}
  }
}

export async function resolveAgentProgram(id:ProviderId,cwd:string,environment:NodeJS.ProcessEnv=process.env):Promise<AgentProgram> {
  const env={...environment}
  const override=env['MIRAI_'+id.toUpperCase()+'_PATH']
  const missing=()=>appError('agentUnavailableDetail',names[id],override || id)
  const guest=wslLocation(cwd)
  if(guest){
    const [,distribution,suffix]=guest
    const guestCwd=suffix?.replaceAll('\\','/')||'/'
    const prefix=['--distribution',distribution,'--cd',guestCwd,'--exec']
    const managed=override?'':id+'/'+managedAgentEntry(id,'linux')
    const result=await exec('wsl.exe',[...prefix,'sh','-c',wslProfile,'mirai',override||executableName(id),managed],{env,timeout:12_000,windowsHide:true})
      .catch(error=>{if(error.code===43)throw missing();throw error})
    const [binary,path]=result.stdout.trim().split(/\r?\n/)
    if(!binary?.startsWith('/')||!path)throw missing()
    return {binary,cwd:guestCwd,processCwd:cwd,env,fromWindows:false,distribution,
      command:'wsl.exe',prefix:[...prefix,'env','PATH='+path,binary]}
  }

  const windows=process.platform==='win32',wsl=process.platform==='linux'&&!!env.WSL_DISTRO_NAME&&await executable('/init')
  const paths=(env.PATH??env.Path??'').split(delimiter).filter(isAbsolute)
  const home=(windows?env.USERPROFILE:env.HOME)||homedir()
  const folders=[...new Set([...paths,join(home,'.local','bin'),join(home,'.opencode','bin'),
    ...windows&&id==='antigravity'&&env.LOCALAPPDATA?[join(env.LOCALAPPDATA,'agy','bin')]:[],
    ...windows&&env.APPDATA?[join(env.APPDATA,'npm')]:[]])]
  const native=async(path:string)=>{
    if(!await executable(path))return
    const fromWindows=wsl&&/\.exe$/i.test(path)
    return {binary:path,command:fromWindows?'/init':path,prefix:fromWindows?[path,basename(path)]:[],fromWindows}
  }
  let found:Awaited<ReturnType<typeof native>>
  if(override){
    if(!isAbsolute(override))throw missing()
    if(windows && /\.cmd$/i.test(override) && win32.basename(override).toLowerCase()===id+'.cmd'){
      const npm=await npmProgram(win32.dirname(override),id,false)
      if(npm)found={...npm,fromWindows:false}
    }else if(!windows||/\.exe$/i.test(override))found=await native(override)
    // An explicit installation cannot fall back to a different account's executable.
  }else{
    found=await native(join(managedAgentRoot(home),id,managedAgentEntry(id,process.platform)))
    for(const folder of found?[]:folders){
      found=await native(join(folder,windows?executableName(id)+'.exe':executableName(id)))
      if(wsl&&found){
        const location=(await exec('/usr/bin/wslpath',['-w',found.binary],{env,timeout:5000})).stdout.trim()
        if(/^[a-z]:/i.test(location))found=undefined
      }
      if(windows&&!found){
        const npm=await npmProgram(folder,id,false)
        if(npm)found={...npm,fromWindows:false}
      }
      if(found)break
    }
    if(!found&&!wsl&&(process.platform==='linux'||process.platform==='darwin')){
      const profile=await loginPaths(environment,home)
      for(const folder of new Set(profile)){
        if(folders.includes(folder))continue
        found=await native(join(folder,executableName(id)))
        if(found){
          // npm launchers may also need the profile's Node on PATH.
          env.PATH=[...new Set([...profile,...paths])].join(delimiter)
          break
        }
      }
    }
    // Keep OpenCode's Windows installation interoperable with WSL, preferring a Linux installation when present.
    if(wsl&&id==='opencode'&&!found)for(const folder of paths){
      const npm=await npmProgram(folder,id,true)
      found=await native(join(folder,id+'.exe')) ?? (npm&&await native(npm.binary))
      if(found)break
    }
  }
  if(!found)throw missing()
  const agentCwd=found.fromWindows?(await exec('/usr/bin/wslpath',['-w',cwd],{env,timeout:5000})).stdout.trim():cwd
  return {...found,cwd:agentCwd,processCwd:cwd,env}
}

export function matchingNativeDirectory(expected:string,actual:unknown) {
  if(typeof actual!=='string')return false
  return win32.isAbsolute(expected)&&!expected.startsWith('/')
    ? win32.isAbsolute(actual)&&win32.normalize(expected).toLowerCase()===win32.normalize(actual).toLowerCase()
    : actual.startsWith('/')&&posix.normalize(expected)===posix.normalize(actual)
}

export async function runAgentProgram(program:AgentProgram,args:string[],env=program.env,
  {timeout=10_000,maxBuffer}:{timeout?:number;maxBuffer?:number}={}) {
  return (await exec(program.command,[...program.prefix,...args],{
    cwd:program.processCwd,env,encoding:'utf8',timeout,...maxBuffer===undefined?{}:{maxBuffer},windowsHide:true,
  })).stdout.trim()
}

export function probeAgentProgram(program:AgentProgram) {
  return runAgentProgram(program,['--version'])
}

export function startAgentProgram(program:AgentProgram,args:string[],env=program.env) {
  return spawn(program.command,[...program.prefix,...args],{cwd:program.processCwd,env,stdio:'pipe',windowsHide:true})
}
