import {Icon} from '../Icon'

export default {title:'Fundamentos'}

export function Tokens(){
  return <div className="stack">
    <div className="actions">{['rail','side','canvas','raised','field','hover','selected','accent','danger','warn','added','removed'].map(name=>
      <div key={name}><div style={{background:'var(--'+name+')',height:48,width:88,border:'1px solid var(--line)',borderRadius:'var(--r-md)'}}/><code>{name}</code></div>)}</div>
    {['2xl','xl','lg','md','sm','xs','2xs'].map(size=><div key={size} style={{fontSize:'var(--fs-'+size+')'}}>Mirai · {size} · <code>index.ts</code></div>)}
    <div className="actions">{(['search','refresh','collapse','close','send','edit','file','folder'] as const).map(name=><Icon key={name} name={name}/>)}</div>
    {Array.from({length:10},(_,i)=>'--space-'+i).map(token=><div key={token} className="actions"><code>{token}</code><div style={{width:'var('+token+')',height:8,background:'var(--accent)'}}/></div>)}
  </div>
}
