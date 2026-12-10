import {command,type Target} from '@mirai/contracts'
import {expect,test,type DesktopFixture} from './fixture'
import type {Page} from '@playwright/test'
import {existsSync} from 'node:fs'
import {join} from 'node:path'

async function message(page:Page,desktop:DesktopFixture,text:string){
  const activity=await desktop.request(command('workspace.create',{environmentId:desktop.environmentId},{title:'Markdown',selection:[]}))
  desktop.store.append(command('chat.send',activity.target as Target),'chat.message',{role:'assistant',text})
  await page.goto('/')
  return page.getByRole('log')
}
test('WT15 CHAT-01.01 Markdown renderiza a semântica dos sete formatos',async({page,desktop})=>{
  const log=await message(page,desktop,'## Título\n\n- primeiro\n- **segundo**\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n> citação\n\n*ênfase* e `inline`\n\n```txt\nbloco\n```')
  await expect(log.getByRole('heading',{name:'Título',level:2})).toBeVisible()
  await expect(log.getByRole('listitem')).toHaveCount(2)
  await expect(log.getByRole('cell',{name:'2'})).toBeVisible()
  await expect(log.locator('blockquote')).toHaveText('citação');await expect(log.locator('em')).toHaveText('ênfase')
  await expect(log.locator('p > code')).toHaveText('inline');await expect(log.locator('pre code')).toHaveText('bloco')
})
test('WT15 CHAT-01.02 frase entre marcas ganha destaque',async({page,desktop})=>{
  const log=await message(page,desktop,'Isto é ==muito importante==. Outro ==destaque==. Expressão ==saldo = 3==, com ==valor **bruto**==. Literal `==sem destaque==`.')
  await expect(log.locator('mark')).toHaveText(['muito importante','destaque','saldo = 3','valor bruto'])
  await expect(log.locator('mark strong')).toHaveText('bruto')
  await expect(log.locator('code')).toHaveText('==sem destaque==')
})
test('WT15 CHAT-01.03 código reconhecido tem realce e cópia isolada',async({page,context,desktop})=>{
  await context.grantPermissions(['clipboard-read','clipboard-write'])
  const log=await message(page,desktop,'```js\nconst n = 42;\n```\n\n```txt\noutro\n```')
  await expect(log.locator('code .hljs-keyword')).toHaveText('const')
  await log.getByRole('button',{name:'Copiar',exact:true}).first().click()
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe('const n = 42;')
})
test('WT15 CHAT-01.06 mensagem renderizada não executa script nem comando',async({page,desktop})=>{
  const executionMarker='renderizou-shell.txt'
  const shell=process.platform==='win32' ? 'powershell' : 'bash'
  const text='<script>document.title="conteúdo executado"</script>\n\n```'+shell+'\necho PARADO > '+executionMarker+'\n```'
  const log=await message(page,desktop,text)
  const {workspaces}=await desktop.request(command('workspace.list',{environmentId:desktop.environmentId}))
  const [workspace]=workspaces as {id:string;path:string}[]
  async function expectInert(){
    await expect(log.locator('pre')).toContainText('echo PARADO')
    await expect(log.locator('script')).toHaveCount(0)
    expect(await page.title()).not.toBe('conteúdo executado')
    expect(existsSync(join(workspace.path,executionMarker))).toBe(false)
    expect((await desktop.request(command('terminal.list',{environmentId:desktop.environmentId,workspaceId:workspace.id}))).terminals).toEqual([])
  }
  await expectInert()
  await page.reload()
  await expectInert()
})
