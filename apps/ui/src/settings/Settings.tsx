import { useState } from 'react'
import { AccessModePicker, modeLabels } from '../sessions/AccessModePicker'
import { storeSessionDefaults, type SessionDefaults } from '../sessions/defaults'

export type SettingsPage = 'sessions'|'archive'

const pages:{id:SettingsPage;title:string;value:(defaults:SessionDefaults)=>string}[] = [
  {id:'sessions',title:'Sessões',value:d=>modeLabels[d.accessMode]},
  {id:'archive',title:'Arquivamento',value:d=>'Excluir após '+d.archiveDays+(d.archiveDays===1 ? ' dia' : ' dias')},
]
export const settingsTitle=(page:SettingsPage)=>pages.find(p=>p.id===page)!.title

export function SettingsList({defaults,selected,select}:{defaults:SessionDefaults;selected:SettingsPage;select:(page:SettingsPage)=>void}) {
  return <section className="nav-group" aria-label="Configurações">
    <div className="nav-heading"><h2>Configurações</h2></div>
    {pages.map(page=><button type="button" key={page.id} className="nav-entry" aria-current={page.id===selected ? 'page' : undefined} onClick={()=>select(page.id)}>
      <span className="nav-entry-name">{page.title}</span><small>{page.value(defaults)}</small>
    </button>)}
  </section>
}

export function SettingsDetail({page,defaults,save}:{page:SettingsPage;defaults:SessionDefaults;save:(defaults:SessionDefaults)=>void}) {
  function apply(value:SessionDefaults){ storeSessionDefaults(value); save(value) }
  return <section className="settings-detail" aria-label={settingsTitle(page)}>
    <h2>{settingsTitle(page)}</h2>
    {page==='sessions' ? <section>
      <AccessModePicker label="Modo de acesso padrão" value={defaults.accessMode} onChange={accessMode=>apply({...defaults,accessMode})}/>
      <p>Vem selecionado ao criar uma atividade ou uma conversa adicional. Cada uma pode escolher outro modo na criação.</p>
    </section> : <ArchiveDays defaults={defaults} apply={apply}/>}
  </section>
}

function ArchiveDays({defaults,apply}:{defaults:SessionDefaults;apply:(defaults:SessionDefaults)=>void}) {
  const [text,setText]=useState(String(defaults.archiveDays))
  const days=Number(text)
  const valid=Number.isSafeInteger(days) && days>0
  return <section>
    <label>Prazo padrão de exclusão (dias)<input type="number" min={1} step={1} required value={text}
      onChange={e=>{
        setText(e.target.value)
        const value=Number(e.target.value)
        if(Number.isSafeInteger(value) && value>0)apply({...defaults,archiveDays:value})
      }}/></label>
    {valid ? <p>Ao arquivar uma atividade, este prazo vem preenchido. Depois dele, a atividade arquivada é excluída.</p> :
      <p role="alert">Informe um número inteiro de dias, a partir de 1.</p>}
  </section>
}
