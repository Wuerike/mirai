import { iconFolder, resolveTheme } from '../../../../packages/contracts/src/themes'
import {AgentPicker} from '../settings/SessionCatalog'
import {DefaultModelCatalog} from '../settings/DefaultModelCatalog'
import {PaneDivider} from '../tabs/PaneDivider'
import {SidebarResizer, ExplorerResizer} from '../SidebarResizer'
import {providerNames,type EffortLevel,type ProviderName} from '@mirai/contracts'
import {modelFailure} from '../chat/modelRecovery'
import {RecoveryLayer} from './Recovery'
import { EffortOptions, ModelCatalogPanel, type PickerSelection } from '../chat/ModelCatalogPanel'
import { Checks } from '../explorer/Checks'
import { ExplorerTabs, type ExplorerTab } from '../explorer/ExplorerTabs'
import { ExplorerSearch } from '../explorer/ExplorerSearch'
import {useRef,useState} from 'react'
import { MiraiMark, LoadingStatus, SegmentedControl, Toolbar, Disclosure, RailAction, AnchoredPanel, MenuOption, MenuItem, Check,Select,Button,IconButton,ConfirmDialog,MenuButton,ContextMenu} from './index'
import {t} from '../settings/text'
import {locale} from '../settings/locale'

export default {title:'Ações'}

export function Comentarios(){
  const en=locale()==='en'
  return <Checks project={()=>{}} refresh={()=>{}} info={{
    pr:{number:12,draft:false,state:'OPEN',title:en?'Update documentation':'Atualizar documentação',url:'https://example.org/pull/12'},
    comments:[
      {kind:'comment',author:'Ana',bot:false,body:en?'Looks good':'Aprovado',url:null},
      {kind:'comment',author:'CI',bot:true,body:en?'Tests passed':'Testes aprovados',url:null},
    ],
  }}/>
}

export function Segmentos(){
  const [layout,setLayout]=useState<'unified'|'split'>('unified')
  const [view,setView]=useState<'rows'|'schema'>('rows')
  const [available,setAvailable]=useState(false)
  const en=locale()==='en'
  return <div className="stack" style={{container:'diff / inline-size'}}>
    <SegmentedControl fit label={t('diffLayout')} value={layout} onChange={setLayout} options={[
      {value:'unified',label:t('unified'),icon:'unified'},{value:'split',label:t('sideBySide'),icon:'split'},
    ]}/>
    <Toolbar wrap label={en?'Query':'Consulta'}>
    <Button variant="primary" onClick={()=>setAvailable(true)}>{t('runQueryAction')}</Button>
    <SegmentedControl wrap label={t('show')} value={view} onChange={setView} options={[
      {value:'rows',label:t('result')},{value:'schema',label:t('schema'),disabled:!available},
    ]}/>
    </Toolbar>
  </div>
}

export function Variantes(){
  const [picked,pick]=useState(false)
  const en=locale()==='en'
  return <div className="stack">
    <div className="actions">
      <Button variant="primary">{en?'Save':'Salvar'}</Button>
      <Button>{t('cancel')}</Button>
      <Button variant="danger">{en?'Delete':'Excluir'}</Button>
      <Button variant="ghost">{en?'More':'Mais'}</Button>
      <Button variant="link">{en?'Learn more':'Saiba mais'}</Button>
    </div>
    <Button variant="option" aria-pressed={picked} onClick={()=>pick(!picked)}>
      <span><strong>README.md</strong><small>{en?'Project overview':'Visão geral do projeto'}</small></span>
    </Button>
    {(['xs','sm','md','lg'] as const).map(size=><div className="actions" key={size}>
      <code>{size}</code>
      <Button size={size}>{t('refresh')}</Button>
      <IconButton size={size} icon="refresh" label={t('refresh')}/>
      <IconButton size={size} icon="search" label={t('searchFiles')} aria-pressed/>
      <IconButton size={size} icon="refresh" label={t('refresh')} loading/>
      <Button size={size} disabled>{t('cancel')}</Button>
      <Button size={size} loading>{en?'Saving':'Salvando'}</Button>
    </div>)}
  </div>
}

