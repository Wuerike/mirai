import { git } from '../git-explorer.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { desktop, waitFor } from '../harness.mjs'
import { agentAttempts, agentDialog, clickAgentButton, clickAgentControl, clickCenter, openActivityForm, packCommand, projectEnvironment, projectRepository, resizeView, showDrafts, waitAgentText } from './shared.mjs'

test('PACK-064 Entrada vazia oferece instalar ou continuar',async t=>{
  const page=await desktop(t,'setup')
  await page.resize([700,480])
  await waitAgentText(page,'Nenhum cliente de agente encontrado')
  assert.deepEqual(await page.eval(dialog=>[...document.querySelectorAll(dialog+' [data-install-agent]')].map(button=>button.textContent),agentDialog),
    ['Instalar Claude Code','Instalar Codex','Instalar OpenCode','Instalar Google Antigravity','Instalar GitHub Copilot'])
  await clickAgentButton(page,'Instalar Codex')
  await waitAgentText(page,'Instalar Codex neste ambiente?')
  assert.deepEqual(await agentAttempts(page),[])
  await clickAgentButton(page,'Cancelar')
  await clickAgentButton(page,'Continuar sem agente')
  await waitFor(page,dialog=>!document.querySelector(dialog)&&document.querySelector('.composer-field textarea'),agentDialog)
  assert.deepEqual(await agentAttempts(page),[])
})

async function emptyProjectHome(t){
  const page=await desktop(t,'setup',{startHome:true})
  await clickAgentButton(page,'Continuar sem agente')
  await waitFor(page,()=>!document.querySelector('dialog[open]') && document.querySelector('.home .actions button'))
  assert.deepEqual((await packCommand(page,'catalog.list',{environmentId:page.scope.environmentId})).projects,[])
  return page
}

test('PACK-108 Catálogo vazio explica a criação só com título',async t=>{
  const page=await emptyProjectHome(t)
  await clickAgentControl(page,'.home .actions button','Iniciar atividade')
  await waitFor(page,()=>document.querySelector('.page-lede')?.textContent==='Dê um título para começar com Rascunhos.')
  assert.equal(await page.eval(()=>document.querySelector('.form [type=submit]').disabled),true)
})

test('PACK-119 Título sem projetos nem agentes abre Rascunhos',async t=>{
  const page=await emptyProjectHome(t)
  await clickAgentControl(page,'.home .actions button','Iniciar atividade')
  await waitFor(page,()=>document.querySelector('.form input[required]'))
  await clickAgentControl(page,'.form input[required]')
  await page.type('Notas sem projeto')
  await waitFor(page,()=>document.querySelector('.form [type=submit]')?.disabled===false)
  await clickAgentControl(page,'.form [type=submit]')
  await waitFor(page,()=>document.querySelector('.nav-activity-link[aria-current=page] .nav-activity-title')?.textContent==='Notas sem projeto')
  await showDrafts(page)
  assert.equal(await page.eval(()=>!!document.querySelector('dialog.agent-setup[open]')),false)
  assert.deepEqual(await agentAttempts(page),[])
})

test('PACK-120 Iniciar atividade continua sendo a ação principal',async t=>{
  const page=await emptyProjectHome(t)
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.home .actions button.primary')].map(button=>[button.textContent,button.disabled])),
    [['Iniciar atividade',false]])
  await clickAgentControl(page,'.home .actions button.primary','Iniciar atividade')
  await waitFor(page,()=>document.querySelector('.page h1')?.textContent==='Nova atividade')
})
const projectSearch='.project-picker input[type=search]'

const activityFormValues=page=>page.eval(()=>({
  title:document.querySelector('.form input[required]').value,
  path:document.querySelector('.form .path-preview output').textContent,
  query:document.querySelector('.form input[type=search]').value,
  selected:[...document.querySelectorAll('.form .picked-project')].map(row=>[
    row.querySelector('span').textContent,row.querySelector('.choice-trigger').value,
  ]),
}))

