import {SidebarResizer} from '../SidebarResizer'
import type {EffortLevel} from '@mirai/contracts'
import {EffortOptions} from '../chat/ModelCatalogPanel'
import {useRef, useState} from 'react'
import {SegmentedControl, Toolbar, Disclosure, RailAction, AnchoredPanel, Button, IconButton} from './index'
import {t} from '../settings/text'
import {locale} from '../settings/locale'

export default {title:'Ações'}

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
  const [filtered,filter]=useState(false)
  const [favorite,toggleFavorite]=useState(false)
  const en=locale()==='en'
  return <div className="stack">
    <div className="actions">
      <Button variant="primary">{en?'Save':'Salvar'}</Button>
      <Button>{t('cancel')}</Button>
      <Button variant="danger">{en?'Delete':'Excluir'}</Button>
      <Button variant="ghost">{en?'More':'Mais'}</Button>
      <Button variant="link">{en?'Learn more':'Saiba mais'}</Button>
    </div>
    <div className="actions" data-action-surface="highlight" style={{background:'var(--hover)'}}>
      <span>{en?'Highlighted row':'Linha realçada'}</span>
      <IconButton icon="refresh" label={t('refresh')}/>
      <IconButton variant="danger" icon="stop" label={en?'Stop':'Encerrar'}/>
      <IconButton icon="search" label={t('searchFiles')} disabled/>
    </div>
    <div className="actions" data-density="compact">
      <IconButton variant="accent" icon="add" label={t('newActivity')}/>
      <IconButton variant="overlay" icon="x" label={t('remove')}/>
      <IconButton variant="danger" icon="stop" label={en?'Stop':'Encerrar'}/>
      <IconButton variant="favorite" aria-pressed={favorite} label={en?'Favorite':'Favorito'} onClick={()=>toggleFavorite(!favorite)}/>
      <Button variant="overlay" size="sm">{t('goToEnd')}</Button>
      <Button variant="external">{en?'Release notes':'Notas da versão'}</Button>
    </div>
    <div data-density="header">
      <Button variant="filter" availability="available" aria-pressed={filtered} onClick={()=>filter(!filtered)}>
        {en?'Available':'Disponível'}
      </Button>
      <Button variant="filter" availability="unavailable" aria-pressed={false} disabled>{en?'Unavailable':'Indisponível'}</Button>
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
