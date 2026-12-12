import { appError } from "@mirai/contracts"
import { lstat, realpath } from 'node:fs/promises'
import { relative, resolve } from 'node:path'
import { git } from './resolveBase'

// Verify both the directory and the repository before treating an occupied path as our checkout.
export async function existingCheckout(clone:string,path:string,branch:string) {
  const entry = await lstat(path).catch(err=>{ if (err.code!=='ENOENT') throw err })
  if (!entry) return false
  if (!entry.isDirectory()) throw appError('anotherFileOccupiesTheWorktreePath')
  const actual = await realpath(path)
  const registered = (await git(clone,'worktree','list','--porcelain','-z')).split('\0')
  const common = async (cwd:string)=>realpath(await git(cwd,'rev-parse','--path-format=absolute','--git-common-dir'))
  const listed = registered.some(field=>field.startsWith('worktree ') && resolve(field.slice(9))===actual)
  if (!listed || await common(path)!==await common(clone) ||
    await realpath(await git(path,'rev-parse','--show-toplevel'))!==actual) throw appError('checkoutDoesNotBelongToTheProject')
  if (await git(path,'branch','--show-current')!==branch) throw appError('theWorktreeBranchChanged')
  return true
}

export async function editedSinceCheckout(checkout:string,path:string,base:string) {
  const file = relative(checkout,path)
  return !!(await git(checkout,'--literal-pathspecs','status','--porcelain','--ignored','--untracked-files=all','--',file) ||
    await git(checkout,'--literal-pathspecs','diff','--name-only',base,'--',file))
}
