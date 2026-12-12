import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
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
