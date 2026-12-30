import {Details} from './tabs/TabRecoveryNotice'
import type {ActionReport} from './tabs/tabRecovery'
import {readUsage,usageIssue} from './subscriptionRecovery'
import { SegmentedControl, AnchoredPanel, Button, IconButton, DialogFooter } from './ui'
import { formats } from './ui/format'
import {locale,useLocale} from './settings/locale'
import { t } from './settings/text'
import {memo,useCallback,useEffect,useEffectEvent,useMemo,useRef,useState} from 'react'
import {command,providerNames,type AgentInventoryState,type ProviderName,type SubscriptionUsage,type Target,type UsageBalance,type UsageWindow} from '@mirai/contracts'
import {UpdateNotice} from './updates/UpdateNotice'
import {Icon} from './Icon'
import {detectedAgents} from './settings/useAgentInventory'

const providers=Object.keys(providerNames) as ProviderName[]
function metric(value:UsageBalance|UsageWindow|null){
  if(!value)return t('unavailable')
  if('percent' in value)return formats().numbers.format(value.percent)+'%'
  const {money,numbers}=formats()
  const amount=typeof value.value==='number'?(/^[A-Z]{3}$/.test(value.unit)?money:numbers).format(value.value):value.value
  return amount+' '+(value.unit==='credits'?t('credits'):value.unit==='requests'?t('requests'):value.unit)
}
function summaryMetric(value:SubscriptionUsage['summary']){
  return value?.label==='Extra'&&'percent' in value?`${value.label} ${metric(value)}`:metric(value)
}
function Time({at}:{at:number}){
  const date=new Date(at)
  return <time dateTime={date.toISOString()}>{date.toLocaleString(locale())}</time>
}
const marks={claude:'claudeMark',codex:'terminal',opencode:'code',antigravity:'compassStar',copilot:'copilotMark'} as const
function Bar({used,remaining=false}:{used:number;remaining?:boolean}){
  const width=Math.max(0,Math.min(100,remaining?100-used:used))
  return <span aria-hidden="true" className="usage-bar" data-level={used>=90?'critical':used>=80?'warning':'normal'}>
    <span style={{width:width+'%'}}/>
  </span>
}
function Reset({at,now}:{at:number;now:number}){
  const minutes=Math.ceil((at-now)/60000)
  if(minutes<=0)return <Time at={at}/>
  const days=Math.floor(minutes/1440),hours=Math.floor(minutes/60)%24
  const duration=days?days+'d '+hours+'h':(hours?hours+'h ':'')+minutes%60+'m'
  return <time dateTime={new Date(at).toISOString()} title={new Date(at).toLocaleString(locale())}>{t('usageResetIn')} {duration}</time>
}
export function UsageRecovery({issue,retry,busy=false,compact=false}:{compact?:boolean;issue:ActionReport;retry:()=>void;busy?:boolean}){
  const [details,show]=useState(false)
  const hint=issue.cause==='usageStale'?compact?'usagePrevious':'usageStaleHint':issue.cause==='invalidResponse'?'usageInvalidHint':
    ['serviceDisconnected','environmentUnavailable','ETIMEDOUT','ECONNRESET'].includes(issue.cause)?'usageOfflineHint':'usageUnavailableHint'
  return <div className="usage-recovery">
    <p role="status" aria-atomic="true" className="attention-text"><Icon name="alert"/> {t(hint)}</p>
    <div className="actions">
      <Button size="sm" loading={busy} onClick={retry}>{t('tryAgain')}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </div>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div>
}

