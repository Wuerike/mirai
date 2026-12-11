import { nativeTools } from '../environment/native'
import { execFile } from 'node:child_process'
import { lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { Target } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { readyCheckout } from '../files/files'

const exec = promisify(execFile)
export async function checkoutDiff(store:Store, target:Target, file?:unknown, side?:unknown) {
  const {path,commit} = readyCheckout(store,target)
  const run = (args:string[]) => exec(nativeTools().git,args,{cwd:path,encoding:'utf8',timeout:30000,maxBuffer:16*1024*1024})
  const diff = ['diff','--no-ext-diff','--no-textconv','--no-color']
  if (file !== undefined) return {path,file,diff:await fileDiff(path,run,diff,file,side===true)}
  const [committed,staged,unstaged,untracked] = await Promise.all([
    run([...diff,commit,'HEAD','--']),run([...diff,'--cached','HEAD','--']),
    run([...diff,'--']),run(['ls-files','--others','--exclude-standard','-z']),
  ])
  const working = [unstaged.stdout]
  for (const name of untracked.stdout.split('\0').filter(Boolean)) {
    const stat = await lstat(join(path,name))
    if (!stat.isFile() && !stat.isSymbolicLink()) continue
    try { await run([...diff,'--no-index','--','/dev/null',name]) }
    catch (error) {
      // With --no-index Git returns 1 for an ordinary difference.
      const result = error as {code?:unknown;stdout?:unknown}
      if (result.code !== 1 || typeof result.stdout !== 'string') throw error
      working.push(result.stdout)
    }
  }
  return {path,committed:committed.stdout,staged:staged.stdout,working:working.join('')}
}

/** One file's diff on one side: the index against HEAD (`staged`), or the worktree against the index; an untracked file against nothing. */
async function fileDiff(path:string, run:(args:string[])=>Promise<{stdout:string}>, diff:string[], file:unknown, staged:boolean) {
  if (typeof file !== 'string' || !file || file.includes('\0') || file.split('/').some(part => !part || part === '..')) throw Error('Arquivo inválido')
  if (staged) return (await run([...diff,'--cached','--',file])).stdout
  const tracked = (await run(['ls-files','--error-unmatch','--',file]).then(()=>true,()=>false))
  if (tracked) return (await run([...diff,'--',file])).stdout
  const stat = await lstat(join(path,file))
  if (!stat.isFile()) throw Error('Arquivo inválido')
  try { return (await run([...diff,'--no-index','--','/dev/null',file])).stdout }
  catch (error) {
    const result = error as {code?:unknown;stdout?:unknown}
    if (result.code !== 1 || typeof result.stdout !== 'string') throw error
    return result.stdout
  }
}

