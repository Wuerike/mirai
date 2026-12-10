import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { command,type Command,type Data } from '@mirai/contracts'

export function git(cwd:string,...args:string[]) {
  return execFileSync('git',['-C',cwd,'-c','user.name=Mirai','-c','user.email=test@example.org',...args],{encoding:'utf8'}).trim()
}

export async function project(dir:string,name:string,environmentId:string,request:(req:Command)=>Promise<Data>) {
  const clone=join(dir,name)
  git(dir,'init','-q','-b','main',clone)
  writeFileSync(join(clone,'.gitignore'),'ignorado\n')
  writeFileSync(join(clone,'base.txt'),'base\n')
  git(clone,'add','.')
  git(clone,'commit','-qm','base')
  git(dir,'clone','-q','--bare',clone,clone+'.git')
  git(clone,'remote','add','origin',clone+'.git')
  git(clone,'fetch','-q','origin')
  const reference='origin/main'
  const {id}=await request(command('project.save',{environmentId},{name,path:clone,reference}))
  return {projectId:String(id),reference}
}