async function addProjectMatch(page,name) {
  await waitFor(page,selector=>document.querySelector(selector),projectSearch)
  await clickAgentControl(page,projectSearch)
  await page.type(name)
  await waitFor(page,name=>[...document.querySelectorAll('.project-matches strong')].some(match=>match.textContent===name),name)
  await page.key('Enter')
  await waitFor(page,name=>[...document.querySelectorAll('.picked-project > span')].some(label=>label.textContent===name),name)
}

async function activityDraftWithProject(t) {
  const page=await desktop(t)
  const project=await projectRepository(page,'Revisão',{branches:['revisao']})
  await packCommand(page,'project.save',projectEnvironment(page),{path:project,reference:'revisao'})
  await openActivityForm(page)
  await addProjectMatch(page,'Revisão')
  await waitFor(page,()=>document.querySelector('.picked-project .choice-trigger')?.value==='revisao')
  return {page,project,values:await activityFormValues(page)}
}

async function openProjectRegistration(page) {
  await clickAgentControl(page,'.page .form button','Cadastrar projeto')
  await waitFor(page,()=>document.querySelector('.clone-form [data-folder-trigger]'))
}

async function chooseRegistrationFolders(page,paths,names) {
  await page.folders(paths)
  await clickAgentControl(page,'.clone-form [data-folder-trigger]')
  await waitFor(page,names=>[...document.querySelectorAll('.clone-entry strong')].map(node=>node.textContent).join('|')===names.join('|'),names)
}

test('PACK-109 Cadastro preserva os campos em andamento',async t=>{
  const {page,values}=await activityDraftWithProject(t)
  await openProjectRegistration(page)
  assert.deepEqual(await activityFormValues(page),values)
  assert.deepEqual(values.selected,[['Revisão','revisao']])
  assert.equal(await page.eval(()=>document.querySelector('.clone-form [data-folder-trigger]').textContent),'Escolher pastas')
})

test('PACK-110 Retorno seleciona cada projeto novo uma vez',async t=>{
  const {page,project,values}=await activityDraftWithProject(t)
  const first=await projectRepository(page,'Relatórios'),second=await projectRepository(page,'Documentos')
  await openProjectRegistration(page)
  await chooseRegistrationFolders(page,[first,first+'/.',project+'/.',second],['Relatórios','Documentos'])
  await clickAgentControl(page,'.clone-form button[type=submit]','Salvar 2 projetos')
  await waitFor(page,()=>!document.querySelector('.clone-form')&&document.querySelectorAll('.picked-project').length===3)
  await waitFor(page,()=>{
    const branches=[...document.querySelectorAll('.picked-project .choice-trigger')]
    return branches.length===3 && branches.every(select=>!!select.value)
  })
  assert.deepEqual(await activityFormValues(page),{...values,selected:[...values.selected,['Relatórios','main'],['Documentos','main']]})
  const {projects}=await packCommand(page,'catalog.list',projectEnvironment(page))
  assert.deepEqual(projects.map(record=>record.path).sort(),[first,project,second].sort())
})

test('PACK-111 Cancelamento restaura formulário anterior',async t=>{
  const {page,values}=await activityDraftWithProject(t)
  const path=await projectRepository(page,'Documentos')
  await clickAgentControl(page,projectSearch)
  await page.type('consulta em andamento')
  await openProjectRegistration(page)
  await chooseRegistrationFolders(page,[path],['Documentos'])
  await clickAgentControl(page,'.clone-form button','Cancelar')
  await waitFor(page,()=>!document.querySelector('.clone-form')&&!document.querySelector('.form [type=submit]').disabled)
  assert.deepEqual(await activityFormValues(page),{...values,query:'consulta em andamento'})
  assert.deepEqual((await packCommand(page,'catalog.list',projectEnvironment(page))).projects.map(p=>p.name),['Revisão'])
})