function details(row:SubscriptionUsage,remaining:boolean,now:number,issue:ActionReport|undefined,retry:()=>void,busy:boolean,height?:number){
  return <section key={row.provider} style={height?{height,overflow:"auto"}:undefined} data-provider={row.provider} data-status={row.status} aria-label={providerNames[row.provider]}>
    <h3>{providerNames[row.provider]}{row.publicName && ' · '+row.publicName}</h3>

    {row.status!=='unavailable'&&<>
      <dl>{[...row.windows,...row.balances].map(m=><div key={JSON.stringify([m.label,'unit' in m?m.unit:'percent',m.resetsAt])}>
        <dt>{'labelKind' in m && m.labelKind==='resets'?t('resets'):m.label}{'value' in m?t('balanceSuffix'):''}</dt>
        <dd>{metric(remaining&&'percent' in m?{...m,percent:Math.max(0,100-m.percent)}:m)}
          {m.resetsAt!==undefined&&<small><Reset at={m.resetsAt} now={now}/></small>}
          {'percent' in m&&<Bar used={m.percent} remaining={remaining}/>}
        </dd>
      </div>)}</dl>
    </>}
    <div className="usage-reading">
      {issue?<UsageRecovery busy={busy} compact={row.status!=='unavailable'} issue={issue} retry={retry}/>:row.updatedAt!==null&&<>
        <p className="usage-read-at">{t('readOn')} <Time at={row.updatedAt}/></p>
        <Button size="sm" variant="ghost" aria-disabled={busy} onClick={()=>{if(!busy)retry()}}>{t('refresh')}</Button>
      </>}
    </div>
  </section>
}
type Accounts=Partial<Record<ProviderName,SubscriptionUsage|null|'unavailable'>>
type UsageView={key:string;accounts:Accounts;pending:Partial<Record<ProviderName,boolean>>;issues:Partial<Record<ProviderName,ActionReport>>}

