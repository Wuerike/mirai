import { Dialog } from '../ui/Dialog'
import { effective,eventKey,saveBindings,useBindings } from './keyboard'
import { useEffect,useState } from 'react'
import { appBindings,overlaps,platformKey,scopes,type Binding } from './keymap'
import { t } from './text'
import { useLocale } from './locale'

export function Shortcuts(){
  const language=useLocale()
  const overrides=useBindings()
  const [editing,setEditing]=useState<Binding>(),[key,setKey]=useState(''),[busy,setBusy]=useState(false)
  function rowsForConflict(){return rows.filter(row=>{
    const value=effective(row)
    return row.id!==editing!.id&&!!value&&(value===key||value.startsWith(key+' ')||key.startsWith(value+' '))&&overlaps(row,editing!)
  })}
  async function save(next:Record<string,string>){
    setBusy(true);setError('')
    try{await saveBindings(next);setEditing(undefined)}catch(err){setError(String(err))}finally{setBusy(false)}
  }
  const [rows,setRows]=useState<Binding[]>([]),[filter,setFilter]=useState(''),[error,setError]=useState('')
  const conflicts=editing&&key&&key!==effective(editing)?rowsForConflict():[]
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
    <button type="button" data-reset-keys disabled={busy||!Object.keys(overrides).length} onClick={()=>void save({})}>{t('Restaurar atalhos padrão')}</button>
    {editing&&<Dialog label={t('Alterar atalho')} onClose={()=>setEditing(undefined)}>
      <h2>{editing.label}</h2><p>{scopes[editing.scope].label}</p>
      <label>{t('Pressione a nova combinação')}<input ref={el=>el?.focus()} data-key-capture readOnly value={key} onKeyDown={event=>{
        if(event.key==='Tab'&&!event.ctrlKey&&!event.altKey&&!event.metaKey && key)return
        event.preventDefault();event.stopPropagation()
        const next=eventKey(event.nativeEvent)
        if(next)setKey(editing.scope==='monaco'&&key&&!key.includes(' ')?key+' '+next:next)
      }}/></label>
      {!!conflicts.length&&<p role="alert">{t('Atalho já atribuído a {0}',conflicts.map(row=>row.label+' ('+scopes[row.scope].label+')').join(', '))}</p>}
      <div className="dialog-actions"><button type="button" onClick={()=>setEditing(undefined)}>{t('Cancelar')}</button>
        <button type="button" data-apply-key className="primary" disabled={!key||!!conflicts.length||busy} onClick={()=>void save({...overrides,[editing.id]:key})}>{t('Aplicar')}</button></div>
    </Dialog>}
    {error&&<p role="alert">{error}</p>}
    {!rows.length&&!error&&<p role="status">{t('Carregando atalhos…')}</p>}
    <table className="shortcut-table"><thead><tr><th>{t('Ação')}</th><th>{t('Contexto')}</th><th>{t('Combinação')}</th></tr></thead>
      <tbody>{rows.filter(row=>[row.label,row.command,scopes[row.scope].label,effective(row),row.when].join(' ').toLowerCase().includes(filter.toLowerCase())).map(row=>
        <tr key={row.id} data-command={row.id}><th scope="row">{row.label}</th><td>{scopes[row.scope].label}{row.when&&<small>{row.when}</small>}
          {row.native===false&&<small>{t('Navegação nativa')}</small>}</td><td>{row.readonly?<kbd>—</kbd>:<button type="button" aria-label={t('Alterar atalho de {0}',row.label)} onClick={()=>{setEditing(row);setKey('')}}><kbd>{effective(row)||'—'}</kbd></button>}</td></tr>)}</tbody>
    </table></section>
}
