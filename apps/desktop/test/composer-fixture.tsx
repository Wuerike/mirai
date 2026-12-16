import {SessionView} from '../../ui/src/chat/SessionView'
import {Icon} from "../../ui/src/Icon"
import {HandoffStatus,HandoffSummaryReceipt,type HandoffAttempt,type HandoffRecovery} from "../../ui/src/chat/HandoffStatus"
import {PickerHandoffReview} from "../../ui/src/chat/PickerHandoffReview"
import "./picker-fixture.css"
import {ModelCatalogPanel,PickerAgentMark,effortLabel,type CatalogAgent,type PickerSelection} from "../../ui/src/chat/ModelCatalogPanel"
import {modelKey,type PickerModel} from "../../ui/src/chat/pickerRules"
import {saveModelFavorite} from "../../ui/src/settings/modelFavorites"
import {useRef,useState,type ReactNode} from "react"
import {MenuButton} from "../../ui/src/ui/Menu"
import { createRoot, type Root } from 'react-dom/client'
import { sessionKey,type EffortLevel,type Target,type HandoffMode,type SessionViewStatus } from '@mirai/contracts'
import { Composer } from '../../ui/src/chat/Composer'
import type { Session } from '../../ui/src/navigation'

let fixture: Root | undefined

export function mount(targets: Target[], cwd: string) {
  const main = document.getElementById('workspace-main')!
  let area = document.getElementById('composer-fixture')
  if (!area) {
    for (const child of main.children) (child as HTMLElement).hidden = true
    area = document.createElement('div')
    area.id = 'composer-fixture'
    area.style.cssText = 'display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));'
    main.append(area)
  }
  fixture?.unmount()
  fixture = createRoot(area)
  fixture.render(targets.map((target, index) => {
    const key = sessionKey(target)
    const session: Session = {
      key, target, cwd, title: `Sessão ${index + 1}`, provider: 'claude',
      accessMode: 'full-access', events: [], pendingRequests: [], running: false,
      tasks: [], queue: { items: [], paused: false },
    }
    return <section key={key} className="conversation-body">
      <div className="history-scroll">{session.title}</div>
      <Composer session={session} connected canExecute failed={false} onResume={()=>{}}/>
    </section>
  }))
}

function MenuFixture(){
  const [review,setReview]=useState(false)
  const heading=useRef<HTMLHeadingElement>(null)
  const search=useRef<HTMLInputElement>(null)
  const back=()=>{
    setReview(false)
    requestAnimationFrame(()=>search.current?.focus())
  }
  return <>
    <button type="button" id="menu-outside">Fora</button>
    <MenuButton label="Catálogo" button="Escolher" role="dialog" onClose={()=>setReview(false)}
      onEscape={()=>{if(!review)return false;back();return true}}>
      {()=>review?<><h2 ref={heading} tabIndex={-1}>Transferência</h2><button type="button" onClick={back}>Voltar</button></>:
        <><input ref={search} data-menu-focus aria-label="Buscar"/><button type="button" onClick={()=>{
          setReview(true);requestAnimationFrame(()=>heading.current?.focus())
        }}>Prosseguir</button></>}
    </MenuButton>
  </>
}

export function mountMenu(){mountFixture(<MenuFixture/>)}

function mountFixture(content:ReactNode){
  const main=document.getElementById('workspace-main')!
  fixture?.unmount()
  let area=document.getElementById('composer-fixture')
  if(!area){
    for(const child of main.children)(child as HTMLElement).hidden=true
    area=document.createElement('div')
    area.id='composer-fixture'
    main.append(area)
  }
  fixture=createRoot(area)
  fixture.render(content)
}

const opus:PickerModel={provider:'claude',value:'opus',displayName:'Opus 4.6',description:'Tarefas complexas e análise profunda',
  efforts:['max','high','medium','low'],defaultEffort:'high'}
const sonnet:PickerModel={...opus,value:'sonnet',displayName:'Sonnet 4.6',description:'Equilíbrio entre velocidade e qualidade',defaultEffort:'medium'}
const gpt:PickerModel={provider:'codex',value:'gpt',displayName:'GPT-5.4',description:'Programação e mudanças em vários arquivos',
  efforts:['xhigh','high','medium','low'],defaultEffort:'xhigh'}
