import {LifecycleIssue} from '../sessions/LifecycleIssue'
import {ManagementIssue} from './ManagementIssue'
import {ActivityRenameIssue} from './ActivityRename'
import {ActivityFolderState, useFolderRetryFocus} from './ActivityFolderState'
import {folderIssue} from './useActivityFolder'
import {DirectoryAccessIssue} from './DirectoryAccess'
import {WorkspaceCreationIssue} from './WorkspaceCreationIssue'
import {Fragment, useEffect, useState} from 'react'
import {Icon} from '../Icon'
import {ActivityItemRow} from '../ActivityItemRow'
import {useSidebarOrder} from './OrderedSection'
import {useActivitySwitch} from './useActivitySwitch'
import {IconButton, Select} from '../ui'
import {locale} from '../settings/locale'
import {t} from '../settings/text'

export default {title:'Composições'}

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
  const [ended,end]=useState<string[]>([])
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
        <IconButton variant="accent" data-nav-add size="xs" icon="add" label={t('newActivity')} title={t('newActivity')}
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
              <div className="nav-activity-tools" data-density="compact" data-action-surface={active ? 'navigation' : 'highlight'}>
                <IconButton icon="settings" data-activity-manage label={t('manageNamedActivity',names[id])} title={t('manageActivity')}
                  aria-current={active&&page==='manage'?'page':undefined} onClick={()=>{select(id);setPage('manage');if(!active)expand(true)}}/>
              </div>
            </div>
            {visible&&<div className="nav-sessions">{sessions.slice(0,id===0?1:2).map((name,i)=>
              ended.includes(`${id}:${i}`)?null:
              <ActivityItemRow key={name} kind="sessão" name={name} end={async()=>{
                end(previous=>[...previous,`${id}:${i}`])
                if(session===i)open(i===0?1:0)
              }}>
                <button type="button" className="nav-session" aria-current={page==='activity'&&session===i?'page':undefined}
                  data-session-alert={id===2 && i===1 && unread ? 'sessionReady' : undefined}
                  aria-description={id===2 && i===1 && unread ? t('sessionReady') : undefined}
                  onClick={()=>{if(id===2 && i===1)setUnread(false);open(i);setPage('activity')}}>
                  <Icon name="chat"/><span className="nav-session-title">{name}</span>
                </button>
              </ActivityItemRow>)}</div>}
          </div>
        </Fragment>
      })}
    </nav></div></div>
  </div>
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
