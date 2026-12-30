import { appError } from "@mirai/contracts"
import {execFile} from 'node:child_process'
import {access,readFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import {delimiter,join,posix} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {promisify} from 'node:util'
import {isRecord} from '@mirai/contracts'
import {openCodeProgram} from './opencode'
import {accountKey,failed,reading,windowUsage,type HoldUsage,type UsageReading,type UsageBalance} from './usage'

interface Credential {key:string; org?:string}
export function openCodeCredential(auth:unknown,environmentKey:string|undefined):Credential|null {
  const go=isRecord(auth)?auth['opencode-go']:null
  if(isRecord(go)&&go.type==='api'&&typeof go.key==='string'&&go.key.trim())return {key:go.key.trim()}
  return environmentKey?.trim()?{key:environmentKey.trim()}:null
}

export async function windowsProfileCommand(paths=(process.env.PATH??'').split(delimiter),exists=(path:string)=>access(path).then(()=>true,()=>false)){
  for(const dir of paths){
    const exe=posix.join(dir,'powershell.exe')
    if(await exists(exe))return {program:'/init',prefix:[exe,'powershell.exe']}
  }
  throw appError('windowsPowershellUnavailable')
}

async function configuredCredential(cwd?:string):Promise<Credential|null>{
  const client=await openCodeProgram(cwd)
  let dataHome=process.env.XDG_DATA_HOME||join(homedir(),'.local','share')
  let inline=process.env.OPENCODE_AUTH_CONTENT,key=process.env.OPENCODE_API_KEY
  if(client.distribution){
    const script='printf "%s\\0%s\\0%s" "${XDG_DATA_HOME:-$HOME/.local/share}" "$OPENCODE_AUTH_CONTENT" "$OPENCODE_API_KEY"'
    const out=await promisify(execFile)('wsl.exe',['--distribution',client.distribution,'--exec','sh','-c',script],
      {env:client.env,timeout:6000,windowsHide:true})
    const [data,auth,apiKey]=out.stdout.split('\0')
    if(!data.startsWith('/'))return null
    dataHome=join('\\\\wsl.localhost\\'+client.distribution,data)
    inline=auth;key=apiKey
  }else if(client.fromWindows){
    // Ask the same Windows profile that launches ACP; WSL's HOME and OAuth stores belong to a different agent.
    const script=`$d=$env:XDG_DATA_HOME; if(!$d){$d=Join-Path $env:USERPROFILE '.local/share'}
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
@{data=$d;inline=$env:OPENCODE_AUTH_CONTENT;key=$env:OPENCODE_API_KEY}|ConvertTo-Json -Compress`
    const exec=promisify(execFile)
    const {program,prefix}=await windowsProfileCommand()
    const out=await exec(program,[...prefix,'-NoProfile','-NonInteractive','-Command',script],{timeout:6000,windowsHide:true})
    const win=JSON.parse(out.stdout)
    dataHome=(await exec('wslpath',['-u',win.data],{timeout:3000})).stdout.trim()
    inline=win.inline;key=win.key
  }
  const directory=join(dataHome,'opencode')
  const content=inline || await readFile(join(directory,'auth.json'),'utf8').catch(error=>{
    if(error.code==='ENOENT')return '{}'
    throw error
  })
  const active=openCodeCredential(JSON.parse(content),key)
  if(active || inline)return active
  // 1.x keeps the active Console organization separately from /connect API keys.
  const path=join(directory,'opencode.db')
  try{await access(path)}catch(error){
    if(error instanceof Error&&'code' in error&&error.code==='ENOENT')return null
    throw error
  }
  const db=new DatabaseSync(path,{readOnly:true})
  try{
    const row=db.prepare('SELECT a.url,a.access_token,a.token_expiry,s.active_org_id FROM account_state s JOIN account a ON a.id=s.active_account_id LIMIT 1').get()
    if(!row || typeof row.url!=='string'||typeof row.access_token!=='string'||typeof row.active_org_id!=='string'||!row.active_org_id)return null
    if(new URL(row.url).origin!=='https://opencode.ai')return null
    return {key:row.access_token,org:row.active_org_id}
  }finally{db.close()}
}

export async function readOpenCodeUsage(source:(cwd?:string)=>Promise<Credential|null>=configuredCredential,request:typeof fetch=fetch,hold?:HoldUsage,cwd?:string):Promise<UsageReading|null>{
  const c=await source(cwd)
  if(!c)return null
  const account=accountKey(c.key,c.org??'')
  const held=hold?.(account)
  if(held)return held
  const headers={Authorization:'Bearer '+c.key,Accept:'application/json'}
  const get=(path:string,scope:Record<string,string>)=>request('https://opencode.ai'+path,{headers:{...headers,...scope},redirect:'error',signal:AbortSignal.timeout(9000)})
  const billing=c.org?get('/console/api/billing/status',{'x-org-id':c.org}).then(async(res):Promise<UsageBalance[]>=>{
    if(!res.ok)return []
    const data=await res.json()
    if(!isRecord(data)||data.billingMode!=='prepaid'||data.mode!=='pay-as-you-go'||typeof data.balanceMicroCents!=='string'||! /^-?\d+$/.test(data.balanceMicroCents))return []
    const n=Number(data.balanceMicroCents)
    return Number.isSafeInteger(n)?[{label:'Zen',unit:'USD',value:n/1e8}]:[]
  }).catch(()=>[]):Promise.resolve([])
  const res=await get('/zen/go/v1/usage',c.org?{'x-opencode-org-id':c.org}:{}).catch(()=>null)
  const balances=await billing
  const data:unknown=await res?.json().catch(()=>null)
  if(!res?.ok){
    if(balances.length)return reading(account,[],balances)
    if(res?.status===401 || res?.status===403 && (c.org||isRecord(data)&&isRecord(data.error)&&data.error.type==='EntitlementError'))return null
    const result=failed(account)
    const retry=res?.headers.get('retry-after')
    if(retry){
      const when=/^\d+$/.test(retry)?Date.now()+Number(retry)*1000:Date.parse(retry)
      if(Number.isFinite(when))result.retryAt=when
    }
    return result
  }
  const usage=isRecord(data)&&isRecord(data.usage)?data.usage:{}
  const windows=Object.entries({rolling:'5h',weekly:'7d',monthly:'1mo'}).flatMap(([key,label])=>{
    const row=usage[key]
    return isRecord(row)?windowUsage(label,row.percent,row.resetsAt):[]
  })
  return reading(account,windows,balances)
}