const catalogModels=[
  opus,sonnet,{...opus,value:'old',displayName:'Opus 4.1',legacy:true},
  gpt,{provider:'codex',value:'old',displayName:'GPT anterior',description:'Modelo anterior',legacy:true},
  {provider:'opencode',value:'mini',displayName:'Open Mini',description:'Modelo sem effort'},
]
const fixtureAgents:CatalogAgent[]=[
  {id:'claude',label:'Claude',state:'ready'},{id:'codex',label:'Codex',state:'ready'},
  {id:'opencode',label:'OpenCode',state:'ready'},{id:'copilot',label:'Copilot',state:'unavailable',message:'Login pendente'},
]
type PickerDemo={width?:number;eight?:boolean;fav?:'ready'|'unavailable';codex?:CatalogAgent['state'];long?:boolean;started?:boolean;outcome?:'summary'|'history'|'delivered'|'resume_failed'}
function demoAgents(options:PickerDemo):CatalogAgent[]{
  const agents=fixtureAgents.map(agent=>({...agent,models:catalogModels.filter(model=>model.provider===agent.id)}))
  if(options.codex){
    const agent=agents[1]
    Object.assign(agent,{state:options.codex,message:'Catálogo offline',models:options.codex==='unavailable'?agent.models:[]})
  }
  if(options.long)agents[1].models.push(...Array.from({length:16},(_,index)=>({...gpt,value:'gpt-'+index,displayName:'GPT-5.4 '+index})))
  if(options.eight)for(const [id,label] of [['gemini','Gemini CLI'],['aider','Aider'],['goose','Goose'],['amp','Amp']]){
    agents.push({id,label,state:'ready',models:[{provider:id,value:'one',displayName:label+' 1',description:''}]})
  }
  return agents
}
const demoHeight=590
function PickerDemo({options}:{options:PickerDemo}){
  const [agents,setAgents]=useState(()=>demoAgents(options))
  const confirmed:PickerSelection={model:opus,effort:'high'}
  const [selection,setSelection]=useState<PickerSelection>(confirmed)
  const [review,setReview]=useState(false)
  const popup=useRef<HTMLDivElement>(null)
  const recovery=useRef<HandoffRecovery['action']|undefined>(undefined)
  const [filter,setFilter]=useState<string>()
  const [retried,setRetried]=useState(false)
  const [mode,setMode]=useState<HandoffMode>()
  const switching=options.started&&selection.model.provider!==confirmed.model.provider
  function back(){
    setReview(false)
    requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('.picker-search input')?.focus())
  }
  const delivered=options.outcome==='delivered'
  const displayed:PickerSelection=delivered?{model:gpt,effort:'xhigh'}:confirmed
  const attempt:HandoffAttempt|undefined=options.outcome&&options.outcome!=='delivered'?{
    id:'attempt-fixture',state:retried?'pending':options.outcome==='resume_failed'?'resume_failed':'rejected',
    source:'claude',configuration:{provider:'codex',model:gpt.value,effort:'xhigh'},
    mode:options.outcome==='history'?'history':'summary',
    phase:options.outcome==='history'?'delivery':'summary',reason:options.outcome==='history'?'context':'quota',
  }:undefined
  function recover(command:HandoffRecovery){
    if(command.action==='retrySummary'){setSelection({model:gpt,effort:'xhigh'});setRetried(true);return}
    recovery.current=command.action
    popup.current?.showPopover()
  }
  const height=options.width===368?575:demoHeight
  return <div className="picker-demo-frame" data-started={options.started||undefined} data-narrow={options.width===368||undefined} style={{width:options.width??872,height}}>
    {options.started&&<header className="picker-demo-shell"><Icon name="panel"/>Painel lateral</header>}
    <section className="conversation-body picker-demo" style={{height}}>
      <header className="session-title-heading"><span><Icon name="chat"/>Sessão de teste</span><small>{options.started?'Sessão iniciada':'Rascunho'}</small></header>
    <div className="history-scroll">
      {options.started&&<div className="picker-demo-history">
        <div className="user-message"><div className="user-bubble">Revise o fluxo de seleção do composer.</div></div>
        <p><strong>Claude Code</strong>Encontrei seletores separados para agente e modelo.</p>
        <div className="user-message"><div className="user-bubble">Quero concentrar agente, modelo e effort em um seletor.</div></div>
        <p><strong>Claude Code</strong>O painel lateral reúne agentes, modelos e níveis de effort.</p>
        <div className="user-message"><div className="user-bubble">Depois de aplicar, mostre provider, modelo e effort em texto.</div></div>
        <p><strong>Claude Code</strong>O botão passa a mostrar a configuração aplicada com os campos separados por pontos.</p>
        {delivered&&<HandoffSummaryReceipt text={'Objetivo: unificar agente, modelo e effort no composer.\n\nDecisões: usar o painel lateral e mostrar provider, modelo e effort em texto após aplicar.\n\nPróximo passo: continuar a revisão do fluxo de troca de agente.'}/>}
        <HandoffStatus attempt={attempt} onRecover={recover}/>
        {retried&&<output aria-label="Destino da nova tentativa">{selection.model.provider} · {selection.model.value} · {selection.effort}</output>}
      </div>}
    </div>
    <form className="chat-composer" onSubmit={event=>event.preventDefault()}>
      <div className="composer-field"><textarea rows={2} placeholder="Escreva uma mensagem, / para comandos ou @ para arquivos…"/></div>
      <div className="composer-bar">
        <MenuButton label="Agente, modelo e esforço" role="dialog" placement="above" menuClassName="model-catalog-menu"
          button={<><PickerAgentMark provider={displayed.model.provider}/><span>{delivered?'Codex':'Claude Code'}</span><span className="picker-dot">·</span><b>{displayed.model.displayName}</b><span className="picker-dot">·</span>
            <span className="picker-trigger-effort">{displayed.effort&&effortLabel(displayed.effort)}</span><Icon name="chevron"/></>} className="composer-chip picker-trigger"
          popupRef={node=>{popup.current=node}} onOpen={()=>{
            const next=recovery.current
            recovery.current=undefined
            setFilter(next==='catalog'?'codex':undefined)
            setSelection(next&&next!=='catalog'?{model:gpt,effort:'xhigh'}:confirmed)
            setReview(!!next&&next!=='catalog')
            setMode(next==='summary'||next==='history'?next:undefined)
          }}
          onEscape={()=>{if(!review)return false;back();return true}}>
          {close=> <><ModelCatalogPanel agents={agents} hidden={review} initialFilter={filter} confirmed={confirmed} selection={selection}
            onSelect={model=>setSelection({model,effort:modelKey(model)===modelKey(opus)?'high':model.defaultEffort})}
            onEffort={effort=>setSelection({...selection,effort})}
            onRetry={provider=>setAgents(items=>items.map(agent=>agent.id===provider?
              {...agent,state:'ready',models:catalogModels.filter(model=>model.provider===provider)}:agent))}
            notice={switching&&<div className="picker-switch-notice"><span aria-hidden="true">⇄</span><div><strong>Trocar de agente requer um handoff</strong><small>Destino · Codex · GPT-5.4</small></div></div>}
            action={<button type="button" className="primary" onClick={()=>{setReview(!!switching);setMode(undefined)}}
              disabled={modelKey(selection.model)===modelKey(opus)&&selection.effort==='high'}>{switching?'Revisar troca':'Aplicar'}</button>}/>
          {review&&<PickerHandoffReview origin={confirmed} review={{id:'fixture',selection,resume:false}} mode={mode}
            onBack={back} onMode={setMode} onConfirm={close}/>}</>}
        </MenuButton>
        <span className="composer-mode"><button type="button" className="composer-chip"><Icon name="shield"/>Padrão<Icon name="chevron"/></button></span>
        <button type="button" className="composer-send" disabled aria-label="Enviar"><Icon name="send"/></button>
      </div>
    </form>
    </section>
  </div>
}

