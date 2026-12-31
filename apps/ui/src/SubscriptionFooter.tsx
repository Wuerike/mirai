import {Details} from './tabs/TabRecoveryNotice'
import type {ActionReport} from './tabs/tabRecovery'
import {readUsage,usageIssue} from './subscriptionRecovery'
import { SegmentedControl, AnchoredPanel, Button, IconButton, DialogFooter } from './ui'
import { formats } from './ui/format'
import {locale,useLocale} from './settings/locale'
import { t } from './settings/text'
import {memo,useEffect,useEffectEvent,useMemo,useRef,useState} from 'react'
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
function usageHint(issue:ActionReport,compact:boolean){
  return issue.cause==='usageStale'?compact?'usagePrevious':'usageStaleHint':issue.cause==='invalidResponse'?'usageInvalidHint':
    ['serviceDisconnected','environmentUnavailable','ETIMEDOUT','ECONNRESET'].includes(issue.cause)?'usageOfflineHint':'usageUnavailableHint'
}
function UsageReading({issue,retry,busy,updatedAt,compact=false}:{
  issue?:ActionReport;retry:()=>void;busy:boolean;updatedAt:number|null;compact?:boolean
}){
  const [details,show]=useState<ActionReport>()
  // Keep the same button focused across a background failure or recovery.
  return <div className={issue?'usage-reading usage-recovery':'usage-reading'}>
    {issue?<p role="status" aria-atomic="true" className="attention-text"><Icon name="alert"/>
      <span>{t(usageHint(issue,compact))}{updatedAt!==null&&<> <Time at={updatedAt}/></>}</span>
    </p>:updatedAt!==null&&<p className="usage-read-at">{t('readOn')} <Time at={updatedAt}/></p>}
    {(issue||updatedAt!==null)&&<div className="actions">
      <Button size="sm" variant={issue?'secondary':'ghost'} aria-disabled={busy} onClick={()=>{if(!busy)retry()}}>
        {t(issue?'tryAgain':'refresh')}
      </Button>
      {issue&&<Button variant="ghost" size="sm" onClick={()=>show(issue)}>{t('tabDetails')}</Button>}
    </div>}
    {details&&<Details issue={details} close={()=>show(undefined)}/>}
  </div>
}

