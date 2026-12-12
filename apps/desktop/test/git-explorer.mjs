import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { desktop, waitFor } from './harness.mjs'

const git = (cwd,...args) => execFileSync('git',['-c','user.email=test@example.org','-c','user.name=Teste',...args],{cwd,encoding:'utf8'}).trim()
const click = async (page,selector) => {
  await waitFor(page,sel => document.querySelector(sel) && !document.querySelector(sel).disabled,selector)
  await page.eval(sel => document.querySelector(sel).click(),selector)
}
async function seedProjects(page, names, files={'README.md':'projeto\n'}) {
  const request = (action,target,payload={}) => page.eval((action,target,payload) => window.mirai.command({version:1,action,target,payload,operationId:crypto.randomUUID()}),action,target,payload)
  const selection=[]
  for(const name of names){
    const path=join(page.dir,name)
    mkdirSync(path)
    git(path,'init','-q','-b','main')
    for(const [file,body] of Object.entries(files)){
      mkdirSync(join(path,file,'..'),{recursive:true})
      writeFileSync(join(path,file),body)
    }
    git(path,'add','.')
    git(path,'commit','-qm','base')
    git(path,'remote','add','origin',path)
    const {id}=await request('project.save',{environmentId:'test'},{path,reference:'main'})
    selection.push({projectId:id,reference:'main'})
  }
  await request('workspace.addProjects',page.scope,{selection})
  for(let tries=0;tries<100;tries++){
    const {projects}=await request('workspace.projects',page.scope)
    if(projects.every(p=>p.state==='Pronta')&&projects.length===names.length)return projects
    await new Promise(resolve=>setTimeout(resolve,100))
  }
  throw Error('Checkouts de teste indisponíveis')
}

