import {useCallback,useEffect,useRef,useState} from 'react'
import {command,providerNames,type ProviderName,type SubscriptionUsage,type UsageBalance,type UsageWindow} from '@mirai/contracts'
import {Dialog} from './ui/Dialog'
import {Icon} from './Icon'

const providers=Object.keys(providerNames) as ProviderName[]
const number=new Intl.NumberFormat(undefined,{maximumSignificantDigits:15})
function metric(value:UsageBalance|UsageWindow|null){
  if(!value)return 'Indisponível'
  if('percent' in value)return number.format(value.percent)+'%'
  const amount=typeof value.value==='number'?number.format(value.value):value.value
  return amount+' '+(value.unit==='credits'?'créditos':value.unit==='requests'?'solicitações':value.unit)
}
function Time({at}:{at:number}){
  const date=new Date(at)
  return <time dateTime={date.toISOString()}>{date.toLocaleString()}</time>
}
function details(row:SubscriptionUsage){
  return <section key={row.provider} data-provider={row.provider} aria-label={providerNames[row.provider]}>
    <h3>{providerNames[row.provider]}</h3>
    {row.status==='unavailable'?<p>Indisponível</p>:<>
      {row.status==='stale'&&<p className="attention-text">Desatualizado</p>}
      <dl>{[...row.windows,...row.balances].map(m=><div key={JSON.stringify([m.label,'unit' in m?m.unit:'percent',m.resetsAt])}>
        <dt>{m.label}{'value' in m?' · Saldo':''}</dt><dd>{metric(m)}{m.resetsAt!==undefined&&<small>Renova em <Time at={m.resetsAt}/></small>}</dd>
      </div>)}</dl>
      {row.updatedAt!==null&&<p className="usage-read-at">Leitura de <Time at={row.updatedAt}/></p>}
    </>}
  </section>
}
export function SubscriptionFooter({environmentId}:{environmentId:string}){
  const [accounts,setAccounts]=useState<Partial<Record<ProviderName,SubscriptionUsage|null>>>({})
  const [busy,setBusy]=useState(true),[error,setError]=useState(false),[open,setOpen]=useState(false)
  const generation=useRef(0),trigger=useRef<HTMLButtonElement>(null)
  const refresh=useCallback(()=>{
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
  useEffect(()=>{refresh();return ()=>{generation.current++}},[refresh])
  const rows=Object.values(accounts).filter((v):v is SubscriptionUsage=>!!v)
  const urgency=(r:SubscriptionUsage)=>r.summary&&'percent' in r.summary?r.summary.percent:-1
  rows.sort((a,b)=>urgency(b)-urgency(a)||providers.indexOf(a.provider)-providers.indexOf(b.provider))
  const empty=busy?'Consultando assinaturas…':error?'Uso indisponível':'Nenhuma assinatura identificada'
  function close(){setOpen(false);requestAnimationFrame(()=>trigger.current?.focus())}
  return <footer className="subscription-footer" aria-busy={busy}>
    <button ref={trigger} type="button" aria-label="Uso das assinaturas" aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}>
      <span className="usage-title">Assinaturas</span>
      {rows.map(r=><span className="usage-chip" data-provider={r.provider} data-warning={urgency(r)>=80} key={r.provider}>
        {providerNames[r.provider]} <strong>{metric(r.summary)}</strong>{r.status==='stale'&&' · Desatualizado'}
      </span>)}
      {rows.length>1&&<span className="usage-more">+{rows.length-1}</span>}
      {!rows.length&&<span>{empty}</span>}<Icon name="chevron"/>
    </button>
    {open&&<Dialog label="Uso das assinaturas" className="subscription-detail" onClose={close}>
      <header><h2>Uso das assinaturas</h2><button className="icon-button" type="button" aria-label="Fechar" onClick={close}><Icon name="close"/></button></header>
      {rows.map(details)}
      {!rows.length&&<p>{empty}</p>}
      <div className="dialog-actions"><button type="button" aria-label="Atualizar assinaturas" onClick={refresh} disabled={busy}>
        <Icon name="refresh"/>{busy?'Atualizando…':'Atualizar'}
      </button></div>
    </Dialog>}
  </footer>
}
