import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Page } from '@playwright/test'
import { command, type Target } from '@mirai/contracts'
import { test, expect, type DesktopFixture } from './fixture'

function git(cwd:string,...args:string[]) {
  return execFileSync('git',['-C',cwd,'-c','user.name=Mirai','-c','user.email=mirai@example.test',...args],{encoding:'utf8'}).trim()
}
async function setup(desktop:DesktopFixture, titles:string[]) {
  const clone = join(desktop.dataDir,'App compartilhada')
  git(desktop.dataDir,'init','-q','-b','main',clone)
  writeFileSync(join(clone,'mirai.json'),JSON.stringify({worktree:{copyFromLocalClone:['config-local']}}))
  writeFileSync(join(clone,'.gitignore'),'config-local\nresultado.json\n')
  writeFileSync(join(clone,'config-local'),'perfil-84')
  writeFileSync(join(clone,'linha.txt'),'original\n')
  writeFileSync(join(clone,'app.mjs'),`
    import {readFileSync,writeFileSync} from 'node:fs'
    const config=readFileSync('config-local','utf8')
    writeFileSync('resultado.json',JSON.stringify({cwd:process.cwd(),config,parent:process.ppid,distribution:process.env.WSL_DISTRO_NAME}))
    console.log('APP:'+config)`)
  git(clone,'add','.'); git(clone,'commit','-qm','base')
  git(desktop.dataDir,'clone','-q','--bare',clone,clone+'.git')
  git(clone,'remote','add','origin',clone+'.git')
  git(clone,'fetch','-q','origin')
  const target = {environmentId:desktop.environmentId}
  const {id} = await desktop.request(command('project.save',target,{name:'Aplicação',path:clone,reference:'origin/main'}))
  const paths:string[] = []
  for (const title of titles) {
    const workspace = await desktop.request(command('workspace.create',target,{title,selection:[{projectId:id,reference:'origin/main'}]}))
    const ready = async () => {
      const response=await desktop.request(command('workspace.projects',workspace.target as Target))
      return (response.projects as {state:string;path:string}[])[0]
    }
    await expect.poll(()=>ready().then(r=>r.state)).toBe('Pronta')
    const {path} = await ready()
    paths.push(path); writeFileSync(join(path,'linha.txt'),title+'\n')
  }
  return {clone,paths}
}
async function runApp(page:Page) {
  const input = page.getByRole('textbox',{name:'Entrada do terminal'})
  await expect(input).toBeFocused()
  await page.keyboard.type('node app.mjs')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region',{name:'Terminal interativo'})).toContainText('APP:perfil-84')
}
const project = (page:Page) => page.getByRole('listitem',{name:'App compartilhada',exact:true})
const calls = (desktop:DesktopFixture) => readFileSync(join(desktop.dataDir,'editor.jsonl'),'utf8').trim().split('\n').map(line=>JSON.parse(line))
test('TREE-14 abre as três ferramentas na worktree escolhida', async ({page,desktop}) => {
  const titles = ['Coral','Azul']
  const {clone,paths} = await setup(desktop,titles)
  await page.goto('/')
  for (const [index,title] of titles.entries()) {
    await page.getByRole('button',{name:title,exact:true}).click()
    const row = project(page)
    await row.getByRole('button',{name:'Diff',exact:true}).click()
    await expect(page.getByRole('main').locator('pre')).toContainText('+'+title)
    await expect(page.getByRole('main')).not.toContainText('+'+titles[1-index])
    await row.getByRole('button',{name:'Terminal',exact:true}).click()
    await runApp(page)
    expect(JSON.parse(readFileSync(join(paths[index],'resultado.json'),'utf8'))).toMatchObject({cwd:paths[index],config:'perfil-84'})
    await row.getByRole('button',{name:'VS Code',exact:true}).click()
    await expect(row.getByRole('status')).toContainText('VS Code')
    expect(calls(desktop)[index]).toEqual({cwd:paths[index],args:['--new-window',paths[index]]})
  }
  const pid = JSON.parse(readFileSync(join(paths[0],'resultado.json'),'utf8')).parent
  await page.getByRole('button',{name:'Coral',exact:true}).click()
  await project(page).getByRole('button',{name:'Terminal',exact:true}).click()
  const input = page.getByRole('textbox',{name:'Entrada do terminal'})
  await expect(input).toBeFocused()
  await page.keyboard.type('node app.mjs')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region',{name:'Terminal interativo'})).toContainText(/APP:perfil-84[\s\S]+APP:perfil-84/)
  expect(JSON.parse(readFileSync(join(paths[0],'resultado.json'),'utf8')).parent).toBe(pid)
  expect(git(clone,'status','--porcelain')).toBe('')
  expect(readFileSync(join(clone,'linha.txt'),'utf8')).toBe('original\n')
})

test.describe('Distribuição WSL', () => {
  test.use({wslDistribution:process.env.WSL_DISTRO_NAME || 'Mirai Teste'})
  test('PORT-01 roteia ações para a distribuição do workspace', async ({page,desktop}) => {
    const {paths:[path],clone} = await setup(desktop,['No WSL'])
    await page.goto('/')
    await page.getByRole('button',{name:'No WSL',exact:true}).click()
    await page.getByLabel('Mensagem',{exact:true}).fill('identificar ambiente de execução')
    await page.getByRole('button',{name:'Enviar',exact:true}).click()
    await expect(page.getByRole('log')).toContainText(JSON.stringify({
      cwd:dirname(dirname(path)),platform:process.platform,distribution:process.env.WSL_DISTRO_NAME
    }))
    const row = project(page)
    await row.getByRole('button',{name:'Diff',exact:true}).click()
    await expect(page.getByRole('main').locator('pre')).toContainText('+No WSL')
    await row.getByRole('button',{name:'Terminal',exact:true}).click()
    await runApp(page)
    const result=JSON.parse(readFileSync(join(path,'resultado.json'),'utf8'))
    expect(result.cwd).toBe(path)
    if (process.env.WSL_DISTRO_NAME) expect(result.distribution).toBe(desktop.environmentId.slice(4))
    await row.getByRole('button',{name:'VS Code',exact:true}).click()
    await expect(row.getByRole('status')).toContainText('VS Code')
    expect(calls(desktop)).toEqual([{cwd:path,args:['--new-window','--remote',desktop.environmentId.replace('wsl:','wsl+'),path]}])
    expect(desktop.bridgeArgs[0].slice(0,3)).toEqual(['--distribution',desktop.environmentId.slice(4),'--exec'])
    if (process.env.WSL_DISTRO_NAME) expect(clone).toMatch(/^\/mnt\/c\//)
  })
})
