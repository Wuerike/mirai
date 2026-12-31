import {UpdateActionIssue} from '../updates/UpdateActionIssue'
import {UpdateCheckIssue} from '../updates/UpdateCheckIssue'
import {ExportIssue} from '../settings/ExportIssue'
import {ImportIssue} from '../settings/ImportIssue'
import {ConflictIssue as SettingsConflictIssue} from '../settings/ConflictIssue'
import {JsonIssue} from '../settings/JsonIssue'
import {ArchiveDaysIssue} from '../settings/ArchiveDaysIssue'
import {AppearanceIssue} from '../settings/AppearanceIssue'
import {ShortcutIssue,RestoreIssue,PendingShortcutIssue} from '../settings/ShortcutIssue'
import {SessionIssue} from '../settings/SessionIssue'
import {FieldProblem} from '../settings/FieldProblem'
import {SettingsIssue} from '../settings/SettingsIssue'
import {McpToolIssue} from '../chat/panels/McpToolIssue'
import {McpAccessIssue} from '../chat/panels/McpAccessIssue'
import {McpIssue} from '../chat/panels/McpIssue'
import {SkillsIssue} from '../chat/panels/SkillsIssue'
import {StatusIssue} from '../chat/panels/StatusIssue'
import {ResponseIssue} from '../chat/ResponseIssue'
import {HandoffIssue} from '../chat/HandoffIssue'
import {ModelIssue} from '../chat/ModelIssue'
import {ModeIssue} from '../chat/ModeIssue'
import {QueueIssue} from '../chat/QueueIssue'
import {MenuIssue} from '../chat/MenuIssue'
import {AttachmentIssue} from '../chat/AttachmentIssue'
import {ComposerIssue} from '../chat/ComposerIssue'
import {SubagentIssue} from '../chat/SubagentIssue'
import {ToolIssue} from '../chat/rows/ToolIssue'
import {HtmlPreview} from '../chat/RichBlocks'
import {Markdown as RichMarkdown} from '../chat/Markdown'
import {BlockIssue} from '../chat/BlockIssue'
import {TurnEnd} from '../chat/TimelineView'
import {HistoryIssue} from '../chat/HistoryIssue'
import {ChecksIssue} from '../explorer/ChecksIssue'
import {AdviceIssue} from '../chat/AdviceIssue'
import {StashRecovery} from '../files/StashRecovery'
import {ConflictIssue} from '../files/ConflictIssue'
import {BaseIssue} from '../explorer/BaseIssue'
import {DiffIssue} from '../diff/DiffIssue'
import {ChangesIssue} from '../explorer/ChangesIssue'
import {ContentFindIssue,useContentFind} from '../ContentFind'
import {SnippetIssue} from '../files/SnippetIssue'
import {DraftCopyIssue} from '../files/DraftRecovery'
import {SaveAsConflict} from '../files/SaveUntitledDialog'
import {SaveAsIssue} from '../files/SaveAsIssue'
import {QueryIssue} from '../files/QueryIssue'
import {ImageIssue} from '../files/ImageIssue'
import {MarkdownIssue} from '../files/MarkdownIssue'
import {FileIssue} from '../files/FileIssue'
import {TerminalViewIssue} from '../worktrees/TerminalViewIssue'
import {TerminalIssue} from '../worktrees/TerminalIssue'
import {SearchIssue} from '../explorer/SearchIssue'
import {TrashIssue} from '../explorer/TrashIssue'
import {TransferIssue} from '../explorer/TransferIssue'
import {NameIssue} from '../explorer/NameIssue'
import {TreeIssue} from '../explorer/TreeIssue'
import {RootIssue} from '../explorer/RootIssue'
import {DeletionIssue} from '../lifecycle/DeletionIssue'
import {CleanupIssue} from '../lifecycle/CleanupIssue'
import {MemoryIssue} from '../lifecycle/MemoryIssue'
import {ArchiveRecovery} from '../lifecycle/ArchiveRecovery'
import {LifecycleIssue} from '../sessions/LifecycleIssue'
import {ManagementIssue} from '../workspaces/ManagementIssue'
import {ActivityRenameIssue} from '../workspaces/ActivityRename'
import {ActivityFolderState,useFolderRetryFocus} from '../workspaces/ActivityFolderState'
import {folderIssue} from '../workspaces/useActivityFolder'
import {DirectoryAccessIssue} from '../workspaces/DirectoryAccess'
import {WorkspaceCreationIssue} from '../workspaces/WorkspaceCreationIssue'
import {ProjectRemovalIssue} from '../projects/ProjectRemoval'
import {ProjectPullsIssue} from '../projects/ProjectPulls'
import {ProjectSyncIssue} from '../projects/ProjectSyncIssue'
import {ProjectDetailIssue} from '../projects/ProjectDetailIssue'
import {BranchPicker} from '../projects/BranchPicker'
import {ProjectBranchIssue} from '../projects/ProjectReference'
import {GuideFolderIssue} from '../projects/GuideFolderForm'
import {ProjectCatalogIssue} from '../projects/ProjectCatalogIssue'
import {LoginTerminalIssue} from '../settings/AgentSignIn'
import {AgentLoginIssue} from '../settings/AgentLoginIssue'
import {GuideCatalogError} from '../settings/GuideCatalogError'
import {guideCatalogFailure} from '../settings/guideCatalog'
import {GuideAccess} from '../settings/GuideAccess'
import {CatalogFailure} from '../settings/CatalogFailure'
import {catalogFailure} from '../settings/catalogRecovery'
import {DefaultModelCatalog} from '../settings/DefaultModelCatalog'
import {SubscriptionFooter} from '../SubscriptionFooter'
import {ServiceRecoveryNotice} from '../ServiceRecoveryNotice'
import {startupFailure} from '../startup'
import {Home,StartupOffline} from '../Home'
import {reportWindow,clearWindowIssue} from '../windowRecovery'
import { NewTabMenu } from '../tabs/NewTabMenu'
import {CloseDraftIssue,UnsavedDialog} from '../files/UnsavedDialog'
import {ComposerAccess} from '../chat/Composer'
import {tabKey, type AccessMode, type Event, type WorkspaceTab} from '@mirai/contracts'
import {Timeline} from '../chat/TimelineView'
import {WindowTitleBar} from '../WindowTitleBar'
import {Details,TabRecoveryNotice} from '../tabs/TabRecoveryNotice'
import {WorkspaceTabs, tabButtonId, tabPanelId} from '../tabs/WorkspaceTabs'
import {Fragment,useEffect,useRef,useState} from 'react'
import {Icon} from '../Icon'
import {useSidebarOrder} from '../workspaces/OrderedSection'
import {useActivitySwitch} from '../workspaces/useActivitySwitch'
import { RecoveryLayer, Recovery, RecoverySource, Dialog, DialogFooter, Textarea, Input, Button, IconButton, MenuButton, MenuItem, EmptyState, Notice, Page, Select, SearchChoice} from './index'
import {SettingsGroup,SettingsRow,settingDescription} from '../settings/SettingsRow'
import {NotificationPreference} from '../settings/NotificationPreference'
import {notificationMode,type NotificationMode} from '../../../../packages/contracts/src/catalog'
import {locale} from '../settings/locale'
import {t} from '../settings/text'
import {defaultTheme,presets} from '../settings/appearance'

