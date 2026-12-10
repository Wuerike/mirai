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
  if (resolve(dirname(path))!==resolve(workspace,'worktrees')) throw Error('Checkout fora da atividade')
  await mkdir(parent,{recursive:true})
  if (await realpath(parent)!==parent) throw Error('Diretório de worktrees aponta para fora da atividade')
  if (await existingCheckout(clone,path,branch)) return true
  // Git may have created the branch before the previous process stopped.
  const prior = await git(clone,'rev-parse','--verify','refs/heads/'+branch+'^{commit}').catch(()=>null)
  if (prior && prior!==commit) throw Error('A branch reservada aponta para outro commit')
  if (prior) await git(clone,'worktree','add','--',path,branch)
  else await git(clone,'worktree','add','-b',branch,'--',path,commit)
  return false
}
