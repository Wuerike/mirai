import {NewTabMenu} from './NewTabMenu'
import {UnsavedDialog} from '../files/UnsavedDialog'
import {tabKey, type WorkspaceTab} from '@mirai/contracts'
import {WindowTitleBar} from '../WindowTitleBar'
import {TabRecoveryNotice} from './TabRecoveryNotice'
import {WorkspaceTabs, tabButtonId, tabPanelId} from './WorkspaceTabs'
import {useState} from 'react'
import {Icon} from '../Icon'
import {RecoveryLayer, Button, IconButton, MenuButton, MenuItem, EmptyState, Notice} from '../ui'
import {locale} from '../settings/locale'
import {t} from '../settings/text'

export default {title:'Composições'}

const files=['README.md','index.ts'].map(path=>({kind:'file',path,target:{environmentId:'demo'}} as const))
const manyFiles=['src/App.tsx','src/index.ts','ui/Icon.tsx','ui/Popover.tsx','ui/Button.tsx','ui/Dialog.tsx',
  'ui/Menu.tsx','ui/Textarea.tsx','ui/Input.tsx','tabs/WorkspaceTabs.tsx','tabs/TabOverflowMenu.tsx',
  'tabs/WorkspacePane.tsx','tabs/useTabDrag.ts','tabs/useTabStrips.ts','styles/shell.css',
  'styles/base.css','styles/tokens.css','scripts/build-node.mjs','package.json','tsconfig.json']
  .map(path=>({...files[0],path}))

export function Trabalho(){
  const en=locale()==='en'
  const [navigation,toggleNavigation]=useState(true)
  const [tabs,setTabs]=useState<WorkspaceTab[]>(files)
  const [selected,select]=useState<string|null>(tabKey(files[0]))
  const [panel,toggle]=useState(true)
  const [pending,load]=useState(false)
  const current=tabs.find(file=>tabKey(file)===selected&&file.kind==='file')
  function open(file:WorkspaceTab){
    const key=tabKey(file)
    if(!tabs.some(tab=>tabKey(tab)===key))setTabs([...tabs,file])
    select(key)
  }
  function close(key:string){
    const remaining=tabs.filter(tab=>tabKey(tab)!==key)
    setTabs(remaining)
    if(selected===key)select(remaining.length?tabKey(remaining[0]):null)
  }
  return <>
  <WindowTitleBar resetLayout={()=>{toggleNavigation(true);toggle(true)}} navigationVisible={navigation} toggleNavigation={()=>toggleNavigation(!navigation)}
    explorerVisible={panel} toggleExplorer={()=>toggle(!panel)}/>
  <div style={{display:'flex',minHeight:340,flexWrap:'wrap',gap:'var(--space-2)',background:'var(--rail)'}}>
    <nav id="workspace-navigation" hidden={!navigation} className="stack" aria-label={t('searchFiles')} style={{alignContent:'start',padding:'var(--space-4)',background:'var(--side)'}}>
      {files.map(file=><Button key={file.path} variant="ghost" aria-pressed={file===current} onClick={()=>open(file)}>{file.path}</Button>)}
      <Button variant="ghost" onClick={()=>open({...files[0],path:en?'workspace-navigation-and-keyboard-shortcuts.md':'navegacao-e-atalhos-da-area-de-trabalho.md'})}>
        {en?'Long file name':'Nome longo'}
      </Button>
      <Button data-open-many onClick={()=>{setTabs(manyFiles);select(tabKey(manyFiles[9]))}}>
        {en?'Open 20 tabs':'Abrir 20 abas'}
      </Button>
    </nav>
    <div className="workspace-panes" style={{flex:'1 1 260px'}}>
      <WorkspaceTabs group={{id:'primary',keys:tabs.map(tabKey),selected}} tabs={tabs}
        area="auto" label={en?'Open files':'Arquivos abertos'} focused focus={()=>{}} sessions={[]}
        editable={false} open={open} close={close} saved={()=>{}} drag={()=>{}}>
        <MenuButton label={t('newTab')} className="icon-button" role="menu" button={<Icon name="add"/>}>
          {dismiss=>files.map(file=><MenuItem key={file.path} onClick={()=>{dismiss();open(file)}}>{file.path}</MenuItem>)}
        </MenuButton>
      </WorkspaceTabs>
      {current?.kind==='file'?<section className="workspace-pane-content" role="tabpanel" id={tabPanelId(tabKey(current))} aria-labelledby={tabButtonId(tabKey(current))}>
        <pre style={{whiteSpace:'pre-wrap',padding:'var(--space-4)'}}>{current.path==='README.md'?'# Mirai':'export const version = 1'}</pre>
      </section>:<div className="workspace-pane-content"><EmptyState title={en?'No open files':'Nenhum arquivo aberto'}>{en?'Select a file.':'Selecione um arquivo.'}</EmptyState></div>}
    </div>
    <aside id="workspace-explorer" hidden={!panel} style={{resize:'horizontal',overflow:'auto',width:260,maxWidth:'100%',background:'var(--explorer-bg)',padding:'var(--space-4)'}}>
      <div className="actions"><strong>Git</strong><IconButton size="xs" icon="refresh" label={t('refresh')} loading={pending}
        onClick={()=>{load(true);setTimeout(()=>load(false),900)}}/></div>
      {pending?<p role="status">{en?'Checking changes…':'Verificando alterações…'}</p>:
        <Notice role="alert" tone="error" title={en?'Repository unavailable':'Repositório indisponível'}>{en?'Check the folder path.':'Confira o caminho da pasta.'}</Notice>}
    </aside>
  </div>
  </>
}

