import assert from 'node:assert/strict'
import { chmodSync,copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync } from 'node:fs'
import { homedir,tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { _electron,expect,type ElectronApplication,type Page } from '@playwright/test'
import { command,type Command,type Target,type Data } from '@mirai/contracts'
import { project,git } from '../fixtures/lifecycle'

async function run() {
  const root=mkdtempSync(join(tmpdir(),'mirai-live-cycle-')),profile=join(root,'desktop'),provider=join(root,'provider')
  let app:ElectronApplication|undefined,pid:number|undefined,page:Page
  const environmentId='native:'+process.platform
  const invoke=(req:Command)=>page.evaluate(input=>window.mirai!.command(input),req)
  const open=async()=>{
    app=await _electron.launch({args:['.','--user-data-dir='+profile],env:{...process.env,CODEX_HOME:provider,
      MIRAI_WORKSPACE_ROOT:join(root,'atividades'),MIRAI_CODEX_PATH:'codex'} as Record<string,string>})
    page=await app.firstWindow()
    pid=Number((await invoke(command('system.info',{environmentId}))).pid)
  }
  try {
    mkdirSync(provider,{mode:0o700})
    copyFileSync(join(process.env.CODEX_HOME ?? join(homedir(),'.codex'),'auth.json'),join(provider,'auth.json'))
    chmodSync(join(provider,'auth.json'),0o600)
    writeFileSync(join(provider,'config.toml'),'model = '+JSON.stringify(process.env.MIRAI_PROOF_MODEL ?? 'gpt-6.2-astra')+'\nmodel_reasoning_effort = "low"\n')
    await open()
    const selection=await Promise.all(['API','Web'].map(name=>project(root,name,environmentId,invoke)))
    const result=await invoke(command('workspace.create',{environmentId},{title:'Investigação de retenção',selection}))
    const target=result.target as Target
    const projects=async()=>(await invoke(command('workspace.projects',target))).projects as Data[]
    await expect.poll(async()=>(await projects()).map(p=>p.state)).toEqual(['Pronta','Pronta'])
    const [api,web]=await projects()
    writeFileSync(join(String(result.path),'nota.md'),'Aprovação da investigação')
    await page!.getByLabel('Mensagem',{exact:true}).fill('Decisão principal: o projeto escolhido se chama Jacarandá. Responda somente "Registrado".')
    await page!.getByRole('button',{name:'Enviar',exact:true}).click()
    await expect(page!.getByRole('log').getByText('Registrado',{exact:true})).toBeVisible({timeout:120000})
    await page!.getByLabel('Mensagem',{exact:true}).fill('/new')
    await page!.getByRole('button',{name:'Enviar',exact:true}).click()
    await expect(page!.getByRole('log')).toContainText('Nenhuma mensagem')
    await page!.getByLabel('Mensagem',{exact:true}).fill('Resultado final: a entrega recebeu o nome Sabiá. Responda somente "Confirmado".')
    await page!.getByRole('button',{name:'Enviar',exact:true}).click()
    await expect(page!.getByRole('log').getByText('Confirmado',{exact:true})).toBeVisible({timeout:120000})
    await page!.getByRole('button',{name:'Encerramento e limpeza'}).click()
    const dialog=page!.getByRole('dialog')
    await dialog.getByRole('button',{name:'Autorizar e gerar memória'}).click()
    const draft=dialog.getByLabel('Rascunho da memória')
    await expect(draft).toHaveValue(/jacarandá/i,{timeout:190000})
    await expect(draft).toHaveValue(/sabiá/i)
    await draft.fill('Projeto Jacarandá, entrega Sabiá. Revisado pela pessoa.')
    await dialog.getByRole('button',{name:'Aprovar memória'}).click()
    await expect(dialog).toContainText('Memória aprovada')
    await dialog.getByLabel('Ativar limpeza por prazo').check()
    await dialog.getByLabel('Dias após o arquivamento').fill('1')
    await dialog.getByRole('button',{name:'Salvar prazo'}).click()
    await expect(dialog).toContainText('Preferência salva')
    await app!.close()
    // Advance only the archival timestamp in this temporary profile while the desktop is closed.
    const db=new DatabaseSync(join(profile,'service',process.platform,'mirai.sqlite'))
    try { db.prepare('UPDATE archived_workspaces SET archived_at=? WHERE workspace_id=?').run(Date.now()-2*86400000,target.workspaceId!) }
    finally {db.close()}
    writeFileSync(join(String(web.path),'ignorado'),'perfil escrito com a janela fechada')
    assert.ok(existsSync(String(api.path)))
    await open()
    await expect.poll(()=>existsSync(String(api.path))).toBe(false)
    assert.equal(readFileSync(join(String(web.path),'ignorado'),'utf8'),'perfil escrito com a janela fechada')
    assert.equal(git(join(root,'API'),'rev-parse',String(api.branch)),git(join(root,'API'),'rev-parse','HEAD'))
    await page!.getByRole('button',{name:'Encerramento e limpeza'}).click()
    await expect(page!.getByRole('dialog')).toContainText('Projeto Jacarandá, entrega Sabiá. Revisado pela pessoa.')
    await page!.getByRole('button',{name:'Ver prévia da limpeza'}).click()
    await expect(page!.getByRole('dialog')).toContainText('Trabalho local: ignorado')
    await page!.getByRole('button',{name:'Fechar',exact:true}).click()
    await page!.getByRole('button',{name:'Arquivos da atividade'}).click()
    await page!.getByRole('button',{name:'nota.md'}).click()
    await expect(page!.getByLabel('Conteúdo do arquivo')).toHaveValue('Aprovação da investigação')
    console.log(JSON.stringify({cenario:'ciclo de vida',electron:await app!.evaluate(()=>process.versions.electron),
      resumo:'duas conversas separadas por /new, fatos Jacarandá e Sabiá, revisão persistida',prazo:'worktree limpa removida ao reabrir, ignorada preservada',nota:'acessível',branch:'preservada'}))
  } finally {
    if(app?.process().exitCode===null) await app.close()
    if(pid) process.kill(pid)
    rmSync(root,{recursive:true,force:true})
  }
}
run().catch(error=>{console.error(error);process.exitCode=1})