export function Explorador(){
  const field=useRef<HTMLInputElement>(null)
  const [query,setQuery]=useState('')
  const [open,setOpen]=useState(false)
  const [status,setStatus]=useState('')
  const [tab,select]=useState<ExplorerTab>('files')
  return <div className="right-sidebar" style={{width:300,maxWidth:'100%',minWidth:238,resize:'horizontal',overflow:'auto',background:'var(--explorer-bg)'}}>
    <ExplorerTabs selected={tab} select={select} changed={124} dot="pending"
      find={()=>{setOpen(true);requestAnimationFrame(()=>field.current?.select())}}
      collapseFolders={()=>setStatus(t('collapseFolders'))}/>
    {tab==='files'&&open&&<ExplorerSearch field={field} query={query} change={setQuery}
      close={()=>{
        setOpen(false)
        setQuery('')
        field.current?.closest('.right-sidebar')?.querySelector<HTMLButtonElement>('.explorer-tab[aria-selected=true]')?.focus()
      }}/>}
    <p role="status">{status}</p>
  </div>
}

export function Confirmacao(){
  const [open,setOpen]=useState(false)
  const [removed,setRemoved]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState<string>()
  const en=locale()==='en'
  const action=en?'Remove project':'Remover projeto'
  function confirm(){
    setBusy(true)
    setTimeout(()=>{
      setBusy(false)
      if(!error)setError(en?'Project in use. Try again.':'Projeto em uso. Tente novamente.')
      else {setOpen(false);setRemoved(true)}
    },800)
  }
  return <>
    <Button variant="danger" disabled={removed} onClick={()=>{setError(undefined);setOpen(true)}}>{action}</Button>
    {open&&<ConfirmDialog title={action+'?'} tone="danger" confirm={action} onClose={()=>setOpen(false)} busy={busy} error={error} onConfirm={confirm}>
      <p>{en?'The files will remain on disk.':'Os arquivos continuarão no disco.'}</p>
    </ConfirmDialog>}
    {removed&&<p role="status">{en?'Project removed':'Projeto removido'}</p>}
  </>
}

export function Menus(){
  const [point,setPoint]=useState<{x:number;y:number}>()
  const [blocked,setBlocked]=useState(false)
  const [limit,setLimit]=useState(10)
  const label=t('moreActions')
  const items=(close:()=>void)=><>
    <MenuItem disabled={blocked} onClick={close}>{t('refresh')}<kbd>F5</kbd></MenuItem>
    <MenuItem disabled>{t('collapseFolders')}</MenuItem>
    <MenuItem disabled={blocked} onClick={close}>{t('searchFiles')}<kbd>Ctrl F</kbd></MenuItem>
  </>
  return <div className="actions">
    <MenuButton role="menu" label={label} button={label}>{items}</MenuButton>
    <Button onClick={e=>{const rect=e.currentTarget.getBoundingClientRect();setPoint({x:rect.left,y:rect.bottom})}}>
      {locale()==='en'?'Context menu':'Menu de contexto'}
    </Button>
    <MenuButton label={locale()==='en'?'Limit':'Limite'} button={String(limit)}>
      {close=>[10,20].map(value=><MenuOption key={value} selected={limit===value} onClick={()=>{setLimit(value);close()}}>{value}</MenuOption>)}
    </MenuButton>
    <label><Check checked={blocked} onChange={event=>setBlocked(event.target.checked)}/>
      {locale()==='en'?'Disable all actions':'Desabilitar todas as ações'}
    </label>
    {point&&<ContextMenu {...point} label={label} onClose={()=>setPoint(undefined)}>{items(()=>setPoint(undefined))}</ContextMenu>}
  </div>
}

