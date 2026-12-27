import {usageFixtures} from './usage-fixtures.mjs'
import {controlledAgents,Copilot,OpenCode} from '../../service/test/fixtures/agents.ts'
import {appendFileSync,existsSync,readFileSync} from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join,resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { appError, command } from '@mirai/contracts'
import {AntigravityAcpx} from '../../service/src/providers/antigravity.ts'
import {Codex} from '../../service/src/providers/codex.ts'
import { Claude } from '../../service/src/providers/claude.ts'
import { providerRegistry } from '../../service/src/providers/registry.ts'
import { inspectAgent } from '../../service/src/providers/inventory.ts'
import {ProviderRejected} from '../../service/src/providers/provider.ts'
import { Store } from '../../service/src/storage/database.ts'
import { serve } from '../../service/src/server.ts'
import { dispatch } from '../../service/src/commands.ts'
import { platform } from '../../service/src/environment/native.ts'

// The renderer, IPC, gateway, SQLite, event polling and PTY are production code.
// The controlled provider opens slowly. The short scripted conversations receive an answer.
const dir=process.argv.at(-1), mode=process.env.MIRAI_DESKTOP_TEST_AGENTS
const catalogClock=join(dir,'catalog-clock')
if(existsSync(catalogClock))Date.now=()=>Number(readFileSync(catalogClock,'utf8'))
process.env.MIRAI_FIXTURE_PICKER_CATALOG='1'
const picker=mode==='picker'
const nativeCommands=mode==='native-commands'
const scripted=nativeCommands||picker||mode==='scripted'||mode==='naming'||mode==='usage-scripted'||mode==='reveal-files'
const setup=mode==='setup'||mode==='setup-history'||mode==='setup-protocols'||mode==='usage-inventory'
const catalogProfile=()=>{
  const path=join(dir,'catalog-profile')
  return existsSync(path)?readFileSync(path,'utf8'):'original'
}
if(mode==='reveal-files')platform.reveal=async path=>{
  appendFileSync(join(dir,'revealed-folders.jsonl'),JSON.stringify(path)+'\n')
}
if(mode==='reveal-error')platform.reveal=async()=>{
  throw appError('couldNotOpenTheFileManager','ensaio')
}
if(scripted){
const originalRunning = Object.getOwnPropertyDescriptor(Claude.prototype, 'running').get
Object.defineProperty(Claude.prototype, 'running', { get() { return this.packWaiting || originalRunning.call(this) } })
const originalToolResult = Claude.prototype.toolResult
Claude.prototype.toolResult = function(id, output, success) {
  if(this.namingCall?.id===id){
    const call=this.namingCall
    this.namingCall=undefined
    appendFileSync(join(dir,'naming-proposals.jsonl'),JSON.stringify({success,output})+'\n')
    call.finish()
    return
  }
  const result = this.packAccessCall?.id === id ? this.packAccessCall : undefined
  if (!result) return originalToolResult.call(this,id,output,success)
  this.packAccessCall = undefined
  appendFileSync(join(dir,'pack-access-results.jsonl'),JSON.stringify({ path:result.path,success,output })+'\n')
  result.finish()
}
const namingOptions={
  'Organizar notas da reunião':['Organizar notas da reunião'],
  'Escrever testes':['Cobertura de testes'],
  'Conferir o relatório':['Conferência do relatório'],
  'Sugestão seguinte':['Sugestão seguinte'],
  'novo assunto':['Novo assunto'],
  'Possível sugestão atrasada':['Análise da proposta atrasada'],
  '/var/log/app.log cresceu hoje. Investigue o volume.':['Investigação do volume de logs'],
  'AUTOR relatório de vendas':['Relatório de vendas'],
  'AUTOR literal':['Análise da atividade arquivada'],
  'AUTOR sugestão Edit':['Edição de nome'],
  'AUTOR sugestão Dismiss':['Dispensa de nome'],
  'NAME one':['Busca nos chats'],
  'NAME three':['Busca nos chats','Correção da autenticação OAuth','Nomeação de sessões'],
  'NAME hold':['Busca nos chats','Correção da autenticação OAuth','Nomeação de sessões'],
  'NAME invalid':['','nome'],
  'NAME fail':['Busca nos chats'],
  'NAME question':['Busca nos chats'],
  'NAME approval':['Busca nos chats'],
}
function scriptedNaming(agent,threadId,turnId,text){
  const names=namingOptions[text]
  if(!names&&text!=='NAME none')return false
  const at=Date.now(),id=randomUUID()
  const event=(kind,data)=>agent.emit({kind,threadId,turnId,at,...data})
  const end=()=>{
    agent.packWaiting=false
    event('completed',{status:text==='NAME fail'?'failed':'completed',durationMs:1})
  }
  const finish=()=>{
    event('item',{item:{kind:'tool',itemId:id,name:'mcp__mirai__mirai_suggest_session_names',input:{names},output:'Proposal recorded',state:'completed',at}})
    event('item',{item:{kind:'text',itemId:randomUUID(),text:text==='AUTOR literal'?'Atividade arquivada':
      text.startsWith('AUTOR ')?'Resposta de '+text.slice(6):'Resposta do agente',streaming:false,at}})
    if(text==='NAME hold'){
      const timer=setInterval(()=>{
        if(!existsSync(join(dir,'release-name-offer')))return
        clearInterval(timer)
        end()
      },20).unref()
    }else if(text==='NAME question'||text==='NAME approval'){
      const taskId=randomUUID(),task={taskId,description:'Revisão em segundo plano',background:true,state:'running',startedAt:at,at}
      event('task',{task})
      const ask=text==='NAME question'?{kind:'question',tool:'AskUserQuestion',input:{},agentId:taskId,
        questions:[{question:'Formato?',options:[{label:'Texto'},{label:'JSON'}],required:true,multiSelect:false}]}:
        {kind:'approval',tool:'Write',input:{path:'notes.txt'},agentId:taskId,grantable:false}
      void agent.permissions.ask(turnId,ask).then(()=>event('task',{task:{...task,state:'completed',endedAt:Date.now()}}))
      end()
    }else end()
  }
  agent.packWaiting=true
  setTimeout(()=>{
    event('started',{})
    if(!names){
      event('item',{item:{kind:'text',itemId:randomUUID(),text:'Preciso de mais contexto.',streaming:false,at}})
      end()
      return
    }
    event('item',{item:{kind:'tool',itemId:id,name:'mcp__mirai__mirai_suggest_session_names',input:{names},state:'running',at}})
    agent.namingCall={id,finish}
    event('tool',{tool:'mirai_suggest_session_names',args:{names},requestId:id,callId:id})
  },30)
  return true
}
Claude.prototype.open = async (id) => { await delay(160); return id ?? randomUUID() }
Claude.prototype.send = async function(threadId, {text}) {
  const turnId = randomUUID()
  const event = (kind, data) => this.emit({ kind, turnId, threadId, at: Date.now(), ...data })
  const tool = (name, args) => event('tool', { tool:name, args, requestId:randomUUID(), callId:randomUUID() })
  setTimeout(() => {
    if (nativeCommands&&text.startsWith('/review ')) {
      event('started',{})
      event('item',{item:{kind:'text',itemId:randomUUID(),text:'Texto recebido: '+text,streaming:false,at:Date.now()}})
      event('completed',{status:'completed',durationMs:1})
    } else if (text.startsWith('PACK testar escrita ')) {
      const path = text.slice('PACK testar escrita '.length), id = randomUUID()
      event('started',{})
      this.packAccessCall = { id, path, finish: () => event('completed',{ status:'completed', durationMs:1 }) }
      event('tool',{tool:'mirai_file',args:{operation:'write',path,content:'Edição comprovada'}, requestId:id,callId:id})
    } else if (text.startsWith('PACK testar terminal ')) {
      const command=text.slice('PACK testar terminal '.length), id=randomUUID()
      event('started',{})
      this.packAccessCall = {id,path:command,finish:()=>event('completed',{status:'completed',durationMs:1})}
      event('tool',{tool:'mirai_exec',args:{command},requestId:id,callId:id})
    } else if (text === 'PACK manter turno aberto') {
      this.packWaiting = true
      event('started', {})
      const timer = setInterval(() => {
        if (!existsSync(join(dir, 'pack-release'))) return
        clearInterval(timer)
        this.packWaiting = false
        event('completed', { status:'completed', durationMs:1 })
      }, 25)
      timer.unref()
    } else if (text === 'PACK criar sessão comum') {
      event('started', {})
      tool('mirai_create_session',{title:'Revisora',operationId:'pack-desktop-create'})
      event('completed',{status:'completed',durationMs:1})
    } else if (text.startsWith('PACK enviar para ')) {
      event('started', {})
      tool('mirai_send_message', { name:text.slice('PACK enviar para '.length), text:'Resumo de outra sessão', operationId:'pack-desktop-message' })
      event('completed', { status:'completed', durationMs:1 })
    } else if (text === 'Mostrar trechos') {
      event('started',{})
      event('item',{item:{kind:'tool',itemId:randomUUID(),name:'Edit',state:'completed',at:Date.now(),input:{file_path:'nota.txt'},
        patch:[{oldStart:3,newStart:3,lines:['-antes','+depois'+'ab'.repeat(1800)]},
          {oldStart:49,newStart:49,lines:[...Array.from({length:60},(_,n)=>' contexto '+n),' fim']}]}})
      event('completed',{status:'completed',durationMs:1})
    } else if(text==='Quais ferramentas ajudam na revisão?'){
      event('started',{})
      const review = [
        'Posso consultar o material da atividade e distribuir a revisão quando você escolher os casos. Estas ferramentas operam dentro desta atividade:',
        '| Ferramenta | Uso na revisão |',
        '| --- | --- |',
        '| `mirai_file` | Lista as pastas e lê os arquivos indicados, sem alterá-los. |',
        '| `mirai_worktrees` | Identifica os checkouts disponíveis na atividade. |',
        '',
        'Usei `mirai_file` para consultar os registros e as referências. O escopo está em `objetivos.md` e o formato da revisão em `roteiro.md`. As sessões podem comparar os casos separadamente a partir dessas mesmas fontes.',
      ].join('\n')
      event('item',{item:{kind:'text',itemId:randomUUID(),text:review,streaming:false,at:Date.now()}})
      event('completed',{status:'completed',durationMs:1})
    } else if(text.startsWith('Revise as notas da atividade.')){
      event('started',{})
      const review = Array.from({length:24},(_,i) =>
        `**Revisão ${i+1}**\n\nComparei a documentação e os testes. Registrei as diferenças, as fontes consultadas e os pontos que precisam de confirmação.`).join('\n\n')
      event('item',{item:{kind:'text',itemId:randomUUID(),text:review,streaming:false,at:Date.now()}})
      event('completed',{status:'completed',durationMs:1})
    } else if(text==='Histórico longo'){
      event('started',{})
      for(let i=0;i<80;i++)event('item',{item:{kind:'text',itemId:randomUUID(),text:'Parágrafo '+i,streaming:false,at:Date.now()}})

    }
  }, 30)
  return turnId
}
Claude.prototype.commands = async () => []
Claude.prototype.history = async () => []
const original=Claude.prototype.send
const trace=row=>appendFileSync(join(dir,'agent-transport.jsonl'),JSON.stringify(row)+'\n')
if(nativeCommands)Claude.prototype.mcpServers=async()=>[{name:'fixture-docs',state:'connected',tools:[],resources:[],templates:[],editable:false}]
if(nativeCommands)Codex.prototype.codexComposer=async function(action,payload){
  trace({action,agent:'codex',thread:this.commandThread,refresh:payload.refresh})
  const hold=join(dir,'hold-codex-composer-'+action)
  while(existsSync(hold))await delay(25)
  if(action==='skills.list'){
    const file=join(dir,'codex-composer-skills')
    return {skills:existsSync(file)?JSON.parse(readFileSync(file,'utf8')):[]}
  }
  if(action==='status.read')return {threadId:this.commandThread,version:'0.178.0',account:'chatgpt'}
  if(action==='mcp.login')return {url:'https://example.invalid/login'}
  if(action==='mcp.list')return {servers:[
    {name:'fixture-docs',state:'failed'},{name:'fixture-search',state:'authenticationRequired'},{name:'fixture-clock',state:'notStarted'},
  ].map(server=>({...server,editable:false,tools:[],resources:[],templates:[]}))}
  return {}
}
for(const [agent,Agent] of Object.entries({claude:Claude,codex:Codex,opencode:OpenCode,antigravity:AntigravityAcpx,copilot:Copilot})){
  if(agent==='antigravity')Agent.prototype.createCatalogProbe=undefined
  Agent.prototype.open=async function(id,_tools,_instructions,options={}){
    if(picker&&agent==='opencode')this.reusableCatalogProbe=true
    if(picker&&options.catalogProbe)trace({action:'probe-open',agent})
    await delay(110)
    this.summary=options.summary
    this.pickerModel=options.model
    this.pickerEffort=options.effort
    this.catalogProfile=catalogProfile()
    if(picker&&agent==='codex')this.openedModel={
      model:options.model??(id==='catalog-default-a'?'gpt':'mini'),
      effort:options.effort??(id==='catalog-default-a'?'xhigh':'medium'),
    }
    if(!this.summary)trace({action:'openAttempt',agent,resume:id??null})
    const unavailable=join(dir,'acpx-open-unavailable')
    if(nativeCommands&&!this.summary&&existsSync(unavailable)){
      const status=readFileSync(unavailable,'utf8')
      trace({action:'acpxOpenRejected',agent,status})
      if(agent==='codex'&&status==='history')throw appError('codexHistoryUnavailable')
      if(agent==='codex'&&status==='auth')throw appError('codexRequiresSignInRunCodexLoginIn')
      throw Error(status==='login'?'Claude Code sem login no ensaio':'Claude Code indisponível no ensaio')
    }
    if(this.summary&&existsSync(join(dir,'sem-resumo')))throw Error('origem sem login')
    if(id&&options.strictResume&&existsSync(join(dir,'falha-retomada')))throw Error('retomada indisponível')
    const thread=id??randomUUID()
    if(nativeCommands&&!this.summary){
      this.commandThread=thread
      Object.defineProperty(this,'nativeCommands',{configurable:true,value:{
        ...this.nativeCommands,execute:this.runCommand.bind(this),
      }})
      const change=join(dir,'native-command-change-'+agent)
      const scoped=join(dir,`native-command-change-${agent}-${thread}`)
      const revision=()=>[change,scoped].map(file=>existsSync(file)?readFileSync(file,'utf8'):'').join('\n')
      let previous=revision()
      this.commandTicker=setInterval(()=>{
        const current=revision()
        if(current===previous)return
        previous=current
        this.emit({kind:'commandsChanged',threadId:thread})
      },30).unref()
    }
    if(!this.summary)trace({action:'open',agent,thread,resume:id??null})
    return thread
  }
  async function waitForCatalog(kind){
    trace({action:'catalog-start',agent,kind})
    if(kind==='models'&&existsSync(join(dir,`segurar-catalogo-${agent}`))){
      while(!existsSync(join(dir,`liberar-catalogo-${agent}`)))await delay(20)
    }
    if(agent==='codex' && existsSync(join(dir,'segurar-catalogo'))){
      while(!existsSync(join(dir,'liberar-catalogo')))await delay(20)
    }
    trace({action:'catalog-end',agent,kind})
  }
  if(agent==='claude')Agent.prototype.refreshCommands=async()=>{}
  Agent.prototype.commands=async function(){
    if(nativeCommands){
      const thread=this.commandThread
      const mode=(this.permissions?.current?.()??this.permissions)?.mode
      const scoped=join(dir,`native-commands-${agent}-${thread}-${mode}`)
      const file=existsSync(scoped)?scoped:join(dir,'native-commands-'+agent)
      const holds=[join(dir,'native-command-hold-'+agent),join(dir,`native-command-hold-${agent}-${thread}`)]
      if(holds.some(existsSync))trace({action:'commandHeld',agent,thread})
      while(holds.some(existsSync))await delay(20)
      if(existsSync(join(dir,'native-command-error-'+agent)))throw Error('Catálogo da sessão indisponível no ensaio')
      if(existsSync(file))return JSON.parse(readFileSync(file,'utf8'))
    }
    await waitForCatalog('commands')
    return [{name:'catalogo-'+agent,description:agent,argumentHint:''}]
  }
  Agent.prototype.models=async function(){
    await waitForCatalog('models')
    if(picker&&existsSync(join(dir,'falhar-catalogo-'+agent)))throw Error('Catálogo de '+agent+' offline')
    if(picker&&agent==='claude'){
      const hold=join(dir,'segurar-perfil-'+this.catalogProfile)
      const release=join(dir,'liberar-perfil-'+this.catalogProfile)
      while(existsSync(hold)&&!existsSync(release))await delay(20)
      if(this.catalogProfile!=='original')return [{value:'novo-perfil',displayName:'Modelo Novo Perfil',description:''}]
    }
    if(picker&&agent==='claude')return [
      {value:'opus',displayName:'Opus 4.6',description:'Tarefas complexas e análise profunda',efforts:['low','medium','high','max'],defaultEffort:'high'},
      {value:'sonnet',displayName:'Sonnet 4.6',description:'Equilíbrio entre velocidade e qualidade',efforts:['medium','high'],defaultEffort:'medium'},
      {value:'shared',displayName:'Shared Claude',description:''},
      ...existsSync(join(dir,'catalog-default-alias-claude'))?[{value:'default',displayName:'Claude padrão',description:'',efforts:['medium','high'],defaultEffort:'medium'}]:[],
    ].filter(model=>model.value!=='opus'||!existsSync(join(dir,'catalog-removed-opus')))
    if(picker&&agent==='codex')return [
      {value:'gpt',displayName:'GPT-5.4',description:'Programação e mudanças em vários arquivos',efforts:['medium','high','xhigh'],defaultEffort:'xhigh'},
      {value:'mini',displayName:'GPT-5.4 mini',description:'Modelo menor',efforts:['low','medium'],defaultEffort:'medium'},
      {value:'shared',displayName:'Shared Codex',description:''},
    ]
    const generic={value:'modelo-'+agent,displayName:'Modelo '+agent,description:agent,efforts:[]}
    if(picker&&agent==='opencode')return [
      generic,
      {value:'enhanced',displayName:'Enhanced',description:'',...this.pickerModel==='enhanced'&&{efforts:['medium','high'],defaultEffort:'medium'}},
      {value:'fast',displayName:'Fast',description:'',...this.pickerModel==='fast'&&{efforts:['low'],defaultEffort:'low'}},
      {value:'plain',displayName:'Plain',description:'',...this.pickerModel==='plain'&&{efforts:[]}},
    ]
    return [generic]

  }
  if(picker){
    Agent.prototype.setModel=async function(model){
      if(agent==='opencode'&&this.summary){
        trace({action:'effort-start',agent,model})
        while(existsSync(join(dir,'segurar-effort-'+model))&&!existsSync(join(dir,'liberar-effort-'+model)))await delay(20)
        if(existsSync(join(dir,'falhar-effort-'+model)))throw Error('Esforço indisponível para '+model)
        trace({action:'effort-end',agent,model})
      }
      this.pickerModel=model
    }
    Agent.prototype.setEffort=async function(effort){
      if(existsSync(join(dir,'picker-reject-effort')))throw Error('O modelo rejeitou o esforço escolhido')
      this.pickerEffort=effort
    }
  }
  Agent.prototype.history=async thread=>{
    if(!existsSync(join(dir,'comprovante-disponivel')))return []
    const log=readFileSync(join(dir,'agent-transport.jsonl'),'utf8').trim().split('\n').map(line=>JSON.parse(line))
    return log.filter(r=>r.thread===thread && r.action==='send').map((r,index)=>({
      id:r.turnId??'recebida-'+index,status:'completed',items:[{type:'userMessage',content:[{text:r.text}]}],
    }))
  }
  if(nativeCommands){
    Agent.prototype.runCommand=async function(thread,content){
      const turnId=randomUUID(),at=Date.now()
      trace({action:'nativeCommand',thread,agent,text:content.text,turnId})
      if(content.text.startsWith('/review ')){
        const file=content.text.slice('/review '.length)
        const event=(kind,data)=>this.emit({kind,threadId:thread,turnId,at,...data})
        event('started',{})
        event('item',{item:{kind:'text',itemId:randomUUID(),text:`Revisão de ${file} concluída`,streaming:false,at}})
        event('completed',{status:'completed',durationMs:1})
        return turnId
      }
      return this.send(thread,content)
    }
  }
  Agent.prototype.close=function(){clearInterval(this.commandTicker)}
  Agent.prototype.sendReviewed=async function(thread,text){
    if(existsSync(join(dir,'segurar-entrega'))){
      while(!existsSync(join(dir,'liberar-entrega')))await delay(20)
    }
    const accepted=await this.send(thread,{text})
    if(existsSync(join(dir,'perder-recibo')))throw Error('Recibo indisponível no ensaio')
    return accepted
  }
  Agent.prototype.send=async function(threadId,content){
    const turnId=randomUUID(),at=Date.now()
    trace({action:this.summary?'summary':'send',agent,thread:threadId,turnId,text:content.text,model:this.pickerModel,effort:this.pickerEffort})
    if(picker&&content.text.startsWith('Mirai handoff ')){
      if(existsSync(join(dir,'picker-context')))throw new ProviderRejected('Contexto rejeitado pelo destino','context')
      if(existsSync(join(dir,'picker-pause-delivery'))){
        while(!existsSync(join(dir,'picker-release-delivery')))await delay(20)
      }
    }
    if(!this.summary&&agent==='claude'&&scriptedNaming(this,threadId,turnId,content.text))return turnId
    if(!this.summary&&agent==='claude'&&!content.text.startsWith('Mirai handoff ')&&!content.text.startsWith('AUTOR ')&&!content.text.startsWith('AGUARDAR ')&&!content.text.startsWith('Objetivo: ')&&!['retornar','nova referência autorizada'].includes(content.text))
      return original.call(this,threadId,content)
    if(picker&&this.summary&&existsSync(join(dir,'picker-quota'))){
      this.emit({kind:'completed',threadId,turnId,at,durationMs:1,status:'failed',rejection:'quota',text:'Quota relatada pela origem'})
      return turnId
    }
    if(picker&&content.text.startsWith('Mirai handoff ')&&existsSync(join(dir,'picker-drop-receipt'))){
      this.emit({kind:'disconnected',threadId,text:'Conexão interrompida'})
      return turnId
    }
    this.emit({kind:'started',threadId,turnId,at})
    const end=()=>this.emit({kind:'completed',threadId,turnId,at:Date.now(),durationMs:1,status:'completed'})
    if(content.text==='AGUARDAR TURNO'){
      const release=setInterval(()=>{if(existsSync(join(dir,'terminar-turno'))){clearInterval(release);end()}},25)
      return turnId
    }
    if(content.text==='AGUARDAR FERRAMENTA'){
      void this.permissions.ask(turnId,{kind:'approval',tool:'Write',input:{path:'notas'},grantable:false}).then(end)
      return turnId
    }
    if(content.text==='AGUARDAR FORMULÁRIO ACP'){
      const questions=[{question:'Formato',options:[{label:'JSON'},{label:'Texto'}],multiSelect:false,required:true},
        {question:'Sufixo',options:[],multiSelect:false,required:false}]
      void this.permissions.ask(turnId,{kind:'question',tool:'AskUserQuestion',input:{},questions}).then(answer=>{
        trace({action:'formAnswer',thread:threadId,turnId,answers:answer.answers})
        end()
      })
      return turnId
    }
    if(this.summary && existsSync(join(dir,'segurar-resumo'))){
      while(!existsSync(join(dir,'liberar-resumo')))await delay(20)
    }
    // Use only the records the service actually includes in the summary request.
    const context=this.summary?JSON.parse(content.text):null
    const text=context?.blocks?JSON.stringify({message:'Comparação das versões',proposals:context.blocks.map((block,index)=>({
      index,mine:block.mine,incoming:block.incoming,reason:'Preservar ambos os trechos',result:block.mine+block.incoming
    }))}):this.summary?context.map(record=>record.text).join('\n'):
      content.text.startsWith('Objetivo: ')?'Resultados: 17 divergências localizadas.\nPendências: revisar as três linhas duplicadas.':
      content.text==='AUTOR literal'?'Atividade arquivada':content.text.startsWith('AUTOR ')?'Resposta de '+content.text.slice(6):'Recebi '+content.text
    this.emit({kind:'item',threadId,turnId,item:{kind:'text',itemId:randomUUID(),text,streaming:false,at}})
    end()
    return turnId
  }
}
}
process.env.MIRAI_WORKSPACE_ROOT = join(dir, 'activities')
if (process.platform === 'win32') {
  delete process.env.SHELL
  process.env.PROMPT = 'MIRAI$G$S'
} else {
  process.env.SHELL = '/bin/sh'
  process.env.PS1 = 'MIRAI> '
}
const env = { environmentId: process.env.MIRAI_FIXTURE_ENVIRONMENT??'test' }
const store = new Store(join(dir, 'mirai.sqlite'), env.environmentId)
const restored=process.env.MIRAI_FIXTURE_RESTART==='1'?store.events(0).find(event=>event.kind==='workspace.created'):undefined
const activity = restored??await dispatch(store, command('workspace.create', env, {
  title:env.environmentId==='secondary'?'Outro ambiente':'Desktop test',selection:[],accessMode:'full-access',
}))
if(env.environmentId!=='secondary' && !process.env.MIRAI_FIXTURE_HOME)await dispatch(store, command('navigation.select', activity.target))
if(mode==='setup-history'){
  const session=store.events(0).find(event=>event.kind==='workspace.created').payload.initialSession
  store.append(command('chat.send',session),'chat.message',{role:'user',text:'Histórico guardado antes da remoção'})
}
store.close()
const agents=scripted?{...providerRegistry(),offline:undefined,checkInstallation:undefined,copilot:(cwd,emit,permissions)=>
  new Copilot(cwd,emit,permissions),
  opencode:(cwd,emit,permissions)=>new OpenCode(cwd,emit,permissions),
  codex:(cwd,emit,permissions)=>new Codex(cwd,emit,permissions),
  claude:(cwd,emit,permissions)=>new Claude(cwd,emit,permissions),
}:controlledAgents(mode==='offline',mode==='picker-acp')
if(nativeCommands){
  const configured=async()=>[{name:'fixture-docs',state:'configured',origin:'stdio',tools:[]}]
  const mcp=async()=>({servers:await configured(),profileOnly:false})
  agents.offline={copilot:{mcp,offersMcpCommand:true},opencode:{mcp},antigravity:{mcp}}
}
if(setup)agents.checkInstallation=async id=>{
  if(!existsSync(join(dir,'agent-present-'+id)))throw appError('agentUnavailableDetail',id,id)
}
const agentStatus=id=>join(dir,'agent-status-'+id)
const fixtureProgram=(environment,id,behavior,...args)=>({
  binary:process.execPath,command:process.execPath,cwd:environment.cwd,processCwd:environment.cwd,
  prefix:[resolve('apps/service/test/fixtures/inventory-cli.cjs'),id,behavior,...args],
  env:{...process.env,HOME:dir,USERPROFILE:dir,COPILOT_PROVIDER_BASE_URL:undefined},fromWindows:false,
})
const close=await serve(env.environmentId,dir,agents,
  usageFixtures(dir,mode),{
    async inspect(id,environment){
      while(picker&&existsSync(join(dir,'segurar-deteccao-'+id)))await delay(25)
      while(setup&&existsSync(join(dir,'agent-detect-pause')))await delay(25)
      if(mode==='setup-protocols')return inspectAgent(id,environment,async()=>fixtureProgram(environment,id,'signed-out'))
      const path=agentStatus(id)
      if((setup||picker)&&existsSync(path))return {id,status:readFileSync(path,'utf8')}
      const status=!setup||existsSync(join(dir,'agent-present-'+id))?'ready':'missing'
      return {id,status,...picker&&status==='ready'?{version:'1.0.0',catalogIdentity:`picker-${id}-${id==='claude'?catalogProfile():'original'}`}:{}}
    },
    async resolveLogin(id,cwd){
      return fixtureProgram({cwd},id,'desktop-login',join(dir,'agent-login.log'),agentStatus(id))
    },
  })
if(!close)throw Error('Fixture service already running')
async function quit(){
  try{await close();process.exit(0)}catch(error){console.error(error);process.exit(1)}
}
process.on('message',message=>{if(message?.action==='quit')void quit()})
process.once('disconnect',()=>void quit())
if(process.connected)process.send({ ready: true, scope: activity.target })
else await quit()
