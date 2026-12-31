import { appError } from "@mirai/contracts"
import { mkdir, realpath } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { existingCheckout } from './retry'
import { git } from './resolveBase'

export function checkoutLocation(workspace:string,projectName:string,id:string) {
  const slug = projectName.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,48)
  return {path:join(workspace,'worktrees',(slug || 'repo')+'-'+id),branch:'mirai/'+id}
}

export async function createCheckout(clone:string,workspace:string,path:string,branch:string,commit:string) {
  const root = await realpath(workspace)
  const parent = join(root,'worktrees')
  if (resolve(dirname(path))!==resolve(workspace,'worktrees')) throw appError('checkoutOutsideTheActivity')
  // Never recreate a workspace moved after the realpath check.
  try{await mkdir(parent)}
  catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error}
  if (await realpath(parent)!==parent) throw appError('worktreeDirectoryPointsOutsideTheActivity')
  if (await existingCheckout(clone,path,branch)) return true
  // Git may have created the branch before the previous process stopped.
  const prior = await git(clone,'rev-parse','--verify','refs/heads/'+branch+'^{commit}').catch(()=>null)
  if (prior && prior!==commit) throw appError('theReservedBranchPointsToADifferentCommit')
  if (prior) await git(clone,'worktree','add','--',path,branch)
  else await git(clone,'worktree','add','-b',branch,'--',path,commit)
  return false
}