test('PACK-121 Erro parcial indica a pasta e preserva o formulário',async t=>{
  const {page,values}=await activityDraftWithProject(t)
  const working=await projectRepository(page,'Documentos'),stale=await projectRepository(page,'Pasta a corrigir')
  await openProjectRegistration(page)
  await chooseRegistrationFolders(page,[working,stale],['Documentos','Pasta a corrigir'])
  git(stale,'branch','-m','nova-branch')
  await clickAgentControl(page,'.clone-form button[type=submit]','Salvar 2 projetos')
  await waitFor(page,()=>document.querySelector('.clone-entry [role=alert]')?.textContent==='Selecione uma branch disponível no clone')
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.clone-entry code')].map(code=>code.textContent)),[stale])
  assert.deepEqual(await activityFormValues(page),values)
  assert.deepEqual((await packCommand(page,'catalog.list',projectEnvironment(page))).projects.map(p=>p.name),['Documentos','Revisão'])
  await clickAgentControl(page,'.clone-entry button','Remover')
  await clickAgentControl(page,'.clone-form button[type=submit]','Concluir')
  await waitFor(page,()=>!document.querySelector('.clone-form')&&document.querySelectorAll('.picked-project').length===2)
  await waitFor(page,()=>{
    const branches=[...document.querySelectorAll('.picked-project .choice-trigger')]
    return branches.length===2 && branches.every(select=>!!select.value)
  })
  assert.deepEqual(await activityFormValues(page),{...values,selected:[...values.selected,['Documentos','main']]})
})

async function activityFormWithCatalog(t,names,{locale='pt-BR'}={}) {
  const page=await desktop(t,'scripted',{locale})
  for(const name of names){
    const path=await projectRepository(page,name)
    await packCommand(page,'project.save',projectEnvironment(page),{path,reference:'main'})
  }
  await openActivityForm(page)
  await waitFor(page,selector=>document.querySelector(selector),projectSearch)
  return page
}

const waitProjectMatches=(page,names)=>waitFor(page,names=>{
  const list=document.querySelector('.project-matches')
  return list?.getBoundingClientRect().height>0 && [...list.querySelectorAll('button strong')].map(label=>label.textContent).join('|')===names.join('|')
},names)

test('PACK-103 Foco sem termo lista todos os elegíveis',async t=>{
  const page=await activityFormWithCatalog(t,['Alfa','Beta','Gama'])
  await clickAgentControl(page,projectSearch)
  await waitProjectMatches(page,['Alfa','Beta','Gama'])
  await clickCenter(page,'.project-matches button:nth-child(2)')
  await waitFor(page,()=>document.querySelector('.picked-project > span')?.textContent==='Beta')
  await clickAgentControl(page,projectSearch)
  await waitProjectMatches(page,['Alfa','Gama'])
  assert.equal(await page.eval(selector=>document.querySelector(selector).value,projectSearch),'')
})

test('PACK-104 Busca filtra por nome e caminho',async t=>{
  const page=await activityFormWithCatalog(t,['Alfa','caminho-especial/Beta','Gama'])
  await clickAgentControl(page,projectSearch)
  await page.type('LFA')
  await waitProjectMatches(page,['Alfa'])
  await page.selectAll()
  await page.type('CAMINHO-ESPECIAL')
  await waitProjectMatches(page,['Beta'])
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.picked-project > span')?.textContent==='Beta')
})

test('PACK-112 Sugestões não deslocam o botão de criação',async t=>{
  const page=await activityFormWithCatalog(t,['Alfa','Beta','Gama'])
  const bounds=()=>page.eval(()=>[...document.querySelectorAll('.form input, .form output, .form > [role=status], .form > button')].map(element=>element.getBoundingClientRect().toJSON()))
  for(const size of [[700,480],[1280,840]]){
    await resizeView(page,...size)
    await waitFor(page,()=>document.querySelector('.form > [role=status]')?.textContent.includes('verificada'))
    const before=await bounds()
    await clickCenter(page,projectSearch)
    await waitProjectMatches(page,['Alfa','Beta','Gama'])
    assert.deepEqual(await bounds(),before)
    await page.key('Escape')
    await waitFor(page,()=>!document.querySelector('.project-matches')?.getBoundingClientRect().height)
  }
})

