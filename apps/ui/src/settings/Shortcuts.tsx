import { useEffect,useState } from 'react'
import { appBindings,platformKey,scopes,type Binding } from './keymap'
import { t } from './text'
import { useLocale } from './locale'

export function Shortcuts(){
  const language=useLocale()
  const [rows,setRows]=useState<Binding[]>([]),[filter,setFilter]=useState(''),[error,setError]=useState('')
  // biome-ignore lint/correctness/useExhaustiveDependencies: the catalog is read from the active renderer and native menu locale.
  useEffect(()=>{
    let live=true
    Promise.all([import('./monacoBindings'),import('./markdownBindings'),window.mirai?.menuBindings?.()??[]]).then(([code,markdown,menu])=>{
      const result:Binding[]=[...appBindings(),...code.monacoBindings(),...markdown.markdownBindings(),...menu.map(item=>({
        id:'native.'+item.role,command:item.role,scope:'native' as const,label:item.label,defaultKey:item.accelerator?platformKey(item.accelerator):'',native:item.registered,
      })),{id:'terminal.input',scope:'terminal',label:t('Entrada do shell'),defaultKey:'',when:t('Entrada de texto e comandos do shell'),readonly:true}]
      if(live)setRows(result)
    }).catch(err=>{if(live)setError(String(err))})
    return ()=>{live=false}
  },[language])
  return <section className="field-group"><label>{t('Pesquisar comandos')}<input type="search" value={filter} onChange={e=>setFilter(e.target.value)}/></label>
    {error&&<p role="alert">{error}</p>}
    {!rows.length&&!error&&<p role="status">{t('Carregando atalhos…')}</p>}
    <table className="shortcut-table"><thead><tr><th>{t('Ação')}</th><th>{t('Contexto')}</th><th>{t('Combinação')}</th></tr></thead>
      <tbody>{rows.filter(row=>[row.label,row.command,scopes[row.scope].label,row.defaultKey,row.when].join(' ').toLowerCase().includes(filter.toLowerCase())).map(row=>
        <tr key={row.id} data-command={row.id}><th scope="row">{row.label}</th><td>{scopes[row.scope].label}{row.when&&<small>{row.when}</small>}
          {row.native===false&&<small>{t('Navegação nativa')}</small>}</td><td><kbd>{row.defaultKey||'—'}</kbd></td></tr>)}</tbody>
    </table></section>
}
