import { expect, test } from 'vitest'
import { command, tabKey, type WorkspaceTab } from '@mirai/contracts'
import { Store } from '../../apps/service/src/storage/database'
import { initWorkspaces } from '../../apps/service/src/workspaces/create'
import { dispatch, chatsFor } from '../../apps/service/src/commands'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

function seeded(path:string) {
  const store = new Store(path,'local')
  chatsFor(store)
  initWorkspaces(store)
  for (const id of ['A','B'])
    store.sql.prepare("INSERT INTO workspaces(id,title,root,path,ready,operation) VALUES(?,?,'root',?,1,'op')").run(id,id,id)
  return store
}
const target = {environmentId:'local',workspaceId:'A'}
const first:WorkspaceTab = {kind:'file',target,path:'a/nota.md'}
const second:WorkspaceTab = {...first,path:'b/nota.md'}
function replace(tabs:WorkspaceTab[], revision:number) {
  return command('tabs.save',target,{tabs,selected:tabs.length ? tabKey(tabs.at(-1)!) : null,revision})
}

test('WT7 migra atividade existente e recupera ordem e seleção de arquivos homônimos após reconectar',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'mirai-tabs-')), file=join(dir,'db')
  let store=seeded(file)
  try {
    store.sql.exec('DROP TABLE IF EXISTS workspace_tabs')
    const req=replace([first,second],0)
    const saved=await dispatch(store,req)
    expect(saved).toEqual({tabs:[first,second],selected:tabKey(second),revision:1})
    expect(await dispatch(store,req)).toEqual(saved)
    store.close(); store=new Store(file,'local')
    expect(await dispatch(store,command('tabs.read',target))).toEqual(saved)
    expect((await dispatch(store,command('tabs.read',{...target,workspaceId:'B'}))).tabs).toEqual([])
  } finally {store.close();rmSync(dir,{recursive:true,force:true})}
})

test('WT7 recusa revisão obsoleta, destinos estrangeiros e seleção inválida sem perder abas',async()=>{
  const store=seeded(':memory:')
  try {
    const saved=await dispatch(store,replace([first],0))
    await expect(dispatch(store,replace([],0))).rejects.toThrow('revisão')
    await expect(dispatch(store,replace([{...first,target:{...target,workspaceId:'B'}}],1))).rejects.toThrow()
    await expect(dispatch(store,replace([{...first,path:'../nota.md'}],1))).rejects.toThrow()
    await expect(dispatch(store,command('tabs.save',target,{revision:1,tabs:[first],selected:'ausente'}))).rejects.toThrow()
    expect(await dispatch(store,command('tabs.read',target))).toEqual(saved)
  } finally {store.close()}
})
