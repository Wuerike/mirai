import {command,type Target} from '@mirai/contracts'
import {expect,test,type DesktopFixture} from './fixture'
import type {Page} from '@playwright/test'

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
  const log=await message(page,desktop,'Isto é ==muito importante==. Outro ==destaque==. Literal `==sem destaque==`.')
  await expect(log.locator('mark')).toHaveText(['muito importante','destaque'])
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
  const log=await message(page,desktop,'<script>document.title="conteúdo executado"</script>\n\n```bash\necho PARADO\n```')
  await expect(log.locator('pre')).toContainText('echo PARADO')
  await page.reload();await expect(log.locator('script')).toHaveCount(0)
  expect(await page.title()).not.toBe('conteúdo executado')
  const {workspaces}=await desktop.request(command('workspace.list',{environmentId:desktop.environmentId}))
  const workspaceId=(workspaces as {id:string}[])[0].id
  expect((await desktop.request(command('terminal.list',{environmentId:desktop.environmentId,workspaceId}))).terminals).toEqual([])
})
