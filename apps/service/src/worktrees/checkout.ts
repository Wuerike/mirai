import { mkdir, realpath, lstat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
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
  try {
    await lstat(path)
    throw Error('Caminho da worktree já ocupado')
  } catch (err) { if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err }
  await git(clone,'worktree','add','-b',branch,'--',path,commit)
}
