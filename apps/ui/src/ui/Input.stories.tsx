import {useState} from 'react'
import {Check, Select} from './index'
import {locale} from '../settings/locale'

export default {title:'Ações'}

export function Escolhas(){
  const en=locale()==='en'
  const [enabled,setEnabled]=useState(true)
  const [days,setDays]=useState('15')
  const [scope,setScope]=useState('project')
  return <div className="stack">
    <fieldset className="stack">
      <legend>{en?'Apply to':'Aplicar a'}</legend>
      {['project','all'].map((id,i)=><label key={id}>
        <Check type="radio" name="scope" checked={scope===id} value={id} onChange={()=>setScope(id)}/>
        {(en?['Current project','All projects']:['Projeto atual','Todos os projetos'])[i]}
      </label>)}
    </fieldset>
    <label><Check checked={enabled} onChange={event=>setEnabled(event.target.checked)}/>
      {en?'Enable scheduled cleanup':'Ativar limpeza programada'}
    </label>
    <label>{en?'Days after archiving':'Dias após arquivar'}
      <Select value={days} disabled={!enabled} onChange={event=>setDays(event.target.value)}>
        {[7,15,30].map(n=><option key={n}>{n}</option>)}
      </Select>
    </label>
  </div>
}
