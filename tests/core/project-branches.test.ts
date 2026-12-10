import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,basename} from 'node:path'
import {test,expect} from 'vitest'
import {command} from '@mirai/contracts'
import {Store} from '../../apps/service/src/storage/database'
import {dispatch} from '../../apps/service/src/commands'
import {git} from '../fixtures/lifecycle'

test('WT18 REPO-01.02 catálogo deriva o nome da pasta inclusive no legado',async()=>{
  const root=mkdtempSync(join(tmpdir(),'mirai-projetos-')),db=join(root,'state'),path=join(root,'nome-do-clone')
  const target={environmentId:'local'}
  let store=new Store(db,'local')
  try {
    git(root,'init','-q','-b','main',path);git(path,'commit','-qm','base','--allow-empty')
    const {id}=await dispatch(store,command('project.save',target,{path,reference:'main',name:'Nome arbitrário'}))
    const group=await dispatch(store,command('group.save',target,{name:'Legado',projectIds:[id]}))
    expect((await dispatch(store,command('catalog.list',target))).projects).toMatchObject([{id,name:basename(path)}])
    store.sql.prepare("UPDATE projects SET name='Apelido antigo',reference='tag-legada' WHERE id=?").run(String(id))
    store.close();store=new Store(db,'local')
    expect((await dispatch(store,command('catalog.list',target))).projects).toMatchObject([{id,path,name:basename(path),reference:'tag-legada'}])
    expect((await dispatch(store,command('group.apply',target,{groupId:group.id}))).selection).toEqual([{projectId:id,reference:'tag-legada'}])
  }finally{store.close();rmSync(root,{recursive:true,force:true})}
})
test('WT18 REPO-01.05 cadastro só aceita branch válida da lista',async()=>{
  const root=mkdtempSync(join(tmpdir(),'mirai-refs-')),path=join(root,'api'),store=new Store(':memory:','local')
  const target={environmentId:'local'}, branches=()=>dispatch(store,command('project.branches',target,{path}))
  const save=(reference:string)=>dispatch(store,command('project.save',target,{path,reference}))
  try {
    git(root,'init','-q','-b','main',path)
    expect((await branches()).branches).toEqual([]);await expect(save('main')).rejects.toThrow()
    git(path,'commit','-qm','base','--allow-empty');git(path,'tag','v1')
    git(path,'update-ref','refs/remotes/origin/release/1.x','HEAD')
    git(path,'symbolic-ref','refs/remotes/origin/HEAD','refs/remotes/origin/release/1.x')
    expect((await branches()).branches).toEqual(['main','origin/release/1.x'])
    await save('origin/release/1.x')
    git(path,'update-ref','-d','refs/remotes/origin/release/1.x')
    for(const ref of ['origin/release/1.x','origin/HEAD','v1',git(path,'rev-parse','HEAD')])await expect(save(ref)).rejects.toThrow()
    expect((await dispatch(store,command('catalog.list',target))).projects).toMatchObject([{reference:'origin/release/1.x'}])
  }finally{store.close();rmSync(root,{recursive:true,force:true})}
})
