import { appError } from '@mirai/contracts'
import { nativeTools } from '../environment/native'
import { runTool } from '../environment/process'

export async function git(cwd:string,...args:string[]) {
  const {stdout} = await runTool(nativeTools().git,['-C',cwd,...args],{timeout:120000,
    env:{...process.env,GIT_TERMINAL_PROMPT:'0'}})
  return stdout.trimEnd()
}

export async function originFor(clone:string,reference:string) {
  const remotes=(await git(clone,'remote')).split(/\r?\n/).filter(Boolean)
  const short=reference.replace(/^refs\/remotes\//,'')
  const qualified=remotes.find(r=>short.startsWith(r+'/'))
  const branch=qualified ? short.slice(qualified.length+1) : reference.replace(/^refs\/heads\//,'')
  const source='refs/heads/'+branch
  await git(clone,'check-ref-format',source)
  return {branch,source,remote:qualified ?? (remotes.length===1?remotes[0]:undefined),
    choices:!qualified && remotes.length>1?remotes:undefined,qualified}
}

export async function fetchBase(clone:string,remote:string,source:string,id:string) {
  const ref='refs/mirai/preparation/'+id
  await git(clone,'fetch','--no-tags','--no-write-fetch-head','--',remote,'+'+source+':'+ref)
  try {return await git(clone,'rev-parse','--verify',ref+'^{commit}')}
  finally {await git(clone,'update-ref','-d',ref)}
}

export async function resolveBase(clone:string,reference:string,id:string) {
  const {branch,source,remote,choices,qualified}=await originFor(clone,reference)
  if(choices)return {choices}
  if(remote){
    try {return {commit:await fetchBase(clone,remote,source,id)}}
    catch { /* A failed fetch requires explicit consent for the cached commit. */ }
  }
  const cached='refs/remotes/'+remote+'/'+branch
  for(const ref of !remote?[source]:qualified?[cached,source]:[source,cached]){
    try {
      const commit=await git(clone,'rev-parse','--verify','--end-of-options',ref+'^{commit}')
      return remote?{localCommit:commit}:{commit}
    } catch { /* Try the other local spelling. */ }
  }
  throw appError('refUnavailable',reference)
}