export default {title:'Composições'}

export function NotificacoesDoSistema(){
  const [mode,setMode]=useState<NotificationMode>(notificationMode(undefined))
  return <Page className="settings-detail" title={t('sessions')}>
    <SettingsGroup group="notifications">
      <NotificationPreference value={mode} change={setMode}/>
    </SettingsGroup>
  </Page>
}

export function Preferencias(){
  const [filter,search]=useState('')
  const [font,setFont]=useState('-1')
  const invalid=!Number.isSafeInteger(Number(font))||Number(font)<1
  const [preset,select]=useState<string>(defaultTheme)
  const en=locale()==='en'
  const rows=[t('theme'),en?'Font size':'Tamanho da fonte']
  const [grouped,setGrouped]=useState('a1')
  const show=(i:number)=>rows[i].toLowerCase().includes(filter.toLowerCase())
  return <div style={{display:'flex',flexDirection:'column',maxHeight:'min(70vh, 440px)'}}>
   <Page className="settings-detail" title={en?'Preferences':'Preferências'}>
    <Input type="search" value={filter} aria-label={en?'Filter preferences':'Filtrar preferências'} placeholder={en?'Filter preferences':'Filtrar preferências'} onChange={e=>search(e.target.value)}/>
    {show(0)||show(1)?<SettingsGroup title={en?'Appearance':'Aparência'}>
      {show(0)&&<SettingsRow id="workbench.colorTheme" title={rows[0]} description={en?'Palette for the workspace and editor.':'Paleta da área de trabalho e do editor.'}>
        <Select aria-describedby={settingDescription('workbench.colorTheme')} id="workbench.colorTheme" data-preference="theme" value={preset} onChange={event=>select(event.target.value)}>
          {Object.entries(presets).map(([value,key])=><option key={value} value={value}>{t(key)}</option>)}
        </Select>
      </SettingsRow>}
      {show(0)&&<SettingsRow title={en?'Grouped choices':'Escolhas agrupadas'}>
        <SearchChoice label={en?'Grouped choices':'Escolhas agrupadas'} value={grouped} options={[
          {value:'a1',label:'A1',group:'A'},{value:'b1',label:'B1',group:'B'},{value:'a2',label:'A2',group:'A'},
        ]} change={setGrouped}/>
      </SettingsRow>}
      {show(1)&&<SettingsRow id="font" title={rows[1]} description={en?'Adjust text in the integrated terminal without changing the editor or conversation.':'Ajuste o texto do terminal integrado sem alterar o tamanho da fonte do editor ou da conversa.'}
        actions={!invalid&&font!=='13'&&<IconButton data-restore="font" icon="restore" label={t('restorePreference')} onClick={()=>setFont('13')}/>}
        error={invalid&&<p role="alert">{en?'Enter a positive integer.':'Informe um inteiro positivo.'}</p>}>
        <Input id="font" type="number" aria-invalid={invalid} aria-describedby={settingDescription('font',invalid)} value={font} onChange={e=>setFont(e.target.value)}/>
      </SettingsRow>}
    </SettingsGroup>:<EmptyState level={2} title={en?'No results':'Nenhum resultado'}/>}
   </Page>
  </div>
}

/** O histórico ocupa o espaço acima do compositor, sem uma faixa de custo da sessão. */
export function Conversa(){
  const [access,setAccess]=useState<AccessMode>('ask-for-approval')
  const en=locale()==='en'
  const [failed,setFailed]=useState(false)
  const [sending,setSending]=useState(false)
  const [events,setEvents]=useState<Event[]>([])
  const target={environmentId:'demo'}
  const [draft,setDraft]=useState('')
  const prompt=en?'Write a message':'Escreva uma mensagem'
  function submit(){
    if(!draft.trim()||sending)return
    setSending(true)
    const text=draft
    const operationId=crypto.randomUUID()
    const message:Event={operationId,target,sequence:events.length,kind:'chat.message',payload:{role:'user',text,at:Date.now()}}
    setDraft('')
    setEvents([...events,{...message,payload:{...message.payload,pending:true}}])
    // Simulate the receipt arriving before the conversation catches up.
    if(events.length||failed)setTimeout(()=>setEvents([...events,message]),350)
    setTimeout(()=>{
      setSending(false)
      if(!events.length&&!failed){
        setFailed(true)
        setEvents([])
        setDraft(current=>current||text)
        return
      }
      setFailed(false)
      const reply=en?'The tests passed. **All 12 checks** are green.':'Os testes passaram. **Todas as 12 verificações** foram concluídas.'
      setEvents([...events,message,
        {operationId,target,sequence:events.length+1,kind:'chat.item',payload:{kind:'text',itemId:operationId,provider:'claude',text:reply}},
      ])
    },700)
  }
  return <div className="conversation-body" style={{height:'70vh',maxWidth:760,margin:'auto'}}>
    <Timeline conversation="demo" events={events} target={target} cwd=""
      markdown={{languages:[],onFile:async()=>{},runCommand:async()=>{}}}
      empty={failed?<Notice role="alert" tone="error" title={en?'Message not sent':'Falha no envio'}>
        {en?'Your draft is still here. Try again.':'Seu rascunho foi mantido. Tente novamente.'}
      </Notice>:<EmptyState title={en?'Start a conversation':'Comece a conversa'}/>}/>
    <form className="chat-composer" onSubmit={e=>{e.preventDefault();submit()}}>
      <Textarea rows={3} aria-label={prompt} placeholder={prompt} value={draft} onChange={e=>setDraft(e.target.value)}/>
      <div className="composer-bar"><span>Claude Code</span><ComposerAccess current={access} disabled={sending} onChange={setAccess}/><Button type="submit" loading={sending} disabled={!draft.trim()} variant="primary">{t('send')}</Button></div>
    </form>
  </div>
}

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

