import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, release, tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { _electron, type ElectronApplication, type Page } from '@playwright/test'
import { command,type Data,type Target,type Event } from '@mirai/contracts'
import { assertWorkspaceProof } from './workspace-proof'

const timeout=360_000
async function until<T>(read:()=>Promise<T|undefined>,label:string) {
  const end=Date.now()+timeout
  while(Date.now()<end) {
    const result=await read()
    if(result!==undefined) return result
    await delay(300)
  }
  throw Error('Tempo excedido · '+label)
}
function git(dir:string,...args:string[]) {
  return execFileSync('git',['-C',dir,'-c','user.name=Mirai','-c','user.email=mirai@example.test',...args],{encoding:'utf8'}).trim()
}

async function run() {
  assert.ok(process.env.WSL_DISTRO_NAME && (process.env.DISPLAY || process.env.WAYLAND_DISPLAY),'O percurso exige WSL com sessão gráfica.')
  const auth=join(process.env.CODEX_HOME ?? join(homedir(),'.codex'),'auth.json')
  assert.ok(existsSync(auth),'O percurso exige autenticação do Codex.')
  const root=mkdtempSync(join(tmpdir(),'mirai-wsl-activity-'))
  let app:ElectronApplication|undefined,page:Page|undefined,pid:number|undefined
  const envTarget={environmentId:'native:'+process.platform}
  const invoke=(action:string,target:Target,payload:Data={})=>page!.evaluate(req=>window.mirai!.command(req),command(action,target,payload))
  async function events():Promise<Event[]> {
    const all:Event[]=[]
    for (;;) {
      const list=(await invoke('events.read',envTarget,{after:all.at(-1)?.sequence ?? 0})).events as Event[]
      all.push(...list)
      if(list.length<256)return all
    }
  }
  const event=(predicate:(e:Event)=>boolean,label:string)=>until(async()=>(await events()).find(predicate),label)
  const send=async(text:string)=>{
    await page!.getByLabel('Mensagem',{exact:true}).fill(text)
    await page!.getByRole('button',{name:'Enviar',exact:true}).click()
  }
  const open=async(title:string)=>{
    await page!.getByRole('button',{name:title,exact:true}).click()
    await page!.getByRole('heading',{name:title,exact:true}).waitFor()
  }
  async function start(name:string,title:string,instruction:string) {
    await page!.getByRole('button',{name:'Nova adicional · '+name,exact:true}).click()
    const form=page!.getByRole('form',{name:'Nova adicional em '+name})
    await form.getByLabel('Nome da sessão').fill(title)
    await form.getByLabel('Tarefa').fill(instruction)
    await form.getByRole('button',{name:'Iniciar adicional'}).click()
    return (await event(e=>e.kind==='session.opened' && e.payload.title===title,title)).target
  }
  try {
    const codexHome=join(root,'provider'),profile=join(root,'desktop')
    mkdirSync(codexHome,{mode:0o700})
    copyFileSync(auth,join(codexHome,'auth.json'));chmodSync(join(codexHome,'auth.json'),0o600)
    const model=process.env.MIRAI_PROOF_MODEL ?? 'gpt-6.2-astra'
    writeFileSync(join(codexHome,'config.toml'),'model = '+JSON.stringify(model)+'\nmodel_reasoning_effort = "low"\n')
    const env={...process.env,CODEX_HOME:codexHome,MIRAI_WORKSPACE_ROOT:join(root,'mirai','workspaces'),MIRAI_CODEX_PATH:'codex'} as Record<string,string>
    console.log('Base',git(process.cwd(),'rev-parse','--short','HEAD'),process.env.WSL_DISTRO_NAME,release(),'Node',process.version,execFileSync('codex',['--version'],{encoding:'utf8'}).trim(),model)
    app=await _electron.launch({args:['.','--user-data-dir='+profile],env,timeout:30_000})
    page=await app.firstWindow();page.setDefaultTimeout(timeout)
    console.log('Electron',await app.evaluate(()=>process.versions.electron))
    pid=Number((await invoke('system.info',envTarget)).pid)
    const checkouts=new Map<string,string>()
    for(const name of ['API','Web','Jobs']) {
      const clone=join(root,name);git(root,'init','-q','-b','main',clone)
      writeFileSync(join(clone,'app.cjs'),'console.log('+JSON.stringify('sinal-'+name)+')\n')
      git(clone,'add','app.cjs');git(clone,'commit','-qm','Aplicativo de teste')
      git(root,'clone','-q','--bare',clone,clone+'.git');git(clone,'remote','add','origin',clone+'.git')
      git(clone,'fetch','-q','origin')
      await invoke('project.save',envTarget,{name,path:clone,reference:'origin/main'})
    }
    await page.getByRole('button',{name:'Nova global',exact:true}).click()
    await page.getByRole('dialog',{name:'Nova global'}).getByRole('button',{name:'Abrir conversa'}).click()
    await page.getByRole('heading',{name:'Global 1',exact:true}).waitFor()
    await send('Use apenas ferramentas Mirai. Consulte mirai_catalog. Crie UMA atividade chamada Ensaio usando API, Web e Jobs em origin/main. Passe à principal o objetivo "Confirme o início do ensaio e aguarde minhas instruções" e o contexto "Três apps temporários".')
    const global=await event(e=>e.kind==='global.created','criação pela global'),main=global.payload.destination as Target
    await event(e=>e.target.sessionId===main.sessionId && e.kind==='turn.completed','instrução inicial na principal')
    const projects=await until(async()=>{
      const rows=(await invoke('workspace.projects',main)).projects as {name:string;state:string;path:string;worktreeId:string;projectId:string}[]
      return rows.length===3 && rows.every(p=>p.state==='Pronta') ? rows : undefined
    },'três worktrees prontas')
    for(const p of projects) {
      const target={...main,worktreeId:p.worktreeId,projectId:p.projectId}
      const {id}=await invoke('terminal.open',target)
      await invoke('terminal.write',target,{id,input:'node app.cjs\r'})
      await until(async()=>String((await invoke('terminal.read',target,{id})).output).includes('sinal-'+p.name) ? true : undefined,'PID/PTY '+p.name)
      await invoke('terminal.close',target,{id});checkouts.set(p.name,p.path)
    }
    console.log('Global criou uma principal com contexto. Três apps executaram nos seus checkouts.')
    const tree=(name:string)=>projects.find(p=>p.name===name)!.worktreeId
    await open('Principal')
    await send('Chame mirai_delegate uma vez: title="Original", intent="edit", worktreeIds='+JSON.stringify([tree('API'),tree('Web')])+'. instruction: "Use mirai_file para ler app.cjs no destino padrão. Chame mirai_ask com a pergunta Posso concluir a edição original? Encerre o turno e aguarde resposta humana; somente depois da resposta chame mirai_result com o sinal lido e a orientação." Encerre seu turno após delegar.')
    const original=(await event(e=>e.kind==='session.opened' && e.payload.title==='Original','delegação da principal')).target
    await event(e=>e.kind==='chat.question' && e.target.sessionId===original.sessionId,'pergunta original')
    const review=await start('Web','Revisora','Use mirai_file para ler app.cjs. Chame mirai_ask com a pergunta Qual código gravar? e encerre o turno. Após a resposta humana e a permissão de edição, grave o código recebido literalmente em prova.txt pelo mirai_file write. Chame mirai_result com o código literal e o sinal lido.')
    await event(e=>e.kind==='chat.question' && e.target.sessionId===review.sessionId,'pergunta da revisora')
    const third=await start('Jobs','Terceira','Leia app.cjs com mirai_file e entregue o sinal literal imediatamente à principal por mirai_result.')
    await event(e=>e.kind==='delivery.delivered' && e.payload.delegationId===third.delegationId,'resultado de Jobs')
    await open('Revisora')
    await page.getByRole('button',{name:'Permitir edição'}).click()
    await page.getByRole('heading',{name:'Conflito de edição'}).waitFor()
    assert.equal(existsSync(join(checkouts.get('Web')!,'prova.txt')),false)
    await page.getByRole('button',{name:'Abrir sessão em andamento · Original'}).click()
    await page.getByRole('heading',{name:'Original',exact:true}).waitFor()
    await open('Revisora')
    await page.getByRole('button',{name:'Autorizar segunda edição'}).click()
    await event(e=>e.kind==='assignment.authorized' && e.target.sessionId===review.sessionId,'autorização')
    const token='mirai-'+randomUUID()
    await page.locator('.composer input').first().fill(token)
    await page.getByRole('button',{name:'Responder',exact:true}).click()
    await event(e=>e.kind==='delivery.delivered' && e.payload.delegationId===review.delegationId,'resultado da revisora')
    assert.equal(readFileSync(join(checkouts.get('Web')!,'prova.txt'),'utf8').trim(),token)
    console.log('Conflito Web identificado. Autorização humana precedeu a gravação do código exclusivo.')
    await open('Principal')
    await send('Use mirai_forward para enviar a orientação "Pode concluir, confirme sinal-API" à delegação '+original.delegationId+'. Não crie outra adicional. Encerre o turno depois de encaminhar.')
    await event(e=>e.kind==='delivery.delivered' && e.payload.delegationId===original.delegationId,'resultado após encaminhamento')
    const observed=await events()
    assertWorkspaceProof(observed,main,original,review,third,token,userInfo().username,'Pode concluir, confirme sinal-API')
    for(const name of ['API','Web','Jobs']) {
      assert.equal(git(join(root,name),'status','--porcelain'),'')
      assert.equal(git(join(root,name),'branch','--show-current'),'main')
      assert.ok(observed.some(e=>e.kind==='chat.message' && e.target.sessionId===main.sessionId && e.payload.role==='result' && String(e.payload.text).includes('sinal-'+name)))
    }
    console.log('Três resultados registrados na principal, pergunta direta e orientação encaminhada à origem. Clones limpos na branch main.')
  } catch(error) {
    if(page) {
      const last=await events().catch(()=>[])
      console.error('Últimos eventos:',last.slice(-20).map(e=>[e.kind,e.payload.role,e.payload.state,e.payload.status,
        ['provider.intervention','delivery.blocked','chat.failed','turn.completed'].includes(e.kind) ? String(e.payload.text ?? '').slice(0,300) : '']))
    }
    throw error
  } finally {
    if(app?.process().exitCode===null) await app.close()
    if(pid) process.kill(pid)
    rmSync(root,{recursive:true,force:true})
  }
}
void run().catch(error=>{console.error(error);process.exitCode=1})
