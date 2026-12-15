import { registerSidebarToggle, shortcut } from './settings/keyboard'
import type { Sidebar } from './settings/keymap'
import { t } from './settings/text'
import { errorText } from './ui/useAction'
import { stripKey, useTabStrips } from './tabs/useTabStrips'
import { tabPanelId, tabTitle } from './tabs/WorkspaceTabs'
import { WorkspacePane } from './tabs/WorkspacePane'
import { NewTabMenu } from './tabs/NewTabMenu'
import { type CSSProperties, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { projectSessions, sessionKey, useEnvironments, type Session } from './navigation'
import { DeliveryReview } from './chat/DeliveryReview'
import { Conversation } from './chat/Conversation'
import { SubagentView } from './chat/SubagentView'
import { SessionSubagents } from './chat/SessionSubagents'
import { latestTasks, type SubagentTask } from './chat/subagents'
import {SubscriptionFooter} from './SubscriptionFooter'
import { Home } from './Home'
import { canSplitTab, formatMessage, command, isInside, layoutFor, tabKey, type TabGroupId, type WorkspaceTab, type Event, type Target } from '@mirai/contracts'
import { ProjectAdd, ProjectDetail, ProjectList, useCatalog } from './projects/Catalog'
import { WorkspaceForm, RenameActivity, projectActivities, type Activity } from './workspaces/WorkspaceForm'
import { RightSidebar } from './explorer/RightSidebar'
import { mentionText, retarget } from './explorer/rules'
import type { TreeHost } from './explorer/FileTree'
import { appendToComposer, composerFieldId, composerKey } from './chat/composerTarget'
import { discardComposerImages } from './chat/composerImages'
import { FileView } from './files/FileView'
import { Terminals } from './worktrees/Terminals'
import { Tools } from './worktrees/Tools'
import { AssignmentPanel, SessionLink } from './delegations/AssignmentPanel'
import { ActivityManagement } from './workspaces/ActivityManagement'
import { Icon } from './Icon'
import { SessionDefaultsContext, readSessionDefaults } from './sessions/defaults'
import { SessionRow, TitleSuggestion } from './sessions/SessionActions'
import { SettingsDetail, SettingsList, settingsTitle, type SettingsPage } from './settings/Settings'
import { AgentSetup } from './settings/AgentSetup'
import { useAgentInventory } from './settings/useAgentInventory'
import { ExplorerResizer, SidebarResizer, panelGap, rail as railWidth, useExplorerWidth, useSidebarWidth } from './SidebarResizer'
import { EmptyState, Notice } from './ui/Page'
import { day, iso } from './ui/format'
import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/jetbrains-mono'
import './styles/tokens.css'
import './styles/base.css'
import './styles/shell.css'
import './styles/pages.css'
import './styles/chat.css'
import './styles/explorer.css'
import './styles/editor.css'

import { useLocale } from './settings/locale'

export function App() {
  const language = useLocale()
  const [endIssue, setEndIssue] = useState<{row:string; target:Target; job?:string; error:unknown}>()
  const [resolution, setResolution] = useState<string>()
  const endAttempt = useRef(0)
  const [defaults, setDefaults] = useState(readSessionDefaults)
  const [windowWidth,setWindowWidth] = useState(()=>window.innerWidth)
  const [drawer, setDrawer] = useState<Sidebar>()
  const [navPinned, setNavPinned] = useState(true)
  const [explorerPinned, setExplorerPinned] = useState(true)
  const [sideWidth, setSideWidth] = useSidebarWidth()
  const [explorerWidth, setExplorerWidth] = useExplorerWidth()
  const availableWidth=windowWidth-2*panelGap
  const navCollapsed=availableWidth-railWidth-sideWidth-panelGap<480
  const panelWidth=navPinned || navCollapsed ? sideWidth : 0
  const explorerCollapsed=availableWidth-railWidth-panelWidth-explorerWidth-2*panelGap<480
  useEffect(()=>{
    const resize=()=>setWindowWidth(window.innerWidth)
    window.addEventListener('resize',resize)
    resize()
    return ()=>window.removeEventListener('resize',resize)
  },[])
  useEffect(()=>{
    if(drawer==='navigation' && !navCollapsed || drawer==='explorer' && !explorerCollapsed)setDrawer(undefined)
  },[drawer,navCollapsed,explorerCollapsed])
  useEffect(() => {
    if (!drawer) return
    const container = window.document.getElementById(drawer === 'navigation' ? 'workspace-navigation' : 'workspace-explorer')
    container?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape' && !window.document.querySelector('dialog[open], :popover-open')) {
        setDrawer(undefined)
        requestAnimationFrame(()=>document.querySelector<HTMLElement>(drawer==='navigation' ? '.nav-toggle' : '.explorer-toggle')?.focus())
      }
    }
    window.addEventListener('keydown', dismiss)
    return () => {
      window.removeEventListener('keydown', dismiss)
    }
  }, [drawer])
  const { environments, loading } = useEnvironments()
  const [review,setReview] = useState<{sequence:number;approved:Target}>()
  const [selected, select] = useState<string>()
  const focusComposer=useRef<string>(undefined)
  const focusNewFile=useRef<string>(undefined)
  const saveFile=useRef<(()=>void)|null>(null)
  const {strips,update,error:tabError}=useTabStrips()
  const [panel, setPanel] = useState<'activity'>()
  const [home, setHome] = useState(false)
  const [section, setSection] = useState<'activities'|'projects'|'archive'|'settings'|'manage'>('activities')
  const [settingsPage, setSettingsPage] = useState<SettingsPage>('sessions')
  const [projectId, setProjectId] = useState<string>()
  const [adding, setAdding] = useState(false)
  const chosen = environments.find(env => env.connected)
  const {catalog,loaded,error:catalogError,refresh:refreshCatalog} = useCatalog(chosen?.id)
  const project = catalog.projects.find(p=>p.id===projectId) ?? catalog.projects[0]
  const sessions = useMemo(() => environments.flatMap(env => projectSessions(env.events,language)), [environments,language])
  const restored = useMemo(()=>environments.flatMap(env=>env.events.filter(e=>e.kind==='navigation.selected'))
    .sort((a,b)=>Number(b.payload.time)-Number(a.payload.time) || b.sequence-a.sequence)[0],[environments])
  const wanted = selected ?? (home ? undefined : restored && stripKey(restored.target))
  function navigate(target:Target, page?:'manage', group?:TabGroupId) {
    if(target.sessionId)void update(target,{open:{kind:'session',target},group})
    setDrawer(undefined);setReview(undefined);select(stripKey(target));setPanel(undefined);setHome(false)
    setSection(page ?? (activities.find(a=>a.id===target.workspaceId && a.target.environmentId===target.environmentId)?.archived ? 'archive' : 'activities'))
    const {environmentId,workspaceId}=target
    void window.mirai!.command(command('navigation.select',{environmentId,workspaceId})).catch(err=>console.error(String(err)))
  }
  const activities = useMemo(()=>environments.flatMap(env=>projectActivities(env.events)),[environments])
  useEffect(()=>{
    const archived = new Set(activities.filter(activity=>activity.archived).map(activity=>stripKey(activity.target)))
    const current = new Map(sessions.map(session=>[session.key,session]))
    discardComposerImages(target=>{
      const session=current.get(sessionKey(target))
      return archived.has(stripKey(target)) || !!session && (!!session.ended || target.conversationId!==session.target.conversationId)
    })
  },[activities,sessions])

  function openNewSession(target:Target, group:TabGroupId) {
    focusComposer.current=sessionKey(target)
    navigate(target,undefined,group)
  }
  const activity = activities.find(a=>stripKey(a.target)===wanted)
  const managing = section==='manage' && !!activity
  const view = section==='manage' ? (activity && !activity.archived ? 'activities' : 'archive') :
    section==='projects' && !chosen ? 'activities' : section
  const projectsView = view==='projects' && !!chosen
  const settingsView = view==='settings'
  const scope=activity?.target
  const scopeId=scope && stripKey(scope)
  const strip=scopeId ? strips[scopeId] : undefined
  const layout=strip && layoutFor(strip)
  const tab=strip?.tabs.find(t=>tabKey(t)===strip.selected)
  const panelId=tab && tabPanelId(tabKey(tab))
  const current=tab?.kind==='session' ? sessions.find(s=>s.key===sessionKey(tab.target) && !s.ended) : undefined
  useEffect(() => {
    if (!resolution || resolution !== current?.key) return
    const field = document.getElementById(composerFieldId(resolution))
    const area = field?.closest('.chat-view') ?? (panelId ? document.getElementById(panelId) : null)
    const selectors = ['.pending-dock input', '.pending-dock textarea', '.pending-dock button', '.assignment-panel button']
    const control = selectors.map(selector => area?.querySelector<HTMLElement>(selector)).find(Boolean) ?? field
    control?.focus()
    control?.scrollIntoView({block:'nearest'})
    setResolution(undefined)
  }, [resolution, current?.key,panelId])
  const activeDocument=tab && tab.kind!=='session' ? tab : undefined
  const noTab=!!activity && (!tab || (tab.kind==='session' && !current))
  const currentEnv=environments.find(e=>e.id===scope?.environmentId)
  const scopeConnected=currentEnv?.connected
  const environmentId=scope?.environmentId,workspaceId=scope?.workspaceId
  const chosenId=chosen?.id
  const setupTarget=useMemo(()=>environmentId?
    (scopeConnected?{environmentId,...workspaceId&&{workspaceId}}:undefined):
    chosenId?{environmentId:chosenId}:undefined,
  [environmentId,workspaceId,scopeConnected,chosenId])
  const setupKey=setupTarget&&stripKey(setupTarget)
  const [openSetup,setOpenSetup]=useState<string>()
  const assessedSetups=useRef(new Set<string>())
  const agents=useAgentInventory(setupTarget,!!setupKey&&openSetup===setupKey)
  const inventoryId=agents.inventory?.environmentId
  useEffect(()=>{
    if(!setupKey||agents.checking||(!inventoryId&&!agents.error))return
    const id=inventoryId??setupKey
    if(assessedSetups.current.has(id))return
    if(agents.inventory?.clients.some(client=>client.status==='ready') || localStorage.getItem('mirai:agent-setup:'+id))assessedSetups.current.add(id)
    else setOpenSetup(setupKey)
  },[setupKey,agents.inventory,agents.error,agents.checking,inventoryId])
  function dismissAgentSetup(){
    const id=inventoryId??setupKey
    if(id){
      assessedSetups.current.add(id)
      localStorage.setItem('mirai:agent-setup:'+id,'continued')
    }
    setOpenSetup(undefined)
  }
  const environmentEvents=currentEnv?.events
  const subagentsBySession=useMemo(()=>{
    const groups=new Map<string,SubagentTask[]>()
    // Include previous conversations so resetting a chat doesn't hide its subagents.
    const tasks=latestTasks(environmentEvents?.filter(e=>e.kind==='chat.task' && e.target.workspaceId===workspaceId) ?? [])
    for (const task of tasks) {
      const key=sessionKey(task.target), group=groups.get(key)
      if (group) group.push(task)
      else groups.set(key,[task])
    }
    return groups
  },[environmentEvents,workspaceId])
  const lastTabChange=currentEnv?.events.findLast(e=>e.target.workspaceId===workspaceId && (e.kind==='session.ended' || e.kind==='terminal.renamed'))?.sequence
  const projectRevision=currentEnv?.events.findLast(e=>e.target.workspaceId===workspaceId && e.kind.startsWith('worktree.'))?.sequence ?? 0
  // biome-ignore lint/correctness/useExhaustiveDependencies: sessions can end and terminals can be renamed in another window.
  useEffect(()=>{
    if(environmentId && workspaceId && scopeConnected)void update({environmentId,workspaceId})
  },[environmentId,workspaceId,scopeConnected,lastTabChange,update])
  function focusTerminal(item:WorkspaceTab){
    if(item.kind==='terminal')
      document.getElementById(tabPanelId(tabKey(item)))?.querySelector<HTMLTextAreaElement>('.terminal-host textarea')?.focus()
  }
  function openTab(item:WorkspaceTab,group?:TabGroupId){
    setDrawer(undefined); setReview(undefined)
    // A session the service just created (fork, "Continuar no chat") opens before its events arrive.
    if(item.kind==='session') navigate(sessions.find(s=>s.key===sessionKey(item.target))?.target ?? item.target,undefined,group)
    else if(scope){
      focusTerminal(item)
      void update(scope,{open:item,group})
    }
  }
  function selectTab(item:WorkspaceTab){
    if(!scope)return
    setDrawer(undefined)
    const key=tabKey(item)
    if(review){
      const reviewKey=tabKey({kind:'session',target:review.approved})
      if(layout?.groups.some(group=>group.keys.includes(key) && group.keys.includes(reviewKey)))setReview(undefined)
    }
    focusTerminal(item)
    void update(scope,{select:key})
  }
  const activitySessions = sessions.filter(s=>s.target.workspaceId===workspaceId && s.target.environmentId===environmentId)
  const visibleSessions = activitySessions.filter(s=>!s.ended)
  const active = activities.filter(a=>!a.archived), archived = activities.filter(a=>a.archived)
  const connected = environments.some(env => env.connected)
  const waiting = loading || environments.some(env => env.connected === undefined)
  function openPanel(value:'activity') {
    setDrawer(undefined);setPanel(value);setSection('activities')
  }
  function openProjects(add=false) {
    setDrawer(undefined);setSection('projects');setAdding(add)
    void refreshCatalog().catch(()=>{})
  }
  function goHome() {
    setDrawer(undefined);setPanel(undefined);setReview(undefined);select(undefined);setHome(true);setSection('activities')
  }
  const uncertain = new Map<string, Event>()
  for (const env of environments) for (const event of env.events) {
    if (!event.kind.startsWith('delivery.')) continue
    const id = JSON.stringify([env.id,event.payload.delegationId])
    if (event.kind === 'delivery.uncertain') uncertain.set(id,event)
    if (event.kind === 'delivery.delivered' || event.kind === 'delivery.queued') uncertain.delete(id)
  }
  const reviews = [...uncertain.values()]
  function openReview(event:Event) {
    const origin = sessions.find(s=>s.key===sessionKey(event.target))
    if (!origin) return
    navigate(origin.target)
    setReview({sequence:event.sequence,approved:origin.target})
  }
  async function endSession(session: Session) {
    const attempt = ++endAttempt.current
    setEndIssue(undefined)
    try { await window.mirai!.command(command('session.end', session.target)) }
    catch (error) {
      if (attempt !== endAttempt.current) return
      const job = activitySessions.find(s => !s.ended && s.assignment && ['active','blocked'].includes(s.assignment.state) &&
        (s.key === session.key || s.assignment.parentId === session.target.sessionId))
      setEndIssue({row:session.key, target:job?.target ?? session.target, job:job?.key, error})
    }
  }
  const blockedJob = endIssue?.job && activitySessions.find(s => s.key === endIssue.job && s.assignment && ['active','blocked'].includes(s.assignment.state))
  const endReason = blockedJob
    ? `${blockedJob.question ? t('answerPending') : blockedJob.pendingRequests.length ? t('decisionPending') : t('assignmentPending')}: ${blockedJob.title}`
    : endIssue && !endIssue.job ? errorText(endIssue.error) : undefined
  function entry(a:Activity) {
    const open=!panel && !managing && activity===a
    const env=environments.find(e=>e.id===a.target.environmentId)
    return <div key={sessionKey(a.target)} className="nav-activity">
      <div className="nav-activity-row">
        <button type="button" className={open ? 'active-workspace' : undefined} aria-expanded={open} onClick={()=>navigate(a.target)}>
          <Icon name={open ? 'folderOpen' : 'folder'}/>
          <span className="nav-activity-title">{a.title}
            {a.archived && a.expiresAt && <small>{t('deleteOn')} <time dateTime={iso(a.expiresAt)}>{day(a.expiresAt)}</time></small>}</span></button>
        <div className="nav-activity-tools">
          <RenameActivity activity={a} disabled={!env?.connected}/>
          <button type="button" className="session-icon activity-manage" disabled={!env?.connected} aria-label={t('manageNamedActivity', a.title)} title={t('manageActivity')}
            aria-current={managing && activity===a ? 'page' : undefined} onClick={()=>navigate(a.target,'manage')}><Icon name="settings"/></button>
        </div>
      </div>
      {open && <div className="nav-sessions">
        {activitySessions.map(session=>{
          const tasks=subagentsBySession.get(session.key)
          if (session.ended && !tasks) return null
          return <div key={session.key}>
            {session.ended ? <div className="nav-ended-session">{session.title} {t('endedSuffix')}</div> :
              <SessionRow session={session} archived={a.archived} connected={!!scopeConnected} end={()=>endSession(session)}>
                <SessionLink session={session} current={session.key===showSession} open={()=>navigate(session.target)}/>
              </SessionRow>}
            {endReason && endIssue?.row === session.key && <div className="session-end-issue" role="alert">
              <p>{endReason}</p>
              <button type="button" className="ghost-button" onClick={()=>{
                const delivery = reviews.find(e=>sessionKey(e.target) === sessionKey(endIssue.target))
                if (delivery) openReview(delivery)
                else { setResolution(sessionKey(endIssue.target)); navigate(endIssue.target) }
                setEndIssue(undefined)
              }}>{t('resolvePendingItem')}</button>
            </div>}
            {tasks && <SessionSubagents tasks={tasks} sessionTitle={session.title} selected={strip?.selected} open={openTab}/>}
          </div>
        })}
        {scopeConnected && <Terminals target={a.target} currentId={tab?.kind==='terminal' ? tab.terminalId : undefined}
          open={openTab} close={key=>void update(a.target,{close:key})}/>}
        {reviews.filter(event=>stripKey(event.target)===stripKey(a.target)).map(event=><button type="button" className="nav-attention" key={event.operationId} onClick={()=>openReview(event)}>{t('reviewDeliveryPrefix')} {sessions.find(s=>s.key===sessionKey(event.target))?.title}</button>)}
      </div>}
    </div>
  }
  const attention = reviews.length>0 || sessions.some(s=>s.question || s.pendingRequests.length || s.assignment?.state==='blocked')
  const rail:{id:typeof view;label:string;icon:'tasks'|'project'|'archive';disabled?:boolean;badge?:boolean;open:()=>void}[] = [
    {id:'activities',label:attention ? t('activitiesNeedAttention') : t('activities'),icon:'tasks',badge:attention,open:()=>{setDrawer(undefined);setSection('activities')}},
    {id:'projects',label:t('projects'),icon:'project',disabled:!connected,open:()=>openProjects()},
    {id:'archive',label:t('archiveSection'),icon:'archive',open:()=>{setDrawer(undefined);setSection('archive')}},
  ]
  const archiveEmpty = view==='archive' && !activity?.archived
  const browsing = !managing && (view==='activities' || (view==='archive' && !!activity?.archived))
  const exploring = !!activity && !panel && browsing
  const explorerVisible = exploring && (explorerCollapsed ? drawer === 'explorer' : explorerPinned)
  const showChat = !panel && browsing && !activeDocument && !noTab && !!current
  const showSession = showChat && current?.key
  useEffect(()=>{
    if(showSession && showSession===focusComposer.current){document.getElementById(composerFieldId(showSession))?.focus();focusComposer.current=undefined}
  },[showSession])
  // The page's h1 for a session, file or terminal; management pages and the home bring their own.
  const viewTitle = !settingsView && !projectsView && !panel && !archiveEmpty && activity && !managing && !noTab
    ? (activeDocument ? tabTitle(activeDocument,sessions) : current?.title) : undefined
  function toggleNavigation() {
    if (navCollapsed) {
      setDrawer(drawer === 'navigation' ? undefined : 'navigation')
      if (drawer === 'navigation') requestAnimationFrame(()=>document.querySelector<HTMLElement>('.nav-toggle')?.focus())
    } else {
      setDrawer(undefined)
      setNavPinned(!navPinned)
      if (navPinned && document.activeElement?.closest('.sidebar-panel,.sidebar-resizer')) {
        document.querySelector<HTMLElement>('.activity-rail [aria-current=page]')?.focus()
      }
    }
  }
  function toggleExplorer(moveFocus = true) {
    const hiding=explorerVisible
    if (explorerCollapsed) setDrawer(drawer === 'explorer' ? undefined : 'explorer')
    else setExplorerPinned(!explorerPinned)
    // Keep focus in the editor or composer when a shortcut changes the layout.
    if (moveFocus) requestAnimationFrame(()=>window.document.querySelector<HTMLElement>(hiding ? '.explorer-toggle' : '#workspace-explorer .explorer-heading button')?.focus())
  }
  const onSidebarShortcut = useEffectEvent((side: Sidebar, source: Element) => {
    if (side === 'navigation') toggleNavigation()
    else if (exploring) toggleExplorer(!!source.closest('#workspace-explorer,.explorer-toggle,.explorer-resizer'))
    else return false
    return true
  })
  useEffect(()=>registerSidebarToggle((side,source)=>onSidebarShortcut(side,source)),[])
  // The session the person used last in each activity: "Mencionar no chat" writes into its composer.
  const lastSession = useRef(new Map<string,string>())
  if(scopeId && current) lastSession.current.set(scopeId,current.key)
  const mentionTo = visibleSessions.find(s=>s.key===(scopeId && lastSession.current.get(scopeId))) ?? visibleSessions[0]
  const sameArea = (a:Target,b:Target)=>a.environmentId===b.environmentId && a.workspaceId===b.workspaceId && a.projectId===b.projectId && a.worktreeId===b.worktreeId
  const host:TreeHost = {
    archived:activity?.archived,
    open:openTab,
    mention:mentionTo && !activity?.archived ? absolute=>{
      appendToComposer(mentionTo.target,mentionText(absolute,mentionTo.cwd ?? ''))
      focusComposer.current=mentionTo.key
      navigate(mentionTo.target)
    } : undefined,
    retarget:(target,from,to)=>{
      if(!scope || !strip) return
      const replace=strip.tabs.flatMap(t=>{const next=retarget(t,target,from,to);return next===t ? [] : [{from:tabKey(t),tab:next}]})
      if(replace.length) void update(scope,{replace})
    },
    closeFiles:(target,paths)=>{
      if(!scope || !strip) return
      for(const t of strip.tabs) if(t.kind==='file' && sameArea(t.target,target) && paths.some(p=>isInside(t.path,p))) void update(scope,{close:tabKey(t)})
    },
    openPaths:target=>strip?.tabs.flatMap(t=>t.kind==='file' && sameArea(t.target,target) ? [t.path] : []) ?? [],
  }
  const activeFile = activeDocument?.kind==='file' ? {target:activeDocument.target,path:activeDocument.path} : undefined
  function paneContent(item:WorkspaceTab, group:TabGroupId, focused:boolean){
    const open=(value:WorkspaceTab)=>openTab(value,group)
    if(item.kind==='file')return <FileView file={item} saveRef={focused ? saveFile : undefined} editorRef={editor=>{
      if(editor && focusNewFile.current===tabKey(item)){focusNewFile.current=undefined;editor.focus()}
    }}/>
    if(item.kind==='subagent')return <SubagentView tab={item} open={open} events={environmentEvents ?? []}
      session={activitySessions.find(s=>s.key===sessionKey(item.target))} archived={activity?.archived}/>
    if(item.kind!=='session')return <Tools item={item} focused={focused} onChat={target=>navigate(target,undefined,group)}/>
    const session=visibleSessions.find(s=>s.key===sessionKey(item.target))
    if(!session)return null
    const reviewing=review && reviews.find(e=>e.sequence===review.sequence && sessionKey(e.target)===session.key)
    const client=agents.inventory?.clients.find(client=>client.id===(session.provider??'claude'))
    return <>
      {!activity?.archived && <TitleSuggestion session={session} connected={!!scopeConnected}/>}
      {scopeConnected===false && <Notice tone="warn" className="main-notice" role="status">{t('serviceDisconnectedRetryHint')}</Notice>}
      {session.assignment && <AssignmentPanel archived={activity?.archived} session={session} onOpen={target=>navigate(target,undefined,group)}/>}
      {reviewing && review && !activity?.archived ? <DeliveryReview key={reviewing.sequence} delivery={reviewing} approved={review.approved}
        current={session.target} title={session.title} connected={!!scopeConnected} canExecute={client?.status==='ready'} onRefresh={()=>openReview(reviewing)}
        messages={environmentEvents?.filter(e=>(e.kind==='chat.message' || (e.kind==='chat.item' && e.payload.kind==='text' && e.payload.streaming===false && !e.payload.parentId)) &&
          sessionKey(e.target)===session.key && e.target.conversationId===reviewing.target.conversationId) ?? []}/> :
        <Conversation open={open} otherSessions={activitySessions.filter(s=>s.key!==session.key)} key={composerKey(session.target)} session={session}
          connected={!!scopeConnected} archived={activity?.archived} inventory={agents.inventory} checkingAgents={agents.checking}
          previous={session.showPreviousConversations ? environmentEvents?.filter(e=>(e.kind.startsWith('chat.') || e.kind.startsWith('turn.') || e.kind.startsWith('handoff.')) &&
            e.target.sessionId===session.target.sessionId && e.target.conversationId!==session.target.conversationId) : undefined}/>}
    </>
  }
  return <SessionDefaultsContext.Provider value={defaults}><div className="workspace-frame"><div className={'shell' + (explorerVisible ? ' with-explorer' : '') + (drawer === 'navigation' ? ' nav-open' : '')} data-nav-collapsed={navCollapsed || undefined} data-explorer-collapsed={explorerCollapsed || undefined} style={{'--panel-gap':panelGap+'px','--side-width':panelWidth+'px','--explorer-width':explorerWidth+'px'} as CSSProperties}>
    <aside className="sidebar" id="workspace-navigation" inert={drawer==='explorer'} aria-label={t('navigation')}>
      <nav className="activity-rail" aria-label={t('sections')}>
        <button type="button" className="rail-brand" aria-label={t('miraiHome')} title="Mirai" onClick={goHome}><img src="./mirai.svg" width="28" height="28" alt=""/></button>
        {rail.map(item=><button type="button" key={item.id} aria-label={item.label} title={item.label} aria-current={view===item.id ? 'page' : undefined}
          disabled={item.disabled} onClick={()=>{setNavPinned(true);item.open()}}><Icon name={item.icon}/>{item.badge && <span className="rail-badge" aria-hidden="true"/>}</button>)}
        <button type="button" className="rail-settings" aria-label={t('settings')} title={t('settings')} aria-current={settingsView ? 'page' : undefined}
          onClick={()=>{setNavPinned(true);setDrawer(undefined);setSection('settings')}}><Icon name="settings"/></button>
      </nav>
      <div className="sidebar-panel" hidden={!panelWidth}><nav aria-label={projectsView ? t('projects') : view==='archive' ? t('archiveSection') : settingsView ? t('settings') : t('activities')}><div key={view} className="nav-swap">
        {settingsView ? <SettingsList defaults={defaults} selected={settingsPage} select={page=>{setSettingsPage(page);setDrawer(undefined)}}/> :
        projectsView ? <ProjectList projects={catalog.projects} selected={project?.id} adding={adding}
          select={id=>{setProjectId(id);setAdding(false);setDrawer(undefined)}} add={()=>openProjects(true)}/> :
        view==='archive' ? <section className="nav-group" aria-label={t('archiveSection')}><div className="nav-heading"><h2>{t('archiveSection')}</h2></div>
          {!archived.length && <p className="nav-empty">{t('noArchivedActivities')}</p>}
          {archived.map(entry)}
        </section> :
        <section className="nav-group" aria-label={t('activities')}><div className="nav-heading"><h2>{t('activities')}</h2>
          <button type="button" className="nav-add" aria-label={t('newActivity')} title={t('newActivity')} aria-current={panel==='activity' ? 'page' : undefined}
            disabled={!connected} onClick={() => openPanel('activity')}><Icon name="add"/></button></div>
          {!active.length && <p className="nav-empty">{t('noActivitiesYet')}</p>}
          {active.map(entry)}
        </section>}
      </div></nav></div>
    </aside>
    {navPinned && <SidebarResizer width={sideWidth} resize={setSideWidth}/>}
    {/* Only narrow windows show this bar: it opens the navigation drawer and says where the person is. */}
    <header className="workspace-bar">
      <button type="button" className="nav-toggle icon-button" aria-label={t('navigation')} aria-expanded={drawer==='navigation'} aria-controls="workspace-navigation" title={t('navigation')+' ('+shortcut('app.toggleNavigation','Mod+B')+')'} onClick={toggleNavigation}><Icon name="menu"/></button>
      <nav className="breadcrumbs" aria-label={t('breadcrumb')}>
        {settingsView ? <span>{t('settings')}</span> : projectsView ? <span>{t('projects')}</span> : panel ? <span>{t('activities')}</span> : archiveEmpty ? <span>{t('archiveSection')}</span> :
          activity ? <><span>{activity.archived ? t('archiveSection') : t('activities')}</span><span>{activity.title}</span>
            {managing ? <span>{t('manage')}</span> : viewTitle && <span>{viewTitle}</span>}
          </> : <span>{t('home')}</span>}
      </nav>
    </header>
    <main id="workspace-main" inert={!!drawer}>
      {viewTitle && !(showChat && !activity?.archived) && <h1 className="sr-only">{viewTitle}</h1>}
      {environments.filter(env=>env.error).map(env=><Notice key={env.id} className="main-notice" role="status">{env.issue ? formatMessage(env.issue,language) : env.error}</Notice>)}
      {tabError && <Notice tone="error" className="main-notice" role="alert">{tabError}</Notice>}
      {catalogError && projectsView && <Notice tone="error" className="main-notice" role="alert">{catalogError}</Notice>}
      {settingsView ? <SettingsDetail key={settingsPage} page={settingsPage} defaults={defaults} save={setDefaults} environmentId={chosen?.id}
        agents={agents} configureAgents={setupKey?()=>setOpenSetup(setupKey):undefined}/> : projectsView ? loaded && (adding || !project ? <ProjectAdd environmentId={chosen.id} registered={catalog.projects.map(p=>p.path)}
          onSaved={async paths=>{
            const saved=(await refreshCatalog()).find(p=>p.path===paths.at(-1))
            if(saved){setProjectId(saved.id);setAdding(false)}
          }}/> :
          <ProjectDetail key={project.id} project={project} environmentId={chosen.id} refresh={refreshCatalog} activities={activities}
             openActivity={a=>navigate(a.target)}/>) :
       panel && chosen ? <WorkspaceForm environmentId={chosen.id} onOpen={navigate}/> : managing ? <ActivityManagement key={scopeId} activity={activity}
         connected={!!scopeConnected} projectRevision={projectRevision} back={()=>navigate(activity.target)}
         memoryRevision={environmentEvents?.findLast(e=>e.target.workspaceId===workspaceId && e.kind==='memory.updated')?.sequence ?? 0}/> : archiveEmpty ? <EmptyState title={archived.length ? t('chooseAnArchivedActivity') : t('nothingArchived')}>
        <p>{archived.length ? t('archivedActivitySelectionHint') : t('archiveRetentionHint')}</p>
      </EmptyState> : scope && strip && browsing ? <WorkspacePane key={scopeId} activity={scope} strip={strip}
        sessions={visibleSessions} edit={value=>void update(scope,value)} select={selectTab} content={paneContent}
        save={()=>{
          const save=saveFile.current
          if(!save)return false
          save()
          return true
        }}
        actions={(group,item,last)=><>
          {scopeConnected && !activity.archived && <NewTabMenu activity={scope}
            resourceTarget={item?.kind!=='subagent' && item?.target.worktreeId ? item.target : scope}
            split={item && layout ? (['right','bottom','left','top'] as const).filter(side=>canSplitTab(layout,tabKey(item),side))
              .map(side=>({side,run:()=>void update(scope,{split:tabKey(item),side})})) : undefined}
            open={value=>{
              if(value.kind==='session') return openNewSession(value.target,group)
              if(value.kind==='file') focusNewFile.current=tabKey(value)
              openTab(value,group)
            }}/>}
          {last && !explorerVisible && <button type="button" className="icon-button explorer-toggle" aria-label={t('showExplorer')} title={t('showExplorer')+' ('+shortcut('app.toggleExplorer','Mod+Alt+B')+')'}
            aria-expanded={false} aria-controls="workspace-explorer" onClick={()=>toggleExplorer()}><Icon name="panel"/></button>}
        </>}/> : noTab ? null : connected ? <Home onActivity={()=>openPanel('activity')} onProjects={()=>openProjects(true)}/> : <EmptyState title={waiting ? t('connecting') : t('serviceDisconnected')}/>}
    </main>
    {exploring && <aside id="workspace-explorer" aria-label={t('activityExplorer')} className="explorer" hidden={!explorerVisible}>
      <RightSidebar key={sessionKey(activity.target)} activity={activity} revision={projectRevision} host={host} activeFile={activeFile}
        activeDiff={activeDocument?.kind==='diff' ? activeDocument : undefined}
        observing={explorerVisible} close={toggleExplorer} onManage={()=>navigate(activity.target,'manage')}/>
    </aside>}
    {explorerVisible && !explorerCollapsed && <ExplorerResizer width={explorerWidth} resize={setExplorerWidth}/>}
    {drawer && <button type="button" className="drawer-backdrop" aria-label={t('closePanel')} onClick={()=>setDrawer(undefined)}/>}
  </div><SubscriptionFooter target={setupTarget} inventory={agents.inventory} checking={agents.checking}/>
    {setupTarget&&openSetup===setupKey&&<AgentSetup key={setupKey} target={setupTarget} state={agents} dismiss={dismissAgentSetup}/>}
  </div></SessionDefaultsContext.Provider>
}
