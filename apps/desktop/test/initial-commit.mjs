import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdir} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {command} from '@mirai/contracts'
import {buildFixtures,desktop} from '../review/harness.mjs'

const initial='[data-initial-commit]'
const save='.clone-form button[type=submit]'
const branch='.clone-entry .choice-trigger[value=main]'
const output=process.env.MIRAI_INITIAL_CAPTURE
await buildFixtures()

async function setup(t,locale='pt-BR'){
  const app=await desktop(t,'picker',{locale,startHome:true})
  await app.resize([1586,508])
  const repo=join(app.dir,'dovamo'),remote=join(app.dir,'origin.git')
  const git=(...args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8',stdio:'pipe'}).trim()
  execFileSync('git',['init','--bare','-q','-b','main',remote])
  execFileSync('git',['clone','-q','--',remote,repo],{stdio:'pipe'})
  git('config','user.name','Fixture')
  git('config','user.email','fixture@example.invalid')
  git('config','commit.gpgSign','false')
  async function wait(predicate,...args){
    for(let i=0;i<200;i++){
      if(await app.eval(predicate,...args))return
      await delay(75)
    }
    assert.fail(predicate+' '+args.join(' ')+'\n'+await app.eval(()=>document.body.innerText.slice(-1000)))
  }
  const visible=s=>wait(s=>!!document.querySelector(s),s)
  async function click(s){
    await visible(s+':enabled')
    await app.eval(s=>document.querySelector(s).click(),s)
  }
  await click('.activity-rail button:nth-of-type(2)')
  await visible('[data-folder-trigger]')
  async function pick(paths=[repo]){
    await app.folders(paths)
    await click('[data-folder-trigger]')
    await visible('.clone-entry')
  }
  const list=()=>app.eval(async req=>(await window.mirai.command(req)).projects,command('catalog.list',app.scope))
  return {app,repo,git,remote,wait,visible,click,pick,list}
}

test('Cadastro de clone sem commits',async t=>{
  const {app,repo,git,remote,wait,visible,click,pick,list}=await setup(t)
  await t.test('Clone vazio preserva a pasta até o clique',async()=>{
    const before=git('status','--porcelain=v2','--branch')
    await pick()
    await visible(initial+':enabled')
    assert.equal(await app.eval(s=>document.querySelector(s).textContent,initial),'Criar commit inicial')
    await visible(save+':disabled')
    assert.equal(git('status','--porcelain=v2','--branch'),before)
    assert.equal(git('for-each-ref'),'')
    assert.deepEqual(await list(),[])
    if(output){
      if(await app.eval(()=>document.querySelector('[data-nav-toggle]').ariaExpanded==='true'))await click('[data-nav-toggle]')
      await delay(450)
      assert.deepEqual(await app.eval(()=>[innerWidth,innerHeight]),[1586,508])
      await app.capture(resolve(output))
    }
  })
  await t.test('Clone vazio seleciona a branch criada e libera Salvar projeto',async()=>{
    await click(initial)
    await visible(branch)
    await visible(save+':enabled')
    assert.equal(await app.eval(s=>document.querySelector(s).textContent,save),'Salvar projeto')
    assert.equal(git('log','--format=%s'),'init mirai')
    assert.equal(git('ls-tree','HEAD'),'')
    assert.deepEqual(await list(),[])
  })
  await t.test('Clone vazio salva uma vez e mantém o remoto vazio',async()=>{
    await click(save)
    await visible('.project-detail h1')
    const rows=await list()
    assert.deepEqual(rows.map(({path,reference})=>({path,reference})),[{path:repo,reference:'main'}])
    assert.equal(git('remote','get-url','origin').replaceAll('\\','/'),remote.replaceAll('\\','/'))
    assert.equal(git('-C',remote,'for-each-ref'),'')
  })
  await t.test('Primeira atividade usa o commit local quando o remoto está vazio',async()=>{
    await app.restart()
    await app.resize([1100,720])
    await click('[data-nav-add]')
    await visible('#activity-title')
    await app.eval(()=>document.querySelector('#activity-title').focus())
    await app.type('Primeira atividade')
    await app.eval(()=>document.querySelector('.project-search input').focus())
    await app.key('Enter')
    await visible('.picked-project .choice-trigger[value=main]')
    await click('.form:has(#activity-title) button[type=submit]')
    const link='.nav-activity[data-current=true] .nav-activity-link'
    await visible(link)
    await app.eval(s=>document.querySelector(s).focus(),link)
    await app.chord('Shift+F10')
    await visible('.context-menu:popover-open button:focus')
    await app.key('End')
    await app.key('Enter')
    await click('[data-use-local]')
    const [project]=await list()
    const request=command('workspace.projects',{...app.scope,workspaceId:project.workspaces[0]})
    await wait(async req=>(await window.mirai.command(req)).projects[0]?.state==='Pronta',request)
    const [row]=await app.eval(async req=>(await window.mirai.command(req)).projects,request)
    assert.equal(row.commit,git('rev-parse','HEAD'))
    assert.equal(git('-C',row.path,'rev-parse','HEAD'),row.commit)
  })
})

test('Clone vazio orienta configurar nome e e-mail',async t=>{
  const {git,pick,click,visible,app}=await setup(t)
  git('config','user.name','')
  await pick()
  await click(initial)
  const failure='.guide-folder-issue[data-operation="project.initialCommit"]'
  await visible(failure)
  assert.match(await app.eval(s=>document.querySelector(s).innerText,failure),/nome e e-mail/i)
  assert.equal(git('for-each-ref'),'')
  git('config','user.name','Fixture')
  await click(initial)
  await visible(branch)
  assert.equal(git('log','--format=%s'),'init mirai')
})

test('Clone vazio reconhece commit externo ao tentar de novo',async t=>{
  const {app,git,pick,click,visible}=await setup(t,'en-US')
  await pick()
  await visible(initial)
  await app.resize([500,480])
  await delay(300)
  assert.equal(await app.eval(s=>document.querySelector(s).innerText,initial),'Create initial commit')
  git('commit','--allow-empty','-qm','external')
  await click('[data-retry-folder]')
  await visible(branch)
  assert.equal(git('log','--format=%s'),'external')
})

test('Clone vazio exclui pastas inválidas e branches existentes da ação',async t=>{
  const {app,git,repo,pick,visible}=await setup(t)
  const invalid=join(app.dir,'invalid')
  await mkdir(invalid)
  git('commit','--allow-empty','-qm','existing')
  await pick([invalid,repo])
  await visible('.clone-entry[data-invalid]')
  await visible(branch)
  assert.equal(await app.eval(s=>document.querySelectorAll(s).length,initial),0)
  assert.equal(git('log','--format=%s'),'existing')
})
