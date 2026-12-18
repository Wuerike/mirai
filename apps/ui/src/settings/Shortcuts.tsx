import {MenuButton} from '../ui/Menu'
import {inspectShortcut,modifyRule,userRules} from "./keyboard"
import {commandId} from "./keymap"
import { Dialog } from '../ui/Dialog'
import { effective,eventKey,saveBindings,useBindings } from './keyboard'
import { useEffect,useLayoutEffect,useRef,useState } from 'react'
import { appBindings,overlaps,platformKey,scopes,type Binding } from './keymap'
import { t } from './text'
import { useLocale } from './locale'

export function Shortcuts(){
  const [saved,setSaved]=useState(""),[diagnostic,report]=useState<{summary:string;detail:string}>()
  const search=useRef<HTMLInputElement>(null)
  const language=useLocale()
  const overrides=useBindings()
  const [editing,setEditing]=useState<Binding>(),[key,setKey]=useState(''),[busy,setBusy]=useState(false)
  const captureInput=useRef<HTMLInputElement>(null)
  const opener=useRef<HTMLButtonElement>(null)
  const [captureNavigation,setCaptureNavigation]=useState(false)
  useLayoutEffect(()=>{
    if(editing)captureInput.current?.focus()
    else if(opener.current){opener.current.focus();opener.current=null}
  },[editing])
  function closeRecorder(){
    setCaptureNavigation(false)
    setEditing(undefined)
  }
  function rowsForConflict(){return rows.filter(row=>{
    const value=effective(row)
    return row.id!==editing!.id&&!!value&&(value===key||value.startsWith(key+' ')||key.startsWith(value+' '))&&overlaps(row,editing!,key)
  })}
  async function save(next:Record<string,string>){
    setBusy(true);setError('')
    try{await saveBindings(next);closeRecorder()}catch(err){setError(String(err))}finally{setBusy(false)}
  }
  const [rows,setRows]=useState<Binding[]>([]),[filter,setFilter]=useState(''),[error,setError]=useState('')
  const conflicts=editing&&key&&key!==effective(editing)?rowsForConflict():[]
  // biome-ignore lint/correctness/useExhaustiveDependencies: the catalog is read from the active renderer and native menu locale.
  useEffect(()=>{
    let live=true
    Promise.all([import('./monacoBindings'),import('./markdownBindings'),window.mirai?.menuBindings?.()??[]]).then(([code,markdown,menu])=>{
      const result:Binding[]=[...appBindings(),...code.monacoBindings(),...markdown.markdownBindings(),...menu.map(item=>({
        id:'native.'+item.role,command:item.role,scope:'native' as const,label:item.label,defaultKey:item.accelerator?platformKey(item.accelerator):'',native:item.registered,
      })),{id:'terminal.input',scope:'terminal',label:t('shellInput'),defaultKey:'',when:t('shellTextAndCommands'),readonly:true}]
      if(live)setRows(result)
    }).catch(err=>{if(live)setError(String(err))})
    return ()=>{live=false}
  },[language])
  const term=filter.trim().toLowerCase()
  const matches=rows.filter(row=>[row.label,row.command,scopes[row.scope].label,effective(row),row.when].join(' ').toLowerCase().includes(term))
  const groups=new Map<Binding['scope'],Binding[]>()
  for(const row of matches){
    const group=groups.get(row.scope)
    if(group)group.push(row)
    else groups.set(row.scope,[row])
  }
  return <section className="shortcut-settings"><label>{t('searchCommands')}<input type="search" name="command-search" autoComplete="off" ref={search} value={filter} onChange={e=>setFilter(e.target.value)}/></label>
    <button type="button" data-reset-keys aria-busy={busy} disabled={busy||!Object.keys(overrides).length} onClick={()=>void save({})}>{t('restoreDefaultShortcuts')}</button>
    {editing&&<Dialog label={t('changeShortcut')} onClose={closeRecorder}>
      <h2>{editing.label}</h2><p>{scopes[editing.scope].label}</p>
      <label>{t('pressTheNewShortcut')}<input ref={captureInput} data-key-capture readOnly value={key} onKeyDown={event=>{
        const navigation=!event.ctrlKey&&!event.altKey&&!event.metaKey
        if(!captureNavigation && navigation){
          if(event.key==='Tab'){event.preventDefault();event.stopPropagation();return}
          if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeRecorder();return}
        }
        event.preventDefault();event.stopPropagation()
        const next=eventKey(event.nativeEvent)
        if(next){
          setKey(editing.scope==='monaco'&&key&&!key.includes(' ')?key+' '+next:next)
          setCaptureNavigation(false)
        }
      }}/></label>
      {captureNavigation && <p role="status">{t('navigationKeyPrompt')}</p>}
      {!!conflicts.length&&<p role="alert">{t('shortcutAlreadyAssigned',conflicts.map(row=>row.label+' ('+scopes[row.scope].label+')').join(', '))}</p>}
      <div className="dialog-actions"><button type="button" onClick={closeRecorder}>{t('cancel')}</button>
        <button type="button" aria-pressed={captureNavigation} onClick={()=>{setCaptureNavigation(true);captureInput.current?.focus()}}>{t('recordANavigationKey')}</button>
        <button type="button" data-apply-key className="primary" disabled={!key||!!conflicts.length||busy} onClick={()=>void save({...overrides,[editing.id]:key})}>{t('apply')}</button></div>
    </Dialog>}
    {saved&&<small data-saved-rule role="status">{t('settingsSaved')} · {saved}</small>}
    {diagnostic&&<div data-diagnostic>
      <p role="status">{diagnostic.summary}</p>
      <details><summary>{t('technicalInfo')}</summary><pre style={{whiteSpace:'pre-wrap',userSelect:'text'}}>{diagnostic.detail}</pre></details>
    </div>}
    {error&&<p role="alert">{error}</p>}
    {!rows.length&&!error&&<p role="status">{t('loadingShortcuts')}</p>}
    {!!rows.length && <p className="shortcut-count" role="status">{matches.length===0 ? t('noCommandsFound') :
      matches.length===1 ? t('oneCommandFound') : t('commandsFoundCount',matches.length)}</p>}
    {!!rows.length && !matches.length && <button type="button" onClick={()=>{setFilter('');search.current?.focus()}}>{t('clearSearch')}</button>}
    {[...groups].map(([scope,entries])=><details key={scope} className="shortcut-group" open={!!term || scope==='app'}>
      <summary>{scopes[scope].label} <small>({entries.length})</small></summary>
      <table className="shortcut-table"><thead><tr><th>{t('action')}</th><th>{t('context')}</th><th>{t('shortcut')}</th></tr></thead>
      <tbody>{entries.map(row=>
        <tr key={row.id} data-command={row.id}><th scope="row">{row.label}</th><td>{scopes[row.scope].label}{row.when&&<small>{row.when}</small>}
          {row.native===false&&<small>{t('nativeNavigation')}</small>}</td><td>{row.readonly?<kbd>—</kbd>:<button type="button" aria-label={t('changeNamedShortcut',row.label)} onClick={e=>{opener.current=e.currentTarget;setEditing(row);setKey('')}}><kbd>{effective(row)||'—'}</kbd></button>}
          {!row.readonly&&<MenuButton role="menu" label={row.label} buttonLabel={row.label} button="…" className="shortcut-actions">
          {close=><>
           {(userRules().some(rule=>rule.command==='-'+commandId(row.id)&&!rule.key)?['enable'] as const:['primary','disable','remove'] as const).map(action=>
             <button type="button" role="menuitem" key={action} data-rule-action={action} onClick={async()=>{
               close()
               try{if(await modifyRule(row,action))setSaved(row.label)}catch(err){setError(String(err))}
             }}>{t(({primary:'rulePrimary',disable:'ruleDisable',enable:'ruleEnable',remove:'remove'} as const)[action])}</button>)}
           <button type="button" role="menuitem" data-diagnose onClick={e=>{
            close()
            const {ctx,rule,candidates}=inspectShortcut(effective(row),e.currentTarget)
            report({summary:[row.label,scopes[row.scope].label,effective(row)||t('noShortcut')].join(' · '),
              detail:[commandId(row.id),rule?.command!==commandId(row.id)&&rule?.command,
                Object.entries(ctx).filter(([,active])=>active).map(([key])=>key).join(', '),
                ...candidates.map(c=>[c.rule.when,c.rule.command,String(c.active)].filter(Boolean).join(' · '))].filter(Boolean).join('\n')})
           }}>{t('shortcutDiagnostic')}</button></>}
          </MenuButton>}</td></tr>)}</tbody>
      </table></details>)}
  </section>
}
