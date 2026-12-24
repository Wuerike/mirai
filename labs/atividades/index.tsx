import { useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Button, Check, Dialog, DialogFooter, IconButton, Input, RailAction, Select } from '../../apps/ui/src/ui'
import { Icon } from '../../apps/ui/src/Icon'
import logo from '../../apps/ui/public/mirai.svg'
import '../../apps/ui/src/styles/tokens.css'
import '../../apps/ui/src/styles/base.css'
import '../../apps/ui/src/styles/shell.css'
import './lab.css'

const themes = {
  dark:'Midori escura', light:'Midori clara', 'sumire-dark':'Sumire escura',
  'sumire-light':'Sumire clara', 'sakura-dark':'Sakura escura', 'sakura-light':'Sakura clara',
}
const styles = {
  group: ['Bloco contínuo', 'Une a atividade e suas sessões.'],
  'group-solid': ['Bloco + fundo sólido', 'Une o grupo e destaca o título.'],
  stripe: ['Faixa lateral', 'Reforça o fundo e a borda.'],
  folder: ['Pasta em cor', 'Destaca só o ícone e o título.'],
  frame: ['Contorno', 'Delimita o grupo sem preencher.'],
  solid: ['Fundo sólido', 'Inverte as cores do cabeçalho.'],
  focus: ['Segundo plano', 'Amplia o título e suaviza a lista.'],
  original: ['Atual', 'Mantém o destaque do Mirai.'],
}
const positions = {
  list: ['Na lista', 'Mantém a ordem original.'],
  first: ['No topo', 'Move a atividade para o início da lista.'],
  pinned: ['Fixa', 'Mantém a atividade visível ao rolar a lista.'],
}
type Style = keyof typeof styles
type Position = keyof typeof positions
type Proposal = {style:Style; position:Position}
const baseline:Proposal = {style:'original',position:'list'}
const initial:Proposal = {style:'group-solid',position:'list'}
const describe = ({style,position}:Proposal) => `${styles[style][0]} · ${positions[position][0]}`

type Activity = {id:number; title:string; code:string; sessions:string[]}
const examples:Activity[] = [
  ['API de pagamentos','PAY-284','Validar o webhook','Cobrir estornos'],
  ['Busca no histórico','','Indexar conversas','Ajustar filtros','Testar a busca'],
  ['Navegação do Mirai','MIR-127','Revisar a hierarquia','Explorar destaques','Testar com teclado'],
  ['Integração com Git','','Detectar alterações','Atualizar o diff'],
  ['Aplicativo de notas','','Sincronizar rascunhos'],
  ['Revisão de acessibilidade','UI-86','Conferir contraste','Revisar foco','Testar leitor de tela','Verificar atalhos'],
  ['Documentação','','Atualizar exemplos'],
  ['Sincronização de preferências entre dispositivos','MIR-105','Comparar versões','Resolver conflitos'],
  ['Ambiente local','','Atualizar dependências'],
  ['Editor de arquivos','','Reabrir abas','Conferir atalhos'],
  ['Notificações','','Agrupar alertas'],
  ['Testes de integração','QA-35','Executar cenários'],
  ['Importação de projetos','','Ler configurações'],
  ['Pesquisa de comandos','','Ordenar resultados'],
  ['Página de boas-vindas','','Rever textos'],
  ['Atalhos globais','','Mapear conflitos'],
  ['Atualizações automáticas','','Validar instalação'],
].map(([title,code,...sessions],id)=>({title,code,sessions,id}))

type Selection = {id:number; expanded:boolean; session:number}
const start:Selection = {id:2,expanded:true,session:1}
type Edit = {item:Activity; session?:number; settings?:boolean; create?:boolean}
type Model = {
  items:Activity[]; current:Selection; select:(value:Selection)=>void
  edit:(value:Edit)=>void; change:(item:Activity)=>void
}

function Editor({draft,close,save}:{draft:Edit;close:()=>void;save:(item:Activity)=>void}){
  const {item,session,create,settings}=draft
  const [name,setName]=useState(session===undefined?item.title:item.sessions[session])
  const [code,setCode]=useState(item.code)
  const title=create?'Nova atividade':settings?'Configurar atividade':session===undefined?'Renomear atividade':'Renomear sessão'
  return <Dialog label={title} onClose={close}>
    <form className="lab-form" onSubmit={event=>{
      event.preventDefault()
      if(!name.trim())return
      save(session===undefined ? {...item,title:name.trim(),code:code.trim()} :
        {...item,sessions:item.sessions.map((s,i)=>i===session?name.trim():s)})
    }}>
      <h2>{title}</h2>
      <label htmlFor="name">Nome<Input id="name" required value={name} onChange={e=>setName(e.target.value)}/></label>
      {(settings||create)&&<label htmlFor="code">Identificador opcional<Input id="code" value={code} onChange={e=>setCode(e.target.value)}/></label>}
      <DialogFooter>
        <Button onClick={close}>Cancelar</Button>
        <Button type="submit" disabled={!name.trim()} variant="primary">{create?'Adicionar':'Salvar'}</Button>
      </DialogFooter>
    </form>
  </Dialog>
}

