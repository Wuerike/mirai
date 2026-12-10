import { nativeTools } from '../environment/native'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)
export async function git(cwd:string,...args:string[]) {
  const {stdout} = await exec(nativeTools().git,['-C',cwd,...args],{encoding:'utf8',windowsHide:true,timeout:120000,
    env:{...process.env,GIT_TERMINAL_PROMPT:'0'}})
  return stdout.trimEnd()
}

export async function resolveBase(clone:string,reference:string,id:string) {
  const remotes = (await git(clone,'remote')).split('\n').filter(Boolean)
  const short = reference.replace(/^refs\/remotes\//,'')
  const qualified = [...remotes,'origin'].find(r=>short.startsWith(r+'/'))
  const remote = qualified ?? (remotes.includes('origin') ? 'origin' : remotes[0] ?? 'origin')
  const source = qualified ? short.slice(qualified.length+1) : reference
  const literalSha = /^[a-f\d]{40}([a-f\d]{24})?$/i.test(source)
  if (!literalSha) await git(clone,'check-ref-format',source.startsWith('refs/') ? source : 'refs/heads/'+source)
  const temporaryRef = 'refs/mirai/preparation/'+id
  try {
    await git(clone,'fetch','--no-tags','--no-write-fetch-head','--',remote,'+'+source+':'+temporaryRef)
    const commit = await git(clone,'rev-parse','--verify',temporaryRef+'^{commit}')
    await git(clone,'update-ref','-d',temporaryRef)
    return {commit}
  } catch {
    const candidates = source.startsWith('refs/') || literalSha || reference === 'HEAD' ? [source] :
      qualified ? ['refs/remotes/'+remote+'/'+source,'refs/heads/'+source] :
        ['refs/heads/'+source,'refs/remotes/'+remote+'/'+source,'refs/tags/'+source]
    for (const ref of candidates) {
      try { return {localCommit:await git(clone,'rev-parse','--verify','--end-of-options',ref+'^{commit}')} }
      catch { /* Try the next name for the selected base. */ }
    }
    throw Error('Referência indisponível no remoto e no clone: '+reference)
  }
}
