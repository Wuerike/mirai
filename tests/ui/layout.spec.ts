import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { command, type Target } from '@mirai/contracts'
import { expect, test } from './fixture'

test('o explorador devolve o espaço ao chat e mantém o rascunho em janelas menores', async ({page, desktop}) => {
  const activity = await desktop.request(command('workspace.create', {environmentId: desktop.environmentId}, {title: 'Revisão', selection: []}))
  const target = activity.target as Target
  for (let index = 0; index < 50; index++) {
    desktop.store.append(command('chat.send', target), 'chat.message', {role: 'assistant', text: 'Observação sobre o projeto ' + index})
  }
  await page.setViewportSize({width: 1280, height: 800})
  await page.goto('/')
  const explorer = page.getByRole('complementary', {name:'Explorador da atividade'})
  const toggle = page.getByRole('button', {name:'Explorador', exact:true})
  const draft = page.getByLabel('Mensagem', {exact:true})
  await expect(explorer).toBeVisible()
  await expect(page.getByText('Observação sobre o projeto 49')).toBeInViewport()
  await draft.fill('Comparar as alterações')
  const main = page.getByRole('main')
  const originalWidth = (await main.boundingBox())!.width
  await toggle.click()
  await expect(explorer).toBeHidden()
  expect((await main.boundingBox())!.width).toBeGreaterThan(originalWidth)
  await page.setViewportSize({width: 700, height: 500})
  await toggle.click()
  await expect(explorer).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(toggle).toBeFocused()
  await expect(draft).toHaveValue('Comparar as alterações')
  await expect(page.getByRole('button', {name:'Enviar'})).toBeInViewport()
  const navToggle = page.getByRole('button', {name:'Navegação', exact:true})
  await navToggle.click()
  await expect(page.getByRole('button', {name:'Nova atividade', exact:true})).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(navToggle).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(700)
})

test.describe('Capturas da área de trabalho',()=>{
  test.use({referenceScreens:true})
  test('WT27 percorre as quatro telas, o link do CSV, a edição e o arquivamento',async({page,desktop},info)=>{
    test.setTimeout(60000)
    const env={environmentId:desktop.environmentId}
    const archived=await desktop.request(command('workspace.create',env,{title:'Teste',selection:[]}))
    await desktop.request(command('workspace.archive',archived.target as Target))
    const activity=await desktop.request(command('workspace.create',env,{title:'Teste-2',selection:[]}))
    const target=activity.target as Target
    const assignment=await desktop.request(command('assignment.start',target,{title:'Imprimir 1555',instruction:'Imprima o número 1555 na sua resposta.',intent:'read'}))
    await desktop.request(command('chat.send',assignment.target as Target,{text:'concluir 1555'}))
    await expect.poll(()=>desktop.store.sql.prepare('SELECT state FROM assignments WHERE session_id=?').get((assignment.target as Target).sessionId!)?.state).toBe('completed')
    const button=(name:string)=>page.getByRole('button',{name,exact:true})
    const crumb=page.getByRole('navigation',{name:'Caminho de navegação'})
    async function checkCompactNavigation() {
      const toggle=button('Navegação')
      const sidebar=page.getByRole('complementary',{name:'Navegação',exact:true})
      await expect(toggle).toHaveAttribute('aria-expanded','false')
      await expect(sidebar).toBeHidden()
      await toggle.click()
      await expect(sidebar.getByRole('button',{name:'Projetos'})).toBeInViewport()
      await page.keyboard.press('Escape')
      await expect(sidebar).toBeHidden()
      await expect(toggle).toBeFocused()
    }
    async function capture(name:string,width:number,height:number,segments:string[]){
      await page.setViewportSize({width,height})
      await expect(crumb).toHaveCount(1)
      await expect(crumb.locator(':scope > *')).toHaveText(segments)
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
      const output=process.env.MIRAI_CAPTURE_DIR ? join(process.env.MIRAI_CAPTURE_DIR,name+'.running.png') : info.outputPath(name+'.running.png')
      await page.mouse.move(0,0)
      await page.screenshot({path:output,animations:'disabled'})
    }
    await page.setViewportSize({width:1200,height:800});await page.goto('/')
    await button('Nova atividade').click()
    await expect(page.getByLabel('Título da atividade')).toHaveValue('')
    await capture('01-nova-atividade',1093,671,['Nova atividade'])
    await button('Projetos').click()
    await expect(page.getByRole('button',{name:'Escolher pastas'})).toBeVisible()
    await capture('02-projetos',1948,772,['Projetos'])
    await button('Teste-2').click()
    await expect(page.getByRole('tab',{name:'Principal',exact:true})).toHaveAttribute('aria-selected','true')
    await capture('03-conversa-atividade-teste-2',649,544,['Atividades','Teste-2','Principal'])
    await checkCompactNavigation()
    await page.getByLabel('Mensagem',{exact:true}).fill('Crie numeros.csv com a coluna numero e o valor 1953.')
    await button('Enviar').click()
    await page.getByRole('link',{name:'numeros.csv'}).click()
    await page.setViewportSize({width:2559,height:568})
    await button('Arquivos da atividade').click()
    const editor=page.getByLabel('Conteúdo do arquivo')
    await expect(editor).toHaveValue('numero\n1953\n')
    await expect(button('Salvar arquivo')).toBeDisabled()
    await capture('04-arquivo-csv-atividade-teste-2',2559,568,['Atividades','Teste-2','numeros.csv'])
    await editor.fill('numero\n1953\n2026\n');await expect(page.getByText('Não salvo',{exact:true})).toBeVisible()
    await page.getByRole('tab',{name:'Principal',exact:true}).click();await page.getByRole('link',{name:'numeros.csv'}).click()
    await expect(editor).toHaveValue('numero\n1953\n2026\n')
    await button('Salvar arquivo').click();await expect(button('Salvar arquivo')).toBeDisabled()
    expect(readFileSync(join(String(activity.path),'numeros.csv'),'utf8')).toBe('numero\n1953\n2026\n')
    await page.setViewportSize({width:1280,height:800});await button('Teste-2').click({button:'right'})
    await page.getByRole('menuitem',{name:'Nova atividade com estes repositórios…'}).click()
    await page.getByLabel('Título da atividade').fill('Nova investigação');await button('Criar atividade').click()
    await expect(crumb).toContainText('Nova investigação')
    await button('Encerramento e limpeza').click();await button('Arquivar sem memória').click();await expect(button('Desarquivar')).toBeEnabled()
    await button('Fechar').click();await button('Arquivadas').click()
    await expect(page.getByRole('region',{name:'Atividades arquivadas'}).getByRole('button',{name:'Nova investigação'})).toBeVisible()
  })
})
test('Nova atividade e Projetos têm a mesma largura e ficam centralizados',async({page,desktop:_})=>{
  await page.setViewportSize({width:1600,height:900});await page.goto('/')
  const box=async(name:string)=>{
    await page.getByRole('button',{name,exact:true}).click()
    const panel=(await page.getByRole('region',{name,exact:true}).boundingBox())!,main=(await page.getByRole('main').boundingBox())!
    return {width:panel.width,left:panel.x-main.x,right:main.x+main.width-panel.x-panel.width}
  }
  const activity=await box('Nova atividade'),projects=await box('Projetos')
  expect(activity).toEqual(projects)
  expect(Math.abs(activity.left-activity.right)).toBeLessThan(2)
})
