import {ComposerAccess} from '../chat/Composer'
import {tabKey, type AccessMode, type Event, type WorkspaceTab} from '@mirai/contracts'
import {Timeline} from '../chat/TimelineView'
import {WindowTitleBar} from '../WindowTitleBar'
import {WorkspaceTabs, tabButtonId, tabPanelId} from '../tabs/WorkspaceTabs'
import {Fragment,useState} from 'react'
import {Icon} from '../Icon'
import {useSidebarOrder} from '../workspaces/OrderedSection'
import {useActivitySwitch} from '../workspaces/useActivitySwitch'
import { Textarea, Input, Button, IconButton, MenuButton, MenuItem, EmptyState, Notice, Page, Select, SearchChoice} from './index'
import {SettingsGroup,SettingsRow,settingDescription} from '../settings/SettingsRow'
import {locale} from '../settings/locale'
import {t} from '../settings/text'
import {defaultTheme,presets} from '../settings/appearance'

export default {title:'Composições'}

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
    setTimeout(()=>{
      setSending(false)
      if(!events.length&&!failed){setFailed(true);return}
      setFailed(false)
      const operationId=crypto.randomUUID()
      const reply=en?'The tests passed. **All 12 checks** are green.':'Os testes passaram. **Todas as 12 verificações** foram concluídas.'
      setEvents(items=>[...items,
        {operationId,target,sequence:items.length,kind:'chat.message',payload:{role:'user',text,at:Date.now()}},
        {operationId,target,sequence:items.length+1,kind:'chat.item',payload:{kind:'text',itemId:operationId,provider:'claude',text:reply}},
      ])
      setDraft('')
    },700)
  }
  return <div className="conversation-body" style={{height:'70vh',maxWidth:760,margin:'auto'}}>
    <Timeline conversation="demo" events={events} target={target} cwd=""
      markdown={{languages:[],onFile:async()=>{},runCommand:async()=>{}}}
      empty={failed?<Notice role="alert" tone="error" title={en?'Message not sent':'Falha no envio'}>
        {en?'Your draft is still here. Try again.':'Seu rascunho foi mantido. Tente novamente.'}
      </Notice>:<EmptyState title={en?'Start a conversation':'Comece a conversa'}/>}/>
    <form className="chat-composer" onSubmit={e=>{e.preventDefault();submit()}}>
      <Textarea readOnly={sending} rows={3} aria-label={prompt} placeholder={prompt} value={draft} onChange={e=>setDraft(e.target.value)}/>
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
                <button type="button" className="nav-session" aria-current={page==='activity'&&session===i?'page':undefined} onClick={()=>{open(i);setPage('activity')}}>
                  <Icon name="chat"/><span className="nav-session-title">{name}</span>
                </button>
              </div>)}</div>}
          </div>
        </Fragment>
      })}
    </nav></div></div>
  </div>
}