function Sidebar({label,proposal,model}:{label:string;proposal:Proposal;model:Model}){
  const {items,current,select,edit,change}=model
  const {style,position}=proposal
  const list=useRef<HTMLElement>(null)
  const ordered=position==='list'?items:[items[current.id],...items.filter(a=>a.id!==current.id)]
  useLayoutEffect(()=>{
    const nav=list.current
    const group=nav?.querySelector<HTMLElement>('.is-open')
    if(!nav||!group)return
    if(position!=='list'){nav.scrollTop=0;return}
    const top=group.getBoundingClientRect().top-nav.getBoundingClientRect().top
    if(top<58||top+group.offsetHeight>nav.clientHeight)
      nav.scrollTop+=top-Math.max(58,(nav.clientHeight-group.offsetHeight)/2)
  },[current,position,style])

  return <aside className="sidebar" aria-label={label} data-look={style} data-position={position}>
    <div className="activity-rail" inert>
      <button type="button" className="rail-brand"><img src={logo} width="28" height="28" alt="Mirai"/></button>
      {(['tasks','project','archive','settings'] as const).map(icon=>
        <RailAction key={icon} label={icon} icon={icon} current={icon==='tasks'} onClick={()=>{}}/>)}
    </div>
    <div className="sidebar-panel"><nav ref={list} aria-label={`Atividades · ${label}`}>
      <section className="nav-group">
        <div className="nav-heading"><h2>Atividades</h2>
          <IconButton icon="add" data-nav-add size="xs" label="Nova atividade" onClick={()=>edit({
            create:true,item:{id:items.length,title:'',code:'',sessions:['Nova sessão']},
          })}/>
        </div>
        {ordered.map(item=>{
          const {title,code,id,sessions}=item
          const active=current.id===id
          const expanded=active&&current.expanded
          function open(value:boolean){select({id,expanded:value,session:active?current.session:0})}
          return <div key={id} className={active&&position!=='list'?'spot':undefined}>
          <div className={active?'nav-activity is-open':'nav-activity'}>
            <div className="nav-activity-row">
              <button type="button" className="nav-activity-link" title={title}
                aria-current={active?'page':undefined} aria-expanded={expanded}
                onClick={()=>open(!expanded)} onKeyDown={e=>{
                  if(e.key==='ArrowRight'&&!expanded){e.preventDefault();open(true)}
                  if(e.key==='ArrowLeft'&&expanded){e.preventDefault();open(false)}
                }}>
                <Icon name={expanded?'folderOpen':'folder'}/>
                <span className="nav-activity-title">{active&&style==='focus'?<span className="long-title">{title}</span>:title}{code&&<small>{code}</small>}</span>
              </button>
              <div className="nav-activity-tools">
                <IconButton icon="edit" label={`Renomear ${title}`} onClick={()=>edit({item})}/>
                <IconButton icon="settings" label={`Configurar ${title}`} onClick={()=>edit({item,settings:true})}/>
              </div>
            </div>
            {expanded&&<div className="nav-sessions">
              {sessions.map((name,i)=><div className="session-row" key={i}>
                <button type="button" className="nav-session" title={name} aria-current={current.session===i?'page':undefined}
                  onClick={()=>select({...current,session:i})}>
                  <Icon name="chat"/><span className="nav-session-title">{name}</span>
                </button>
                <div className="session-row-tools">
                  <IconButton icon="edit" label={`Renomear ${name}`} onClick={()=>edit({item,session:i})}/>
                  <IconButton icon="stop" label={`Encerrar ${name}`} onClick={()=>{
                    change({...item,sessions:sessions.filter((_,j)=>j!==i)})
                    select({...current,session:Math.max(0,Math.min(sessions.length-2,current.session-Number(i<current.session)))})
                  }}/>
                </div>
              </div>)}
            </div>}
          </div>
          {active&&position!=='list'&&<h3>Outras atividades</h3>}
          </div>
        })}
      </section>
    </nav></div>
  </aside>
}

