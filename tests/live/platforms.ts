import assert from 'node:assert/strict'
import { execFileSync,spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { chmodSync,copyFileSync,existsSync,mkdirSync,mkdtempSync,rmSync,writeFileSync } from 'node:fs'
import { homedir,release,tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { _electron,type ElectronApplication } from '@playwright/test'
import { command,type Command,type Target,type Data,type Event } from '@mirai/contracts'
import { decodeDistributions,openWslBridge } from '../../apps/desktop/src/wslBridge'
import { nativeTools } from '../../apps/service/src/environment/native'
import { profileAvailability,profileResult,profiles,type Observation } from './platform-profile'

async function until<T>(read:()=>Promise<T|undefined>,label:string) {
  const end=Date.now()+240000
  while(Date.now()<end) {const value=await read();if(value!==undefined)return value;await delay(300)}
  throw Error('Tempo esgotado · '+label)
}

async function run() {
  const [profile,provider,additional]=process.argv.slice(3)
  const host={platform:process.platform,distro:process.env.WSL_DISTRO_NAME ?? (/microsoft/i.test(release())?'WSL':undefined),graphical:!!(process.env.DISPLAY || process.env.WAYLAND_DISPLAY)}
  if(!profile) {console.log(JSON.stringify({perfis:profiles,provedores:['codex','claude'],uso:'platforms <perfil> <principal> [adicional]',host}));return}
  if(!['codex','claude'].includes(provider) || (additional && !['codex','claude'].includes(additional))) throw Error('Escolha codex ou claude explicitamente para cada sessão.')
  const observations:{etapa:string;estado:Observation;detalhe:unknown}[]=[]
  const note=(etapa:string,estado:Observation,detalhe:unknown)=>{observations.push({etapa,estado,detalhe});console.log(JSON.stringify({etapa,estado,detalhe}))}
  const missing=profileAvailability(profile,host)
  console.log(JSON.stringify({perfil:profile,provedor:provider,adicional:additional,host,so:release(),node:process.version,
    revisao:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()}))
  if(missing) {note('ambiente','pendente',missing);console.log(JSON.stringify({perfil:profile,resultado:'pendente'}));return}
  const remote=profile.startsWith('wsl:'),distro=profile.slice(4),environmentId=remote?profile:'native:'+process.platform
  const root=mkdtempSync(join(tmpdir(),'mirai-platform-'))
  const cloneRoot=profile==='wslg'?mkdtempSync('/mnt/c/Windows/Temp/mirai-platform-'):root
  const profileDir=join(root,'desktop'),env={...process.env,MIRAI_WORKSPACE_ROOT:join(root,'atividades')}
  const linux=(path:string)=>remote?execFileSync('wsl.exe',['-d',distro,'--exec','wslpath','-a','-u',path],{encoding:'utf8'}).trim():path
  const invoke=(file:string,args:string[])=>remote
    ? spawnSync('wsl.exe',['-d',distro,'--exec','/bin/sh','-c',
      'if [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh"; fi; exec "$@"','mirai',file,...args],{encoding:'utf8',timeout:30000})
    : spawnSync(file,args,{encoding:'utf8',timeout:30000})
  const checked=(file:string,args:string[])=>{
    const r=invoke(file,args)
    if(r.status!==0) throw Error(r.error?.message || r.stderr || file+' falhou')
    return r.stdout.trim()
  }
  let app:ElectronApplication|undefined,bridge:ReturnType<typeof openWslBridge>|undefined,pid:number|undefined
  const beforeRoot=process.env.MIRAI_WORKSPACE_ROOT,beforeWsl=process.env.WSLENV
  try {
    const pack=resolve('dist/packages/Mirai-win32-'+process.arch+'/resources')
    if(remote && !existsSync(join(pack,'runtimes','linux-'+process.arch,'bin','node'))) {
      note('ambiente','pendente','Gere primeiro o pacote Windows com a ponte Linux.');return
    }
    if(remote) {
      const list=spawnSync('wsl.exe',['--list','--quiet'],{timeout:15000})
      if(list.status!==0) {note('ambiente',(list.error as NodeJS.ErrnoException|undefined)?.code==='ENOENT'?'pendente':'falhou','Não foi possível listar as distribuições com wsl.exe.');return}
      if(!decodeDistributions(list.stdout).includes(distro)) {note('ambiente','pendente','Distribuição não instalada: '+distro);return}
    }
    const gitTool=remote?'git':nativeTools().git
    const gitVersion=invoke(gitTool,['--version'])
    if(gitVersion.status!==0) {
      note('git',(gitVersion.error as NodeJS.ErrnoException|undefined)?.code==='ENOENT' || gitVersion.status===127?'pendente':'falhou',gitVersion.error?.message || gitVersion.stderr);return
    }
    const executor=remote?'linux':process.platform
    const tools=nativeTools(),agent=remote?{file:'codex',args:[]}:tools.codex
    for(const providerId of new Set([provider,...(additional?[additional]:[])])) {
      const claudeBin=remote?linux(join(pack,'service','node_modules','@anthropic-ai','claude-agent-sdk-linux-'+process.arch,'claude')):
        tools.claude ?? resolve('node_modules/@anthropic-ai/claude-agent-sdk-'+executor+'-'+process.arch,executor==='win32'?'claude.exe':'claude')
      const file=providerId==='codex'?agent.file:claudeBin,args=providerId==='codex'?agent.args:[]
      const version=invoke(file,[...args,'--version'])
      if(version.status!==0) {
        note(providerId,(version.error as NodeJS.ErrnoException|undefined)?.code==='ENOENT' || version.status===127?'pendente':'falhou',version.error?.message || version.stderr);return
      }
      const auth=invoke(file,[...args,...(providerId==='codex'?['login','status']:['auth','status','--json'])])
      const loggedOut=providerId==='claude'
        ? !!auth.stdout.trim() && JSON.parse(auth.stdout).loggedIn===false
        : /not logged in|not authenticated/i.test(auth.stdout+auth.stderr)
      if(loggedOut) {note(providerId,'pendente','Autenticação local indisponível.');return}
      if(auth.error || auth.status!==0) {note(providerId,'falhou',auth.error?.message ?? 'Falha ao consultar a autenticação (saída '+auth.status+').');return}
      note(providerId,'passou',version.stdout.trim())
    }
    let request:(cmd:Command)=>Promise<Data>
    if(remote) {
      process.env.MIRAI_WORKSPACE_ROOT=env.MIRAI_WORKSPACE_ROOT
      process.env.WSLENV=[beforeWsl,'MIRAI_WORKSPACE_ROOT/p'].filter(Boolean).join(':')
      bridge=openWslBridge(distro,{program:join(pack,'service','main.cjs'),runtime:join(pack,'runtimes','linux-'+process.arch,'bin','node'),dataDir:linux(join(root,'servico'))})
      request=cmd=>bridge!.client.request(cmd)
      note('cliente','passou','wsl.exe · ponte de produção do pacote Windows')
    } else {
      const auth=join(process.env.CODEX_HOME ?? join(homedir(),'.codex'),'auth.json')
      if([provider,additional].includes('codex') && existsSync(auth)) {
        const isolated=join(root,'provider')
        mkdirSync(isolated,{mode:0o700});copyFileSync(auth,join(isolated,'auth.json'));chmodSync(join(isolated,'auth.json'),0o600)
        writeFileSync(join(isolated,'config.toml'),'model = '+JSON.stringify(process.env.MIRAI_PROOF_MODEL ?? 'gpt-6.2-astra')+'\nmodel_reasoning_effort = "low"\n')
        Object.assign(env,{CODEX_HOME:isolated})
      }
      const executable=process.env.MIRAI_LIVE_DESKTOP
      app=await _electron.launch({executablePath:executable,args:[...(executable?[]:['.']),'--user-data-dir='+profileDir],env:env as Record<string,string>,timeout:30000})
      const page=await app.firstWindow()
      await page.getByRole('heading',{name:'Nenhuma conversa',exact:true}).waitFor()
      request=cmd=>page.evaluate(input=>window.mirai!.command(input),cmd)
      note('cliente','passou',{electron:await app.evaluate(()=>process.versions.electron),executavel:executable ?? 'desenvolvimento'})
    }
    const cmd=(action:string,target:Target,payload:Data={})=>request(command(action,target,payload))
    const target={environmentId},clone=join(cloneRoot,'Clone com espaço')
    pid=Number((await cmd('system.info',target)).pid)
    mkdirSync(clone)
    const git=(...args:string[])=>checked(gitTool,['-C',linux(clone),...args])
    git('init','-q','-b','main')
    const marker='prova-'+randomUUID()
    writeFileSync(join(clone,'sinal.txt'),marker)
    git('add','sinal.txt');git('-c','user.name=Mirai','-c','user.email=mirai@example.test','commit','-qm','Ensaio')
    git('clone','-q','--bare','.',linux(clone+'.git'));git('remote','add','origin',linux(clone+'.git'))
    git('fetch','-q','origin')
    const project=await cmd('project.save',target,{name:'App',path:linux(clone),reference:'origin/main'})
    const workspace=await cmd('workspace.create',target,{title:'Ensaio',provider,selection:[{projectId:project.id,reference:'origin/main'}]})
    const main=workspace.target as Target
    const tree=await until(async()=>{
      const [p]=(await cmd('workspace.projects',main)).projects as Data[]
      if(p?.state==='Falhou') throw Error(String(p.error))
      return p?.state==='Pronta'?p:undefined
    },'worktree')
    assert.equal(tree.commit,git('rev-parse','HEAD'))
    note('Git e worktree','passou',{git:gitVersion.stdout.trim(),clone:linux(clone),checkout:tree.path,commit:tree.commit})
    const checkout={...main,worktreeId:String(tree.worktreeId),projectId:String(project.id)}
    const terminal=await cmd('terminal.open',checkout)
    try {
      await cmd('terminal.write',checkout,{id:terminal.id,input:'git rev-parse HEAD\r'})
      await until(async()=>String((await cmd('terminal.read',checkout,{id:terminal.id})).output).includes(String(tree.commit))?true:undefined,'PTY e commit')
      note('terminal','passou',{pid:terminal.pid,cwd:terminal.path,comando:'git rev-parse HEAD',commit:tree.commit})
    } finally {await cmd('terminal.close',checkout,{id:terminal.id})}
    try {
      await cmd('editor.open',checkout)
      note('editor','passou',{checkout:tree.path,resultado:'Lançador aceitou a solicitação de abertura.'})
    } catch(error) {
      const detail=String(error)
      note('editor',detail.includes('VS Code não encontrado')?'pendente':'falhou',detail)
    }
    const events:Event[]=[]
    async function event(predicate:(e:Event)=>boolean,label:string) {
      return until(async()=>{
        for(;;) {
          const page=(await cmd('events.read',target,{after:events.at(-1)?.sequence ?? 0})).events as Event[]
          events.push(...page)
          if(page.length<256)break
        }
        const found=events.find(predicate)
        if(!found && events.some(e=>e.kind==='chat.failed' || (e.kind==='turn.completed' && e.payload.status==='failed'))) throw Error('O provedor registrou falha no turno.')
        return found
      },label)
    }
    const read='Leia sinal.txt na worktree '+tree.path+' e devolva seu conteúdo exatamente.'
    if(additional) {
      await cmd('chat.send',main,{text:`Use mirai_delegate para criar UMA adicional Revisora com provider=${additional}, intent=read, worktreeIds=["${tree.worktreeId}"]. Dê a instrução: "Use mirai_file para ler sinal.txt; chame mirai_ask para perguntar Qual a confirmação? e encerre o turno. Após receber a confirmação, use mirai_result com o sinal do arquivo e a confirmação". Encerre seu turno após delegar.`})
      const q=await event(e=>e.kind==='chat.question' && !!e.target.delegationId,'pergunta na adicional')
      const opened=await event(e=>e.kind==='session.opened' && e.target.sessionId===q.target.sessionId,'provedor da adicional')
      assert.equal(opened.payload.provider,additional)
      const answer='confirmação-'+randomUUID()
      await cmd('chat.answer',q.target,{requestId:q.payload.requestId,text:answer})
      const result=await event(e=>e.kind==='chat.message' && e.target.sessionId===main.sessionId && e.payload.role==='result' &&
        String(e.payload.text).includes(answer) && String(e.payload.text).includes(marker),'resultado da adicional na principal')
      assert.equal(result.payload.delegationId,q.target.delegationId)
      note('delegação','passou',{origem:provider,destino:additional,delegacao:q.target.delegationId,principal:main.sessionId})
    } else {
      await cmd('chat.send',main,{text:read})
      await event(e=>e.kind==='chat.message' && e.payload.role==='assistant' && e.target.conversationId===main.conversationId && String(e.payload.text).includes(marker),'resposta da principal')
      note('chat','passou',{provedor:provider,principal:main.sessionId,resultado:'A principal devolveu o sinal exclusivo do checkout.'})
    }
  } catch(error) {note('percurso','falhou',String(error))}
  finally {
    try {if(app) await app.close();if(bridge){bridge.client.close();bridge.process.kill()}
      if(pid) {if(remote) invoke('kill',[String(pid)]);else process.kill(pid)}
    } finally {
      if(beforeRoot===undefined) delete process.env.MIRAI_WORKSPACE_ROOT;else process.env.MIRAI_WORKSPACE_ROOT=beforeRoot
      if(beforeWsl===undefined) delete process.env.WSLENV;else process.env.WSLENV=beforeWsl
      rmSync(root,{recursive:true,force:true});if(cloneRoot!==root)rmSync(cloneRoot,{recursive:true,force:true})
    }
    const result=profileResult(observations.map(row=>row.estado));console.log(JSON.stringify({perfil:profile,resultado:result}))
    if(result==='falhou')process.exitCode=1
  }
}
void run().catch(error=>{console.error(String(error));process.exitCode=1})
