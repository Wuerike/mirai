import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { command,type Target } from '@mirai/contracts'
import type { Page } from '@playwright/test'
import { test,expect,type DesktopFixture } from './fixture'

async function activity(page:Page,d:DesktopFixture) {
  const env={environmentId:d.environmentId},path=join(d.dataDir,'API')
  execFileSync('git',['init','-q','-b','main',path])
  execFileSync('git',['-C',path,'-c','user.name=Mirai','-c','user.email=mirai@example.test','commit','--allow-empty','-qm','base'])
  execFileSync('git',['clone','--bare','-q',path,path+'.git']);execFileSync('git',['-C',path,'remote','add','origin',path+'.git'])
  execFileSync('git',['-C',path,'fetch','-q','origin'])
  const {id}=await d.request(command('project.save',env,{name:'API',path,reference:'origin/main'}))
  const created=await d.request(command('workspace.create',env,{title:'Investigação',selection:[{projectId:id,reference:'origin/main'}]}))
  await page.goto('/')
  await expect(page.getByRole('button',{name:'Nova adicional · API',exact:true})).toBeVisible()
  const [tree]=(await d.request(command('workspace.projects',created.target as Target))).projects as {worktreeId:string;path:string}[]
  async function start(title:string,intent:string,goal:string) {
    return (await d.request(command('assignment.start',created.target as Target,{title,intent,instruction:goal,worktreeIds:[tree.worktreeId]}))).target as Target
  }
  return {root:String(created.path),tree,start}
}
async function create(page:Page,scope:string,title:string,intent:string,goal:string,accessMode?:string) {
  await page.getByRole('button',{name:'Nova adicional · '+scope,exact:true}).click()
  const form=page.getByRole('form',{name:'Nova adicional em '+scope})
  await form.getByLabel('Nome da sessão').fill(title);await form.getByLabel('Tarefa').fill(goal)
  if(accessMode) await form.getByLabel('Modo de acesso da adicional').selectOption(accessMode)
  await form.getByLabel('Intenção').selectOption(intent)
  await form.getByRole('button',{name:'Iniciar adicional',exact:true}).click()
  await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible()
}

test('DEL-01 inicia adicional na raiz ou na linha do projeto',async({page,desktop})=>{
  const a=await activity(page,desktop)
  await create(page,'raiz','Documentar','read','Ler notas')
  await page.getByText('Local da sessão',{exact:true}).click()
  await expect(page.locator('main .path')).toContainText(a.root)
  await create(page,'API','Inspecionar','read','Listar handlers')
  await page.getByText('Local da sessão',{exact:true}).click()
  await expect(page.locator('main .path')).toContainText(a.tree.path)
  expect(desktop.store.events(0).filter(e=>e.kind==='session.opened' && e.payload.role==='additional').map(e=>e.payload.cwd)).toEqual([a.root,a.tree.path])
})

test('DEL-03 exibe sessão tarefa worktree intenção e estado',async({page,desktop})=>{
  const a=await activity(page,desktop);await a.start('Análise','read','Examinar inicialização')
  const row=page.getByRole('button',{name:'Análise',exact:true}).locator('..')
  await expect(row).toContainText('Examinar inicialização')
  await expect(row).toContainText('API · Revisão · Em andamento')
})

test('DEL-04 reencontra a pergunta na sidebar e na delegação',async({page,desktop})=>{
  const a=await activity(page,desktop),child=await a.start('Dúvida','read','pergunta do contrato')
  const row=page.getByRole('button',{name:'Dúvida',exact:true}).locator('..')
  await expect(row).toContainText('Pergunta pendente · Qual o dado?')
  await desktop.restart();await page.reload()
  await expect(row).toContainText('Pergunta pendente · Qual o dado?')
  await row.getByRole('button').click()
  await expect(page.getByRole('region',{name:'Atribuição Dúvida'})).toContainText('Pergunta pendente · Qual o dado?')
  await page.getByLabel('Qual o dado?',{exact:true}).fill('mantido')
  await page.getByRole('button',{name:'Responder',exact:true}).click()
  await expect(row).not.toContainText('Pergunta pendente')
  expect(desktop.store.events(0).find(e=>e.kind==='chat.answered')?.target).toEqual(child)
})