export function Atividades(){
  const en=locale()==='en'
  const names=en?['Payments','Navigation','Search']:['Pagamentos','Navegação','Busca']
  const sessions=en?['Review the sidebar','Test shortcuts']:['Revisar a barra lateral','Testar atalhos']
  const [position,setPosition]=useState('list')
  const [current,select]=useState(1)
  const switchActivity=useActivitySwitch(String(current),true)
  const [page,setPage]=useState<'activity'|'manage'|'create'>('activity')
  const [expanded,expand]=useState(true)
  const [session,open]=useState(0)
  const [unread,setUnread]=useState(true)
  const top=position==='top'
  const {sorted,controls}=useSidebarOrder('story.activities',[0,1,2],String,top?String(current):undefined)
  return <div className="stack" style={{maxWidth:400}}>
    <Select data-preference="activityPosition" aria-label={t('activities')} value={position} onChange={e=>setPosition(e.target.value)}>
      <option value="list">{t('openActivityInList')}</option>
      <option value="top">{t('openActivityAtTop')}</option>
    </Select>
    <div className="sidebar activity-preview" style={{gridArea:'auto'}}><div className="sidebar-panel"><nav aria-label={t('activities')}>
      <div className="nav-heading"><h2>{t('activities')}</h2>
        <IconButton data-nav-add size="xs" icon="add" label={t('newActivity')} title={t('newActivity')}
          aria-current={page==='create'?'page':undefined} onClick={()=>setPage('create')}/>
      </div>
      {sorted.map((id,index)=>{
        const active=id===current,visible=active&&expanded
        const order=controls(String(id))
        return <Fragment key={id}>
          {top&&index===1&&<h3 className="nav-other-activities">{t('otherActivities')}</h3>}
          <div className="nav-activity" data-current={active||undefined} data-drop={order['data-drop']}>
            <div className="nav-activity-row">
              <button type="button" className="nav-activity-link" {...order} aria-expanded={visible}
                data-session-alert={id===2 && unread && !visible || undefined}
                aria-description={id===2 && unread && !visible ? t('activitiesNeedAttention') : undefined}
                aria-current={active&&page==='activity'?'page':undefined} onClick={()=>{
                  const show=()=>{if(!active)open(0);select(id);expand(page!=='activity'||!visible);setPage('activity')}
                  if(!active&&page==='activity')switchActivity(String(id),show)
                  else show()
                }}>
                <Icon name={visible?'folderOpen':'folder'}/><span className="nav-activity-title">{names[id]}</span>
              </button>
              <div className="nav-activity-tools" data-density="compact">
                <IconButton icon="settings" data-activity-manage label={t('manageNamedActivity',names[id])} title={t('manageActivity')}
                  aria-current={active&&page==='manage'?'page':undefined} onClick={()=>{select(id);setPage('manage');if(!active)expand(true)}}/>
              </div>
            </div>
            {visible&&<div className="nav-sessions">{sessions.slice(0,id===0?1:2).map((name,i)=>
              <div key={name} className="session-row">
                <button type="button" className="nav-session" aria-current={page==='activity'&&session===i?'page':undefined}
                  data-session-alert={id===2 && i===1 && unread ? 'sessionReady' : undefined}
                  aria-description={id===2 && i===1 && unread ? t('sessionReady') : undefined}
                  onClick={()=>{if(id===2 && i===1)setUnread(false);open(i);setPage('activity')}}>
                  <Icon name="chat"/><span className="nav-session-title">{name}</span>
                </button>
              </div>)}</div>}
          </div>
        </Fragment>
      })}
    </nav></div></div>
  </div>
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

export function RecuperacaoEmDialogo(){
  const [open,setOpen]=useState(false)
  const [failed,fail]=useState(false)
  const [name,rename]=useState('summary.txt')
  const [details,showDetails]=useState(false)
  const [saved,setSaved]=useState('')
  const close=()=>{showDetails(false);fail(false);setOpen(false)}
  function save(){
    if(!failed){fail(true);return}
    setSaved(name)
    close()
  }
  const title=t('newFileName')
  return <>
    <Button onClick={()=>setOpen(true)}>{title}</Button>
    {saved&&<p role="status">{saved}</p>}
    {open&&<Dialog label={title} onClose={close}>
      <h2>{title}</h2>
      <Input value={name} aria-label={title} onChange={event=>{rename(event.target.value);fail(false)}}/>
      {failed&&<Recovery source={name}>
        <Notice tone="warn" actions={<>
          <Button onClick={save}>{t('tryAgain')}</Button>
          <Button variant="ghost" onClick={()=>showDetails(true)}>{t('tabDetails')}</Button>
        </>}>
          <p role="alert">{t('settingsSaveDenied')}</p>
        </Notice>
        {details&&<Details issue={{intent:'saveAs',operation:'files.create',cause:'EACCES',outcome:'unchanged',
          attempts:[{operation:'files.create',result:'failed'}]}} close={()=>showDetails(false)}/>}
      </Recovery>}
      <DialogFooter>
        <Button onClick={close}>{t('cancel')}</Button>
        <Button variant="primary" onClick={save}>{t('save')}</Button>
      </DialogFooter>
    </Dialog>}
  </>
}

export function RecuperacaoDaJanela(){
  const [navigation,toggle]=useState(true)
  const [explorer,show]=useState(false)
  useEffect(()=>()=>{clearWindowIssue('navigation.width');clearWindowIssue('explorer.width')},[])
  function fail(side:'navigation.width'|'explorer.width'){
    reportWindow(side,new Error(),()=>{})
  }
  return <div style={{height:400}}>
    <WindowTitleBar navigationVisible={navigation} toggleNavigation={()=>toggle(!navigation)}
      explorerVisible={explorer} toggleExplorer={()=>show(!explorer)} resetLayout={()=>{toggle(true);show(true)}}/>
    <div className="stack">
      <Button onClick={()=>fail('navigation.width')}>{locale()==='en'?'Simulate left sidebar failure':'Simular falha na lateral esquerda'}</Button>
      <Button onClick={()=>fail('explorer.width')}>{locale()==='en'?'Simulate right sidebar failure':'Simular falha na lateral direita'}</Button>
    </div>
  </div>
}

export function RecuperacaoSimultanea(){
  const [tabs,showTabs]=useState(true)
  const [menu,showMenu]=useState(true)
  return <main style={{height:'min(500px, 88dvh)',position:'relative'}}>
    <RecoveryLayer>
      <div className="actions">
        <Button onClick={()=>showTabs(true)}>{t('tabIssueTitle')}</Button>
        <Button onClick={()=>showMenu(true)}>{t('windowIssues')}</Button>
      </div>
      {tabs&&<Recovery source={t('tabIssueTitle')}>
        <Notice tone="error" actions={<Button onClick={()=>showTabs(false)}>{t('tabCheck')}</Button>}>
          <p role="status">{t('tabOpenUnknown')}</p>
        </Notice>
      </Recovery>}
      {menu&&<Recovery source={t('windowIssues')}>
        <Notice tone="warn" actions={<Button onClick={()=>showMenu(false)}>{t('tryAgain')}</Button>}>
          <p role="status">{t('windowReadMenu')}</p>
        </Notice>
      </Recovery>}
    </RecoveryLayer>
  </main>
}

export function RecuperacaoDoInicio(){
  const [state,change]=useState<'offline'|'checking'|'ready'>('offline')
  useEffect(()=>{
    if(state!=='checking')return
    const timer=setTimeout(()=>change('ready'),600)
    return ()=>clearTimeout(timer)
  },[state])
  return <main style={{height:500}}>
    {state==='ready'?<Home onActivity={()=>change('offline')} onProjects={()=>change('offline')}/>:
      <StartupOffline issue={startupFailure('desktop.environments',new Error())} retry={()=>change('checking')} busy={state==='checking'}/>}
  </main>
}

export function RecuperacaoDoServico(){
  const [other,showOther]=useState(false)
  const [state,change]=useState<'offline'|'checking'|'ready'>('offline')
  useEffect(()=>{
    if(state!=='checking')return
    const timer=setTimeout(()=>change('ready'),600)
    return ()=>clearTimeout(timer)
  },[state])
  return <main style={{height:"min(500px, 88dvh)",position:"relative"}}><RecoveryLayer>
    <Home onActivity={()=>change('offline')} onProjects={()=>showOther(true)}/>
    {state!=='ready'&&<ServiceRecoveryNotice current environment={t('environmentLocal')} issue={{intent:'service',operation:'desktop.subscribe',outcome:'unavailable',
        cause:'incompatibleServiceVersion',attempts:[{operation:'desktop.subscribe',result:'failed'}]}}
        retry={()=>change('checking')} busy={state==='checking'}/>}
    {other&&<ServiceRecoveryNotice environment="Build" issue={{intent:'service',operation:'desktop.subscribe',outcome:'unavailable',
        cause:'serviceDisconnected',attempts:[{operation:'desktop.subscribe',result:'failed'}]}}
        retry={()=>showOther(false)}/>}
  </RecoveryLayer></main>
}

export const RecuperacaoDasAssinaturas={
  parameters:{layout:'fullscreen'},
  beforeEach(){
    const previous=window.mirai
    const resetsAt=Date.now()+135000
    let codexReads=0,claudeReads=0
    window.mirai={subscribe:()=>()=>{},pickFolders:async()=>[],command:async request=>{
      const provider=request.payload.provider
      const stale=provider==='codex'&&++codexReads===1
      const percent=provider==='claude'?(++claudeReads===1?79:81):stale?81:22
      const summary={label:'5h',percent,resetsAt}
      if(provider==='copilot'){
        const balance={label:'Premium',value:0,unit:'requests'}
        return {subscription:{provider,status:'available',windows:[],balances:[balance],summary:balance,updatedAt:Date.now()}}
      }
      if(provider==='opencode')return {subscription:{provider,status:'unavailable'}}
      return {subscription:{provider,status:stale?'stale':'available',windows:[summary],balances:[],summary,
        updatedAt:Date.now()-(stale?600000:0)}}
    }}
    return ()=>{window.mirai=previous}
  },
  render:()=> <div style={{display:'grid',alignItems:'end',height:'calc(100dvh - 2 * var(--space-6))'}}>
    <SubscriptionFooter target={{environmentId:'demo'}} checking={false}
      inventory={{environmentId:'demo',generation:1,status:'checked',clients:[
        {id:'claude',status:'ready'},{id:'codex',status:'ready'},{id:'copilot',status:'ready'},
        {id:'opencode',status:'ready'},{id:'antigravity',status:'login'},
      ]}}/>
  </div>,
}

export function RecuperacaoDoGuia(){
  const [ready,setReady]=useState(false)
  return <div style={{display:'grid',height:480}}>
    <DefaultModelCatalog provider="copilot" models={[{provider:'copilot',value:'demo',displayName:'Demo',description:''}]}
      model="demo" effort="default" levels={ready?['low','high']:[]} loading={false} disabled={false}
      onModel={()=>setReady(false)} onEffort={()=>{}}
      recovery={!ready&&<CatalogFailure effort issue={catalogFailure('copilot',new Error())} retry={()=>setReady(true)}/>}/>
  </div>
}

export function RecuperacaoDoAcesso(){
  const [current,setCurrent]=useState<AccessMode>('full-access')
  const [requested,setRequested]=useState<AccessMode>()
  function recover(mode:AccessMode){
    setCurrent(mode)
    setRequested(undefined)
  }
  return <section className="first-use-content" data-guide-step="2">
    <GuideAccess current={current} requested={requested} choose={setRequested} accept={()=>recover(current)}
      retry={()=>recover(requested??current)} issue={requested&&{intent:'guideAccess',operation:'preferences:save',
        cause:'EACCES',outcome:'unchanged',attempts:[{operation:'preferences:save',result:'failed'}]}}/>
  </section>
}

export function RecuperacaoDosProjetosDoGuia(){
  const [ready,setReady]=useState(false)
  return <section className="first-use-content" data-guide-step="3">
    <p>{t(ready?'firstUseRegisteredHint':'firstUseProjectHint')}</p>
    <div className="first-use-project-scroll">
      {ready?<ul className="first-use-projects"><li><Icon name="check"/><strong>Portal</strong></li></ul>:
        <GuideCatalogError issue={guideCatalogFailure(Object.assign(Error(),{code:'EACCES'}))} retry={()=>setReady(true)}/>}
    </div>
  </section>
}

export function RecuperacaoDosAgentes(){
  const [blocked,setBlocked]=useState(true)
  return <section style={{maxWidth:540}}>
    <h2>Codex</h2>
    {blocked?<AgentLoginIssue issue={{intent:'agentLogin',provider:'codex',operation:'providers.login',
      outcome:'unavailable',cause:'operationInProgress',attempts:[{operation:'providers.login',result:'failed'}]}}
      recover={()=>setBlocked(false)} dismiss={()=>setBlocked(false)}/>:
      <Button data-sign-in onClick={()=>setBlocked(true)}>{t('agentSetupSignIn','Codex')}</Button>}
  </section>
}

export function RecuperacaoDoLogin(){
  const [complete,setComplete]=useState(false)
  return <section style={{maxWidth:540}}>
    <h2>Codex</h2>
    {complete?<p data-complete role="status">{t('agentSetupSignedIn')}</p>:
      <LoginTerminalIssue issue={{intent:'agentLogin',provider:'codex',operation:'providers.loginWrite',
        outcome:'unknown',cause:'serviceDisconnected',attempts:[{operation:'providers.loginWrite',result:'failed'}]}}
        recover={()=>setComplete(true)}/>}
  </section>
}

export function RecuperacaoDoCatalogo(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:640}}>
    <h2>{t('projects')}</h2>
    {!ready&&<ProjectCatalogIssue stage="stale" issue={{intent:'projectCatalog',operation:'catalog.list',
      outcome:'unavailable',cause:'EACCES',attempts:[{operation:'catalog.list',result:'failed'}]}}
      retry={()=>setReady(true)}/>}
    <ul><li>Portal</li>{ready&&<li data-reloaded>API</li>}</ul>
  </section>
}

