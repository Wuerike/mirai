import {command,type Target} from '@mirai/contracts'
import type {Page} from '@playwright/test'
import {existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {expect,test,type DesktopFixture} from './fixture'

async function newShell(page:Page) {
  await page.getByRole('button',{name:'Nova aba',exact:true}).click()
  const picker=page.getByRole('dialog',{name:'Nova aba'})
  await picker.getByRole('button',{name:'Terminal',exact:true}).click()
  await picker.getByRole('button',{name:'Atividade',exact:true}).click()
  await expect(page.getByRole('region',{name:'Terminal interativo'})).toBeVisible()
}
async function setup(page:Page,desktop:DesktopFixture){
  const {target,path}=await desktop.request(command('workspace.create',{environmentId:desktop.environmentId},{title:'Shells',selection:[]}))
  await page.goto('/');await newShell(page)
  const list=async()=>(await desktop.request(command('terminal.list',target as Target))).terminals as {id:string;pid:number}[]
  const [first]=await list()
  const rows=page.getByRole('region',{name:'Terminais abertos'})
  const title='Terminal · '+first.pid
  const hide=()=>page.getByRole('button',{name:'Fechar aba '+title,exact:true}).click()
  const reopen=()=>rows.getByRole('button',{name:title,exact:true}).click()
  return {first,list,rows,title,hide,reopen,path:String(path)}
}
test('WT13 TABS-01.05 fechar aba mantém shell em execução',async({page,desktop})=>{
  const {hide,first,list,title}=await setup(page,desktop)
  await hide();await expect(page.getByRole('tab',{name:title})).toHaveCount(0)
  expect((await list())[0]).toMatchObject(first);expect(()=>process.kill(first.pid,0)).not.toThrow()
})
test('WT13 TABS-01.06 reabrir terminal oculto recupera o mesmo processo',async({page,desktop})=>{
  const {first,hide,reopen,list,title,path}=await setup(page,desktop)
  await hide();await reopen()
  await expect(page.getByRole('tab',{name:title})).toHaveAttribute('aria-selected','true')
  expect(await list()).toEqual([first]);expect(()=>process.kill(first.pid,0)).not.toThrow()
  const output=join(path,'reaberto.pid')
  const input=page.getByRole('textbox',{name:'Entrada do terminal'})
  await expect(input).toBeFocused()
  await input.pressSequentially(process.platform==='win32' ? '[IO.File]::WriteAllText("$pwd/reaberto.pid","$PID")' : 'echo $$ > reaberto.pid')
  await input.press('Enter')
  await expect.poll(()=>existsSync(output) ? readFileSync(output,'utf8').trim() : '').toBe(String(first.pid))
})
test('WT13 TABS-01.08 explorador lista terminais visíveis e ocultos da atividade',async({page,desktop})=>{
  const {hide,first,list,rows}=await setup(page,desktop)
  const other=await desktop.request(command('workspace.create',{environmentId:desktop.environmentId},{title:'Vizinha',selection:[]}))
  const foreign=await desktop.request(command('terminal.create',other.target as Target))
  await hide();await newShell(page)
  const processes=await list();expect(processes).toHaveLength(2)
  expect(processes.map(terminal=>terminal.id)).not.toContain(foreign.id)
  await expect(rows.getByRole('button',{name:'Terminal · '+foreign.pid,exact:true})).toHaveCount(0)
  for(const s of processes)await expect(rows.getByRole('button',{name:'Terminal · '+s.pid,exact:true})).toBeVisible()
  await expect(page.getByRole('tab',{name:'Terminal · '+first.pid})).toHaveCount(0)
})
test('WT13 TABS-01.09 seleção no explorador ativa ou reabre a mesma aba',async({page,desktop})=>{
  const {hide,reopen,title}=await setup(page,desktop)
  await page.getByRole('tab',{name:'Principal'}).click();await reopen()
  const tab=page.getByRole('tab',{name:title,exact:true})
  await expect(tab).toHaveAttribute('aria-selected','true')
  await hide();await reopen();await expect(tab).toHaveAttribute('aria-selected','true')
  await expect(page.getByRole('tab')).toHaveCount(2)
})
test('WT13 TABS-01.10 encerramento no explorador remove o terminal da lista',async({page,desktop})=>{
  const {first,list,rows,title}=await setup(page,desktop)
  await newShell(page)
  await rows.getByRole('button',{name:'Encerrar terminal '+first.pid}).click()
  await expect(rows.getByRole('button',{name:title,exact:true})).toHaveCount(0)
  await expect(page.getByRole('tab',{name:title})).toHaveCount(0)
  const remaining=await list();expect(remaining).toHaveLength(1);expect(remaining[0].pid).not.toBe(first.pid)
})
