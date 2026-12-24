import { git, seedProjects } from '../git-explorer.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { desktop, waitFor } from '../harness.mjs'
import { captureReview, clickProjectAction } from './shared.mjs'

async function manageProjects(page,name='Desktop test'){
  await waitFor(page,name=>document.querySelector('button[aria-label="Gerenciar '+name+'"]'),name)
  await page.eval(name=>document.querySelector('button[aria-label="Gerenciar '+name+'"]').click(),name)
  await waitFor(page,()=>document.querySelector('form[aria-label="Acrescentar projeto"]'))
}
test('REV NAV-07 catálogo vazio oferece Cadastrar projeto',async t=>{
  const page=await desktop(t)
  await manageProjects(page)
  await waitFor(page,()=>document.querySelector('form[aria-label="Acrescentar projeto"]')?.textContent.includes('Nenhum projeto cadastrado.'))
  await captureReview(page,'cadastro-atividade.png')
  await clickProjectAction(page,'Cadastrar projeto')
  await waitFor(page,()=>document.querySelector('.clone-form [data-folder-trigger]')?.textContent==='Escolher pastas')
})
test('REV NAV-08 salvar ou cancelar retorna à atividade e a inclusão aguarda confirmação',async t=>{
  const page=await desktop(t)
  const request=(action,target,payload={})=>page.eval((action,target,payload)=>window.mirai.command({version:1,action,target,payload,operationId:crypto.randomUUID()}),action,target,payload)
  const env={environmentId:page.scope.environmentId}
  const other=(await request('workspace.create',env,{title:'Atividade de controle',selection:[],accessMode:'full-access'})).target
  const path=join(page.dir,'Relatorios')
  await mkdir(path)
  git(path,'init','-q','-b','main')
  git(path,'commit','--allow-empty','-qm','base')
  await page.folders([path])
  await manageProjects(page)
  for(const action of ['Cancelar','Salvar projeto']){
    await clickProjectAction(page,'Cadastrar projeto')
    await clickProjectAction(page,'Escolher pastas')
    await waitFor(page,()=>document.querySelector('.clone-entry .choice-trigger')?.value==='main')
    await clickProjectAction(page,action)
    await waitFor(page,()=>!document.querySelector('.clone-form') && document.querySelector('form[aria-label="Acrescentar projeto"]'))
    assert.equal((await request('workspace.projects',page.scope)).projects.length,0)
    assert.equal((await request('workspace.projects',other)).projects.length,0)
    assert.deepEqual((await request('catalog.list',env)).projects.map(p=>p.name),action==='Cancelar'?[]:['Relatorios'])
  }
  await page.eval(()=>document.querySelector('input[aria-label="Buscar projeto"]').focus())
  await page.type('Relatorios')
  await waitFor(page,()=>document.querySelector('.project-matches strong')?.textContent==='Relatorios')
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.picked-project .choice-trigger')?.value==='main')
  assert.equal((await request('workspace.projects',page.scope)).projects.length,0)
  await clickProjectAction(page,'Confirmar inclusão')
  await waitFor(page,()=>document.querySelector('.managed-project strong')?.textContent==='Relatorios')
  assert.deepEqual((await request('workspace.projects',page.scope)).projects.map(p=>p.name),['Relatorios'])
  assert.equal((await request('workspace.projects',other)).projects.length,0)
})
test('REV NAV-09 todos os clones vinculados têm mensagem própria',async t=>{
  const page=await desktop(t)
  await seedProjects(page,['ProjetoA','ProjetoB'])
  await manageProjects(page)
  await waitFor(page,()=>document.querySelector('form[aria-label="Acrescentar projeto"]')?.textContent.includes('Todos os projetos cadastrados já estão nesta atividade.'))
  const text=await page.eval(()=>document.querySelector('form[aria-label="Acrescentar projeto"]').textContent)
  assert.doesNotMatch(text,/Nenhum projeto cadastrado/)
})