export function RecuperacaoDePastas(){
  const [saved,setSaved]=useState(false)
  return <section style={{maxWidth:540}}>
    <h2>Portal</h2>
    {saved?<p data-confirmed role="status">{t('registeredCount',1)}</p>:
      <GuideFolderIssue issue={{intent:'projectFolder',operation:'project.save',
        outcome:'unknown',cause:'serviceDisconnected',attempts:[{operation:'project.save',result:'failed'},{operation:'catalog.list',result:'failed'}]}}
        retry={()=>setSaved(true)}/>}
  </section>
}

export function RecuperacaoDoClone(){
  const [ready,setReady]=useState(false)
  const [reference,select]=useState('')
  return <section style={{maxWidth:540}}>
    <h2>Portal</h2>
    {ready?<div data-ready><BranchPicker name="Portal" branches={['main','release']} reference={reference} change={select}/></div>:
      <ProjectBranchIssue issue={{intent:'projectBranch',operation:'project.branches',outcome:'unavailable',
        cause:'projectBranchUnavailable',attempts:[{operation:'project.branches',result:'failed'}]}}
        retry={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoProjeto(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:600}}>
    <h2>Portal</h2>
    {ready?<dl data-ready><dt>{t('currentBranch')}</dt><dd>main</dd></dl>:
      <ProjectDetailIssue issue={{intent:'projectDetails',operation:'project.details',outcome:'unavailable',
        cause:'notAGitRepository',attempts:[{operation:'project.details',result:'failed'}]}}
        retry={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaSincronizacao(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:600}}>
    <h2>Portal</h2>
    {ready?<p data-ready role="status">{t('upToDate')}</p>:
      <ProjectSyncIssue issue={{intent:'projectSync',operation:'project.pull',outcome:'unknown',
        cause:'serviceDisconnected',attempts:[{operation:'project.pull',result:'failed'},{operation:'project.details',result:'failed'}]}}
        retry={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDePullRequests(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:560}}>
    <h2>{t('recentPullRequests')}</h2>
    {ready?<p data-ready role="status">{t('noOpenPullRequests')}</p>:
      <ProjectPullsIssue issue={{intent:'projectPulls',operation:'project.pulls',outcome:'unavailable',
        cause:'githubSignIn',attempts:[{operation:'project.pulls',result:'failed'}]}}
        retry={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoDescadastro(){
  const [ready,setReady]=useState(false)
  return <section className="project-remove" style={{maxWidth:500}}>
    <h2>{t('removeProject')}</h2>
    {ready?<p data-ready role="status">{t('removeProjectFromActivitiesHint')}</p>:
      <ProjectRemovalIssue issue={{intent:'projectRemoval',operation:'project.remove',outcome:'unknown',
        cause:'serviceDisconnected',attempts:[{operation:'project.remove',result:'failed'},{operation:'catalog.list',result:'failed'}]}}
        retry={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaAtividade(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:560}}>
    <h2>{t('newActivity')}</h2>
    {ready?<p data-ready role="status">{t('startTheConversation')}</p>:
      <WorkspaceCreationIssue state="unknown" cause="serviceDisconnected" recover={()=>setReady(true)}/>}
  </section>
}

export function PastaDaAtividade(){
  const [busy,setBusy]=useState(false)
  const [archived,setArchived]=useState(false)
  useEffect(()=>{
    const previous=window.mirai
    let saved=false
    window.mirai={subscribe:()=>()=>{},pickFolders:async()=>[],command:async request=>{
      if(request.action==='archive.preview')return {token:'preview',preserveFiles:true,
        projectNames:{portal:'portal-de-atendimento-ao-cliente'},issues:[
          {kind:'draft',name:'src/detalhes-do-cadastro/gerenciar-pagamento.ts'},
          {kind:'inspection',project:'portal',name:'portal-de-atendimento-ao-cliente'}
        ]}
      if(request.action==='workspace.archive'||request.action==='workspace.restore'){
        await new Promise(resolve=>setTimeout(resolve,1200))
        saved=request.action==='workspace.archive'
        setArchived(saved)
      }
      return {archived:saved,generation:saved?'example':undefined,stopping:false,processes:false,applied:true,superseded:false}
    }}
    return ()=>{window.mirai=previous}
  },[])
  useEffect(()=>{
    if(!busy)return
    const timer=setTimeout(()=>setBusy(false),1200)
    return ()=>clearTimeout(timer)
  },[busy])
  const activity={target:{environmentId:'demo',workspaceId:'sample'},id:'sample',title:'Portal',archived,
    path:String.raw`C:\Users\Ana\mirai\workspaces\portal-de-atendimento-ao-cliente`}
  const retryFocus=useFolderRetryFocus(activity)
  return <ActivityFolderState activity={activity} retryFocus={retryFocus} busy={busy} issue={folderIssue('ENOENT')} retry={()=>setBusy(true)}/>
}

export function RecuperacaoDaEscrita(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:560}}>
    <h2>{t('probeWorktree')}</h2>
    {ready?<p data-ready role="status">{t('writeChecked')}</p>:
      <DirectoryAccessIssue scope="worktree" cause="removeProbeFailed" retry={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaLateral(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:280}}>
    <h2>{t('activities')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <ActivityRenameIssue outcome="unknown" cause="serviceDisconnected" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoGerenciamento(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:560}}>
    <h2>{t('activityProjects')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <ManagementIssue operation="workspace.addProjects" outcome="unknown" cause="serviceDisconnected" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDasSessoes(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:280}}>
    <h2>{t('sessionName')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <ActivityRenameIssue session outcome="unknown" cause="serviceDisconnected" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoEncerramento(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:280}}>
    <h2>Portal</h2>
    {ready?<p data-ready role="status">{t('endedSessions')}</p>:
      <LifecycleIssue operation="session.end" outcome="unknown" cause="serviceDisconnected" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoArquivo(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:560}}>
    <h2>{t('archiveActivity')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <ArchiveRecovery operation="workspace.archive" outcome="unknown" cause="serviceDisconnected" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaMemoria(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:560}}>
    <h2>{t('activityMemory')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <MemoryIssue operation="memory.approve" outcome="unknown" cause="serviceDisconnected" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaLimpeza(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:560}}>
    <h2>{t('removalPreview')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <CleanupIssue operation="cleanup.confirm" outcome="unknown" cause="serviceDisconnected" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaExclusao(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:560}}>
    <h2>{t('deleteActivity')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <DeletionIssue outcome="unknown" cause="serviceDisconnected" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDasRaizes(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('activityProjects')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <RootIssue operation="workspace.projects" outcome="unavailable" cause="serviceDisconnected" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaArvore(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('drafts')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <TreeIssue operation="files.list" cause="EACCES" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeNomes(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('newFile')}</h2>
    {ready?<p data-ready role="status">guide.txt</p>:
      <NameIssue operation="files.create" cause="anItemWithThatNameAlreadyExists" outcome="unchanged"
        recover={()=>setReady(true)} cancel={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeTransferencias(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('paste')}</h2>
    {ready?<p data-ready role="status">guide.txt</p>:
      <TransferIssue operation="files.copy" cause="ENOSPC" outcome="changed" done={1} total={2}
        recover={()=>setReady(true)} cancel={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaLixeira(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('moveToTrash')}</h2>
    {ready?<p data-ready role="status">guide.txt</p>:
      <TrashIssue operation="files.trash" cause="couldNotMoveToTrash" outcome="changed" done={1} total={2}
        recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaBusca(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('fileSearch')}</h2>
    {ready?<p data-ready role="status">guide.txt</p>:
      <SearchIssue cause="EACCES" inaccessible={2} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeTerminais(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('terminalPrefix')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <TerminalIssue cause="serviceDisconnected" stale recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoTerminal(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('interactiveTerminal')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <TerminalViewIssue operation="terminal.read" cause="serviceDisconnected" state="unknown" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeDocumentos(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('drafts')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <FileIssue operation="files.hold" cause="EACCES" recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoCodigo(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('untitledFileName',1)}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <FileIssue operation="draft.put" cause="EACCES" state="unknown" untitled hasText recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoMarkdown(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('markdownDocument')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <MarkdownIssue operation="markdown.load" cause="unknown" recover={()=>setReady(true)} source={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaImagem(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>Portal.png</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <ImageIssue operation="files.readBinary" cause="EACCES" recover={()=>setReady(true)} reveal={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaConsulta(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>SQL</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <QueryIssue cause="querySyntax" line={2} stale recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeSalvarComo(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('saveUntitledAs')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <SaveAsIssue issue={{intent:'saveAs',operation:'files.list',cause:'EACCES',outcome:'unavailable',
        attempts:[{operation:'files.list',result:'failed'}]}} recover={()=>setReady(true)}/>}
  </section>
}

export const DivergenciaAoSalvarComo={
  beforeEach(){
    const previous=window.mirai
    const files=new Map([['docs/portal.txt','Portal 2']])
    window.mirai={subscribe:()=>()=>{},pickFolders:async()=>[],command:async request=>{
      const name=String(request.payload.path)
      const path=`/demo/${name}`
      if(request.action==='files.create'){
        files.set(name,String(request.payload.content))
        return {path,identities:['demo']}
      }
      return {path,content:files.get(name)}
    }}
    return ()=>{window.mirai=previous}
  },
  render:function Conflict(){
    const [open,show]=useState(true)
    return open?<SaveAsConflict file={{kind:'file',target:{environmentId:'demo',workspaceId:'demo'},path:'docs/portal.txt'}}
      text="Portal 1" onClose={()=>show(false)} onDiscard={()=>show(false)}/>:
      <Button onClick={()=>show(true)}>{t('saveAsReview')}</Button>
  },
}

export function RecuperacaoDeAlteracoesPendentes(){
  const [ready,setReady]=useState(false)
  return <section className="pending-story" style={{maxWidth:320}}>
    <h2>{t('saveChangesToFile','Portal.txt')}</h2>
    {ready?<p data-ready role="status">Portal</p>:<>
      <CloseDraftIssue issue={{intent:'checkDraft',operation:'draft.read',cause:'EACCES',outcome:'unknown',
        attempts:[{operation:'draft.read',result:'failed'}]}}/>
      <Button onClick={()=>setReady(true)}>{t('closeDraftCheck')}</Button>
    </>}
  </section>
}

export function RecuperacaoDeCopia(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('saveCopy')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <DraftCopyIssue issue={{intent:'saveCopy',operation:'files.create',cause:'serviceDisconnected',outcome:'unknown',
        attempts:[{operation:'files.create',result:'failed'},{operation:'files.nameStatus',result:'failed'}]}} recovery={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeTrecho(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('sendSelection')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <SnippetIssue issue={{intent:'sendSelection',operation:'composer.draft.write',cause:'ENOSPC',outcome:'unchanged',
        attempts:[{operation:'composer.draft.write',result:'failed'}]}} recover={()=>setReady(true)} cancel={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaBuscaNoConteudo(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    <h2>{t('findInContent')}</h2>
    {ready?<p data-ready role="status">Portal</p>:
      <ContentFindIssue operation="content.find" recover={()=>setReady(true)}/>}
  </section>
}

function FindSample({name}:{name:string}){
  const content=useRef<HTMLDivElement>(null)
  const find=useContentFind(content,content)
  return <section className="workspace-pane-content" style={{minHeight:180}}>
    {find.bar}
    <div ref={content} tabIndex={-1} data-find-sample>
      <h2>{name}</h2>
      <p>Mirai · <strong>Portal</strong></p>
      <p>Portal</p>
    </div>
  </section>
}

export function BuscasIndependentes(){
  return <div style={{display:'grid',gap:16,gridTemplateColumns:'1fr 1fr'}}>
    <FindSample name="A"/><FindSample name="B"/>
  </div>
}

export function RecuperacaoDoIndice(){
  const [ready,setReady]=useState(false)
  return <section className="changes" data-density="compact" style={{maxWidth:320}}>
    {ready?<p data-ready role="status">README.md</p>:
      <ChangesIssue issue={{operation:'git.stage',intent:'changes',cause:'gitStage',outcome:'unknown',
        attempts:[{operation:'git.stage',result:'failed'},{operation:'git.status',result:'failed'}]}}
        recover={()=>setReady(true)}/>}
  </section>
}
export function RecuperacaoDoCommit(){
  const [ready,setReady]=useState(false)
  return <section className="changes" data-density="compact" style={{maxWidth:320}}>
    {ready?<p data-ready role="status">README.md</p>:
      <ChangesIssue issue={{operation:'git.commit',intent:'changes',cause:'gitCommit',outcome:'unknown',
        attempts:[{operation:'git.commit',result:'failed'},{operation:'git.status',result:'failed'}]}}
        recover={()=>setReady(true)}/>}
  </section>
}
export function RecuperacaoDoRemotoDaAtividade(){
  const [ready,setReady]=useState(false)
  return <section className="changes" data-density="compact" style={{maxWidth:320}}>
    {ready?<p data-ready role="status">README.md</p>:
      <ChangesIssue issue={{operation:'git.push',intent:'changes',cause:'gitPush',outcome:'unknown',
        attempts:[{operation:'git.push',result:'failed'},{operation:'git.status',result:'failed'}]}}
        recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoDiff(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">README.md</p>:
      <DiffIssue stale issue={{operation:'worktree.diff',intent:'diff',cause:'gitRun',outcome:'unavailable',
        attempts:[{operation:'worktree.diff',result:'failed'}]}} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaPreviaDaBase(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">main</p>:
      <BaseIssue issue={{operation:'base.start',intent:'base',cause:'baseStale',outcome:'changed',
        attempts:[{operation:'base.start',result:'failed'},{operation:'base.pending',result:'ok'}]}} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoConflito(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">README.md</p>:
      <ConflictIssue issue={{operation:'base.resolve',intent:'conflict',cause:'baseStale',outcome:'changed',
        attempts:[{operation:'base.resolve',result:'failed'},{operation:'base.pending',result:'ok'}]}} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaIntegracao(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">README.md</p>:
      <StashRecovery op={{id:'sample',head:'before',branch:'branch',commit:'tip',label:'origin/main',stage:'recovery',
        stash:'f'.repeat(40),collisions:['src/config.ts'],stashAvailable:true}}
        refresh={()=>setReady(true)} preserve={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaAssistenciaEmConflitos(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">README.md</p>:
      <AdviceIssue issue={{operation:'base.guide',intent:'advice',provider:'codex',cause:'providerUnavailable',outcome:'unavailable',
        attempts:[{operation:'base.guide',result:'failed'}]}} recover={()=>setReady(true)} manual={()=>setReady(true)}/>}
  </section>
}
export function RecuperacaoDasVerificacoes(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">README.md</p>:
      <ChecksIssue issue={{operation:'github.pr',intent:'checks',cause:'githubSignIn',outcome:'unavailable',
        attempts:[{operation:'github.pr',result:'failed'}]}} recover={()=>setReady(true)} project={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoHistoricoDaConversa(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:
      <HistoryIssue issue={{operation:'chat.allowHistory',intent:'history',cause:'serviceDisconnected',outcome:'unknown',
        attempts:[{operation:'chat.allowHistory',result:'failed'}]}} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoHistoricoDeMensagens(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:
      <TurnEnd row={{kind:'turnEnd',key:'end',turnId:'demo',status:'failed',cause:'agentDisconnected'}} review={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoConteudoRico(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:
      <BlockIssue issue={{intent:'chatBlock',operation:'terminal.languages',cause:'serviceDisconnected',outcome:'unavailable',
        attempts:[{operation:'terminal.languages',result:'failed'}]}} recover={()=>setReady(true)}/>}
  </section>
}

export function PreviaHtmlEFormula(){
  return <section style={{maxWidth:320}}>
    <HtmlPreview code="<p>Mirai</p>"/>
    <RichMarkdown text="$x^2$" languages={[]} runCommand={async()=>{}} onFile={async()=>{}}/>
  </section>
}

export function RecuperacaoDeDetalhesDasFerramentas(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:
      <ToolIssue issue={{intent:'toolDetail',operation:'chat.output',cause:'outputNotFound',outcome:'unavailable',
        attempts:[{operation:'chat.output',result:'failed'}]}} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeSubagentes(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<SubagentIssue state="failed" review={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoCompositor(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:
      <ComposerIssue issue={{intent:'composer',operation:'chat.send',cause:'serviceDisconnected',outcome:'unknown',
        attempts:[{operation:'chat.send',result:'failed'}]}} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeAnexos(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<AttachmentIssue operation="chat.attachment" cause="imageNotFound" index={1} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeSugestoes(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:
      <MenuIssue operation="files.list" cause="EACCES" partial={true} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaFila(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<QueueIssue issue={{intent:'queue',operation:'chat.queue.edit',
      cause:'deliveryStateChanged',outcome:'changed',attempts:[]}} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoModo(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<ModeIssue current="ask-for-approval" requested="full-access"
      issue={{intent:'sessionMode',operation:'session.setAccessMode',cause:'serviceDisconnected',outcome:'unknown',attempts:[]}}
      recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoModelo(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<ModelIssue
      issue={{intent:'modelPicker',operation:'chat.configure',cause:'serviceDisconnected',outcome:'unknown',attempts:[]}}
      recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaTroca(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<HandoffIssue
      issue={{intent:'handoff',operation:'handoff.cancel',cause:'serviceDisconnected',outcome:'unknown',attempts:[]}}
      recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeAprovacoes(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<ResponseIssue
      issue={{intent:'requestResponse',operation:'chat.respond',cause:'serviceDisconnected',outcome:'unknown',attempts:[]}}
      recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDePerguntas(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<ResponseIssue question
      issue={{intent:'requestResponse',operation:'chat.respond',cause:'invalidAnswer',outcome:'unchanged',attempts:[]}}
      recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoStatus(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<StatusIssue
      issue={{intent:'statusPanel',operation:'status.read',cause:'codexSessionUnavailable',outcome:'unavailable',
        attempts:[{operation:'status.read',result:'failed'}]}}
      recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeHabilidades(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<SkillsIssue partial={2}
      issue={{intent:'skillsPanel',operation:'skills.list',provider:'codex',cause:'codexSkillUnavailable',outcome:'unavailable',
        attempts:[{operation:'skills.list',result:'failed'}]}}
      recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoCatalogoMcp(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <McpIssue issue={{intent:'mcpPanel',operation:'mcp.list',cause:'agentMcpReadFailed',provider:'codex',outcome:'unavailable',attempts:[{operation:'mcp.list',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}

export function RecuperacaoDoLoginMcp(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <McpAccessIssue issue={{intent:'mcpPanel',operation:'mcp.toggle',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'mcp.toggle',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}
export function RecuperacaoDaFerramentaMcp(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <McpToolIssue tool="lookup" issue={{intent:'mcpPanel',operation:'mcp.tool',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'mcp.tool',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}
export function RecuperacaoDosAjustes(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <SettingsIssue issue={{intent:'settings',operation:'preferences:save',cause:'EACCES',outcome:'unchanged',attempts:[{operation:'preferences:save',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}

export function RecuperacaoDaFonte(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <FieldProblem title="Editor" kind="size" restore={()=>setReady(true)}/>}</section>
}

export function RecuperacaoDosPadroesDeSessao(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <SessionIssue field="mirai.sessions.accessMode" issue={{intent:'settings',operation:'preferences:save',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'preferences:save',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}

export function RecuperacaoDaExibicaoDeFerramentas(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">{t('toolCalls')} · {t('hidden')}</p>:
      <RecoverySource.Provider value={t('toolCalls')}>
        <SessionIssue field="mirai.sessions.toolCalls" label={t('hidden')} recover={()=>setReady(true)}
          issue={{intent:'settings',operation:'preferences:save',cause:'serviceDisconnected',outcome:'unknown',
            attempts:[{operation:'preferences:save',result:'failed'}]}}/>
      </RecoverySource.Provider>}
  </section>
}

export function RecuperacaoDeAtalhos(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <ShortcutIssue issue={{intent:'settings',operation:'preferences:pair',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'preferences:pair',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}

export function RecuperacaoDaAparencia(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <AppearanceIssue field="mirai.locale" requested="en" issue={{intent:'settings',operation:'preferences:save',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'preferences:save',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}

export function RecuperacaoDoPrazo(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <ArchiveDaysIssue kind="invalid" days={15} restore={()=>setReady(true)}/>}</section>
}

export function RecuperacaoDaConfiguracaoAvancada(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <JsonIssue issue={{intent:'settings',operation:'preferences:save',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'preferences:save',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}
export function RecuperacaoDeEdicoesSimultaneas(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <SettingsConflictIssue issue={{intent:'settings',operation:'preferences:save',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'preferences:save',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}
export function RecuperacaoDaImportacao(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <ImportIssue issue={{intent:'settings',operation:'preferences:save',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'preferences:save',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}
export function RecuperacaoDaExportacao(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <ExportIssue issue={{intent:'settings',operation:'preferences:export',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'preferences:export',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}
export function RecuperacaoDasAtualizacoes(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <UpdateCheckIssue issue={{intent:'updateCheck',operation:'mirai:updates:check',cause:'network',outcome:'unavailable',attempts:[{operation:'mirai:updates:check',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}
export function RecuperacaoDaInstalacao(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <UpdateActionIssue issue={{intent:'updateAction',operation:'mirai:updates:install',cause:'unknown',outcome:'unknown',attempts:[{operation:'mirai:updates:install',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}
export function RecuperacaoDaRevisaoDeComando(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <TerminalViewIssue operation="terminal.submitReview" cause="revisionUnavailable" state="review" consumed recover={()=>setReady(true)}/>}</section>
}
export function RecuperacaoDoMenuDeBlocos(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <MarkdownIssue operation="markdown.block" cause="unknown" recover={()=>setReady(true)} source={()=>setReady(true)}/>}</section>
}
export function RecuperacaoDaRestauracaoDeAtalhos(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <RestoreIssue issue={{intent:'settings',operation:'preferences:pair',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'preferences:pair',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}
export function RecuperacaoDaEdicaoDeAtalhos(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <PendingShortcutIssue issue={{intent:'settings',operation:'preferences:pair',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'preferences:pair',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}
