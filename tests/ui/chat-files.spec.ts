import {command,type Target} from '@mirai/contracts'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {expect,test} from './fixture'

test('WT16 CHAT-01.04 link seleciona arquivo correto sem duplicar a aba',async({page,desktop})=>{
  const env={environmentId:desktop.environmentId}
  const origin=await desktop.request(command('workspace.create',env,{title:'Origem',selection:[]}))
  const other=await desktop.request(command('workspace.create',env,{title:'Vizinha',selection:[]}))
  for(const [result,content] of [[origin,'origem'],[other,'vizinha']] as const){
    mkdirSync(join(String(result.path),'dados'))
    writeFileSync(join(String(result.path),'dados','nota teste.csv'),content)
  }
  const absolute=join(String(origin.path),'dados','nota teste.csv').replaceAll('\\','/').replaceAll(' ','%20')
  desktop.store.append(command('chat.send',origin.target as Target),'chat.message',{role:'assistant',
    text:'[Relativo](dados/nota%20teste.csv) e [Absoluto]('+absolute+'#L1)'})
  await page.goto('/');await page.getByRole('button',{name:'Origem',exact:true}).click()
  for(const name of ['Relativo','Absoluto']){
    await page.getByRole('link',{name}).click()
    await expect(page.getByLabel('Conteúdo do arquivo')).toHaveValue('origem')
    await expect(page.getByRole('tab',{name:'nota teste.csv'})).toHaveCount(1)
    await page.getByRole('tab',{name:'Principal'}).click()
  }
  await expect(page.getByRole('tab')).toHaveCount(2)
})
test('WT16 CHAT-01.05 arquivo indisponível mantém acesso à conversa',async({page,desktop})=>{
  const origin=await desktop.request(command('workspace.create',{environmentId:desktop.environmentId},{title:'Nota',selection:[]}))
  desktop.store.append(command('chat.send',origin.target as Target),'chat.message',{role:'assistant',text:'[Arquivo](removido.csv) e [Externo](../fora.csv)'})
  await page.goto('/')
  for(const [name,path] of [['Arquivo','removido.csv'],['Externo','fora.csv']]){
    await page.getByRole('link',{name,exact:true}).click()
    await expect(page.getByRole('alert')).toContainText(path)
    await expect(page.getByRole('tab',{name:'Principal'})).toHaveAttribute('aria-selected','true')
    await expect(page.getByLabel('Mensagem',{exact:true})).toBeEditable()
  }
})

test('WT16 link absoluto da worktree usa o checkout mesmo com homônimo na atividade',async({page,desktop})=>{
  const {project}=await import('../fixtures/lifecycle')
  const entry=await project(desktop.dataDir,'Clone',desktop.environmentId,desktop.request)
  const env={environmentId:desktop.environmentId}
  const w=await desktop.request(command('workspace.create',env,{title:'Árvore',selection:[entry]}))
  const target=w.target as Target
  const tree=async()=>((await desktop.request(command('workspace.projects',target))).projects as {state:string;path:string}[])[0]
  await expect.poll(async()=>(await tree()).state).toBe('Pronta')
  writeFileSync(join(String(w.path),'base.txt'),'na atividade')
  const path=join((await tree()).path,'base.txt').replaceAll('\\','/').replaceAll(' ','%20')
  desktop.store.append(command('chat.send',target),'chat.message',{role:'assistant',text:'[Checkout](<'+path+'>)'})
  await page.goto('/');await page.getByRole('link',{name:'Checkout'}).click()
  await expect(page.getByLabel('Conteúdo do arquivo')).toHaveValue('base\n')
})
