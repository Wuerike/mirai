import { PendingDeletions } from './lifecycle/DeletionIssue'
import { MenuItem, RailAction, IconButton, ContextMenu, EmptyState, RecoveryLayer, RecoveryScope } from './ui'
import { orderedItems } from './workspaces/sidebarOrder'
import { OrderedSection, useSidebarOrder, visibleOrder } from './workspaces/OrderedSection'
import { ActivityFolderState, useFolderRetryFocus } from './workspaces/ActivityFolderState'
import { useActivityFolder } from './workspaces/useActivityFolder'
import { useActivitySwitch } from './workspaces/useActivitySwitch'
import { registerSidebarToggle } from './settings/keyboard'
import type { Sidebar } from './settings/keymap'
import { t } from './settings/text'
import { profile, ProfileSnapshot, useProfile } from './settings/profile'
import { stripKey, useTabStrips } from './tabs/useTabStrips'
import { tabTitle } from './tabs/tabTitle'
import { tabButtonId, tabPanelId } from './tabs/WorkspaceTabs'
import { usePaneSize } from './tabs/paneSize'
import { tabGuidance,type RecoveryPanel } from './tabs/tabRecovery'
import { TabRecoveryNotice, type RecoveryActions } from './tabs/TabRecoveryNotice'
import { WorkspacePane } from './tabs/WorkspacePane'
import { useTabCreation } from './tabs/useTabCreation'
import { CreationIssue,SessionSettingsAction } from './tabs/CreationIssue'
import { NewTabMenu } from './tabs/NewTabMenu'
import { Fragment, type CSSProperties, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { projectActivitySessionGroups, projectSessions, sessionKey, useEnvironments, type Session } from './navigation'
import { Conversation } from './chat/Conversation'
import { SubagentView } from './chat/SubagentView'
import { SessionSubagents } from './chat/SessionSubagents'
import {SubscriptionFooter} from './SubscriptionFooter'
import { Home,StartupOffline } from './Home'
import { readFirstUse,finishFirstUse } from './startup'
import { reportWindow,windowAction,clearWindowIssue } from './windowRecovery'
import { saveNavigation } from './windowRecovery'
import { WindowTitleBar } from './WindowTitleBar'
import {ServiceRecoveryNotice} from './ServiceRecoveryNotice'
import { isInside, layoutFor, tabKey, wslPath, type TabGroupId, type WorkspaceTab, type Target } from '@mirai/contracts'
import {ProjectCatalogIssue} from './projects/ProjectCatalogIssue'
import { ProjectAdd, ProjectDetail, ProjectList, useCatalog } from './projects/Catalog'
import { WorkspaceForm, RenameActivity, projectActivities, type Activity } from './workspaces/WorkspaceForm'
import { RightSidebar,type ExplorerControl } from './explorer/RightSidebar'
import { mentionText, retarget, treeExpansionForKey } from './explorer/rules'
import type { TreeHost } from './explorer/FileTree'
import { appendToComposer, composerFieldId, composerKey } from './chat/composerTarget'
import { discardComposerImages } from './chat/composerImages'
import { UntitledView } from './files/UntitledView'
import { useUnsaved } from './files/editorDrafts'
import { FileView, type OpenFile } from './files/FileView'
import { Terminals } from './worktrees/Terminals'
import { Tools } from './worktrees/Tools'
import { SessionLink } from './sessions/SessionActions'
import { useSessionNotifications } from './sessions/useSessionNotifications'
import { notificationField, notificationMode } from '../../../packages/contracts/src/catalog'
import { ActivityManagement } from './workspaces/ActivityManagement'
import { Icon } from './Icon'
import { SessionDefaultsContext, sessionDefaultsFromSettings } from './sessions/defaults'
import { ActivityResume, SessionRow } from './sessions/SessionActions'
import { SettingsDetail, SettingsList, type SettingsPage } from './settings/Settings'
import { AgentSetup } from './settings/AgentSetup'
import {FirstUseGuide} from './settings/FirstUseGuide'
import { useAgentInventory } from './settings/useAgentInventory'
import { preloadModelCatalog } from './chat/useModelCatalog'
import { defaultPanelWidths, ExplorerResizer, SidebarResizer, panelGap, rail as railWidth, useExplorerWidth, useSidebarWidth } from './SidebarResizer'
import { day, iso } from './ui/format'
import './styles'

import { useLocale } from './settings/locale'

export function App({autoOpenGuide=false,skipInitialAgentSetup=false,firstUseError}:{autoOpenGuide?:boolean;skipInitialAgentSetup?:boolean;firstUseError?:unknown}={}) {
  const [guideOpen,setGuideOpen]=useState(autoOpenGuide)
  const [guideFinishing,setGuideFinishing]=useState(false)
  const suppressNextSetup=useRef(skipInitialAgentSetup)
  const language = useLocale()
  // A close notification can arrive after another gesture has opened the same activity menu.
  const menuOpening=useRef(0)
  const [activityMenu,setActivityMenu]=useState<{opening:number;key:string;x:number;y:number;origin:HTMLElement}>()
  const [resolution, setResolution] = useState<string>()
  const settingsValues=useProfile().values
  const defaults=useMemo(()=>sessionDefaultsFromSettings(settingsValues),[settingsValues])
  const [windowWidth,setWindowWidth] = useState(()=>window.innerWidth)
  const [drawer, setDrawer] = useState<Sidebar>()
  const railOpener=useRef(false)
  const [navPinned, setNavPinned] = useState(true)
  const [explorerPinned, setExplorerPinned] = useState(true)
  const [sideWidth, setSideWidth] = useSidebarWidth()
  const [explorerWidth, setExplorerWidth] = useExplorerWidth()
  const availableWidth=windowWidth-2*panelGap
  useEffect(() => {
    if (drawer!=='navigation')railOpener.current=false
    if (!drawer) return
    const container = window.document.getElementById(drawer === 'navigation' ? 'navigation-panel' : 'workspace-explorer')
    container?.querySelector<HTMLButtonElement>(drawer === 'explorer' ? '.explorer-tab[aria-selected=true]' : 'button:not(:disabled)')?.focus()
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape' && !window.document.querySelector('dialog[open], :popover-open')) {
        const trigger=drawer==='explorer' ? '[data-explorer-toggle]' : railOpener.current ? '.activity-rail [aria-current=page]' : '[data-nav-toggle]'
        setDrawer(undefined)
        requestAnimationFrame(()=>document.querySelector<HTMLElement>(trigger)?.focus())
      }
    }
    window.addEventListener('keydown', dismiss)
    return () => {
      window.removeEventListener('keydown', dismiss)
    }
  }, [drawer])
  const { environments, loading, startupIssue, reconnect, retry:retryEnvironments } = useEnvironments()
  const [selected, select] = useState<string>()
  const [collapsedActivity, setCollapsedActivity] = useState<string>()
  const focusComposer=useRef<string>(undefined)
  const focusNewFile=useRef<string>(undefined)
  const saveFile=useRef<(()=>void)|null>(null)
  const {strips,update,issues,dismiss,retry:retryTab}=useTabStrips()
  const [panel, setPanel] = useState<'activity'>()
  const [section, setSection] = useState<'activities'|'projects'|'archive'|'settings'|'manage'>('activities')
  const [settingsPage, setSettingsPage] = useState<SettingsPage>('sessions')
  const [settingsSearch,setSettingsSearch] = useState({query:'',modified:false})
  const [projectId, setProjectId] = useState<string>()
  const [revealedProject,setRevealedProject]=useState<{id:string;request:number;scope?:string}>()
  const [adding, setAdding] = useState(false)
  const chosen = environments.find(env => env.connected)
  const {catalog,loaded,failure:catalogFailure,refresh:refreshCatalog,reviewRemoval,detach:detachCatalog} = useCatalog(chosen?.id)
  const project = catalog.projects.find(p=>p.id===projectId) ?? catalog.projects[0]
  const sessions = useMemo(() => environments.flatMap(env => projectSessions(env.events,language)), [environments,language])
  const restored = useMemo(()=>environments.flatMap(env=>env.events.filter(e=>e.kind==='navigation.selected'))
    .sort((a,b)=>Number(b.payload.time)-Number(a.payload.time) || b.sequence-a.sequence)[0],[environments])
  const wanted = selected ?? (restored && stripKey(restored.target))
  const pendingOpen=useRef<{open:WorkspaceTab;group?:TabGroupId}>(undefined)
  function navigate(target:Target, page?:'manage', group?:TabGroupId, item?:WorkspaceTab) {
    const destination=stripKey(target)
    const open=item??(target.sessionId?{kind:'session' as const,target}:undefined)
    pendingOpen.current=undefined
    if(open){
      if(workspace&&destination===scopeId)void update(target,{open,group})
      else pendingOpen.current={open,group}
    }
    if(!target.sessionId || wanted!==destination)setCollapsedActivity(undefined)
    setDrawer(undefined);select(destination);setPanel(undefined)
    setSection(page ?? (activities.find(a=>a.id===target.workspaceId && a.target.environmentId===target.environmentId)?.archived ? 'archive' : 'activities'))
    void saveNavigation(target)
  }
  const activities = useMemo(()=>{
    const all=environments.flatMap(env=>projectActivities(env.events))
    const counts=new Map<string,number>()
    for(const item of all)counts.set(item.title,(counts.get(item.title)??0)+1)
    for(const item of all)if(counts.get(item.title)!>1)item.identifier=item.id.slice(-8)
    return all
  },[environments])
  useEffect(()=>{
    const archived = new Set(activities.filter(activity=>activity.archived&&!activity.preserveFiles).map(activity=>stripKey(activity.target)))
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
  const selection = activities.find(a=>stripKey(a.target)===wanted)
  const activity = section==='activities'&&!selected&&selection?.preserveFiles?undefined:selection
  const managing = section==='manage' && !!activity
  const view = section==='manage' ? (activity && !activity.archived ? 'activities' : 'archive') :
    section==='projects' && !chosen ? 'activities' : section
  const projectsView = view==='projects' && !!chosen
  const settingsView = view==='settings'
  const activityFormVisible=view==='activities'&&!!panel&&!!chosen
  const scope=activity?.target
  const scopeId=scope && stripKey(scope)
  const [subagentExpansion,setSubagentExpansion]=useState<Record<string,boolean>>({})
  useEffect(()=>{
    setCollapsedActivity(current=>current===scopeId ? current : undefined)
  },[scopeId])
  const currentEnv=environments.find(e=>e.id===scope?.environmentId)
  const scopeConnected=currentEnv?.connected
  const browsing = !managing && (view==='activities' || (view==='archive' && !!activity?.archived))
  const visiting=!!activity && !activityFormVisible && (browsing||managing)
  const folder=useActivityFolder(visiting?activity:undefined,currentEnv)
  const blocked=visiting&&!folder.ready
  const workspace=visiting && folder.ready && !managing
  const blockedSelection=useRef<{id:string;archived:boolean}>(undefined)
  const retryFocus=useFolderRetryFocus(activity)
  useLayoutEffect(()=>{
    const previous=blockedSelection.current
    const archived=!!selection?.archived
    blockedSelection.current=blocked&&wanted?{id:wanted,archived}:undefined
    if(previous&&previous.id===wanted&&previous.archived!==archived&&(section==='activities'||section==='archive'))
      setSection(archived?'archive':'activities')
  },[blocked,wanted,selection?.archived,section])
  useEffect(()=>{
    if(blocked)setActivityMenu(menu=>menu?.key===scopeId?undefined:menu)
  },[blocked,scopeId])
  const strip=workspace && scopeId ? strips[scopeId] : undefined
  const switchActivity=useActivitySwitch(scopeId,!!strip||!!folder.issue)
  const layout=strip && layoutFor(strip)
  const size=usePaneSize(layout,windowWidth)
  const visibleActivity=workspace && !guideOpen ? scopeId : undefined
  const {alerts,openActivity}=useSessionNotifications(environments,sessions,activities,
    notificationMode(settingsValues[notificationField]),visibleActivity,visibleActivity?strip:undefined,size.allowSplit,target=>{
      const group=sessionGroups.get(stripKey(target))
      if(group)openActivity(group.open)
      setCollapsedActivity(undefined)
      navigate(target)
    })
  const required=workspace ? size.required : 480
  const [drawerPreview,setDrawerPreview]=useState<number>()
  const [preferExplorer,setPreferExplorer]=useState(false)
  const room=availableWidth-railWidth-panelGap-required
  const rightFitsAlone=explorerWidth+panelGap<=room
  // A drawer explicitly resized to fit can dock ahead of the hidden navigation.
  // Return to normal window priorities once both fit or the explorer closes.
  const rightFirst=workspace && explorerPinned && (!navPinned || preferExplorer) &&
    rightFitsAlone && sideWidth+explorerWidth+panelGap>room
  const navCollapsed=sideWidth>room || rightFirst
  useEffect(()=>{
    if(!rightFirst)setPreferExplorer(false)
  },[rightFirst])
  useEffect(()=>{if(!drawer)setDrawerPreview(undefined)},[drawer])
  const panelWidth=navPinned || navCollapsed ? sideWidth : 0
  const center=availableWidth-railWidth-panelGap-(navCollapsed?0:panelWidth)
  // Shrinking navigation must give space to the chats, even when the explorer
  // would now fit. Reconsider docking on a new window/layout or explicit open.
  const [heldMinimum,setHeldMinimum]=useState<number>()
  const holdExplorer=heldMinimum===required && workspace && navPinned && explorerPinned
  const explorerFits=(rightFirst || !navPinned || !navCollapsed) && center-explorerWidth-panelGap>=required
  const explorerCollapsed=!explorerFits || holdExplorer
  const dockedExplorer=workspace && explorerPinned && !explorerCollapsed
  const frameWidth=center-(dockedExplorer ? explorerWidth+panelGap : 0)
  const spare=Math.max(0,frameWidth-required)
  const floatingNav=drawer==='navigation' && navCollapsed
  const floatingExplorer=drawer==='explorer' && explorerCollapsed
  const navLimit=Math.floor(windowWidth*.92)-railWidth-2*panelGap
  const explorerLimit=Math.floor(windowWidth*.88)
  const visibleNavWidth=floatingNav ? Math.min(drawerPreview??sideWidth,navLimit) : panelWidth
  const visibleExplorerWidth=floatingExplorer ? Math.min(drawerPreview??explorerWidth,explorerLimit) : explorerWidth
  function resizeExplorer(width:number){
    if(floatingExplorer && width+panelGap<=center-required){
      setExplorerPinned(true)
      setHeldMinimum(undefined)
      if(navCollapsed)setPreferExplorer(true)
    }
    setExplorerWidth(width)
  }
  function resizeNavigation(width:number){
    if(width===sideWidth)return
    if(floatingNav && width<=spare)setNavPinned(true)
    if(workspace && explorerPinned && explorerCollapsed)setHeldMinimum(required)
    setSideWidth(width)
  }
  useEffect(()=>{
    if(!holdExplorer)setHeldMinimum(undefined)
  },[holdExplorer])
  const onWindowResize=useEffectEvent(()=>{
    if(window.innerWidth>windowWidth)setHeldMinimum(undefined)
    setWindowWidth(window.innerWidth)
  })
  useEffect(()=>{
    const resize=()=>onWindowResize()
    window.addEventListener('resize',resize)
    resize()
    return ()=>window.removeEventListener('resize',resize)
  },[])
  useEffect(()=>{
    if(drawer==='navigation' && !navCollapsed || drawer==='explorer' && (!workspace||!explorerCollapsed))setDrawer(undefined)
  },[drawer,navCollapsed,explorerCollapsed,workspace])
  const tab=strip?.tabs.find(t=>tabKey(t)===strip.selected)
  const panelId=tab && tabPanelId(tabKey(tab))
  const [linkedPanel,focusLink]=useState<string>()
  useLayoutEffect(()=>{
    if(!linkedPanel)return
    focusLink(undefined)
    if(panelId!==linkedPanel)return
    const panel=document.getElementById(panelId)
    if(!panel)return
    panel.focus({preventScroll:true})
    // Wait for the lazy editor only while the destination still owns focus.
    const observer=new MutationObserver(ready)
    function ready(){
      const editor=panel?.querySelector<HTMLElement>('.md-document,.code-editor [role=textbox],.editor-fallback textarea')
      if(!editor)return
      stop()
      if(document.activeElement===panel)editor.focus({preventScroll:true})
    }
    function stop(){
      observer.disconnect()
      panel?.removeEventListener('blur',stop)
    }
    panel.addEventListener('blur',stop)
    observer.observe(panel,{subtree:true,childList:true})
    ready()
  },[linkedPanel,panelId])
  const restoreAfterCheck=useRef<string>(undefined)
  function retryFolder(){
    restoreAfterCheck.current=scopeId
    if(!scope)return
    if(folder.issue?.intent==='service')reconnect(scope.environmentId)
    else folder.retry()
  }
  useLayoutEffect(()=>{
    if(!visiting||restoreAfterCheck.current!==scopeId){restoreAfterCheck.current=undefined;return}
    if(!folder.ready||!managing&&!strip)return
    restoreAfterCheck.current=undefined
    if(document.activeElement!==document.body)return
    const destination=tab?document.getElementById(tabButtonId(tabKey(tab))):
      document.querySelector<HTMLElement>('.activity-management .page-header button,.workspace-tabs button:has(+ .new-tab-menu)')
    destination?.focus({preventScroll:true})
  },[scopeId,visiting,folder.ready,managing,strip,tab])
  const current=tab?.kind==='session' ? sessions.find(s=>s.key===sessionKey(tab.target) && !s.ended) : undefined
  useEffect(() => {
    if (!resolution || resolution !== current?.key) return
    const field = document.getElementById(composerFieldId(resolution))
    const area = field?.closest('.chat-view') ?? (panelId ? document.getElementById(panelId) : null)
    const selectors = ['.pending-dock .response-issue button', '.pending-dock input:enabled', '.pending-dock textarea:enabled', '.pending-dock button:enabled']
    const control = selectors.map(selector => area?.querySelector<HTMLElement>(selector)).find(Boolean) ?? field
    control?.focus()
    control?.scrollIntoView({block:'nearest'})
    setResolution(undefined)
  }, [resolution, current?.key,panelId])
  const activeDocument=tab && tab.kind!=='session' ? tab : undefined
  const noTab=!!activity && (!tab || (tab.kind==='session' && !current))
  const [explorerControl,setExplorerControl]=useState<ExplorerControl>()
  const recovery:RecoveryActions|undefined=scope && scopeId ? {
    issues:issues[scopeId] ?? [],connected:!!scopeConnected,
    accept:issue=>dismiss(scope,issue),reveal:revealRecovery,
    retry:issue=>retryTab(scope,issue),
  } : undefined
  const environmentId=scope?.environmentId,workspaceId=scope?.workspaceId
  const distribution=activity && wslPath(activity.path)?.[1].toLowerCase()
  const agentEnvironment=environmentId ? (scopeConnected?environmentId:undefined) : chosen?.id
  // Only WSL needs a workspace to route commands. The workspace itself does not own the account.
  const agentWorkspace=distribution ? workspaceId : undefined
  const setupTarget=useMemo(()=>agentEnvironment?{environmentId:agentEnvironment,...agentWorkspace&&{workspaceId:agentWorkspace}}:undefined,
    [agentEnvironment,agentWorkspace])
  const setupKey=agentEnvironment && JSON.stringify([agentEnvironment,distribution])
  const [openSetup,setOpenSetup]=useState<string>()
  useEffect(()=>{
    if(firstUseError===undefined)return
    reportWindow('preferences:firstUse',firstUseError,async()=>{
      const result=await readFirstUse()
      if(result?.status==='pending'){setOpenSetup(undefined);setGuideOpen(true)}
      if(result?.status==='skipped')setOpenSetup(undefined)
    })
    return ()=>clearWindowIssue('preferences:firstUse')
  },[firstUseError])
  const assessedSetups=useRef(new Set<string>())
  const repairDefault=useRef<'model'|'effort'|null>(null)
  useLayoutEffect(()=>{
    if(!settingsView||settingsPage!=='sessions'||!repairDefault.current)return
    const section=document.querySelector<HTMLElement>('.session-models')
    if(!section)return
    const selector=repairDefault.current==='model'?'.picker-search input':'.picker-effort [role=radio][tabindex="0"]'
    repairDefault.current=null
    section.focus()
    // Inventory detection can replace the entire catalog. Never reclaim
    // focus after the user has moved on to another setting.
    const observer=new MutationObserver(focusDefault)
    function focusDefault(){
      if(document.activeElement!==section){observer.disconnect();return}
      const field=section?.querySelector<HTMLElement>(selector+':enabled')??
        section?.querySelector<HTMLElement>('[data-unavailable] button:enabled')
      if(!field)return
      observer.disconnect()
      field.focus()
    }
    observer.observe(section,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','tabindex']})
    focusDefault()
    return ()=>observer.disconnect()
  },[settingsView,settingsPage])
  const agents=useAgentInventory(setupTarget,setupKey,guideOpen||settingsView&&settingsPage==='sessions'||!!setupKey&&openSetup===setupKey,distribution)
  // Preferences sort by installation status. Publish the groups together, while chat can use partial results.
  const preferenceAgents={...agents,inventory:agents.completed?.inventory,catalogRevisions:agents.completed?.catalogRevisions}
  const activeTarget=useRef(current?.target)
  activeTarget.current=current?.target
  const activeSessionKey=current?.key,activeProvider=current?.provider??'claude'
  const {inventory,catalogRevisions}=agents
  useEffect(()=>{
    const target=activeTarget.current
    if(!activeSessionKey||!target||!scopeConnected||activity?.archived||!inventory)return
    const ready=inventory.clients.filter(agent=>agent.status==='ready').map(agent=>agent.id)
    return preloadModelCatalog(target,activeProvider,ready,catalogRevisions)
  },[activeSessionKey,activeProvider,scopeConnected,activity?.archived,inventory,catalogRevisions])
  const inventoryId=agents.inventory?.environmentId
  useEffect(()=>{
    if(blocked||guideOpen||settingsView||!setupKey||agents.checking||(!inventoryId&&!agents.error))return
    const id=inventoryId??setupKey
    if(suppressNextSetup.current){
      suppressNextSetup.current=false
      assessedSetups.current.add(id)
      localStorage.setItem('mirai:agent-setup:'+id,'continued')
      return
    }
    if(assessedSetups.current.has(id))return
    if(agents.inventory?.clients.some(client=>client.status==='ready') || localStorage.getItem('mirai:agent-setup:'+id))assessedSetups.current.add(id)
    else setOpenSetup(setupKey)
  },[blocked,guideOpen,settingsView,setupKey,agents.inventory,agents.error,agents.checking,inventoryId])
  function dismissAgentSetup(){
    const id=inventoryId??setupKey
    if(id){
      assessedSetups.current.add(id)
      localStorage.setItem('mirai:agent-setup:'+id,'continued')
    }
    setOpenSetup(undefined)
  }
  // Keep the underlying settings page still while the guide autosaves.
  const [background,setBackground]=useState<{profile:ReturnType<typeof profile>;defaults:typeof defaults;agents:typeof preferenceAgents}>()
  function openGuide(){
    setBackground({profile:profile(),defaults,agents:preferenceAgents})
    setOpenSetup(undefined);setGuideOpen(true)
  }
  async function finishGuide(status:'skipped'|'completed'){
    if(guideFinishing)return
    setGuideFinishing(true)
    clearWindowIssue('preferences:firstUse')
    try{await windowAction('preferences:finishFirstUse',finishFirstUse(window.mirai??{},status))}
    finally{
      if(!inventoryId)suppressNextSetup.current=true
      dismissAgentSetup()
      setBackground(undefined);setGuideOpen(false);setGuideFinishing(false)
    }
  }
  const environmentEvents=currentEnv?.events
  const sessionGroups=useMemo(()=>projectActivitySessionGroups(sessions,environments.flatMap(env=>env.events)),[sessions,environments])
  const activityGroup=scopeId ? sessionGroups.get(scopeId) : undefined
  const lastTabChange=currentEnv?.events.findLast(e=>e.target.workspaceId===workspaceId && (e.kind==='session.ended' || e.kind==='terminal.renamed'))?.sequence
  const projectRevision=currentEnv?.events.findLast(e=>e.target.workspaceId===workspaceId && (e.kind.startsWith('worktree.')||e.kind.startsWith('project.')))?.sequence ?? 0
  // biome-ignore lint/correctness/useExhaustiveDependencies: sessions can end and terminals can be renamed in another window.
  useEffect(()=>{
    if(!visiting||folder.issue)pendingOpen.current=undefined
    if(!workspace||!environmentId||!workspaceId)return
    const pending=pendingOpen.current
    pendingOpen.current=undefined
    void update({environmentId,workspaceId},pending&&stripKey(pending.open.target)===scopeId?pending:undefined)
  },[environmentId,workspaceId,scopeId,visiting,workspace,folder.issue,lastTabChange,update])
  function focusTerminal(item:WorkspaceTab){
    if(item.kind==='terminal')
      document.getElementById(tabPanelId(tabKey(item)))?.querySelector<HTMLTextAreaElement>('.terminal-host textarea')?.focus()
  }
  function openTab(item:WorkspaceTab,group?:TabGroupId){
    setDrawer(undefined)
    // A session the service just created can open before its events arrive.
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
    focusTerminal(item)
    void update(scope,{select:key})
  }
  const activitySessions = sessions.filter(s=>s.target.workspaceId===workspaceId && s.target.environmentId===environmentId)
  const visibleSessions = activityGroup?.open ?? []
  const openAtTop=useProfile().values['mirai.activities.openPosition']==='top'
  const topActivity=openAtTop && view==='activities' && !activity?.archived ? scopeId : undefined
  const {sorted:active,controls,issue:orderIssue}=useSidebarOrder('mirai.activityOrder.v1',activities.filter(a=>!a.archived),a=>stripKey(a.target),topActivity)
  const navigation=useRef<HTMLElement>(null)
  useLayoutEffect(()=>{
    const nav=navigation.current
    if(!nav || !scopeId || view!=='activities' || nav.scrollTop<=0)return
    if(topActivity){nav.scrollTop=0;return}
    // Collapsing a long group above the clicked activity can hide it behind the sticky heading.
    const row=nav.querySelector('.nav-activity[data-current] .nav-activity-row')
    const heading=nav.querySelector('.nav-heading')
    if(row && heading){
      const offset=row.getBoundingClientRect().top-heading.getBoundingClientRect().bottom
      if(offset<0)nav.scrollTop+=offset
    }
  },[topActivity,scopeId,view])
  const archived = activities.filter(a=>a.archived)
  const connected = environments.some(env => env.connected)
  const waiting = loading || environments.some(env => env.connected === undefined || env.busy)
  function openPanel(value:'activity') {
    setDrawer(undefined);setPanel(value);setSection('activities')
  }
  function openProjects(add=false) {
    setDrawer(undefined);setSection('projects');setAdding(add)
    detachCatalog()
    void refreshCatalog(undefined,true)
  }
  function entry(a:Activity) {
    const currentActivity=activity===a
    const currentRow=currentActivity && !a.archived
    const selected=currentActivity && !activityFormVisible && !managing
    const key=stripKey(a.target)
    const unavailable=folder.blocked.has(key)||currentActivity&&blocked
    const expanded=currentActivity && folder.ready && collapsedActivity!==key
    const group=sessionGroups.get(key)
    const alert=group?.open.find(session=>alerts.get(session.key)?.activity)
    function setExpanded(value:boolean) {
      if(value && group && alert)openActivity(group.open)
      if(!value || selected)return setCollapsedActivity(value ? undefined : key)
      const open=()=>navigate(a.target)
      if(activity && !a.archived && !drawer && !activityFormVisible && !managing)switchActivity(key,open)
      else open()
    }
    const groupId='activity-sessions-'+encodeURIComponent(key)
    const env=environments.find(e=>e.id===a.target.environmentId)
    const label=a.identifier?[a.title,a.identifier].join(' · '):a.title
    const running=group?.running ?? 0
    const runningLabel=running===1?t('oneSubagentRunning'):t('runningSubagentCount',running)
    function openActivityTab(item:WorkspaceTab){
      if(activity===a){openTab(item);return}
      navigate(a.target,undefined,undefined,item)
    }
    function showMenu(origin:HTMLElement,x:number,y:number){
      if(unavailable)return
      origin.focus({preventScroll:true})
      setActivityMenu({opening:++menuOpening.current,key,x,y,origin})
    }
    const reorder=a.archived||unavailable ? {} : controls(key)
    return <div key={sessionKey(a.target)} className="nav-activity" data-current={currentRow||undefined} data-drop={reorder['data-drop']}>
      <RenameActivity activity={a} disabled={!env?.connected||unavailable} suspended={unavailable} onContextMenu={event=>{
        const origin=event.currentTarget.querySelector<HTMLElement>('.nav-activity-link')
        if(origin){event.preventDefault();showMenu(origin,event.clientX,event.clientY)}
      }}>{pencil=><>
        <button type="button" className="nav-activity-link" {...reorder} data-session-alert={alert ? true : undefined}
          aria-description={alert ? t('activitiesNeedAttention') : undefined}
          title={reorder.draggable?label+' (Alt+↑ / Alt+↓)':label} aria-current={selected?'page':undefined}
          aria-expanded={expanded} aria-controls={expanded ? groupId : undefined} onClick={()=>setExpanded(!selected || !expanded)} onKeyDown={event=>{
            reorder.onKeyDown?.(event)
            if(event.defaultPrevented)return
            if((event.key==='F10'&&event.shiftKey)||event.key==='ContextMenu'){
              event.preventDefault()
              const box=event.currentTarget.getBoundingClientRect()
              showMenu(event.currentTarget,box.left+24,box.bottom)
              return
            }
            const next=treeExpansionForKey(event.key,expanded)
            if(next!==undefined){event.preventDefault();setExpanded(next)}
          }}>
          <Icon name={expanded ? 'folderOpen' : 'folder'}/>
          <span className="nav-activity-title">{a.title}{a.identifier&&<small>{a.identifier}</small>}
            {a.archived && a.expiresAt && <small>{t('deleteOn')} <time dateTime={iso(a.expiresAt)}>{day(a.expiresAt)}</time></small>}
          </span>{!expanded&&running>0&&<small className="nav-activity-running" title={runningLabel}><span aria-hidden="true">{running}</span><span className="sr-only">{runningLabel}</span></small>}</button>
        <div className="nav-activity-tools" data-density="compact" data-action-surface={currentRow ? 'navigation' : 'highlight'}>
          {!unavailable&&!a.archived&&group&&<ActivityResume title={label} sessions={group.ended} activeSessions={group.open} connected={!!env?.connected} open={navigate}/>}
          {pencil}
          <IconButton icon="settings" data-activity-manage disabled={!env?.connected||unavailable} label={t('manageNamedActivity', label)} title={t('manageActivity')} aria-current={managing && activity===a ? 'page' : undefined} onClick={()=>navigate(a.target,'manage')}/>
        </div>
      </>}</RenameActivity>
      {!unavailable&&<ActivityContextMenu activity={a} connected={!!env?.connected} hasEnded={!!group?.ended.length}
        position={activityMenu?.key===key?activityMenu:undefined} close={()=>setActivityMenu(current=>current===activityMenu?undefined:current)}
        open={item=>{
          if(item.kind==='session'){focusComposer.current=sessionKey(item.target);navigate(item.target)}
          else navigate(a.target,undefined,undefined,item)
        }}/>}
      {expanded && <div className="nav-sessions" id={groupId}>
        {group && <OrderedSection scope={key} kind="sessions" items={group.open} identify={session=>session.key}>
          {(session,props)=>{
          const tasks=group.tasks.get(session.key)
          return <div key={session.key}>
            <SessionRow session={session} archived={a.archived} connected={!!env?.connected} resolve={()=>{setResolution(session.key);navigate(session.target)}}>
                <SessionLink reorder={props} session={session} current={session.key===showSession} alert={alerts.get(session.key)?.reason} open={()=>navigate(session.target)}/>
            </SessionRow>
            {tasks && <SessionSubagents tasks={tasks} selectedConversation={tab?.target.conversationId} sessionTitle={session.title} selected={activity===a ? strip?.selected : undefined}
              expanded={subagentExpansion[session.key]??true} expand={value=>setSubagentExpansion(current=>({...current,[session.key]:value}))}
              open={openActivityTab}/>}
          </div>
        }}
        </OrderedSection>}
        {env?.connected && <Terminals target={a.target} currentId={activity===a&&tab?.kind==='terminal' ? tab.terminalId : undefined}
          open={openActivityTab} close={key=>void update(a.target,{close:key})}/>}
      </div>}
    </div>
  }
  const attention = sessions.some(s=>s.pendingRequests.length)
  const rail:{id:typeof view;label:string;icon:'tasks'|'project'|'archive'|'settings';disabled?:boolean;badge?:boolean;open:()=>void}[] = [
    {id:'activities',label:attention ? t('activitiesNeedAttention') : t('activities'),icon:'tasks',badge:attention,open:()=>{
      if(activity?.preserveFiles)select('')
      setDrawer(undefined);setSection('activities')
    }},
    {id:'projects',label:t('projects'),icon:'project',disabled:!connected,open:()=>openProjects()},
    {id:'archive',label:t('archiveSection'),icon:'archive',open:()=>{setDrawer(undefined);setSection('archive')}},
    {id:'settings',label:t('settings'),icon:'settings',open:()=>{setDrawer(undefined);setSection('settings')}},
  ]
  const archiveEmpty = view==='archive' && !activity?.archived
  const exploring = workspace
  const explorerVisible = exploring && (explorerCollapsed ? drawer === 'explorer' : explorerPinned)
  const showChat = workspace && !activeDocument && !noTab && !!current
  const showSession = showChat && current?.key
  useEffect(()=>{
    if(showSession && showSession===focusComposer.current){document.getElementById(composerFieldId(showSession))?.focus();focusComposer.current=undefined}
  },[showSession])
  // The page's h1 for a session, file or terminal; management pages and the home bring their own.
  useUnsaved()
  const viewTitle = workspace && !noTab
    ? (activeDocument ? tabTitle(activeDocument,sessions) : current?.title) : undefined
  function resetLayout(){
    setDrawer(undefined)
    setDrawerPreview(undefined)
    setHeldMinimum(undefined)
    setPreferExplorer(false)
    setNavPinned(true)
    setExplorerPinned(true)
    setSideWidth(defaultPanelWidths.navigation)
    setExplorerWidth(defaultPanelWidths.explorer)
    if(workspace && scope && layout?.split)void update(scope,{resetLayout:true})
  }
  function toggleNavigation() {
    if (navCollapsed) {
      setDrawer(drawer === 'navigation' ? undefined : 'navigation')
      if (drawer === 'navigation') requestAnimationFrame(()=>{
        // A second shortcut may already have opened the other drawer.
        if (!document.querySelector('.drawer-backdrop')) document.querySelector<HTMLElement>('[data-nav-toggle]')?.focus()
      })
    } else {
      setDrawer(undefined)
      setNavPinned(!navPinned)
      if (navPinned && document.activeElement?.closest('.sidebar-panel,.sidebar-resizer')) {
        document.querySelector<HTMLElement>('.activity-rail [aria-current=page]')?.focus()
      }
    }
  }
  const navigationPanel={id:'navigation-panel',expanded:navCollapsed ? drawer==='navigation' : navPinned,toggle:()=>{
    if(navCollapsed && drawer!=='navigation')railOpener.current=true
    toggleNavigation()
  }}
  function openRailSection(open:()=>void) {
    open()
    if(navCollapsed){
      railOpener.current=true
      setDrawer('navigation')
    }else setNavPinned(true)
  }
  function toggleExplorer(moveFocus = true) {
    const hiding=explorerVisible
    if (holdExplorer && explorerFits){
      setHeldMinimum(undefined)
      setDrawer(undefined)
    } else if (explorerCollapsed) setDrawer(drawer === 'explorer' ? undefined : 'explorer')
    else setExplorerPinned(!explorerPinned)
    // Keep focus in the editor or composer when a shortcut changes the layout.
    if (moveFocus) requestAnimationFrame(()=>window.document.querySelector<HTMLElement>(hiding ? '[data-explorer-toggle]' : '#workspace-explorer .explorer-tab[aria-selected=true]')?.focus())
  }
  function revealRecovery(panel:RecoveryPanel){
    if(panel==='navigation'){
      if(!navigationPanel.expanded)toggleNavigation()
      setCollapsedActivity(undefined)
    }else{
      if(!explorerVisible)toggleExplorer(false)
      explorerControl?.select(panel)
    }
    requestAnimationFrame(()=>document.querySelector<HTMLElement>(
      panel==='navigation'?'.sidebar-panel .tab-side-issues button':'#workspace-explorer .tab-side-issues button'
    )?.focus())
  }
  // Route once. Hidden panels never swallow a pending action or open on their own.
  function recoveryAt(place:'strip'|'navigation'|'explorer'):RecoveryActions|undefined{
    if(!recovery || !workspace || !strip)return
    const items=recovery.issues.filter(issue=>{
      const {panel}=tabGuidance(issue)
      const location=panel==='navigation' && navigationPanel.expanded ? 'navigation' :
        panel && panel===explorerControl?.tab && explorerVisible ? 'explorer' : 'strip'
      return place===location
    })
    return {...recovery,issues:items,reveal:place==='strip'?revealRecovery:undefined}
  }
  const navRecovery=recoveryAt('navigation'),explorerRecovery=recoveryAt('explorer')
  const onSidebarShortcut = useEffectEvent((side: Sidebar, source: Element) => {
    if (side === 'navigation') toggleNavigation()
    else if (exploring) toggleExplorer(!!source.closest('#workspace-explorer,[data-explorer-toggle],.explorer-resizer'))
    else return false
    return true
  })
  useEffect(()=>registerSidebarToggle((side,source)=>onSidebarShortcut(side,source)),[])
  // The session the person used last in each activity: "Mencionar no chat" writes into its composer.
  const lastSession = useRef(new Map<string,string>())
  if(scopeId && current) lastSession.current.set(scopeId,current.key)
  const mentionTo = visibleSessions.find(s=>s.key===(scopeId && lastSession.current.get(scopeId))) ?? visibleSessions[0]
  const recent=useRef<string[]>([])
  useEffect(()=>{
    if(activeSessionKey)recent.current=[activeSessionKey,...recent.current.filter(key=>key!==activeSessionKey)]
  },[activeSessionKey])
  function snippetDestinations(){
    if(activity?.archived || !scopeId)return []
    const shown=new Set(layout?.groups.map(group=>group.selected))
    const order=visibleOrder(`mirai.sessions.order.v1.${scopeId}`).keys
    const sessions=orderedItems(visibleSessions,order,session=>session.key)
    const byRecency=orderedItems(sessions,recent.current,session=>session.key)
    const inPane=(session:Session)=>Number(shown.has(tabKey({kind:'session',target:session.target})))
    return byRecency.sort((a,b)=>inPane(b)-inPane(a))
  }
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
  async function savedUntitled(file:OpenFile,close=false){
    if(!scope)return
    if(close){
      await update(scope,{close:tabKey(file),remember:true})
    }else{
      focusNewFile.current=tabKey(file)
      await update(scope)
    }
  }
  function paneContent(item:WorkspaceTab, group:TabGroupId, focused:boolean){
    const open=(value:WorkspaceTab)=>openTab(value,group)
    if(item.kind==='untitled')return <UntitledView file={item} saveRef={focused ? saveFile : undefined}
      onSaved={file=>void savedUntitled(file)} editorRef={editor=>{
        if(editor && focusNewFile.current===tabKey(item)){focusNewFile.current=undefined;editor.focus()}
      }}/>
    if(item.kind==='file')return <FileView file={item} destinations={snippetDestinations}
      openFile={(path,background)=>{
        const file={kind:'file' as const,target:item.target,path}
        if(background){
          if(scope)void update(scope,{open:file,group,background:true})
        }else{
          focusLink(tabPanelId(tabKey(file)))
          open(file)
        }
      }}
      onSnippet={session=>{
        focusComposer.current=session.key
        navigate(session.target)
      }} saveRef={focused ? saveFile : undefined} editorRef={editor=>{
      if(editor && focusNewFile.current===tabKey(item)){focusNewFile.current=undefined;editor.focus()}
    }}/>
    if(item.kind==='subagent')return <SubagentView tab={item} open={open} events={environmentEvents ?? []}
      session={activitySessions.find(s=>s.key===sessionKey(item.target))} archived={activity?.archived}/>
    if(item.kind!=='session')return <Tools item={item} focused={focused}/>
    const session=visibleSessions.find(s=>s.key===sessionKey(item.target))
    if(!session)return null
    return <Fragment key={composerKey(session.target)}>
      <Conversation configure={setupKey?()=>setOpenSetup(setupKey):undefined} open={open} otherSessions={activitySessions.filter(s=>s.key!==session.key)} session={session}
        projectRevision={projectRevision} revealProject={id=>{setRevealedProject(previous=>({id,request:(previous?.request??0)+1,scope:scopeId}));if(!explorerVisible)toggleExplorer(false)}}
        connected={!!scopeConnected} archived={activity?.archived} inventory={agents.inventory} catalogRevisions={catalogRevisions} checkingAgents={agents.checking} agentDetectionError={agents.error} detectAgents={agents.detect}
        previous={session.showPreviousConversations || session.archivedHistory?.length ? environmentEvents?.filter(e=>
          e.target.sessionId===session.target.sessionId && e.target.conversationId!==session.target.conversationId &&
          (session.showPreviousConversations || session.archivedHistory?.includes(e.target.conversationId ?? '')) &&
          (e.kind.startsWith('chat.') || e.kind.startsWith('turn.') || e.kind.startsWith('handoff.'))) : undefined}/>
    </Fragment>
  }
  return <SessionSettingsAction.Provider value={field=>{
    repairDefault.current=field
    setSettingsSearch({query:'',modified:false})
    setSettingsPage('sessions')
    setDrawer(undefined)
    setSection('settings')
  }}><SessionDefaultsContext.Provider value={defaults}><div className="workspace-frame" style={{'--panel-gap':panelGap+'px'} as CSSProperties}>
    <WindowTitleBar resetLayout={resetLayout} navigationVisible={navigationPanel.expanded}
      toggleNavigation={toggleNavigation} explorerVisible={explorerVisible} toggleExplorer={exploring ? ()=>toggleExplorer() : undefined}/>
    <div className={'shell' + (explorerVisible ? ' with-explorer' : '') + (drawer === 'navigation' ? ' nav-open' : '')} data-nav-collapsed={navCollapsed || undefined} data-explorer-collapsed={explorerCollapsed || undefined} style={{'--side-width':visibleNavWidth+'px','--explorer-width':visibleExplorerWidth+'px'} as CSSProperties}>
    <RecoveryLayer>
    <aside className="sidebar" id="workspace-navigation" inert={drawer==='explorer'&&!navCollapsed} aria-label={t('navigation')}>
      <nav className="activity-rail" aria-label={t('sections')}>
        {rail.map(item=><RailAction key={item.id} label={item.label} icon={item.icon} current={view===item.id}
          panel={navigationPanel} disabled={item.disabled} badge={item.badge} onClick={()=>openRailSection(item.open)}/>)}
      </nav>
      <div id={navigationPanel.id} className="sidebar-panel" hidden={!navigationPanel.expanded}><RecoveryLayer inherit={!floatingNav}><nav ref={navigation} aria-label={projectsView ? t('projects') : view==='archive' ? t('archiveSection') : settingsView ? t('settings') : t('activities')}><div key={view} className="nav-swap">
        {settingsView ? <SettingsList selected={settingsPage} search={settingsSearch} setSearch={setSettingsSearch} showResults={()=>setDrawer(undefined)} select={page=>{setSettingsPage(page);setSettingsSearch({query:'',modified:false});setDrawer(undefined)}}/> :
        projectsView ? <ProjectList projects={catalog.projects} loaded={loaded} selected={project?.id} adding={adding}
          select={id=>{detachCatalog();setProjectId(id);setAdding(false);setDrawer(undefined)}} add={()=>openProjects(true)}/> :
        view==='archive' ? <section className="nav-group" aria-label={t('archiveSection')}><div className="nav-heading"><h2>{t('archiveSection')}</h2></div>
          {!archived.length && <p className="nav-empty">{t('noArchivedActivities')}</p>}
          {archived.map(entry)}
        </section> :
        <section className="nav-group" aria-label={t('activities')}><div className="nav-heading"><h2>{t('activities')}</h2>
          <IconButton variant="accent" data-nav-add size="xs" label={t('newActivity')} title={t('newActivity')} aria-current={panel==='activity' ? 'page' : undefined}
            disabled={!connected} onClick={() => openPanel('activity')} icon="add"/></div>
          {orderIssue}
          {!active.length && <p className="nav-empty">{t('noActivitiesYet')}</p>}
          {active.map((item,index)=><Fragment key={stripKey(item.target)}>
            {topActivity && index===1 && <h3 className="nav-other-activities">{t('otherActivities')}</h3>}
            {entry(item)}
          </Fragment>)}
        </section>}
      </div></nav>
      {navRecovery && <TabRecoveryNotice side actions={navRecovery} shared={floatingNav}/>}
      </RecoveryLayer>
      </div>
    </aside>
    {navigationPanel.expanded && !floatingExplorer && <SidebarResizer width={visibleNavWidth} available={floatingNav?navLimit:sideWidth+spare}
      preview={floatingNav?setDrawerPreview:undefined} resize={resizeNavigation}/>}
    <main id="workspace-main" inert={!!drawer}>
      <PendingDeletions active={blocked||managing&&activity.archived?activity.target:undefined}/>
      {viewTitle && !(showChat && !activity?.archived) && <h1 className="sr-only">{viewTitle}</h1>}
      {(connected||managing||archiveEmpty||settingsView||browsing&&!!(strip||recovery?.issues.length))&&
        environments.toSorted((a,b)=>Number(b===currentEnv)-Number(a===currentEnv)).map(env=>env.failure&&!(blocked&&env===currentEnv)&&<ServiceRecoveryNotice key={env.id} issue={env.failure}
            current={env===currentEnv&&(workspace||managing)} environment={env.id==='local'?t('environmentLocal'):env.id} retry={()=>reconnect(env.id)} busy={env.busy}/>)}
      {catalogFailure&&!guideOpen&&(projectsView||catalogFailure.stage==='registered')&&<ProjectCatalogIssue {...catalogFailure}/>}
      {projectsView&&!loaded&&!catalogFailure&&<p className="main-notice" role="status">{t('loadingProjects')}</p>}
      {panel && chosen && <div style={{display:activityFormVisible?'contents':'none'}} inert={!activityFormVisible}>
        <RecoveryScope active={activityFormVisible}><WorkspaceForm environmentId={chosen.id} onOpen={navigate}/></RecoveryScope>
      </div>}
      {settingsView ? <ProfileSnapshot.Provider value={background?.profile}><SettingsDetail key={settingsPage} page={settingsPage} defaults={background?.defaults??defaults} search={settingsSearch} setSearch={setSettingsSearch} focusSearch={()=>{setNavPinned(true);if(navCollapsed)setDrawer('navigation');else setDrawer(undefined);requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('[data-settings-search]')?.focus())}}
        agents={background?.agents??preferenceAgents} openGuide={openGuide}/></ProfileSnapshot.Provider> : projectsView ? loaded && (adding || !project ? <ProjectAdd environmentId={chosen.id} registered={catalog.projects.map(p=>p.path)}
          onSaved={async paths=>{
            if(!paths.length)setAdding(true)
            await refreshCatalog({paths,complete:projects=>{
              const saved=projects.find(p=>p.path===paths.at(-1))
              if(saved){setProjectId(saved.id);setAdding(false)}
            }})
          }}/> :
          <ProjectDetail key={JSON.stringify([chosen.id,project.id,project.path])} project={project} reviewRemoval={reviewRemoval} refresh={refreshCatalog} activities={activities}
             openActivity={a=>navigate(a.target)}/>) :
       activityFormVisible ? null : blocked ? <ActivityFolderState key={scopeId} activity={activity} issue={folder.issue}
         busy={folder.busy} retry={retryFolder} retryFocus={retryFocus}/> : managing ? <ActivityManagement key={scopeId} activity={activity}
         connected={!!scopeConnected} projectRevision={projectRevision} back={()=>navigate(activity.target)}
         memoryRevision={environmentEvents?.findLast(e=>e.target.workspaceId===workspaceId && e.kind==='memory.updated')?.sequence ?? 0}/> : archiveEmpty ? <EmptyState title={archived.length ? t('chooseAnArchivedActivity') : t('nothingArchived')}>
        <p>{archived.length ? t('archivedActivitySelectionHint') : t('archiveRetentionHint')}</p>
      </EmptyState> : scope && strip && browsing ? <WorkspacePane key={scopeId} activity={scope} strip={strip} recovery={recoveryAt('strip')}
        frameWidth={frameWidth} minimum={size.minimum} allowSplit={size.allowSplit}
        sessions={visibleSessions} editable={!!scopeConnected&&!activity.archived} edit={value=>void update(scope,value)} select={selectTab} content={paneContent}
        saved={file=>void savedUntitled(file,true)}
        save={()=>{
          const save=saveFile.current
          if(!save)return false
          save()
          return true
        }}
        actions={(group,item)=>scopeConnected && !activity.archived &&
          <NewTabMenu activity={scope} tabs={strip.tabs}
            resourceTarget={item?.kind!=='subagent' && item?.target.worktreeId ? item.target : scope}
            open={value=>{
              if(value.kind==='session') return openNewSession(value.target,group)
              if(value.kind==='file'||value.kind==='untitled') focusNewFile.current=tabKey(value)
              openTab(value,group)
            }}/>}/> : browsing && recovery?.issues.length ? <TabRecoveryNotice inline actions={recovery}/> : !connected ?
          waiting&&!startupIssue ? <EmptyState title={t('connecting')}/> : <StartupOffline retry={retryEnvironments} busy={waiting} issue={startupIssue}/> :
          noTab ? null : <Home onActivity={()=>openPanel('activity')} onProjects={()=>openProjects(true)}/>}
    </main>
    {exploring && <aside id="workspace-explorer" aria-labelledby="explorer-region-title" className="explorer" hidden={!explorerVisible}>
      <h2 className="sr-only" id="explorer-region-title">{t('activityExplorer')}</h2>
      <RightSidebar onControl={setExplorerControl} key={sessionKey(activity.target)} activity={activity} revision={projectRevision} host={host} activeFile={activeFile}
        activeDiff={activeDocument?.kind==='diff' ? activeDocument : undefined}
        observing={explorerVisible} revealedProject={revealedProject?.scope===scopeId?revealedProject:undefined} onProject={id=>{setProjectId(id);openProjects()}} onManage={()=>navigate(activity.target,'manage')}/>
      {explorerRecovery && <TabRecoveryNotice side actions={explorerRecovery}/>}
    </aside>}
    {explorerVisible && !floatingNav && <ExplorerResizer width={visibleExplorerWidth} available={floatingExplorer?explorerLimit:explorerWidth+spare}
      preview={floatingExplorer?setDrawerPreview:undefined} resize={resizeExplorer}/>}
    {drawer && <button type="button" className="drawer-backdrop" aria-label={t('closePanel')} onClick={()=>setDrawer(undefined)}/>}
    </RecoveryLayer>
  </div><SubscriptionFooter configure={!blocked&&setupKey?()=>setOpenSetup(setupKey):undefined}
    detect={()=>void agents.detect()} detectionFailed={!!agents.error} updatesVisible={settingsView&&settingsPage==='updates'} target={setupTarget} inventory={inventory?.status==='checking'?undefined:inventory} checking={agents.checking}/>
    {guideOpen&&<FirstUseGuide defaults={defaults} agents={preferenceAgents} onRetryEnvironment={retryEnvironments} environmentBusy={waiting} environmentIssue={startupIssue} finishing={guideFinishing} onClose={status=>void finishGuide(status)} onProjectsChanged={paths=>{if(chosen&&chosen.id===setupTarget?.environmentId)void refreshCatalog({paths})}}/>}
    {!blocked&&!guideOpen&&setupTarget&&openSetup===setupKey&&<AgentSetup key={setupKey} target={setupTarget} state={agents} dismiss={dismissAgentSetup}/>}
  </div></SessionDefaultsContext.Provider></SessionSettingsAction.Provider>
}

function ActivityContextMenu({activity,connected,hasEnded,position,close,open}:{
  activity:Activity;connected:boolean;hasEnded:boolean;position?:{opening:number;x:number;y:number;origin:HTMLElement}
  close:()=>void;open:(tab:WorkspaceTab)=>void
}){
  const creation=useTabCreation(activity.target,activity.target,open,true)
  const {busy,issue,create}=creation
  const checking=issue?.outcome==='unknown'
  function fromIcon(selector:string){
    if(!position)return
    const button=position.origin.closest('.nav-activity-row')?.querySelector<HTMLButtonElement>(selector)
    position.origin.focus({preventScroll:true})
    button?.click()
  }
  return <>{position&&<ContextMenu key={position.opening} x={position.x} y={position.y} label={t('actionsForEntry',activity.title)} onClose={close}>
    <MenuItem disabled={!connected||activity.archived||busy||checking} onClick={()=>void create('session')}><Icon name="chat"/>{t('newSession')}</MenuItem>
    <MenuItem disabled={!connected||activity.archived||busy||checking} onClick={()=>void create('terminal')}><Icon name="terminal"/>{t('newTerminal')}</MenuItem>
    <MenuItem disabled={!connected||activity.archived||!hasEnded} onClick={()=>fromIcon('[data-activity-resume]')}><Icon name="archive"/>{t('viewEndedSessions')}</MenuItem>
    <MenuItem disabled={!connected} onClick={()=>fromIcon('[data-rename-item]')}><Icon name="edit"/>{t('renameActivity')}</MenuItem>
    <MenuItem disabled={!connected} onClick={()=>fromIcon('[data-activity-manage]')}><Icon name="settings"/>{t('manageActivity')}</MenuItem>
  </ContextMenu>}
    <CreationIssue creation={creation} activity={activity.title} connected={connected}/>
  </>
}