export function Escolhas(){
  const en=locale()==='en'
  const [enabled,setEnabled]=useState(true)
  const [days,setDays]=useState('15')
  const [scope,setScope]=useState('project')
  return <div className="stack">
    <fieldset className="stack">
      <legend>{en?'Apply to':'Aplicar a'}</legend>
      {['project','all'].map((id,i)=><label key={id}>
        <Check type="radio" name="scope" checked={scope===id} value={id} onChange={()=>setScope(id)}/>
        {(en?['Current project','All projects']:['Projeto atual','Todos os projetos'])[i]}
      </label>)}
    </fieldset>
    <label><Check checked={enabled} onChange={event=>setEnabled(event.target.checked)}/>
      {en?'Enable scheduled cleanup':'Ativar limpeza programada'}
    </label>
    <label>{en?'Days after archiving':'Dias após arquivar'}
      <Select value={days} disabled={!enabled} onChange={event=>setDays(event.target.value)}>
        {[7,15,30].map(n=><option key={n}>{n}</option>)}
      </Select>
    </label>
  </div>
}

const miniDescription=()=>locale()==='en'?'Quick edits, code reviews and small changes across multiple files':'Edições rápidas, revisão de código e pequenas mudanças em vários arquivos'

export function Catalogo(){
  const en=locale()==='en'
  const confirmed:PickerSelection={model:{provider:'codex',value:'mini',displayName:'Mini',description:miniDescription(),
    efforts:['low','medium','high'],defaultEffort:'medium'},effort:'medium'}
  const [selection,select]=useState(confirmed)
  const [checking,setChecking]=useState(true)
  return <div className="conversation-body" style={{maxWidth:800}}>
    <div style={{width:'var(--chat-panel-width)',marginInline:'auto'}}>
      <ModelCatalogPanel checkingAgents={checking} confirmed={confirmed} selection={selection}
        agents={[
          {id:'codex',label:'Codex',state:'ready',models:[confirmed.model]},
          {id:'claude',label:'Claude Code',state:'ready',models:[]},
          {id:'antigravity',label:'Google Antigravity',state:'ready',models:[]},
          {id:'copilot',label:'GitHub Copilot',state:'ready',models:[]},
          ...checking?[]:[{id:'opencode',label:'OpenCode',state:'ready' as const,models:[
            {provider:'opencode',value:'plain',displayName:'Plain',description:'',efforts:[]},
            {provider:'opencode',value:'fast',displayName:'Fast',description:'',efforts:['low' as const],defaultEffort:'low' as const},
          ]}],
        ]}
        onResetSelection={()=>select(confirmed)}
        onSelect={model=>select({model,effort:model.defaultEffort})} onEffort={effort=>select({...selection,effort})}
        onRetry={()=>setChecking(true)}
        action={<Button onClick={()=>setChecking(!checking)}>{checking?(en?'Finish detection':'Concluir detecção'):t('agentSetupDetectAgain')}</Button>}/>
    </div>
  </div>
}

export function CatalogoComFalhas(){
  const providers:ProviderName[]=['antigravity','codex','copilot','opencode']
  const [failed,setFailed]=useState(providers)
  const confirmed:PickerSelection={model:{provider:'codex',value:'mini',displayName:'Mini',description:miniDescription(),efforts:['low','high']}}
  const [selection,select]=useState(confirmed)
  return <div className="conversation-body" style={{maxWidth:800}}>
    <div className="model-catalog-menu" style={{position:'relative'}}>
      <RecoveryLayer localSource>
        <ModelCatalogPanel confirmed={confirmed} selection={selection} initialFilter="all"
          agents={providers.map(id=>{
            const code=id==='codex'?'codexCatalogAuth':id==='copilot'?'EACCES':'serviceDisconnected'
            const issue=failed.includes(id)?modelFailure(id,'chat.models',Object.assign(new Error(),{code})):undefined
            const cached=id==='codex'||id==='copilot'
            return {id,label:providerNames[id],issue,state:issue&&!cached?'error':'ready',
              message:issue?t('defaultModelCatalogError'):undefined,
              models:issue&&!cached?undefined:[{...confirmed.model,provider:id}]}
          })}
          onSelect={model=>select({model})} onEffort={effort=>select({...selection,effort})}
          onResetSelection={()=>select(confirmed)} onRetry={id=>setFailed(previous=>previous.filter(name=>name!==id))}
          action={<Button onClick={()=>setFailed(providers)}>{locale()==='en'?'Simulate failures':'Simular falhas'}</Button>}/>
      </RecoveryLayer>
    </div>
  </div>
}

