import {sessionKey, type TabStrip, type Target} from '@mirai/contracts'
import type {NotificationMode} from '../../../../packages/contracts/src/catalog'
import {useEffect, useEffectEvent, useMemo, useRef, useState} from 'react'
import type {Session} from '../navigation'
import type {EnvironmentView} from '../serviceRecovery'
import {t} from '../settings/text'
import type {Activity} from '../workspaces/WorkspaceForm'
import {sessionNotices, shouldNotifySystem, visibleChats, type SessionNotice} from './notifications'

export function useSessionNotifications(environments:EnvironmentView[], sessions:Session[], activities:Activity[],
  mode:NotificationMode, activityKey:string|undefined, strip:TabStrip|undefined, allowSplit:boolean, navigate:(target:Target)=>void) {
  const visible=useMemo(()=>visibleChats(strip,allowSplit),[strip,allowSplit])
  const cursors=useRef(new Map<string,number>())
  const [alerts,setAlerts]=useState(new Map<string,SessionNotice>())
  const notification=useRef<{key:string; notice:Notification}|undefined>(undefined)

  const open=useEffectEvent((key:string)=>{
    const session=sessions.find(s=>s.key===key)
    if(!session || !alerts.has(key))return
    void window.mirai?.focusWindow?.().catch(()=>window.focus())
    navigate(session.target)
  })
  const refresh=useEffectEvent(()=>{
    const focused=document.hasFocus() && !document.hidden
    const {next,fresh}=sessionNotices(alerts,cursors.current,environments,sessions,activities,focused?visible:new Set())
    if(next.size!==alerts.size || fresh.length)setAlerts(next)
    const eligible=fresh.filter(item=>shouldNotifySystem(mode,focused,activityKey,item.target))
    const current=notification.current
    if(current && (mode==='off' || !next.has(current.key) || eligible.length)){
      current.notice.close()
      notification.current=undefined
    }
    if(!eligible.length || !('Notification' in window))return
    const first=eligible[0]
    const key=sessionKey(first.target)
    const title=eligible.length>1 ? t('sessionAlerts',eligible.length) : t(first.reason)
    try{
      const notice=new Notification(title,{body:`${first.activity} · ${first.session}`,tag:'mirai-sessions'})
      notification.current={key,notice}
      notice.onclick=()=>{if(notification.current?.notice===notice)open(key)}
    }catch{
      // OS notifications are optional. The sidebar remains the source of unread state.
    }
  })
  // biome-ignore lint/correctness/useExhaustiveDependencies: refresh also runs on native focus changes.
  useEffect(()=>{refresh()},[environments,sessions,activities,visible,mode,activityKey])
  useEffect(()=>{
    window.addEventListener('focus',refresh)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{
      window.removeEventListener('focus',refresh)
      document.removeEventListener('visibilitychange',refresh)
      notification.current?.notice.close()
    }
  },[])

  function openActivity(items:Session[]){
    setAlerts(previous=>{
      const next=new Map(previous)
      for(const {key} of items){
        const alert=next.get(key)
        if(alert)next.set(key,{...alert,activity:false})
      }
      return next
    })
  }
  return {alerts,openActivity}
}
