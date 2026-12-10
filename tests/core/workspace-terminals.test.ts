import {test,expect} from 'vitest'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {command} from '@mirai/contracts'
import {Store} from '../../apps/service/src/storage/database'
import {chatsFor,dispatch} from '../../apps/service/src/commands'
import {initWorkspaces} from '../../apps/service/src/workspaces/create'
import {closeTerminals} from '../../apps/service/src/environment/terminal'

test('WT12 TABS-01.07 encerrar terminal finaliza somente o PID escolhido',async()=>{
  const root=mkdtempSync(join(tmpdir(),'mirai-pty-'))
  const store=new Store(':memory:','local'), target={environmentId:'local',workspaceId:'w'}
  try {
    const chats=chatsFor(store)
    initWorkspaces(store)
    store.sql.prepare('INSERT INTO workspaces(id,title,root,path,ready,operation) VALUES(?,?,?,?,1,?)').run('w','W',root,root,'op')
    const req=command('terminal.create',target)
    const a=await dispatch(store,req), b=await dispatch(store,command('terminal.create',target))
    expect(await dispatch(store,req)).toEqual(a)
    expect(a.path).toBe(root);expect(a.pid).not.toBe(b.pid)
    const list=()=>dispatch(store,command('terminal.list',target))
    expect((await list()).terminals).toHaveLength(2)
    await expect(dispatch(store,command('terminal.read',{...target,workspaceId:'other'},{id:a.id}))).rejects.toThrow()
    const global=chats.createGlobal(command('global.open',{environmentId:'local'}),root,'Global')
    const g=await dispatch(store,command('terminal.create',global.target))
    expect(g.path).toBe(root);expect((await list()).terminals).toHaveLength(2)
    await dispatch(store,command('terminal.close',target,{id:a.id}))
    await expect.poll(()=>{try{process.kill(Number(a.pid),0);return false}catch{return true}}).toBe(true)
    expect(()=>process.kill(Number(b.pid),0)).not.toThrow()
    expect((await list()).terminals).toMatchObject([{id:b.id}])
  } finally {closeTerminals(store);store.close();rmSync(root,{recursive:true,force:true})}
})