export function CatalogoDePreferencias(){
  const [agent,setAgent]=useState<ProviderName>('codex')
  const [model,setModel]=useState('default')
  const [effort,setEffort]=useState<EffortLevel>('default')
  const levels:EffortLevel[]=model==='plain'||model==='pending'?[]:['low','medium','high']
  return <div style={{display:'grid',maxWidth:550,height:330}}>
    <AgentPicker current="codex" selected={agent} disabled={false} choose={setAgent}
      options={[{id:'codex',status:'ready'},{id:'claude',status:'login'},{id:'copilot',status:'failed'},{id:'opencode',status:'missing'}]}>
    {agent==='codex'?<DefaultModelCatalog provider="codex" version="1.0.0"  model={model} effort={effort} levels={levels} defaultName="Mini"
      models={[
        {provider:'codex',value:'mini',displayName:'Mini',description:miniDescription()},
        {provider:'codex',value:'plain',displayName:'Plain',description:''},
        {provider:'codex',value:'pending',displayName:'Pending',description:''},
      ]}
      effortStatus={model==='pending'&&<LoadingStatus label={t('defaultReasoningLoading')}/>}
      disabled={false} loading={false} onEffort={setEffort} onModel={value=>{
        setModel(value)
        if(value==='plain'||value==='pending')setEffort('default')
      }}/>:<div className="session-agent-detail">{agent==='claude'?<Button onClick={()=>setAgent('codex')}>{t('agentSignInShort')}</Button>:<p role="status">{t(agent==='copilot'?'agentSetupCheckFailed':'agentSetupMissing')}</p>}</div>}
    </AgentPicker>
  </div>
}

export function ControlesDaConversa(){
  const [expanded,expand]=useState(false)
  const [effort,setEffort]=useState<EffortLevel>('medium')
  const [open,setOpen]=useState(false)
  const en=locale()==='en'
  return <div className="stack" data-density="header">
    <Disclosure turn expanded={expanded} onToggle={()=>expand(!expanded)}><span>{en?'Worked':'Trabalhou'}</span></Disclosure>
    {expanded&&<p>README.md</p>}
    <EffortOptions efforts={['low','medium','high']} selected={effort} onEffort={setEffort}/>
    <div className="tool-line">
      <Disclosure tool expanded={open} onToggle={()=>setOpen(!open)}>
        <span className="tool-verb">{en?'Read':'Leu'}</span><span className="tool-target">README.md</span>
      </Disclosure>
    </div>
    {open&&<pre># Mirai</pre>}
  </div>
}

export function NavegacaoEPainel(){
  const [width,setWidth]=useState(220)
  const [preview,setPreview]=useState<number>()
  const trigger=useRef<HTMLButtonElement>(null)
  const [open,setOpen]=useState(false)
  const [settings,setSettings]=useState(false)
  const [expanded,setExpanded]=useState(true)
  const panel={id:'example-navigation',expanded,toggle:()=>setExpanded(value=>!value)}
  function navigate(toSettings:boolean){setSettings(toSettings);setExpanded(true)}
  function close(){setOpen(false);trigger.current?.focus()}
  return <div>
    <div className="shell" data-nav-collapsed="true" style={{height:280,'--side-width':(preview??width)+'px','--panel-gap':'4px'} as React.CSSProperties}>
      <aside className="sidebar">
        <nav className="activity-rail" aria-label={t('sections')}>
          <RailAction icon="tasks" label={t('activitiesNeedAttention')} current={!settings} panel={panel} badge onClick={()=>navigate(false)}/>
          <RailAction icon="project" label={t('projects')} current={false} panel={panel} disabled onClick={()=>{}}/>
          <RailAction icon="settings" label={t('settings')} current={settings} panel={panel} onClick={()=>navigate(true)}/>
        </nav>
        <div id={panel.id} hidden={!expanded} className="sidebar-panel" data-density="header">
          <div className="nav-heading" style={{margin:0}}><h2>{settings?t('settings'):t('activities')}</h2></div>
        </div>
      </aside>
      {expanded&&<SidebarResizer width={preview??width} available={236} preview={setPreview} resize={setWidth}/>}
    </div>
    <footer className="subscription-footer">
      <Button ref={trigger} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?'example-panel':undefined}
        onClick={()=>setOpen(!open)}>{t('subscriptionUsage')} <span className="usage-chip">Codex <strong>42%</strong></span></Button>
      {open&&<AnchoredPanel id="example-panel" className="subscription-detail" trigger={trigger}
        label={t('subscriptionUsage')} onDismiss={reason=>reason==='outside'?setOpen(false):close()}>
        <header><h2>{t('subscriptionUsage')}</h2><IconButton data-panel-focus icon="close" label={t('close')} onClick={close}/></header>
      </AnchoredPanel>}
    </footer>
  </div>
}

