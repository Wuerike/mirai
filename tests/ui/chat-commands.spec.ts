import {command,type Target} from '@mirai/contracts'
import {existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import type {Page} from '@playwright/test'
import {expect,test,type DesktopFixture} from './fixture'

async function setup(page:Page,desktop:DesktopFixture) {
  const result=await desktop.request(command('workspace.create',{environmentId:desktop.environmentId},{title:'Scripts',selection:[]}))
  const target=result.target as Target
  const marker=join(String(result.path),'executado.txt'), windows=process.platform==='win32'
  const cmd=windows?"'primeira' | Add-Content executado.txt\n'segunda' | Add-Content executado.txt":'echo primeira >> executado.txt\necho segunda >> executado.txt'
  const text='```'+(windows?'powershell':'sh')+'\n'+cmd+'\n```\n\n```js\nconst x = 4\n```'
  desktop.store.append(command('chat.send',target),'chat.message',{role:'assistant',text})
  await page.goto('/')
  const block=page.getByRole('log').locator('.code-block').first()
  const list=async()=>(await desktop.request(command('terminal.list',target))).terminals as {id:string;pid:number;path:string}[]
  return {cmd,block,list,marker,root:String(result.path)}
}
test('WT17 TERM-01.01 bloco shell compatível mostra três ícones acessíveis',async({page,desktop})=>{
  const {block}=await setup(page,desktop)
  for(const name of ['Copiar','Revisar no terminal','Executar no terminal']){
    const button=block.getByRole('button',{name,exact:true})
    await expect(button).toHaveAttribute('title',name);await expect(button.locator('svg')).toHaveCount(1)
  }
  await expect(page.locator('.code-block').last().getByRole('button')).toHaveCount(1)
})
test('WT17 TERM-01.02 copiar transfere exatamente o conteúdo do bloco',async({page,context,desktop})=>{
  await context.grantPermissions(['clipboard-read','clipboard-write'])
  const {cmd,block,list}=await setup(page,desktop)
  await block.getByRole('button',{name:'Copiar',exact:true}).click()
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(cmd)
  expect(await list()).toHaveLength(0)
})
test('WT17 TERM-01.03 revisar abre novo terminal na origem e espera Enter',async({page,desktop})=>{
  const {block,list,root,marker,cmd}=await setup(page,desktop)
  const review=block.getByRole('button',{name:'Revisar no terminal'})
  await review.click()
  const field=page.getByRole('textbox',{name:'Comando para revisar'})
  await expect(field).toHaveValue(cmd)
  const [previous]=await list()
  await page.getByRole('tab',{name:'Principal'}).click()
  await review.click()
  await expect(field).toHaveValue(cmd)
  const shells=await list()
  expect(shells).toHaveLength(2)
  const current=shells.find(shell=>shell.id!==previous.id)!
  expect(current.path).toBe(root)
  expect(current.pid).not.toBe(previous.pid)
  await expect(page.getByRole('tab',{name:'Terminal · '+current.pid})).toHaveAttribute('aria-selected','true')
  expect(existsSync(marker)).toBe(false)
  await field.fill(cmd.replace('segunda','editada'));await field.press('Enter')
  await expect.poll(()=>existsSync(marker)?readFileSync(marker,'utf8').trim().split(/\r?\n/):[]).toEqual(['primeira','editada'])
  await page.getByRole('tab',{name:'Terminal · '+previous.pid}).click()
  await expect(field).toHaveValue(cmd)
})
test('WT17 TERM-01.04 executar abre novo terminal na origem a cada gesto',async({page,desktop})=>{
  const {block,list,root,marker}=await setup(page,desktop)
  for(let i=1;i<=2;i++){
    await block.getByRole('button',{name:'Executar no terminal'}).click()
    await expect(page.getByRole('tab',{name:/Terminal ·/})).toHaveCount(i)
    await expect.poll(()=>existsSync(marker)?readFileSync(marker,'utf8').trim().split(/\r?\n/).length:0).toBe(2*i)
    await page.getByRole('tab',{name:'Principal'}).click()
  }
  await page.reload()
  const records=await list()
  expect(records.map(t=>t.path)).toEqual([root,root]);expect(records[0].pid).not.toBe(records[1].pid)
  expect(readFileSync(marker,'utf8').trim().split(/\r?\n/)).toEqual(['primeira','segunda','primeira','segunda'])
})

test('WT17 comando de global abre shell na pasta dessa sessão',async({page,desktop})=>{
  const {target}=await desktop.request(command('global.open',{environmentId:desktop.environmentId}))
  const session=target as Target
  desktop.store.append(command('chat.send',session),'chat.message',{role:'assistant',text:'```'+(process.platform==='win32'?'powershell':'sh')+'\necho exemplo\n```'})
  await page.goto('/');await page.getByRole('button',{name:'Global 1',exact:true}).click()
  await page.getByRole('button',{name:'Revisar no terminal'}).click()
  await expect(page.getByLabel('Comando para revisar')).toHaveValue('echo exemplo')
  const {terminals}=await desktop.request(command('terminal.list',session))
  const {globals}=await desktop.request(command('global.list',{environmentId:desktop.environmentId}))
  expect(terminals).toMatchObject([{path:(globals as {cwd:string}[])[0].cwd}])
  await expect(page.getByRole('tablist',{name:'Abas de Globais'}).getByRole('tab')).toHaveCount(2)
})
