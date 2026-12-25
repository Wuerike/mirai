import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import type {TestContext} from 'node:test'

export function repo(t:TestContext) {
 const dir=mkdtempSync(join(tmpdir(),'mirai-base-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:5}))
 const git=(...args:string[])=>execFileSync('git',['-C',dir,...args],{encoding:'utf8',windowsHide:true,stdio:'pipe'}).trim()
 const write=(data:string|Buffer,file='a')=>writeFileSync(join(dir,file),data)
 const read=(file='a')=>readFileSync(join(dir,file),'utf8')
 git('init','-b','develop')
 git('config','user.name','Test')
 git('config','user.email','test@example.org')
 git('config','core.autocrlf','false')
 git('config','commit.gpgsign','false')
 write('base\n')
 git('add','a')
 git('commit','-m','base')
 return {dir,git,write,read,head:git('rev-parse','HEAD')}
}
