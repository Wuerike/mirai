import {command,type Data} from '@mirai/contracts'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempSync,rmSync} from 'node:fs'
import type {TestContext} from 'node:test'
import {Store} from '../../src/storage/database'
import {chatsFor,dispatch} from '../../src/commands'
import type {ProviderRegistry} from '../../src/providers/provider'

export async function boundProject(t:TestContext,r:{dir:string;head:string},providers?:ProviderRegistry){
 const home=mkdtempSync(join(tmpdir(),'mirai-bound-'))
 const old=process.env.MIRAI_WORKSPACE_ROOT
 process.env.MIRAI_WORKSPACE_ROOT=join(home,'ws')
 const store=new Store(join(home,'test.sqlite'),'test')
 const chats=chatsFor(store,providers)
 t.after(async()=>{await chats.close();store.close();rmSync(home,{force:true,recursive:true,maxRetries:4})})
 try{
  const workspace=await dispatch(store,command('workspace.create',{environmentId:'test'},{title:'Test',selection:[],accessMode:'full-access'}))
  const target={environmentId:'test',workspaceId:String((workspace.target as Data).workspaceId),projectId:randomUUID(),worktreeId:randomUUID()}
  store.sql.prepare('INSERT INTO projects VALUES(?,?,?,?)').run(target.projectId,'project',r.dir,'develop')
  store.sql.prepare('INSERT INTO inclusions VALUES(?,?,?,?)').run(target.workspaceId,target.projectId,'develop','Pronta')
  store.sql.prepare('INSERT INTO worktrees(id,workspace_id,project_id,path,commit_id) VALUES(?,?,?,?,?)').run(target.worktreeId,target.workspaceId,target.projectId,r.dir,r.head)
  return {call:(action:string,payload:Data={})=>dispatch(store,command(action,target,payload))}
 }finally{
  if(old===undefined)delete process.env.MIRAI_WORKSPACE_ROOT
  else process.env.MIRAI_WORKSPACE_ROOT=old
 }
}