const tab = (page,title)=>click(page,`[role="tab"][title="${title}"]`)
async function showExplorer(page) {
  await waitFor(page,()=>document.querySelector('.activity-manage'))
  if(await page.eval(()=>!!document.querySelector('[aria-label="Mostrar explorador"]')))await click(page,'[aria-label="Mostrar explorador"]')
}
test('ORDER-01 reordenação persiste nas três listas da atividade mantendo a raiz fixa',async t=>{
  const page=await desktop(t)
  await seedProjects(page,['Api','Site'])
  await click(page,'button.activity-manage')
  await click(page,'button[aria-label="Subir Site"]')
  await waitFor(page,()=>document.querySelector('.managed-project strong')?.textContent==='Site')
  await page.reload()
  await click(page,'button.activity-manage')
  await waitFor(page,()=>document.querySelector('.managed-project strong')?.textContent==='Site')
  await page.eval(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Voltar à atividade').click())
  await showExplorer(page)
  for(const [title,expected] of [['Arquivos',['Rascunhos','Site','Api']],['Alterações',['Site','Api']],['Verificações',['Site','Api']]]){
    await tab(page,title)
    await waitFor(page,expected=>JSON.stringify([...document.querySelectorAll('.tree-head-name')].map(el=>el.textContent))===JSON.stringify(expected),expected)
  }
})

async function treeClick(page,name){
  await waitFor(page,name=>[...document.querySelectorAll('.tree-row .tree-name')].some(el=>el.textContent===name),name)
  await page.eval(name=>[...document.querySelectorAll('.tree-row .tree-name')].find(el=>el.textContent===name).click(),name)
}
const deletedFile='pasta antiga/interna/nota velha.txt'
async function deletedTree(t,staged=false){
  const page=await desktop(t)
  const [{path}]=await seedProjects(page,['Api'],{[deletedFile]:'conteúdo removido\n'})
  rmSync(join(path,'pasta antiga'),{recursive:true})
  if(staged)git(path,'add','-u')
  await showExplorer(page)
  await tab(page,'Arquivos')
  await treeClick(page,'pasta antiga')
  await treeClick(page,'interna')
  await waitFor(page,()=>document.querySelector('.tree-row.git-D .tree-name')?.textContent==='nota velha.txt')
  return {page,path}
}
test('GIT-01 excluído permanece na árvore com ancestrais vermelho tachado e D',async t=>{
  const {page}=await deletedTree(t)
  const decoration=await page.eval(()=>{
    const row=document.querySelector('.tree-row.git-D')
    const name=row.querySelector('.tree-name'),marker=row.querySelector('.tree-git')
    return [row.getAttribute('aria-level'),marker.textContent,getComputedStyle(name).textDecorationLine,getComputedStyle(name).color,getComputedStyle(marker).color]
  })
  assert.deepEqual(decoration,['3','D','line-through','oklch(0.74 0.14 25)','oklch(0.74 0.14 25)'])
})
test('GIT-02 seleção de excluído abre o diff da exclusão',async t=>{
  for(const staged of [false,true]){
    const {page}=await deletedTree(t,staged)
    await treeClick(page,'nota velha.txt')
    await waitFor(page,()=>document.querySelector('.diff-view .removed')?.textContent==='-conteúdo removido')
    assert.equal(await page.eval(()=>document.querySelector('.diff-view h2').textContent),deletedFile+' · '+(staged?'staged':'não staged'))
  }
})
test('GIT-03 restauração e commit reconciliam a árvore de arquivos',async t=>{
  const {page,path}=await deletedTree(t)
  git(path,'restore','--',deletedFile)
  await waitFor(page,()=>[...document.querySelectorAll('.tree-row')].some(el=>el.querySelector('.tree-name')?.textContent==='nota velha.txt'&&!el.querySelector('.tree-git')))
  git(path,'rm','-q',deletedFile)
  await waitFor(page,()=>document.querySelector('.tree-row.git-D .tree-name')?.textContent==='nota velha.txt')
  git(path,'commit','-qm','remover nota')
  await waitFor(page,()=>![...document.querySelectorAll('.tree-row .tree-name')].some(el=>['pasta antiga','interna','nota velha.txt'].includes(el.textContent)))
})

test('GIT-04 as duas listas aplicam a mesma cor e o mesmo marcador de status',async t=>{
  const page=await desktop(t)
  const [{path}]=await seedProjects(page,['Api'],{alterado:'base\n',excluido:'remover\n',origem:'mover\n',conflito:'base\n'})
  const branch=git(path,'branch','--show-current')
  git(path,'switch','-qc','divergente')
  writeFileSync(join(path,'conflito'),'outra\n')
  git(path,'commit','-qam','outra')
  git(path,'switch','-q',branch)
  writeFileSync(join(path,'conflito'),'minha\n')
  git(path,'commit','-qam','minha')
  assert.throws(()=>git(path,'merge','divergente'))
  writeFileSync(join(path,'alterado'),'edição\n')
  writeFileSync(join(path,'novo'),'novo\n')
  writeFileSync(join(path,'adicionado'),'adicionar\n')
  git(path,'add','adicionado')
  git(path,'mv','origem','destino')
  rmSync(join(path,'excluido'))
  await showExplorer(page)
  const expected={alterado:['M','oklch(0.83 0.11 85)'],novo:['U','oklch(0.76 0.11 145)'],adicionado:['A','oklch(0.76 0.11 145)'],
    excluido:['D','oklch(0.74 0.14 25)'],destino:['R','oklch(0.84 0.065 160)'],conflito:['C','oklch(0.74 0.14 25)']}
  for(const [title,row,marker] of [['Arquivos','.tree-row','.tree-git'],['Alterações','.change-row','.change-letter']]){
    await tab(page,title)
    await waitFor(page,marker=>document.querySelectorAll(marker).length===6,marker)
    const rows=await page.eval((row,marker)=>Object.fromEntries([...document.querySelectorAll(row)].filter(el=>el.querySelector(marker)).map(el=>{
      const name=el.querySelector('.tree-name'), badge=el.querySelector(marker)
      return [name.textContent,[badge.textContent,getComputedStyle(name).color,getComputedStyle(badge).color,getComputedStyle(name).textDecorationLine]]
    })),row,marker)
    for(const [name,[letter,color]] of Object.entries(expected))assert.deepEqual(rows[name],[letter,color,color,letter==='D'?'line-through':'none'],title+' '+name)
  }
})
