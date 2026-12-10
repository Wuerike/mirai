import {mkdirSync,mkdtempSync,rmSync} from 'node:fs'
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
    expect((await dispatch(store,command('catalog.list',target))).projects).toMatchObject([{id,name:basename(path)}])
    store.sql.prepare("UPDATE projects SET name='Apelido antigo',reference='tag-legada' WHERE id=?").run(String(id))
    store.close();store=new Store(db,'local')
    expect((await dispatch(store,command('catalog.list',target))).projects).toMatchObject([{id,path,name:basename(path),reference:'tag-legada'}])
  }finally{store.close();rmSync(root,{recursive:true,force:true})}
})
test('WT18 REPO-01.05 cadastro só aceita branch válida da lista',async()=>{
  const root=mkdtempSync(join(tmpdir(),'mirai-refs-')),path=join(root,'api'),store=new Store(':memory:','local')
  const target={environmentId:'local'}, branches=()=>dispatch(store,command('project.branches',target,{path}))
  const save=(reference:string)=>dispatch(store,command('project.save',target,{path,reference}))
  try {
    await expect(branches()).rejects.toThrow(/no such file|ENOENT/)
    mkdirSync(path)
    await expect(branches()).rejects.toThrow('Não é um repositório Git')
    git(root,'init','-q','-b','main',path)
    expect(await branches()).toMatchObject({branches:[],defaultBranch:''});await expect(save('main')).rejects.toThrow()
    git(path,'commit','-qm','base','--allow-empty');git(path,'tag','v1')
    git(path,'update-ref','refs/remotes/origin/release/1.x','HEAD')
    expect(await branches()).toMatchObject({branches:['main','origin/release/1.x'],defaultBranch:'main'})
    git(path,'checkout','-q','--detach')
    expect((await branches()).defaultBranch).toBe('')
    git(path,'checkout','-q','main')
    git(path,'symbolic-ref','refs/remotes/origin/HEAD','refs/remotes/origin/release/1.x')
    expect(await branches()).toMatchObject({branches:['main','origin/release/1.x'],defaultBranch:'origin/release/1.x'})
    await save('origin/release/1.x')
    git(path,'update-ref','-d','refs/remotes/origin/release/1.x')
    for(const ref of ['origin/release/1.x','origin/HEAD','v1',git(path,'rev-parse','HEAD')])await expect(save(ref)).rejects.toThrow()
    expect((await dispatch(store,command('catalog.list',target))).projects).toMatchObject([{reference:'origin/release/1.x'}])
  }finally{store.close();rmSync(root,{recursive:true,force:true})}
})
test('WT18 REPO-01.08 remove projeto sem uso e recusa projeto usado por atividade',async()=>{
  const root=mkdtempSync(join(tmpdir(),'mirai-remove-')),store=new Store(':memory:','local')
  const target={environmentId:'local'},run=(action:string,payload:object)=>dispatch(store,command(action,target,payload as never))
  try {
    const ids=[]
    for(const name of ['a','b']){const path=join(root,name);git(root,'init','-q','-b','main',path);git(path,'commit','-qm','base','--allow-empty');ids.push(String((await run('project.save',{path,reference:'main'})).id))}
    await expect(run('project.remove',{projectId:ids[0]})).resolves.toEqual({removed:true})
    store.sql.exec("CREATE TABLE inclusions(workspace_id TEXT,project_id TEXT)")
    store.sql.prepare('INSERT INTO inclusions VALUES(?,?)').run('w',ids[1])
    await expect(run('project.remove',{projectId:ids[1]})).rejects.toThrow('Projeto em uso por 1 atividade')
    await expect(run('project.remove',{projectId:'outro'})).rejects.toThrow('Projeto desconhecido')
    expect((await run('catalog.list',{})).projects).toMatchObject([{id:ids[1]}])
  }finally{store.close();rmSync(root,{recursive:true,force:true})}
})
