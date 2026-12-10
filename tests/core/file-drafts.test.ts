import { expect,test } from 'vitest'
import { mkdtempSync,writeFileSync,readFileSync,rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { command } from '@mirai/contracts'
import { Store } from '../../apps/service/src/storage/database'
import { initWorkspaces } from '../../apps/service/src/workspaces/create'
import { dispatch } from '../../apps/service/src/commands'

function fixture(){
  const dir=mkdtempSync(join(tmpdir(),'mirai-draft-'))
  const target={environmentId:'local',workspaceId:'A'}
  const file=join(dir,'nota.md'),store=new Store(join(dir,'db'),'local')
  initWorkspaces(store)
  store.sql.prepare("INSERT INTO workspaces(id,title,root,path,ready,operation) VALUES('A','A',?,?,1,'op')").run(dir,dir)
  writeFileSync(file,'original')
  return {store,file,dir,req:(action:string, data={})=>dispatch(store,command(action,target,{path:'nota.md',...data})),
    close:()=>{store.close();rmSync(dir,{recursive:true,force:true})}}
}

test('WT8 escrita fora de ordem conserva o rascunho e a mudança externa impede sobrescrita',async()=>{
  const f=fixture()
  try{
    const {base,revision}=await f.req('draft.read')
    await f.req('draft.put',{base,revision,content:'texto confidencial'})
    await expect(f.req('draft.put',{base,revision,content:'atrasado'})).rejects.toThrow('revisão')
    writeFileSync(f.file,'alterado fora')
    await expect(f.req('draft.save',{revision:1})).rejects.toThrow('disco')
    expect(await f.req('draft.read')).toMatchObject({revision:1,content:'texto confidencial',saved:'alterado fora',dirty:true})
    expect(readFileSync(f.file,'utf8')).toBe('alterado fora')
    expect(f.store.sql.prepare("SELECT * FROM operations WHERE request LIKE '%confidencial%' OR result LIKE '%confidencial%'").all()).toEqual([])
  }finally{f.close()}
})

test('WT8 salvar em concorrência com edição atrasada não reativa o rascunho anterior',async()=>{
  const f=fixture()
  try{
    const {base}=await f.req('draft.read')
    await f.req('draft.put',{base,revision:0,content:'confirmado'})
    const closing=f.req('draft.save',{revision:1})
    await expect(f.req('draft.put',{base,revision:1,content:'atrasado'})).rejects.toThrow('revisão')
    await closing
    expect(readFileSync(f.file,'utf8')).toBe('confirmado')
    expect(await f.req('draft.read')).toMatchObject({revision:2,dirty:false,content:'confirmado'})
  }finally{f.close()}
})