test('PACK-113 Rolagem alcança o último projeto',async t=>{
  const names=Array.from({length:12},(_,index)=>`Projeto ${String(index+1).padStart(2,'0')}`)
  const page=await activityFormWithCatalog(t,names)
  await resizeView(page,700,480)
  await clickAgentControl(page,projectSearch)
  await waitProjectMatches(page,names)
  const geometry=await page.eval(()=>{
    const list=document.querySelector('.project-matches'),box=list.getBoundingClientRect()
    return {x:box.left+18,y:box.top+18,scroll:list.scrollHeight-list.clientHeight,
      hidden:list.querySelector('button:last-of-type').getBoundingClientRect().top>=box.bottom}
  })
  assert.ok(geometry.scroll>0 && geometry.hidden)
  await page.wheel(geometry.x,geometry.y,0,geometry.scroll+160)
  await waitFor(page,()=>{
    const list=document.querySelector('.project-matches')
    return list.scrollTop>0 && list.querySelector('button:last-of-type').getBoundingClientRect().bottom<=list.getBoundingClientRect().bottom
  })
  await clickCenter(page,'.project-matches button:last-of-type')
  await waitFor(page,name=>document.querySelector('.picked-project > span')?.textContent===name,names.at(-1))
})

test('PACK-114 Escape e clique externo não selecionam',async t=>{
  const page=await activityFormWithCatalog(t,['Alfa','Beta'])
  for(const action of [()=>page.key('Escape'),()=>clickCenter(page,'.page-title h1')]){
    await clickAgentControl(page,projectSearch)
    await waitProjectMatches(page,['Alfa','Beta'])
    await action()
    await waitFor(page,()=>!document.querySelector('.project-matches')?.getBoundingClientRect().height)
    assert.deepEqual((await activityFormValues(page)).selected,[])
  }
})

test('PACK-115 Filtro vazio de resultados exibe mensagem localizada',async t=>{
  for(const [locale,empty] of [['pt-BR','Nenhum projeto encontrado.'],['en','No projects found.']]){
    const page=await activityFormWithCatalog(t,['Alfa'],{locale})
    await clickAgentControl(page,projectSearch)
    await waitProjectMatches(page,['Alfa'])
    await waitFor(page,selector=>document.activeElement.matches(selector),projectSearch)
    await page.type('sem correspondencia')
    await waitProjectMatches(page,[])
    assert.equal(await page.eval(()=>document.querySelector('.project-matches .field-hint').textContent),empty)
    await page.selectAll()
    await page.chord('Delete')
    await waitProjectMatches(page,['Alfa'])
  }
})

const pickedBranch='.picked-project .choice-trigger'
async function branchOptions(page,selector=pickedBranch) {
  await waitFor(page,selector=>document.querySelector(selector),selector)
  return page.eval(selector=>[...document.querySelector(selector).parentElement.querySelectorAll('[role=option]')].map(option=>option.value),selector)
}

test('PACK-105 Projeto inicia com branch padrão disponível',async t=>{
  const {page}=await activityDraftWithProject(t)
  assert.deepEqual(await branchOptions(page),['main','revisao'])
  assert.deepEqual(await page.eval(selector=>{
    const select=document.querySelector(selector)
    return [select.getAttribute('aria-label'),select.value,select.parentElement.querySelector('[aria-selected=true]').textContent]
  },pickedBranch),['Referência de Revisão · revisao','revisao','revisao'])
})

async function selectReviewBranch(page,branch) {
  assert.deepEqual(await branchOptions(page),['main',branch])
  await clickCenter(page,pickedBranch)
  await waitFor(page,()=>document.activeElement.matches('.choice-popup input'))
  await page.chord('ArrowDown')
  assert.equal(await page.eval(selector=>document.querySelector(selector).value,pickedBranch),'main')
  await page.key('Enter')
  await waitFor(page,(selector,branch)=>document.querySelector(selector).value===branch,pickedBranch,branch)
}

