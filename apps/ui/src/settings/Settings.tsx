import { t } from './text'
import {providerNames,type ProviderName} from '@mirai/contracts'
import { useEffect, useState } from 'react'
import { command, isRecord, type Data } from '@mirai/contracts'
import { AccessModePicker, modeLabels } from '../sessions/AccessModePicker'
import { storeSessionDefaults, toolCallLabels, type SessionDefaults } from '../sessions/defaults'
import type { ToolCalls } from '../chat/timeline'
import { Page } from '../ui/Page'
import { errorText } from '../ui/useAction'

import { useLocale, setLocale, languageName } from './locale'
import { resolveLocale } from '@mirai/contracts'

import { Appearance } from './AppearanceSettings'
import { Shortcuts } from './Shortcuts'
export type SettingsPage = 'shortcuts'| 'appearance'| 'sessions'|'tools'|'archive'

const pages:{id:SettingsPage;title:string;value:(defaults:SessionDefaults)=>string}[] = [
  {id:'sessions',get title(){return t("Sessões")},value:d=>modeLabels[d.accessMode]},
  {id:'shortcuts',get title(){return t('Atalhos')},value:()=>t('Combinações de teclado')},
  {id:'appearance',get title(){return t('Aparência')},value:()=>t('Tema e cores')},
  {id:'tools',get title(){return t("Ferramentas")},value:()=>t("Liberadas sem aprovação")},
  {id:'archive',get title(){return t("Arquivamento")},value:d=>t(d.archiveDays===1 ? "Excluir após {0} dia" : "Excluir após {0} dias",d.archiveDays)},
]
export const settingsTitle=(page:SettingsPage)=>pages.find(p=>p.id===page)!.title

export function SettingsList({defaults,selected,select}:{defaults:SessionDefaults;selected:SettingsPage;select:(page:SettingsPage)=>void}) {
  return <section className="nav-group" aria-label={t("Configurações")}>
    <div className="nav-heading"><h2>{t("Configurações")}</h2></div>
    {pages.map(page=><button type="button" key={page.id} data-settings-page={page.id} className="nav-entry" aria-current={page.id===selected ? 'page' : undefined} onClick={()=>select(page.id)}>
      <span className="nav-entry-name">{page.title}</span><small>{page.value(defaults)}</small>
    </button>)}
  </section>
}

export function SettingsDetail({page,defaults,save,environmentId}:{page:SettingsPage;defaults:SessionDefaults;save:(defaults:SessionDefaults)=>void;environmentId?:string}) {
  const language = useLocale()
  function apply(value:SessionDefaults){ storeSessionDefaults(value); save(value) }
  return <Page title={settingsTitle(page)} className="settings-detail">
    {page==='sessions' ? <>
      <section className="field-group">
        <label>{t("Idioma")}<select data-preference="locale" value={language} onChange={e=>setLocale(resolveLocale(e.target.value))}>
          {(['en','pt-BR'] as const).map(value=><option key={value} value={value}>{languageName(value)}</option>)}
        </select></label>
        <label>{t("Agente padrão")}<select value={defaults.provider} onChange={e=>apply({...defaults,provider:e.target.value as ProviderName})}>{Object.entries(providerNames).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
        <AccessModePicker label={t("Modo de acesso padrão")}  value={defaults.accessMode} onChange={accessMode=>apply({...defaults,accessMode})}/>
        <p className="field-hint">{t("Usado na primeira sessão de cada atividade e nas sessões criadas pela barra de abas. As tarefas delegadas respeitam o limite da sessão de origem.")}</p>
      </section>
      <section className="field-group">
        <label>{t("Chamadas de ferramentas")}<select value={defaults.toolCalls} onChange={e=>apply({...defaults,toolCalls:e.target.value as ToolCalls})}>
          {Object.entries(toolCallLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></label>
        <p className="field-hint">{t("Recolhidas mostram o trabalho de cada turno numa linha de resumo; expandidas mostram todas as linhas; ocultas deixam só os textos e os cards.")}</p>
      </section>
    </> : page==='shortcuts' ? <Shortcuts/> : page==='appearance' ? <Appearance/> : page==='tools' ? <ToolPolicy environmentId={environmentId}/> : <ArchiveDays defaults={defaults} apply={apply}/>}
  </Page>
}

function ArchiveDays({defaults,apply}:{defaults:SessionDefaults;apply:(defaults:SessionDefaults)=>void}) {
  const [text,setText]=useState(String(defaults.archiveDays))
  const days=Number(text)
  const valid=Number.isSafeInteger(days) && days>0
  return <section className="field-group">
    <label>{t("Prazo padrão de exclusão (dias)")}<input type="number" inputMode="numeric" min={1} step={1} required value={text}
      onChange={e=>{
        setText(e.target.value)
        const value=Number(e.target.value)
        if(Number.isSafeInteger(value) && value>0)apply({...defaults,archiveDays:value})
      }}/></label>
    {valid ? <p className="field-hint">{t("Ao arquivar uma atividade, este prazo vem preenchido. Depois dele, a atividade arquivada é excluída.")}</p> :
      <p role="alert">{t("Informe um número inteiro de dias, a partir de 1.")}</p>}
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
    window.mirai!.command(command('tools.policy',{environmentId})).then(r=>{if(active)setState(parsePolicy(r))},err=>{if(active)setError(errorText(err))})
    return ()=>{active=false}
  },[environmentId])
  async function toggle(mode:string,tool:string,allowed:boolean) {
    if(!environmentId) return
    setError('')
    const previous=state
    // The switch moves at once; the service's answer replaces it, or a failure puts it back.
    setState(current=>current && {...current,policy:{...current.policy,[mode]:allowed ? [...current.policy[mode],tool] : current.policy[mode].filter(t=>t!==tool)}})
    try { setState(parsePolicy(await window.mirai!.command(command('tools.setPolicy',{environmentId},{mode,tool,allowed})))) }
    catch(err) { setState(previous); setError(errorText(err)) }
  }
  return <section className="tool-policy">
    <p className="field-hint">{t("Uma ferramenta liberada roda sem pedir aprovação em toda sessão desse modo, a partir da próxima chamada. As outras mostram um card na conversa.")}</p>
    <p className="field-hint">{t("Em acesso total todas rodam sem card, exceto perguntas, a saída do modo de plano e, nas sessões adicionais com edição mediada, edições e comandos.")}</p>
    {!environmentId && <p role="status">{t("Serviço desconectado")}</p>}
    {error && <p role="alert">{error}</p>}
    {state && <table className="tool-table">
      <caption>{t("Liberada sem aprovação, por modo")}</caption>
      <thead><tr><th scope="col">{t("Ferramenta")}</th>{policyModes.map(mode=><th scope="col" key={mode}>{modeLabels[mode]}</th>)}</tr></thead>
      <tbody>{state.tools.map(tool=><tr key={tool}><th scope="row"><code>{tool}</code></th>
        {policyModes.map(mode=><td key={mode}><input type="checkbox" className="switch" checked={state.policy[mode].includes(tool)}
          aria-label={t("{0} liberada em {1}", tool, modeLabels[mode])} onChange={e=>void toggle(mode,tool,e.target.checked)}/></td>)}
      </tr>)}</tbody>
    </table>}
  </section>
}