function details(row:SubscriptionUsage,remaining:boolean,now:number,issue:ActionReport|undefined,retry:()=>void,busy:boolean,height?:number){
  return <section key={row.provider} style={height?{minHeight:height}:undefined} data-provider={row.provider} data-status={row.status} aria-label={providerNames[row.provider]}>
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
    <UsageReading busy={busy} compact={row.status!=='unavailable'} updatedAt={row.updatedAt} issue={issue} retry={retry}/>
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
  const ready=clients.filter(client=>client.status==='ready').map(client=>client.id)
  const key=JSON.stringify([environmentId,scope,inventory?.generation,inventory?.status,ready])
  const [view,setView]=useState<UsageView>(),[open,setOpen]=useState(false)
  const [remaining,setRemaining]=useState(false),[now,setNow]=useState(Date.now)
  useEffect(()=>{
    if(!open)return
    setNow(Date.now())
    const timer=setInterval(()=>setNow(Date.now()),30000)
    return ()=>clearInterval(timer)
  },[open])
  const current=view?.key===key?view:undefined
  const busy=checking||ready.some(id=>current?.accounts[id]===undefined||current.pending[id])
  const login=clients.filter(client=>client.status==='login')
  const trigger=useRef<HTMLButtonElement>(null)
  const inFlight=useRef(new Map<ProviderName,AbortController>())
  function refresh(only?:ProviderName){
    if(!target)return
    for(const provider of ready){
      if(only&&only!==provider||inFlight.current.has(provider))continue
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
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: close when the provider environment changes.
  useEffect(()=>{setOpen(false)},[scope])
  const rows=Object.values(current?.accounts??{}).filter((v):v is SubscriptionUsage=>!!v&&v!=='unavailable')
  const unconfirmed=ready.flatMap(id=>{
    const account=current?.accounts[id]
    if(account&&account!=='unavailable')return []
    const status=account==='unavailable'?'usageUnavailable':account===null?'noSubscriptionsIdentified':'checkingSubscriptions'
    return [{id,status:t(status)}]
  })
  const urgency=(r:SubscriptionUsage)=>r.summary&&'percent' in r.summary?r.summary.percent:-1
  rows.sort((a,b)=>urgency(b)-urgency(a)||providers.indexOf(a.provider)-providers.indexOf(b.provider))
  const [layout,setLayout]=useState<{order:ProviderName[];heights:Partial<Record<ProviderName,number>>;windows:boolean}>()
  // Include pending and unidentified providers so a late result keeps its slot.
  const order=[...rows.map(row=>row.provider),...login.map(client=>client.id),...unconfirmed.map(client=>client.id)]
  const panelOrder=layout?.order.filter(id=>order.includes(id))??[]
  for(const id of order)if(!panelOrder.includes(id))panelOrder.push(id)
  const openPanel=()=>{
    setLayout({order,heights:{},windows:rows.some(row=>row.windows.length>0)})
    setOpen(true)
  }
  const rememberLayout=()=>{
    const panel=document.getElementById('subscription-usage')
    if(!panel)return
    const heights:Partial<Record<ProviderName,number>>={}
    for(const {provider} of rows){
      const section=panel.querySelector<HTMLElement>('section[data-provider="'+provider+'"]')
      if(section)heights[provider]=section.offsetHeight
    }
    setLayout({order:panelOrder,heights,windows:!!layout?.windows||rows.some(row=>row.windows.length>0)})
  }
  // Resolve the workspace at each tick without restarting the environment's clock.
  const poll=useEffectEvent(()=>{
    if(open)rememberLayout()
    refresh()
  })
  const polling=!!environmentId&&ready.length>0
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new inventory starts a new read cycle.
  useEffect(()=>{
    if(!polling)return
    const requests=inFlight.current
    poll()
    const timer=setInterval(poll,60000)
    return ()=>{
      clearInterval(timer)
      for(const request of requests.values())request.abort()
      requests.clear()
    }
  },[key,polling])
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
      {panelOrder.map(id=>{
        if(login.some(client=>client.id===id))return <section key={id} data-provider={id} data-status="login" aria-label={providerNames[id]}>
          <h3>{providerNames[id]}</h3><p>{t('agentSetupLoginPending')} · {t('usageLoginHint')}</p>
          {configure&&<Button size="sm" onClick={()=>{close();configure()}}>{t('agentSetupTitle')}</Button>}
        </section>
        const account=current?.accounts[id]
        if(account==null)return <section key={id} data-agent-client={id} data-provider={id} aria-label={providerNames[id]}
          data-status={account===null?'none':'checking'}>
          <h3>{providerNames[id]}</h3>
          <p role="status">{t(account===null?'noSubscriptionsIdentified':'checkingSubscriptions')}</p>
        </section>
        const row:SubscriptionUsage=account==='unavailable'?
          {provider:id,status:'unavailable',windows:[],balances:[],summary:null,updatedAt:null}:account
        return details(row,remaining,now,current?.issues[id],()=>{
          if(row.status!=='unavailable')rememberLayout()
          refresh(id)
        },!!current?.pending[id],layout?.heights[id])
      })}
      {!clients.length&&!failed&&<p>{empty}</p>}
      {ready.length>0&&<DialogFooter><Button aria-label={t('refreshSubscriptions')} onClick={()=>{if(!busy){rememberLayout();refresh()}}} aria-disabled={busy}>
        <Icon name="refresh"/>{busy?t('refreshing'):t('refresh')}
      </Button></DialogFooter>}
    </AnchoredPanel>}
    <UpdateNotice inline={updatesVisible}/>
  </footer>
})
