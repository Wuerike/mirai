import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestContext } from 'node:test'
import { command, type AccessMode, type Data, type Target, type WorkspaceTab } from '@mirai/contracts'
import { dispatch, chatsFor } from '../../src/commands'
import { closeTerminals } from '../../src/environment/terminal'
import type { ProviderRegistry } from '../../src/providers/provider'
import { Claude } from '../../src/providers/claude'
import { Codex } from '../../src/providers/codex'
import { Store } from '../../src/storage/database'
import { Copilot, OpenCode } from './agents'

export const env={environmentId:'test'}

// These service tests stub the protocol methods on these prototypes.
export function fixtureProviders():ProviderRegistry {
  return {
    claude:(cwd,emit,permissions)=>new Claude(cwd,emit,permissions),
    codex:(cwd,emit,permissions)=>new Codex(cwd,emit,permissions),
    opencode:(cwd,emit,permissions)=>new OpenCode(cwd,emit,permissions),
    copilot:(cwd,emit,permissions)=>new Copilot(cwd,emit,permissions),
  }
}
export async function fixture(t:TestContext,{offline=false,accessMode='full-access',providers}:{offline?:boolean;accessMode?:AccessMode;providers?:ProviderRegistry}={}) {
  const dir=mkdtempSync(join(tmpdir(),'mirai-sessions-'))
  const open=t.mock.method(Claude.prototype,'open',async(id?:string)=>{
    if(offline)throw Error('offline')
    return id ?? randomUUID()
  })
  const sent:{thread:string;text:string}[]=[]
  t.mock.method(Claude.prototype,'send',async(thread:string,{text}:{text:string})=>{sent.push({thread,text});return randomUUID()})
  t.mock.method(Claude.prototype,'history',async()=>[])
  t.mock.method(Claude.prototype,'commands',async()=>[])
  const old=process.env.MIRAI_WORKSPACE_ROOT
  process.env.MIRAI_WORKSPACE_ROOT=join(dir,'workspaces')
  const db=join(dir,'mirai.sqlite'), store=new Store(db,env.environmentId),chats=chatsFor(store,providers??fixtureProviders())
  t.after(async()=>{
    if(store.sql.isOpen){await chats.close();closeTerminals(store);store.close()}
    if(old===undefined)delete process.env.MIRAI_WORKSPACE_ROOT;else process.env.MIRAI_WORKSPACE_ROOT=old
    await rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:100})
  })
  const call=(action:string,target:Target,payload:Data={},id?:string)=>dispatch(store,command(action,target,payload,id))
  const creation=command('workspace.create',env,{title:'Investigação',selection:[],accessMode})
  const activity=await dispatch(store,creation)
  const scope=activity.target as Target,path=String(activity.path)
  const initial=(await call('tabs.read',scope)).tabs as WorkspaceTab[]
  const first=initial[0].target
  const create=async(payload:Data={})=>(await call('session.create',scope,payload)).target as Target
  const tool=(target:Target,name:string,args:Data={})=>chats['tool'](chats.session(target),{kind:'tool',threadId:'test',requestId:'test',callId:randomUUID(),tool:name,args})
  function checkout(state='Pronta',workspace=scope.workspaceId!,directory=path) {
    const tree=randomUUID(),project=randomUUID(),cwd=join(directory,'worktrees',tree)
    mkdirSync(cwd,{recursive:true})
    store.sql.prepare('INSERT INTO projects VALUES(?,?,?,?)').run(project,'api',join(dir,project),'main')
    store.sql.prepare('INSERT INTO inclusions VALUES(?,?,?,?)').run(workspace,project,'main',state)
    store.sql.prepare('INSERT INTO worktrees(id,workspace_id,project_id,path,commit_id) VALUES(?,?,?,?,?)').run(tree,workspace,project,cwd,'abc')
    return {tree,cwd}
  }
  return {store,chats,db,dir,scope,path,call,create,tool,checkout,open,sent,first,creation}
}