export function Redimensionamento(){
  const [left,setLeft]=useState(400)
  const [right,setRight]=useState(300)
  const spare=732-left-right
  const en=locale()==='en'
  return <div style={{overflowX:'auto'}}>
    <div className="shell with-explorer" style={{width:1236,height:180,'--side-width':left+'px','--explorer-width':right+'px','--panel-gap':'4px'} as React.CSSProperties}>
      <aside className="sidebar"><div className="activity-rail"/><div className="sidebar-panel">{t('activities')} · {left} px</div></aside>
      <SidebarResizer width={left} available={left+spare} resize={setLeft}/>
      <main>{en?'Chat':'Conversa'} · {438+spare} px</main>
      <ExplorerResizer width={right} available={right+spare} resize={setRight}/>
      <aside className="explorer">{en?'Explorer':'Explorador'} · {right} px</aside>
    </div>
  </div>
}

function DividerExample({rows}:{rows:boolean}){
  const [ratio,resize]=useState(.5)
  const [preview,show]=useState<number>()
  const value=preview??ratio
  const tracks='minmax(0,'+value+'fr) 4px minmax(0,'+(1-value)+'fr)'
  const label=locale()==='en'?'Tab':'Aba'
  return <div style={{display:'grid',height:440,background:'var(--rail)',
    gridTemplateColumns:rows?'1fr':tracks,gridTemplateRows:rows?tracks:'1fr'}}>
    <div style={{background:'var(--canvas)'}}>{label} A</div>
    <PaneDivider axis={rows?'rows':'columns'} area={rows?'2 / 1':'1 / 2'} columnLimit={.25}
      ratio={value} preview={show} resize={resize}/>
    <div style={{background:'var(--canvas)'}}>{label} B</div>
  </div>
}

export function Divisores(){
  return <div className="stack"><DividerExample rows={false}/><DividerExample rows/></div>
}

export function Marca(){
  const icons=import.meta.glob<string>('../../../desktop/packaging/icons/*/mirai.png',{eager:true,query:'?url',import:'default'})
  const folder=iconFolder(resolveTheme(document.documentElement.dataset.theme))
  const image=icons[`../../../desktop/packaging/icons/${folder}/mirai.png`]
  const row={display:'flex',alignItems:'center',gap:'var(--space-6)'}
  return <div className="stack">
    <div style={row}>{[22,30,40,48].map(size=><MiraiMark key={size} size={size}/>)}</div>
    <div style={row}>{[16,24,32,64].map(size=>
      <img key={size} src={image} width={size} height={size} alt=""/>)}</div>
  </div>
}

export function AbortarMerge(){
  const [open,show]=useState(false)
  const [aborted,finish]=useState(false)
  return <section data-density="compact">
    <p>{aborted?t('baseCurrent'):t('baseRemaining',1)}</p>
    <Button onClick={()=>{finish(false);show(true)}}>{t('baseAbort')}</Button>
    {open&&<ConfirmDialog title={t('baseAbort')} confirm={t('baseAbort')} tone="danger"
      onClose={()=>show(false)} onConfirm={()=>{show(false);finish(true)}}>
      {t('baseAbortWarning')}
    </ConfirmDialog>}
  </section>
}
