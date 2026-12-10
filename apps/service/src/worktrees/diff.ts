import { nativeTools } from '../environment/native'
import { execFile } from 'node:child_process'
import { lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { Target } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { readyCheckout } from '../files/files'

const exec = promisify(execFile)
export async function checkoutDiff(store:Store, target:Target) {
  const {path,commit} = readyCheckout(store,target)
  const run = (args:string[]) => exec(nativeTools().git,args,{cwd:path,encoding:'utf8',windowsHide:true,timeout:30000,maxBuffer:16*1024*1024})
  const diff = ['diff','--no-ext-diff','--no-textconv','--no-color']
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
