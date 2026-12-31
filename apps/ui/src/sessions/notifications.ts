import {layoutFor, sessionKey, tabKey, type TabStrip, type Target} from '@mirai/contracts'
import type {NotificationMode} from '../../../../packages/contracts/src/catalog'
import type {Session} from '../navigation'
import type {EnvironmentView} from '../serviceRecovery'
import {stripKey} from '../tabs/useTabStrips'
import type {Activity} from '../workspaces/WorkspaceForm'

export type SessionNotice = {
  sequence:number
  reason:'sessionReady'|'turnFailed'|'approvalPending'|'questionPending'
  activity:boolean
}

// Visible sessions have already been removed from the unread events.
export function shouldNotifySystem(mode:NotificationMode,focused:boolean,activityKey:string|undefined,target:Target){
  if(mode==='off')return false
  if(!focused)return true
  return mode==='session'||mode==='activity'&&stripKey(target)!==activityKey
}

export function visibleChats(strip:TabStrip|undefined, allowSplit:boolean) {
  const visible=new Set<string>()
  if(!strip)return visible
  const selected=allowSplit ? layoutFor(strip).groups.map(group=>group.selected) : [strip.selected]
  for(const tab of strip.tabs) {
    if(tab.kind==='session' && selected.includes(tabKey(tab)))visible.add(sessionKey(tab.target))
  }
  return visible
}

function candidates(session:Session) {
  const notices:Omit<SessionNotice,'activity'>[]=[]
  if(session.turnNotice)notices.push(session.turnNotice)
  for(const request of session.pendingRequests) {
    const {kind}=request.payload
    if(kind==='question'||kind==='approval')notices.push({
      sequence:request.sequence,reason:kind==='question'?'questionPending':'approvalPending',
    })
  }
  return notices
}

// Each environment has its own sequence. Advancing even for visible sessions prevents
// a tab switch or a later queue update from re-announcing an old event.
export function sessionNotices(previous:Map<string,SessionNotice>, cursors:Map<string,number>,
  environments:EnvironmentView[], sessions:Session[], activities:Activity[], visible:Set<string>) {
  const active=new Map(activities.filter(a=>!a.archived).map(a=>[stripKey(a.target),a.title]))
  const after=new Map(environments.map(env=>[env.id,Math.max(env.historyThrough??0,cursors.get(env.id)??0)]))
  const next=new Map<string,SessionNotice>()
  const fresh:{target:Target; activity:string; session:string; reason:SessionNotice['reason']}[]=[]
  for(const session of sessions){
    const {key,target}=session
    const activity=active.get(stripKey(target))
    if(session.ended || activity===undefined || visible.has(key))continue
    const events=candidates(session)
    const latest=events.findLast(event=>event.sequence>(after.get(target.environmentId)??0))
    if(latest){
      next.set(key,{...latest,activity:true})
      fresh.push({target,activity,session:session.title,reason:latest.reason})
    }else{
      const old=previous.get(key)
      if(old && events.some(event=>event.sequence===old.sequence))next.set(key,old)
    }
  }
  for(const env of environments)cursors.set(env.id,env.events.at(-1)?.sequence??0)
  return {next,fresh}
}