export function RecuperacaoDeAbas(){
  const [step,change]=useState(0)
  const key=tabKey(files[0])
  const tabs=step===1 || step===3 ? files.slice(1) : files
  return <div className="workspace-panes" style={{height:360}}>
    <WorkspaceTabs group={{id:'primary',keys:tabs.map(tabKey),selected:tabKey(files[1])}} tabs={tabs}
      area="auto" label={t('activityTabs')} focused focus={()=>{}} sessions={[]} editable={false}
      open={()=>{}} close={()=>change(1)} saved={()=>{}} drag={()=>{}}
    >
      <TabRecoveryNotice actions={{connected:true,accept:()=>change(0),retry:async()=>{
        await new Promise(resolve=>setTimeout(resolve,400))
        change(step+1)
      },
        issues:step===1 || step===2 ? [{id:1,key,tab:files[0],intent:'closeTab',operation:'tabs.save',
          cause:'serviceDisconnected',outcome:step===1?'unknown':'confirmedOpen',
          attempts:[{operation:'tabs.read',result:'ok'},{operation:'tabs.save',result:'failed'},
            {operation:'tabs.read',result:step===1?'failed':'ok'}]}] : []}}/>
    </WorkspaceTabs>
    <div className="workspace-pane-content">
      <Button onClick={()=>change(1)}>{locale()==='en'?'Simulate close failure':'Simular falha ao fechar'}</Button>
    </div>
  </div>
}

export function EdicaoDeAbas(){
  const [asking,ask]=useState(false)
  const tab:WorkspaceTab={kind:'terminal',terminalId:'demo',name:'Build',path:'demo',target:files[0].target}
  return <div className="workspace-panes" style={{height:400}}>
    <WorkspaceTabs group={{id:'primary',keys:[tabKey(tab)],selected:tabKey(tab)}} tabs={[tab]}
      area="auto" label={t('activityTabs')} focused focus={()=>{}} sessions={[]} editable
      open={()=>{}} close={()=>{}} saved={()=>{}} drag={()=>{}}/>
    <div className="workspace-pane-content">
      <Button onClick={()=>ask(true)}>{locale()==='en'?'Simulate draft read failure':'Simular falha na leitura do rascunho'}</Button>
    </div>
    {asking&&<UnsavedDialog file={files[0]} onClose={()=>ask(false)} onSaved={()=>ask(false)} onDone={()=>ask(false)}/>}
  </div>
}

export function RecuperacaoDePaineis(){
  const [step,change]=useState(0)
  const listing=step===3
  return <div className="workspace-panes" style={{height:410}}>
    <WorkspaceTabs group={{id:'primary',keys:files.map(tabKey),selected:tabKey(files[0])}} tabs={files}
      area="auto" label={t('activityTabs')} focused focus={()=>{}} sessions={[]} editable={false}
      open={()=>{}} close={()=>{}} saved={()=>{}} drag={()=>{}}
      recovery={{connected:true,accept:()=>change(0),retry:async()=>change(step===1?2:0),
        issues:step ? [{id:step,intent:listing?'loadDrafts':'moveTab',operation:listing?'draft.list':'tabs.save',
          cause:'serviceDisconnected',outcome:step===2?'unchanged':'unknown',retryLayout:step===2,
          attempts:listing?[{operation:'draft.list',result:'failed'}]:[{operation:'tabs.read',result:'ok'},
            {operation:'tabs.save',result:'failed'},{operation:'tabs.read',result:step===1?'failed':'ok'}]}]:[]}}/>
    <div className="workspace-pane-content">
      <Button onClick={()=>change(1)}>{locale()==='en'?'Simulate move failure':'Simular falha ao mover'}</Button>
      <Button onClick={()=>change(3)}>{locale()==='en'?'Simulate draft list failure':'Simular falha ao listar rascunhos'}</Button>
    </div>
  </div>
}

export function RecuperacaoNovaAba(){
  const target={environmentId:'demo',workspaceId:'sample'}
  const [pending,show]=useState<WorkspaceTab>()
  return <div style={{position:"relative"}}><RecoveryLayer><div className="workspace-panes" style={{height:450}}>
    <WorkspaceTabs group={{id:'primary',keys:files.map(tabKey),selected:tabKey(files[0])}} tabs={files}
      area="auto" label={t('activityTabs')} focused focus={()=>{}} sessions={[]} editable={false}
      open={()=>{}} close={()=>{}} saved={()=>{}} drag={()=>{}}
      recovery={{connected:true,retry:async()=>show(undefined),accept:()=>show(undefined),
        issues:pending?[{id:1,intent:'openTab',key:tabKey(pending),tab:pending,operation:'tabs.save',
          outcome:'confirmedClosed',cause:'EBUSY',attempts:[{operation:'tabs.save',result:'failed'},{operation:'tabs.read',result:'ok'}]}]:[]}}>
      <NewTabMenu activity={target} resourceTarget={target} tabs={files} open={show}/>
    </WorkspaceTabs>
    <div className="workspace-pane-content"/>
  </div></RecoveryLayer></div>
}