function Lab(){
  const [theme,setTheme]=useState<keyof typeof themes>('dark')
  const comparison=useRef<HTMLDivElement>(null)
  const [limit,setLimit]=useState(560)
  const [requested,setWidth]=useState(400)
  const width=Math.min(limit,requested)
  useLayoutEffect(()=>{
    const area=comparison.current
    if(!area)return
    const observer=new ResizeObserver(([entry])=>{
      const css=getComputedStyle(area)
      const available=css.flexDirection==='row'?(entry.contentRect.width-parseFloat(css.gap))/2:entry.contentRect.width
      const max=available-parseFloat(css.getPropertyValue('--rail-w'))
      setLimit(Math.max(220,Math.min(560,Math.floor(max/10)*10)))
    })
    observer.observe(area)
    return ()=>observer.disconnect()
  },[])
  const [reference,setReference]=useState(baseline)
  const [proposal,setProposal]=useState(initial)
  const [items,setItems]=useState(examples)
  const [current,select]=useState(start)
  const [editing,edit]=useState<Edit>()
  const [copied,setCopied]=useState('')
  const change=(item:Activity)=>setItems(old=>old.with(item.id,item))
  const model={items,current,select,edit,change}
  const summary=[describe(proposal),themes[theme],`${width} px`].join(' · ')
  useLayoutEffect(()=>{document.documentElement.dataset.theme=theme},[theme])
  function reset(){
    setTheme('dark');setWidth(400);setReference(baseline);setProposal(initial)
    setItems(examples);select(start);setCopied('')
    for(const nav of document.querySelectorAll('.sidebar-panel nav'))nav.scrollTop=0
  }
  async function copy(){
    try{
      await navigator.clipboard.writeText(summary)
      setCopied(summary)
      setTimeout(()=>setCopied(''),2000)
    }catch{ window.prompt('Copie a proposta',summary) }
  }
  return <>
    <header className="mast">
      <div className="brand"><img src={logo} alt="" width="29" height="29"/> Mirai <span>/</span> Laboratório</div>
      <div className="actions">
        <Select aria-label="Tema" value={theme} onChange={e=>setTheme(e.target.value as keyof typeof themes)}>
          {Object.entries(themes).map(([key,title])=><option key={key} value={key}>{title}</option>)}
        </Select>
        <IconButton icon="refresh" label="Restaurar laboratório" onClick={reset}/>
        <Button variant="primary" onClick={copy}><Icon name={copied===summary?'check':'copy'}/>
          <span aria-live="polite">{copied===summary?'Copiado':'Copiar proposta'}</span>
        </Button>
      </div>
    </header>
    <main className="bench">
      <div className="intro">
        <h1>Atividade em destaque</h1>
        <p>Abra uma atividade ou selecione uma sessão em qualquer barra. As duas acompanham a seleção.</p>
      </div>
      <div className="work">
        <div className="controls">
          <fieldset className="looks">
            <legend>Destaque</legend>
            {Object.entries(styles).map(([style,[title,hint]])=><label key={style} htmlFor={style}>
              <Check type="radio" name="style" id={style} checked={proposal.style===style}
                onChange={()=>setProposal({...proposal,style:style as Style})}/>
              <span className="sample" data-look={style} aria-hidden="true"><i/><i/><i/><i/></span>
              <span><strong>{title}</strong><small>{hint}</small></span>
              <Icon name="check"/>
            </label>)}
          </fieldset>
          <fieldset className="positions">
            <legend>Posição da atividade</legend>
            <div>{Object.entries(positions).map(([key,[title,hint]])=><label key={key} htmlFor={key} title={hint}>
              <Check type="radio" name="position" id={key} checked={proposal.position===key}
                onChange={()=>setProposal({...proposal,position:key as Position})}/>{title}
            </label>)}</div>
            <small>{positions[proposal.position][1]}</small>
          </fieldset>
          <label className="width-control">Largura do painel <output>{width} px</output>
            <input type="range" min="220" max={limit} step="10" value={width} aria-label="Largura do painel"
              onChange={e=>setWidth(e.target.valueAsNumber)}/>
          </label>
        </div>
        <div ref={comparison} className="comparison" style={{'--width':`${width}px`} as React.CSSProperties}>
          <div className="view reference">
            <div className="caption"><span>A</span><h2>{describe(reference)}</h2>
              {describe(reference)!==describe(baseline)&&<IconButton icon="restore" label="Voltar à versão atual" onClick={()=>setReference(baseline)}/>}
            </div>
            <Sidebar label="Referência" proposal={reference} model={model}/>
          </div>
          <div className="view proposal">
            <div className="caption"><span>B</span><h2 aria-live="polite">{describe(proposal)}</h2>
              <Button size="sm" variant="ghost" title="Usar esta proposta como referência em A"
                disabled={describe(reference)===describe(proposal)} onClick={()=>setReference(proposal)}>
                Usar em A</Button>
            </div>
            <Sidebar label="Proposta" proposal={proposal} model={model}/>
          </div>
        </div>
      </div>
    </main>
    {editing&&<Editor draft={editing} close={()=>edit(undefined)} save={item=>{
      if(editing.create){setItems([...items,item]);select({id:item.id,expanded:true,session:0})}
      else change(item)
      edit(undefined)
    }}/>}
  </>
}

const host=document.getElementById('lab')
if(host)createRoot(host).render(<Lab/>)