test('FINDING-050 Enter não confirma um prefixo ambíguo e Escape não salva',async t=>{
  const page=await desktop(t)
  const path=await projectRepository(page,'Branches',{branches:['rel-01','rel-02']})
  await packCommand(page,'project.save',projectEnvironment(page),{path,reference:'main'})
  await openActivityForm(page)
  await addProjectMatch(page,'Branches')
  await waitFor(page,selector=>document.querySelector(selector)?.value==='main',pickedBranch)
  await clickCenter(page,pickedBranch)
  await waitFor(page,()=>document.activeElement.matches('.choice-popup input'))
  await page.type('rel')
  await page.key('Enter')
  assert.equal(await page.eval(()=>document.querySelectorAll('.choice-popup:popover-open [role=option]').length),2)
  await page.chord('ArrowDown')
  await page.key('Escape')
  assert.deepEqual(await page.eval(s=>[document.activeElement===document.querySelector(s),document.querySelector(s).value],pickedBranch),[true,'main'])
})

test('PACK-116 Criação e inclusão aceitam apenas branch disponível',async t=>{
  const page=await desktop(t)
  async function register(name,branch){
    const path=await projectRepository(page,name,{branches:[branch]})
    git(path,'remote','add','origin',path)
    return (await packCommand(page,'project.save',projectEnvironment(page),{path,reference:'main'})).id
  }
  const initial=await register('Repositório','z-revisao'),additional=await register('Acrescentado','z-adicao')
  const title='Criada com revisão'
  await openActivityForm(page,title)
  await addProjectMatch(page,'Repositório')
  await selectReviewBranch(page,'z-revisao')
  await clickAgentControl(page,'.form button[type=submit]')
  await waitFor(page,title=>document.querySelector('.nav-activity-link[aria-current=page] .nav-activity-title')?.textContent===title,title)
  const {workspaces}=await packCommand(page,'workspace.list',projectEnvironment(page))
  const created={...projectEnvironment(page),workspaceId:workspaces.find(workspace=>workspace.title===title).id}
  await clickAgentControl(page,'button[aria-label="Gerenciar Desktop test"]')
  await waitFor(page,()=>document.querySelector('form[aria-label="Acrescentar projeto"]'))
  await addProjectMatch(page,'Acrescentado')
  await selectReviewBranch(page,'z-adicao')
  await clickAgentControl(page,'.activity-management button','Confirmar inclusão')
  for(const [target,id,branch] of [[created,initial,'z-revisao'],[page.scope,additional,'z-adicao']]){
    await t.waitFor(async()=>{
      const {projects}=await packCommand(page,'workspace.projects',target)
      assert.deepEqual(projects.map(project=>[project.projectId,project.reference,project.state]),[[id,branch,'Pronta']])
    },{timeout:8000})
  }
})

test('PACK-117 Projeto sem branch sinaliza impedimento e permite remoção',async t=>{
  const page=await desktop(t)
  const path=await projectRepository(page,'Sem referências')
  await packCommand(page,'project.save',projectEnvironment(page),{path,reference:'main'})
  git(path,'update-ref','-d','refs/heads/main')
  await openActivityForm(page)
  await addProjectMatch(page,'Sem referências')
  await waitFor(page,()=>document.querySelector('.picked-project [role=status]')?.textContent==='Nenhuma branch disponível')
  assert.equal(await page.eval(()=>document.querySelector('.form button[type=submit]').disabled),true)
  await clickAgentControl(page,'.picked-project button')
  await waitFor(page,()=>!document.querySelector('.picked-project') && !document.querySelector('.form button[type=submit]').disabled)
  const unregistered=join(page.dir,'Clone vazio')
  await mkdir(unregistered)
  git(unregistered,'init','-q','-b','main')
  await openProjectRegistration(page)
  await chooseRegistrationFolders(page,[unregistered],['Clone vazio'])
  await waitFor(page,()=>document.querySelector('.clone-entry [role=status]')?.textContent==='Nenhuma branch disponível')
  assert.equal(await page.eval(()=>document.querySelector('.clone-form button[type=submit]').disabled),true)
  await clickAgentControl(page,'.clone-entry button','Remover')
  await waitFor(page,()=>!document.querySelector('.clone-entry'))
})
