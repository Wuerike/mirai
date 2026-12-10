// Run after npm run build on a host with Electron and a graphical session.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron, expect } from '@playwright/test'

const profile=mkdtempSync(join(tmpdir(),'mirai-electron-'))
let app,page,pid,target
function stopTestService(pid) {
  try {
    process.kill(pid)
  } catch (error) {
    if (error.code !== 'ESRCH') throw error
  }
}
async function open() {
  app=await _electron.launch({args:['.',`--user-data-dir=${profile}`],timeout:15000,env:{...process.env,
    MIRAI_WORKSPACE_ROOT:join(profile,'atividades'),MIRAI_CODEX_PATH:resolve('tests/fixtures/codex.mjs')}})
  page=await app.firstWindow({timeout:15000})
  await page.getByRole('heading',{name:'Mirai',exact:true}).waitFor()
  return page.evaluate(async()=>{
    const request=(action,environmentId)=>window.mirai.command({version:1,operationId:crypto.randomUUID(),target:{environmentId},action,payload:{}})
    const {environments}=await request('desktop.environments','desktop')
    const {pid}=await request('system.info',environments[0].id)
    return {environmentId:environments[0].id,pid,api:Object.keys(window.mirai).sort(),node:typeof window.require}
  })
}
function request(action,payload={}) {
  return page.evaluate(([action,target,payload])=>window.mirai.command({version:1,operationId:crypto.randomUUID(),target,action,payload}),[action,target,payload])
}
async function choose(type,name){
  await page.getByRole('button',{name:'Nova aba',exact:true}).click()
  const picker=page.getByRole('dialog',{name:'Nova aba'})
  await picker.getByRole('button',{name:type,exact:true}).click()
  await picker.getByRole('button',{name,exact:true}).click()
}
async function shell(){
  await choose('Terminal','Atividade')
  await expect(page.getByRole('textbox',{name:'Entrada do terminal'})).toBeFocused()
  const {terminals}=await request('terminal.list')
  return terminals.at(-1)
}
try{
  const first=await open();pid=first.pid
  assert.ok(pid>0);assert.deepEqual(first.api,['command','subscribe']);assert.equal(first.node,'undefined')
  target={environmentId:first.environmentId}
  const created=await request('workspace.create',{title:'Retomada',selection:[]})
  target=created.target
  await page.getByRole('button',{name:'Retomada',exact:true}).click()
  const file=join(created.path,'nota.txt'),marker=join(created.path,'execucoes.txt')
  writeFileSync(file,'original');writeFileSync(marker,'')
  const hidden=await shell()
  await page.getByRole('button',{name:'Fechar aba Terminal · '+hidden.pid,exact:true}).click()
  const visible=await shell()
  let input=page.getByRole('textbox',{name:'Entrada do terminal'})
  await input.pressSequentially(process.platform==='win32' ? "'uma' | Add-Content execucoes.txt" : "echo uma >> execucoes.txt")
  await input.press('Enter')
  await expect.poll(()=>readFileSync(marker,'utf8').trim()).toBe('uma')
  await choose('Arquivo','nota.txt')
  await page.getByLabel('Conteúdo do arquivo').fill('texto pendente')
  await app.close()
  for(const t of [hidden,visible])process.kill(t.pid,0)
  console.log('PASS WT14 TABS-01.13 processos com abas abertas e fechadas sobrevivem à saída')
  assert.deepEqual(await open(),first)
  await page.getByRole('button',{name:'Retomada',exact:true}).click()
  const tabs=page.getByRole('tab')
  await expect(tabs).toHaveText(['Principal','Terminal · '+visible.pid,'nota.txt'])
  console.log('PASS WT14 TABS-01.03 reabrir Electron recupera os três tipos de aba')
  await expect(page.getByLabel('Conteúdo do arquivo')).toHaveValue('texto pendente')
  await expect(page.getByText('Não salvo',{exact:true})).toBeVisible()
  assert.equal(readFileSync(file,'utf8'),'original')
  console.log('PASS WT14 TABS-01.17 rascunho recupera texto e estado Não salvo')
  const explorer=page.getByRole('region',{name:'Terminais abertos'})
  await expect(explorer.getByRole('button',{name:'Terminal · '+hidden.pid,exact:true})).toBeVisible()
  await expect(page.getByRole('tab',{name:'Terminal · '+hidden.pid})).toHaveCount(0)
  console.log('PASS WT14 TABS-01.15 terminal oculto reaparece só no explorador')
  await page.getByRole('tab',{name:'Terminal · '+visible.pid}).click()
  input=page.getByRole('textbox',{name:'Entrada do terminal'})
  await expect(input).toBeFocused()
  const pidFile=join(created.path,'pid.txt')
  await input.pressSequentially(process.platform==='win32' ? '[IO.File]::WriteAllText("$pwd/pid.txt","$PID")' : 'echo $$ > pid.txt')
  await input.press('Enter')
  await expect.poll(()=>{try{return readFileSync(pidFile,'utf8').trim()}catch{return ''}}).toBe(String(visible.pid))
  assert.equal(readFileSync(marker,'utf8').trim(),'uma')
  const {terminals}=await request('terminal.list')
  assert.deepEqual(terminals.map(t=>[t.id,t.pid]),[hidden,visible].map(t=>[t.id,t.pid]))
  console.log('PASS WT14 TABS-01.14 reconexão chega ao PID original sem repetir comando')
  for(const t of terminals)await request('terminal.close',{id:t.id})
  await expect.poll(()=>terminals.every(t=>{
    try{process.kill(t.pid,0);return false}
    catch(error){if(error.code!=='ESRCH')throw error;return true}
  })).toBe(true)
  assert.equal((await request('system.info')).pid,pid)
  console.log('Electron reabriu a janela isolada e reencontrou o mesmo serviço.')
} finally {
  if(app && app.process().exitCode===null)await app.close()
  try {
    if (pid) stopTestService(pid)
  } finally {
    rmSync(profile,{recursive:true,force:true})
  }
}