export const SubscriptionFooter=memo(function SubscriptionFooter({target,inventory,checking,updatesVisible,configure,detect,detectionFailed}:{
  configure?:()=>void;detect?:()=>void;detectionFailed?:boolean;updatesVisible?:boolean;target?:Target;inventory?:AgentInventoryState;checking:boolean}){
  useLocale()
  const environmentId=target?.environmentId
  const clients=useMemo(()=>detectedAgents(inventory),[inventory])
  const scope=inventory?.environmentId??environmentId
  const key=JSON.stringify([environmentId,scope,inventory?.generation,inventory?.status])
  const [view,setView]=useState<UsageView>(),[open,setOpen]=useState(false)
  const [remaining,setRemaining]=useState(false),[now,setNow]=useState(Date.now)
  useEffect(()=>{
    if(!open)return
    setNow(Date.now())
    const timer=setInterval(()=>setNow(Date.now()),30000)
    return ()=>clearInterval(timer)
  },[open])
  const current=view?.key===key?view:undefined
  const busy=checking||clients.some(client=>client.status==='ready'&&(current?.accounts[client.id]===undefined||current.pending[client.id]))
  const login=clients.filter(client=>client.status==='login')
  const trigger=useRef<HTMLButtonElement>(null)
  const inFlight=useRef(new Map<ProviderName,AbortController>())
  const refresh=useCallback((target?:Target,only?:ProviderName)=>{
    if(!target)return
    for(const {id:provider,status} of clients){
      if(status!=='ready'||only&&only!==provider||inFlight.current.has(provider))continue
      const request=new AbortController()
      inFlight.current.set(provider,request)
      setView(old=>old?.key===key?{...old,pending:{...old.pending,[provider]:true}}:
        {key,accounts:{},issues:{},pending:{[provider]:true}})
      function finish(account:Accounts[ProviderName],reason?:Parameters<typeof usageIssue>[1]){
        if(request.signal.aborted)return
        inFlight.current.delete(provider)
        setView(old=>old?.key===key?{
          ...old,accounts:{...old.accounts,[provider]:account},pending:{...old.pending,[provider]:false},
          issues:{...old.issues,[provider]:reason?usageIssue(provider,reason,old.issues[provider]):undefined},
        }:old)
      }
      void readUsage(provider,async()=>{
        const result=await window.mirai!.command(command('usage.read',target,{provider}))
        return result.subscription
      },request.signal).then(row=>finish(row,row?.status==='stale'?'usageStale':
        row?.status==='unavailable'?'usageUnavailable':undefined),error=>finish('unavailable',{error}))
    }
  },[clients,key])
  // Route through the latest workspace without reloading the same distribution's accounts.
  const destination=useEffectEvent(()=>target)
  // biome-ignore lint/correctness/useExhaustiveDependencies: close when the provider environment changes.
  useEffect(()=>{setOpen(false)},[scope])
  useEffect(()=>{
    const requests=inFlight.current
    refresh(destination())
    return ()=>{
      for(const request of requests.values())request.abort()
      requests.clear()
    }
  },[refresh])
  const rows=Object.values(current?.accounts??{}).filter((v):v is SubscriptionUsage=>!!v&&v!=='unavailable')
  const unconfirmed=clients.flatMap(client=>{
    if(client.status!=='ready')return []
    const account=current?.accounts[client.id]
    if(account&&account!=='unavailable')return []
    const status=account==='unavailable'?'usageUnavailable':account===null?'noSubscriptionsIdentified':'checkingSubscriptions'
    return [{id:client.id,status:t(status)}]
  })
  const urgency=(r:SubscriptionUsage)=>r.summary&&'percent' in r.summary?r.summary.percent:-1
  rows.sort((a,b)=>urgency(b)-urgency(a)||providers.indexOf(a.provider)-providers.indexOf(b.provider))
  const [layout,setLayout]=useState<{order:ProviderName[];heights:Partial<Record<ProviderName,number>>;windows:boolean}>()
  // Freeze the order and footprint of previously loaded accounts only while
  // this panel is open. A hard read failure must not show the old balance.
  const openPanel=()=>{
    setLayout({order:rows.map(row=>row.provider),heights:{},windows:rows.some(row=>row.windows.length>0)})
    setOpen(true)
  }
  const rememberLayout=()=>{
    const panel=document.getElementById('subscription-usage')
    if(!panel)return
    const heights:Partial<Record<ProviderName,number>>={}
    for(const {provider} of panelRows){
      const section=panel.querySelector<HTMLElement>('section[data-provider="'+provider+'"]')
      if(section)heights[provider]=section.offsetHeight
    }
    setLayout({order:panelRows.map(row=>row.provider),heights,windows:!!layout?.windows||rows.some(row=>row.windows.length>0)})
  }
  const panelRows=layout?.order.map(provider=>{
    const entry=rows.find(row=>row.provider===provider)
    if(entry)return entry
    if(current?.accounts[provider]==='unavailable')return {provider,status:'unavailable',windows:[],balances:[],summary:null,updatedAt:null} satisfies SubscriptionUsage
    return undefined
  }).filter((row):row is SubscriptionUsage=>!!row)??[]
  for(const row of rows)if(!panelRows.includes(row))panelRows.push(row)
  const failed=detectionFailed||inventory?.status==='failed'
  const empty=busy?t('checkingSubscriptions'):failed?t('usageUnavailable'):unconfirmed.some(client=>current?.accounts[client.id]==='unavailable')?
    t('usageUnavailable'):t('noSubscriptionsIdentified')
  const descriptions=rows.map(row=>{
    const parts=[providerNames[row.provider]+' '+summaryMetric(row.summary)]
    if(row.summary)parts.push(row.status==='stale'?t('outOfDate'):t('current'))
    if(urgency(row)>=80)parts.push(t('highUsage'))
    return parts.join(' · ')
  })
  descriptions.push(...login.map(client=>`${providerNames[client.id]} · ${t('agentSetupLoginPending')}`))
  descriptions.push(...unconfirmed.map(client=>`${providerNames[client.id]} · ${client.status}`))
  const pending=unconfirmed.filter(({id})=>current?.accounts[id]!==null)
  const count=rows.length+login.length+pending.length
  const visibleLabel=[...rows.map(r=>providerNames[r.provider]+' '+(r.summary?summaryMetric(r.summary):'--')+(r.status==='stale'?' '+t('outOfDate'):'')),
    ...login.map(client=>providerNames[client.id]+' --'),...pending.map(({id})=>providerNames[id]+' '+(current?.accounts[id]===undefined?'···':'--')),
    ...(count>1?['+'+(count-1)]:[]),...(!count?[busy?'···':empty]:[])].join(' ')
  function close(){setOpen(false);trigger.current?.focus()}
  return <footer className="subscription-footer" aria-busy={!!environmentId && busy}>
    {environmentId&&<Button size="sm" ref={trigger} aria-label={visibleLabel+' · '+t(open?'closeSubscriptionUsage':'openSubscriptionUsage')} aria-description={descriptions.join('. ')||empty} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?"subscription-usage":undefined} onClick={()=>open?setOpen(false):openPanel()}>
      {rows.map(r=><span className="usage-chip" data-provider={r.provider} data-warning={urgency(r)>=80} key={r.provider}>
        {urgency(r)>=80 && <span className="usage-warning" title={t('highUsage')}><Icon name="alert"/></span>}
        <Icon name={marks[r.provider]}/><span className="usage-name">{providerNames[r.provider]} </span>
        <strong>{r.summary?summaryMetric(r.summary):'--'}</strong>
        {r.summary&&'percent' in r.summary&&<Bar used={r.summary.percent}/>}
        {r.status!=='available'&&<span title={t(r.status==='stale'?'outOfDate':'usageUnavailable')}><Icon name="alert"/><span className="sr-only">{t(r.status==='stale'?'outOfDate':'usageUnavailable')}</span></span>}
      </span>)}
      {login.map(client=><span className="usage-chip" data-provider={client.id} key={client.id}>
        <Icon name={marks[client.id]}/><span className="usage-name">{providerNames[client.id]} </span><strong title={t('agentSetupLoginPending')}>--</strong>
      </span>)}
      {pending.map(({id,status})=><span className="usage-chip" key={id} data-provider={id} title={status}>
        <Icon name={marks[id]}/><span className="usage-name">{providerNames[id]} </span><strong>{current?.accounts[id]===undefined?'···':'--'}</strong>
        {current?.accounts[id]==='unavailable'&&<Icon name="alert"/>}
      </span>)}
      {count>1&&<span className="usage-more">+{count-1}</span>}
      {!count&&<span>{busy?'···':empty}</span>}
    </Button>}
    {environmentId&&open&&<AnchoredPanel trigger={trigger} id="subscription-usage" label={t('subscriptionUsage')} className="subscription-detail"
      onDismiss={reason=>reason==='outside'?setOpen(false):close()}>
      <header><h2>{t('subscriptionUsage')}</h2><IconButton icon="close" data-panel-focus label={t('close')} onClick={close}/></header>
      {(layout?.windows||rows.some(row=>row.windows.length>0))&&<SegmentedControl label={t('subscriptionUsage')}
        value={remaining?'remaining':'used'} onChange={value=>setRemaining(value==='remaining')}
        options={[{value:'used',label:t('usageUsed')},{value:'remaining',label:t('usageRemaining')}]}/>}
      {failed&&!checking&&<section className="usage-detection">
        <p className="attention-text" role="status"><Icon name="alert"/>{t('agentSetupDetectionFailed')}</p>
        {detect&&<Button size="sm" onClick={detect}>{t('agentSetupDetectAgain')}</Button>}
      </section>}
      {panelRows.map(row=>details(row,remaining,now,current?.issues[row.provider],()=>{
        if(row.status!=='unavailable')rememberLayout()
        refresh(target,row.provider)
      },!!current?.pending[row.provider],layout?.heights[row.provider]))}
      {login.map(client=><section key={client.id} data-provider={client.id} data-status="login" aria-label={providerNames[client.id]}>
        <h3>{providerNames[client.id]}</h3><p>{t('agentSetupLoginPending')} · {t('usageLoginHint')}</p>
        {configure&&<Button size="sm" onClick={()=>{close();configure()}}>{t('agentSetupTitle')}</Button>}
      </section>)}
      {unconfirmed.filter(({id})=>!panelRows.some(row=>row.provider===id)).map(({id,status})=>{
        const account=current?.accounts[id]
        const issue=account==='unavailable'?current?.issues[id]:undefined
        return <section key={id} data-agent-client={id} data-provider={id} aria-label={providerNames[id]}
          data-status={account==='unavailable'?'unavailable':account===null?'none':'checking'}>
          <h3>{providerNames[id]}</h3>
          {issue?<UsageRecovery issue={issue} retry={()=>refresh(target,id)}/>:<p role="status">{status}</p>}
        </section>
      })}
      {!clients.length&&!failed&&<p>{empty}</p>}
      {clients.some(client=>client.status==='ready')&&<DialogFooter><Button aria-label={t('refreshSubscriptions')} onClick={()=>{if(!busy){rememberLayout();refresh(target)}}} aria-disabled={busy}>
        <Icon name="refresh"/>{busy?t('refreshing'):t('refresh')}
      </Button></DialogFooter>}
    </AnchoredPanel>}
    <UpdateNotice inline={updatesVisible}/>
  </footer>
})