export function mountPicker(options:PickerDemo={}){
  localStorage.removeItem('mirai.modelFavorites')
  if(options.fav==='ready')for(const model of [opus,sonnet,gpt])saveModelFavorite(localStorage,model)
  if(options.fav==='unavailable')saveModelFavorite(localStorage,{...gpt,provider:'copilot'})
  mountFixture(<PickerDemo options={options}/>)
  showPickerFixture()
}

function showPickerFixture(){
  const area=document.getElementById('composer-fixture')
  if(area)area.style.cssText='position:fixed;inset:0 auto auto 0;z-index:999;background:var(--canvas)'
}

export function mountAppliedPicker(target:Target,model:string,modelLabel:string,effort:EffortLevel,connected=true){
  const session:Session={key:sessionKey(target),target,title:'Sessão de teste',provider:'claude',model,modelLabel,effort,
    accessMode:'ask-for-approval',events:[],pendingRequests:[],running:false,tasks:[],queue:{items:[],paused:false}}
  mountFixture(<section className="conversation-body picker-demo picker-applied" style={{width:872,height:170}}>
    <header className="session-title-heading"><span><Icon name="chat"/>Sessão de teste</span><small>Rascunho</small></header>
    <div className="history-scroll"/>
    <Composer session={session} connected={connected} canExecute={connected} failed={false} onResume={()=>{}}/>
  </section>)
  showPickerFixture()
}

function SessionViewFixture({initial,next}:{initial:SessionViewStatus;next?:Partial<SessionViewStatus>}){
  const [status,setStatus]=useState(initial)
  const [action,setAction]=useState('')
  return <div data-fixture-provider={status.provider}>
    <SessionView status={status} onTerminal={async confirmation=>{setAction('terminal:'+confirmation.provider)}} onChat={async()=>{setAction('chat')}}/>
    {next&&<button type="button" id="session-view-next" onClick={()=>setStatus({...status,...next})}>Confirmar troca na fixture</button>}
    <output id="session-view-action">{action}</output>
  </div>
}

export function mountSessionView(status:SessionViewStatus,next?:Partial<SessionViewStatus>){
  if(status.canOpenTerminal)status.confirmation={target:{environmentId:'fixture',workspaceId:'fixture',sessionId:'fixture',conversationId:'fixture'},provider:status.provider}
  mountFixture(<SessionViewFixture initial={status} next={next}/>)
}
