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
function details(row:SubscriptionUsage,remaining:boolean,now:number){
  return <section key={row.provider} data-provider={row.provider} aria-label={providerNames[row.provider]}>
    <h3>{providerNames[row.provider]}{row.publicName && ' · '+row.publicName}</h3>
    {row.status==='unavailable'?<p>{t('unavailable')}</p>:<>
      {row.status==='stale'&&<p className="attention-text"><Icon name="alert"/> {t('outOfDate')}</p>}
      <dl>{[...row.windows,...row.balances].map(m=><div key={JSON.stringify([m.label,'unit' in m?m.unit:'percent',m.resetsAt])}>
        <dt>{'labelKind' in m && m.labelKind==='resets'?t('resets'):m.label}{'value' in m?t('balanceSuffix'):''}</dt>
        <dd>{metric(remaining&&'percent' in m?{...m,percent:Math.max(0,100-m.percent)}:m)}
          {m.resetsAt!==undefined&&<small><Reset at={m.resetsAt} now={now}/></small>}
          {'percent' in m&&<Bar used={m.percent} remaining={remaining}/>}
        </dd>
      </div>)}</dl>
      {row.updatedAt!==null&&<p className="usage-read-at">{t('readOn')} <Time at={row.updatedAt}/></p>}
    </>}
  </section>
}
type Accounts=Partial<Record<ProviderName,SubscriptionUsage|null|'unavailable'>>
type UsageView={key:string;accounts:Accounts;busy:boolean}

export const SubscriptionFooter=memo(function SubscriptionFooter({target,inventory,checking,updatesVisible}:{updatesVisible?:boolean;target?:Target;inventory?:AgentInventoryState;checking:boolean}){
  useLocale()
  const environmentId=target?.environmentId
  const clients=useMemo(()=>detectedAgents(inventory),[inventory])
  const scope=inventory?.environmentId??environmentId
  const key=JSON.stringify([scope,inventory?.generation,inventory?.status])
  const [view,setView]=useState<UsageView>(),[open,setOpen]=useState(false)
  const [remaining,setRemaining]=useState(false),[now,setNow]=useState(Date.now)
  useEffect(()=>{
    if(!open)return
    setNow(Date.now())
    const timer=setInterval(()=>setNow(Date.now()),30000)
    return ()=>clearInterval(timer)
  },[open])
  const current=view?.key===key?view:undefined
  const busy=checking||!!current?.busy||(clients.some(client=>client.status==='ready')&&!current)
  const login=clients.filter(client=>client.status==='login')
  const generation=useRef(0),trigger=useRef<HTMLButtonElement>(null)
  const refresh=useCallback((target?:Target)=>{
    if(!target)return
    const id=++generation.current
    const ready=clients.filter(client=>client.status==='ready')
    if(!ready.length)return
    // The service verifies the active account before it can return usage from a previous reading.
    setView({key,accounts:{},busy:true})
    void Promise.all(ready.map(async ({id:provider})=>{
      try{
        const result=await window.mirai!.command(command('usage.read',target,{provider}))
        if(id===generation.current)setView(old=>old?.key===key?{
          ...old,accounts:{...old.accounts,[provider]:result.subscription as SubscriptionUsage|null},
        }:old)
      }catch{
        if(id===generation.current)setView(old=>old?.key===key?{
          ...old,accounts:{...old.accounts,[provider]:'unavailable'},
        }:old)
      }
    })).finally(()=>{
      if(id===generation.current)setView(old=>old?.key===key?{...old,busy:false}:old)
    })
  },[clients,key])
  // Route through the latest workspace without reloading the same distribution's accounts.
  const destination=useEffectEvent(()=>target)
  // biome-ignore lint/correctness/useExhaustiveDependencies: close when the provider environment changes.
  useEffect(()=>{setOpen(false)},[scope])
  useEffect(()=>{refresh(destination());return ()=>{generation.current++}},[refresh])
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
  const empty=busy?t('checkingSubscriptions'):unconfirmed.some(client=>current?.accounts[client.id]==='unavailable')?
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
    {environmentId&&<Button size="sm" ref={trigger} aria-label={visibleLabel+' · '+t(open?'closeSubscriptionUsage':'openSubscriptionUsage')} aria-description={descriptions.join('. ')||empty} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?"subscription-usage":undefined} onClick={()=>setOpen(!open)}>
      {rows.map(r=><span className="usage-chip" data-provider={r.provider} data-warning={urgency(r)>=80} key={r.provider}>
        {urgency(r)>=80 && <span className="usage-warning" title={t('highUsage')}><Icon name="alert"/></span>}
        <Icon name={marks[r.provider]}/><span className="usage-name">{providerNames[r.provider]} </span>
        <strong>{r.summary?summaryMetric(r.summary):'--'}</strong>
        {r.summary&&'percent' in r.summary&&<Bar used={r.summary.percent}/>}
        {r.status==='stale'&&<span title={t('outOfDate')}><Icon name="alert"/><span className="sr-only">{t('outOfDate')}</span></span>}
      </span>)}
      {login.map(client=><span className="usage-chip" data-provider={client.id} key={client.id}>
        <Icon name={marks[client.id]}/><span className="usage-name">{providerNames[client.id]} </span><strong title={t('agentSetupLoginPending')}>--</strong>
      </span>)}
      {pending.map(({id,status})=><span className="usage-chip" key={id} title={status}>
        <Icon name={marks[id]}/><span className="usage-name">{providerNames[id]} </span><strong>{current?.accounts[id]===undefined?'···':'--'}</strong>
      </span>)}
      {count>1&&<span className="usage-more">+{count-1}</span>}
      {!count&&<span>{busy?'···':empty}</span>}
    </Button>}
    {environmentId&&open&&<AnchoredPanel trigger={trigger} id="subscription-usage" label={t('subscriptionUsage')} className="subscription-detail"
      onDismiss={reason=>reason==='outside'?setOpen(false):close()}>
      <header><h2>{t('subscriptionUsage')}</h2><IconButton icon="close" data-panel-focus label={t('close')} onClick={close}/></header>
      {rows.some(row=>row.windows.length>0)&&<SegmentedControl label={t('subscriptionUsage')}
        value={remaining?'remaining':'used'} onChange={value=>setRemaining(value==='remaining')}
        options={[{value:'used',label:t('usageUsed')},{value:'remaining',label:t('usageRemaining')}]}/>}
      {rows.map(row=>details(row,remaining,now))}
      {login.map(client=><section key={client.id} data-provider={client.id} aria-label={providerNames[client.id]}>
        <h3>{providerNames[client.id]}</h3><p>{t('agentSetupLoginPending')}</p>
      </section>)}
      {unconfirmed.map(({id,status})=><section key={id} data-agent-client={id} aria-label={providerNames[id]}>
        <h3>{providerNames[id]}</h3><p>{status}</p>
      </section>)}
      {!clients.length&&<p>{empty}</p>}
      <DialogFooter><Button aria-label={t('refreshSubscriptions')} onClick={()=>{if(!busy)refresh(target)}} aria-disabled={busy}>
        <Icon name="refresh"/>{busy?t('refreshing'):t('refresh')}
      </Button></DialogFooter>
    </AnchoredPanel>}
    <UpdateNotice inline={updatesVisible}/>
  </footer>
})