test('DEL-07 verifica conflito ao permitir edição',async({page,desktop})=>{
  const a=await activity(page,desktop)
  await a.start('Ocupante','edit','Alterar handler');const reader=await a.start('Revisora','read','Conferir retorno')
  await page.getByRole('button',{name:'Revisora',exact:true}).click()
  const file=join(a.tree.path,'handler.ts')
  writeFileSync(file,'original')
  async function attempt(content:string) {
    const text='arquivo '+JSON.stringify({operation:'write',worktreeId:a.tree.worktreeId,path:'handler.ts',content})
    await page.getByLabel('Mensagem',{exact:true}).fill(text)
    await page.getByRole('button',{name:'Enviar',exact:true}).click()
  }
  const denials=page.getByRole('log').getByText('Somente leitura. A pessoa pode permitir edição neste chat.',{exact:true})
  await attempt('antes')
  await expect(denials).toHaveCount(1)
  expect(readFileSync(file,'utf8')).toBe('original')
  await page.getByRole('button',{name:'Permitir edição'}).click()
  const panel=page.getByRole('region',{name:'Atribuição Revisora'})
  await expect(panel).toContainText('Aguarda decisão de edição');await expect(panel).toContainText('API · Ocupante · Alterar handler')
  expect(desktop.store.sql.prepare('SELECT * FROM write_reservations WHERE job=?').all(reader.delegationId!)).toEqual([])
  await attempt('durante')
  await expect(denials).toHaveCount(2)
  expect(readFileSync(file,'utf8')).toBe('original')
  await panel.getByRole('button',{name:'Autorizar segunda edição'}).click()
  await expect(panel).toContainText('Edição autorizada por')
  await expect(panel).toContainText('API · Edição · Em andamento')
  await attempt('depois')
  await expect(page.getByRole('log').getByText(JSON.stringify({path:file}),{exact:true})).toBeVisible()
  expect(readFileSync(file,'utf8')).toBe('depois')
})

async function dispute(page:Page,d:DesktopFixture) {
  const a=await activity(page,d)
  const original=await a.start('Primeira','edit','Tratar requisição')
  const goal='arquivo '+JSON.stringify({operation:'write',path:'concorrente.txt',content:'editado'})
  const second=await a.start('Segunda','edit',goal)
  const panel=page.getByRole('region',{name:'Atribuição Segunda'})
  await expect(panel.getByRole('heading',{name:'Conflito de edição'})).toBeVisible()
  return {...a,original,second,panel,goal,file:join(a.tree.path,'concorrente.txt')}
}

test('DEL-08 bloqueia a segunda escrita e identifica as tarefas',async({page,desktop})=>{
  const a=await dispute(page,desktop)
  await expect(page.getByRole('heading',{name:'Principal',exact:true})).toBeVisible()
  await expect(a.panel).toContainText('API · Primeira · Tratar requisição')
  await expect(a.panel).toContainText(a.goal)
  expect(existsSync(a.file)).toBe(false)
  await a.panel.getByRole('button',{name:'Autorizar segunda edição'}).click()
  await expect.poll(()=>existsSync(a.file)).toBe(true)
  expect(readFileSync(a.file,'utf8')).toBe('editado')
})
test('DEL-09 abre a sessão que ocupa a worktree',async({page,desktop})=>{
  const a=await dispute(page,desktop)
  await a.panel.getByRole('button',{name:'Abrir sessão em andamento · Primeira'}).click()
  await expect(page.getByRole('heading',{name:'Primeira',exact:true})).toBeVisible()
  await expect(page.getByRole('log')).toContainText('Tratar requisição')
  await expect.poll(()=>desktop.store.events(0).findLast(e=>e.kind==='navigation.selected')?.target).toEqual(a.original)
})
test('DEL-11 recusar preserva somente a edição original',async({page,desktop})=>{
  const a=await dispute(page,desktop)
  await a.panel.getByRole('button',{name:'Recusar segunda edição'}).click()
  await page.getByRole('button',{name:'Segunda',exact:true}).click()
  await expect(page.getByRole('region',{name:'Atribuição Segunda'})).toContainText('Edição recusada')
  expect(desktop.store.sql.prepare('SELECT job FROM write_reservations').all()).toEqual([{job:a.original.delegationId}])
  expect(existsSync(a.file)).toBe(false)
  expect(desktop.store.events(0).some(e=>e.target.sessionId===a.second.sessionId && e.kind==='turn.started')).toBe(false)
})

test('WT5 AGENT-01.01 YOLO disponível na criação delegada',async({page,desktop})=>{
  await activity(page,desktop)
  await create(page,'API','Editar API','edit','Avaliar arquivos','full-access')
  await expect(page.getByLabel('Modo de acesso da sessão')).toHaveText('Acesso total (YOLO)')
  expect(desktop.store.events(0).findLast(e=>e.kind==='session.opened')?.payload).toMatchObject({role:'additional',accessMode:'full-access'})
})

test('WT5 AGENT-01.02 duas delegadas em YOLO mostram conflito',async({page,desktop})=>{
  const a=await activity(page,desktop)
  await create(page,'API','Primeira YOLO','edit','Editar rota','full-access')
  const goal='native-write '+JSON.stringify({path:'concorrente.txt',content:'autorizada'})
  await create(page,'API','Segunda YOLO','edit',goal,'full-access')
  const panel=page.getByRole('region',{name:'Atribuição Segunda YOLO'})
  await expect(panel.getByRole('heading',{name:'Conflito de edição'})).toBeVisible()
  await expect(panel).toContainText('API · Primeira YOLO · Editar rota')
  await expect(panel).toContainText(goal)
  const file=join(a.tree.path,'concorrente.txt')
  expect(existsSync(file)).toBe(false)
  await panel.getByRole('button',{name:'Autorizar segunda edição'}).click()
  await expect.poll(()=>existsSync(file)&&readFileSync(file,'utf8')).toBe('autorizada')
  expect(desktop.store.events(0).filter(e=>e.kind==='session.opened' && e.payload.role==='additional').map(e=>e.payload.accessMode)).toEqual(['full-access','full-access'])
})
