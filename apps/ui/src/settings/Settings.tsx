import { useEffect, useState } from 'react'
import { command, isRecord, type Data } from '@mirai/contracts'
import { AccessModePicker, modeLabels } from '../sessions/AccessModePicker'
import { storeSessionDefaults, toolCallLabels, type SessionDefaults } from '../sessions/defaults'
import type { ToolCalls } from '../chat/timeline'

export type SettingsPage = 'sessions'|'tools'|'archive'

const pages:{id:SettingsPage;title:string;value:(defaults:SessionDefaults)=>string}[] = [
  {id:'sessions',title:'Sessões',value:d=>modeLabels[d.accessMode]},
  {id:'tools',title:'Ferramentas',value:()=>'Liberadas sem aprovação'},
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

export function SettingsDetail({page,defaults,save,environmentId}:{page:SettingsPage;defaults:SessionDefaults;save:(defaults:SessionDefaults)=>void;environmentId?:string}) {
  function apply(value:SessionDefaults){ storeSessionDefaults(value); save(value) }
  return <section className="settings-detail" aria-label={settingsTitle(page)}>
    <h2>{settingsTitle(page)}</h2>
    {page==='sessions' ? <section>
      <AccessModePicker label="Modo de acesso padrão" value={defaults.accessMode} onChange={accessMode=>apply({...defaults,accessMode})}/>
       <p>Usado na primeira sessão de cada atividade e nas sessões criadas pela barra de abas. As tarefas delegadas respeitam o limite da sessão de origem.</p>
      <label>Chamadas de ferramentas<select value={defaults.toolCalls} onChange={e=>apply({...defaults,toolCalls:e.target.value as ToolCalls})}>
        {Object.entries(toolCallLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select></label>
      <p>Recolhidas mostram o trabalho de cada turno numa linha de resumo; expandidas mostram todas as linhas; ocultas deixam só os textos e os cards.</p>
    </section> : page==='tools' ? <ToolPolicy environmentId={environmentId}/> : <ArchiveDays defaults={defaults} apply={apply}/>}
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

const policyModes=['read-only','workspace-write'] as const
interface Policy { policy:Record<string,string[]>; tools:string[] }
function parsePolicy(result:Data):Policy {
  const policy=isRecord(result.policy) ? result.policy : {}
  return {tools:Array.isArray(result.tools) ? result.tools.map(String) : [],
    policy:Object.fromEntries(policyModes.map(mode=>[mode,Array.isArray(policy[mode]) ? policy[mode].map(String) : []]))}
}

/** Claude Code's native tools with a "Liberada" switch per mode, kept by the service. */
function ToolPolicy({environmentId}:{environmentId?:string}) {
  const [state,setState]=useState<Policy>()
  const [error,setError]=useState('')
  useEffect(()=>{
    if(!environmentId) return
    let active=true
    window.mirai!.command(command('tools.policy',{environmentId})).then(r=>{if(active)setState(parsePolicy(r))},err=>{if(active)setError(String(err))})
    return ()=>{active=false}
  },[environmentId])
  async function toggle(mode:string,tool:string,allowed:boolean) {
    if(!environmentId) return
    setError('')
    const previous=state
    // The switch moves at once; the service's answer replaces it, or a failure puts it back.
    setState(current=>current && {...current,policy:{...current.policy,[mode]:allowed ? [...current.policy[mode],tool] : current.policy[mode].filter(t=>t!==tool)}})
    try { setState(parsePolicy(await window.mirai!.command(command('tools.setPolicy',{environmentId},{mode,tool,allowed})))) }
    catch(err) { setState(previous); setError(String(err)) }
  }
  return <section className="tool-policy">
    <p>Uma ferramenta liberada roda sem pedir aprovação em toda sessão desse modo, a partir da próxima chamada. As outras mostram um card na conversa. Em acesso total todas rodam sem card, exceto perguntas, a saída do modo de plano e, nas sessões adicionais com edição mediada, edições e comandos.</p>
    {!environmentId && <p role="status">Serviço desconectado</p>}
    {error && <p role="alert">{error}</p>}
    {state && <table className="tool-table">
      <thead><tr><th scope="col">Ferramenta</th>{policyModes.map(mode=><th scope="col" key={mode}>{modeLabels[mode]}</th>)}</tr></thead>
      <tbody>{state.tools.map(tool=><tr key={tool}><th scope="row"><code>{tool}</code></th>
        {policyModes.map(mode=><td key={mode}><label className="tool-switch"><input type="checkbox" checked={state.policy[mode].includes(tool)}
          onChange={e=>void toggle(mode,tool,e.target.checked)}/><span>Liberada</span><span className="sr-only"> · {tool} · {modeLabels[mode]}</span></label></td>)}
      </tr>)}</tbody>
    </table>}
  </section>
}
