import { formats } from './ui/format'
import {locale} from './settings/locale'
import { t } from './settings/text'
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {command,providerNames,type ProviderName,type SubscriptionUsage,type UsageBalance,type UsageWindow} from '@mirai/contracts'
import {UpdateNotice} from './updates/UpdateNotice'
import {Icon} from './Icon'

const providers=Object.keys(providerNames) as ProviderName[]
function metric(value:UsageBalance|UsageWindow|null){
  if(!value)return t('unavailable')
  if('percent' in value)return formats().numbers.format(value.percent)+'%'
  const amount=typeof value.value==='number'?formats().numbers.format(value.value):value.value
  return amount+' '+(value.unit==='credits'?t('credits'):value.unit==='requests'?t('requests'):value.unit)
}
function Time({at}:{at:number}){
  const date=new Date(at)
  return <time dateTime={date.toISOString()}>{date.toLocaleString(locale())}</time>
}
function details(row:SubscriptionUsage){
  return <section key={row.provider} data-provider={row.provider} aria-label={providerNames[row.provider]}>
    <h3>{providerNames[row.provider]}{row.publicName && ' · '+row.publicName}</h3>
    {row.status==='unavailable'?<p>{t('unavailable')}</p>:<>
      {row.status==='stale'&&<p className="attention-text">{t('outOfDate')}</p>}
      <dl>{[...row.windows,...row.balances].map(m=><div key={JSON.stringify([m.label,'unit' in m?m.unit:'percent',m.resetsAt])}>
        <dt>{'labelKind' in m && m.labelKind==='resets'?t('resets'):m.label}{'value' in m?t('balanceSuffix'):''}</dt><dd>{metric(m)}{m.resetsAt!==undefined&&<small>{t('resetsOn')} <Time at={m.resetsAt}/></small>}</dd>
      </div>)}</dl>
      {row.updatedAt!==null&&<p className="usage-read-at">{t('readOn')} <Time at={row.updatedAt}/></p>}
    </>}
  </section>
}
export function SubscriptionFooter({environmentId}:{environmentId?:string}){
  const [accounts,setAccounts]=useState<Partial<Record<ProviderName,SubscriptionUsage|null>>>({})
  const [busy,setBusy]=useState(true),[error,setError]=useState(false),[open,setOpen]=useState(false)
  const generation=useRef(0),trigger=useRef<HTMLButtonElement>(null)
  const panel=useRef<HTMLDialogElement>(null)
  const dismiss=useRef<HTMLButtonElement>(null)
  useLayoutEffect(()=>{
    if(!open)return
    dismiss.current?.focus()
    const outside=(event:PointerEvent)=>{
      if(event.target instanceof Node && !panel.current?.contains(event.target) && !trigger.current?.contains(event.target))setOpen(false)
    }
    document.addEventListener('pointerdown',outside,true)
    return ()=>document.removeEventListener('pointerdown',outside,true)
  },[open])
  const refresh=useCallback(()=>{
    if(!environmentId)return
    const id=++generation.current
    setBusy(true);setError(false)
    void Promise.all(providers.map(async provider=>{
      try{
        const result=await window.mirai!.command(command('usage.read',{environmentId},{provider}))
        if(id===generation.current)setAccounts(old=>({...old,[provider]:result.subscription as SubscriptionUsage|null}))
      }catch{
        if(id===generation.current){
          setError(true)
          setAccounts(old=>old[provider]?.summary?{...old,[provider]:{...old[provider],status:'stale'}}:old)
        }
      }
    })).finally(()=>{if(id===generation.current)setBusy(false)})
  },[environmentId])
  useEffect(()=>{setAccounts({});setOpen(false);refresh();return ()=>{generation.current++}},[refresh])
  const rows=Object.values(accounts).filter((v):v is SubscriptionUsage=>!!v)
  const urgency=(r:SubscriptionUsage)=>r.summary&&'percent' in r.summary?r.summary.percent:-1
  rows.sort((a,b)=>urgency(b)-urgency(a)||providers.indexOf(a.provider)-providers.indexOf(b.provider))
  const empty=busy?t('checkingSubscriptions'):error?t('usageUnavailable'):t('noSubscriptionsIdentified')
  const descriptions=rows.map(row=>{
    const parts=[providerNames[row.provider]+' '+metric(row.summary)]
    if(row.summary)parts.push(row.status==='stale'?t('outOfDate'):t('current'))
    if(urgency(row)>=80)parts.push(t('highUsage'))
    return parts.join(' · ')
  })
  function close(){setOpen(false);trigger.current?.focus()}
  return <footer className="subscription-footer" aria-busy={!!environmentId && busy}>
    {environmentId&&<button ref={trigger} type="button" aria-label={open?t('closeSubscriptionUsage'):t('openSubscriptionUsage')} aria-description={descriptions.join('. ')||empty} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?"subscription-usage":undefined} onClick={()=>setOpen(!open)}>
      <span className="usage-title">{t('subscriptions')}</span>
      {rows.map(r=><span className="usage-chip" data-provider={r.provider} data-warning={urgency(r)>=80} key={r.provider}>
        {urgency(r)>=80 && <span className="usage-warning" title={t('highUsage')}><Icon name="alert"/></span>}
        {providerNames[r.provider]} <strong>{metric(r.summary)}</strong>{r.status==='stale'&&' · '+t('outOfDate')}
      </span>)}
      {rows.length>1&&<span className="usage-more">+{rows.length-1}</span>}
      {!rows.length&&<span>{empty}</span>}<Icon name="chevron"/>
    </button>}
    {environmentId&&open&&<dialog open ref={panel} id="subscription-usage" aria-label={t('subscriptionUsage')} className="subscription-detail"
      onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close()}}}>
      <header><h2>{t('subscriptionUsage')}</h2><button ref={dismiss} className="icon-button" type="button" aria-label={t('close')} onClick={close}><Icon name="close"/></button></header>
      {rows.map(details)}
      {!rows.length&&<p>{empty}</p>}
      <div className="dialog-actions"><button type="button" aria-label={t('refreshSubscriptions')} onClick={()=>{if(!busy)refresh()}} aria-disabled={busy}>
        <Icon name="refresh"/>{busy?t('refreshing'):t('refresh')}
      </button></div>
    </dialog>}
    <UpdateNotice/>
  </footer>
}
