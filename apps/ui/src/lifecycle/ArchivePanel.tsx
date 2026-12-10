import { SessionDefaultsContext } from '../sessions/defaults'
import { useContext,useCallback,useEffect,useRef,useState,type ReactNode } from 'react'
import { command,type Target } from '@mirai/contracts'
import type { Activity } from '../workspaces/WorkspaceForm'

function Dialog({title,close,children}:{title:string;close:()=>void;children:ReactNode}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const dialog=ref.current!;dialog.showModal();return ()=>dialog.close()},[])
  return <dialog ref={ref} className="lifecycle" aria-label={title} onCancel={close}>
    <header><h2>{title}</h2><button type="button" onClick={close}>Fechar</button></header>{children}
  </dialog>
}

type Item={id:string;projectId:string;name:string;path:string|null;reason:string|null;lastAutomaticReason:string|null}
function Cleanup({target}:{target:Target}) {
  const [items,setItems]=useState<Item[]>()
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[feedback,setFeedback]=useState('')
  const individual=!!target.worktreeId
  async function preview() {
    const result=await window.mirai!.command(command('cleanup.preview',target))
    setItems(result.items as Item[])
  }
  async function act(confirm:boolean) {
    setBusy(true);setError('');setFeedback('')
    try {
      if(confirm && items) {
        const ids=items.filter(row=>!row.reason).map(row=>row.id)
        const result=await window.mirai!.command(command(individual?'worktree.remove':'cleanup.confirm',target,{confirmed:true,worktreeIds:ids}))
        const outcomes=result.items as {id:string;state:string;reason:string|null}[]
        const kept=outcomes.filter(r=>r.reason).map(r=>items.find(i=>i.id===r.id)?.name+' · '+r.reason)
        setFeedback(['Worktrees removidas: '+outcomes.filter(r=>r.state==='done').length,...kept].join('\n'))
        setItems(undefined)
      } else await preview()
    } catch(err) {setError(String(err))} finally {setBusy(false)}
  }
  return <section aria-label="Limpeza de worktrees">
    <button type="button" disabled={busy} onClick={()=>void act(false)}>{individual?'Verificar remoção':'Ver prévia da limpeza'}</button>
    {items && <><h3>Prévia da remoção</h3>
      {items.length ? <ul>{items.map(row=><li key={row.id}><strong>{row.name}</strong>
        <code>{row.path ?? 'Sem checkout em disco'}</code>{row.reason ? 'Preservada · '+row.reason : 'Será removida'}
        {row.lastAutomaticReason && <p>Última limpeza automática · {row.lastAutomaticReason}</p>}</li>)}</ul> : <p>Nenhuma worktree para recolher.</p>}
      {items.some(row=>!row.reason) && <button type="button" disabled={busy} onClick={()=>void act(true)}>
        {individual?'Confirmar remoção':'Confirmar limpeza'}</button>}
    </>}
    {feedback && <p role="status">{feedback}</p>}
    {error && <p role="alert">{error}</p>}
  </section>
}

export function RemoveProject({name,path,target}:{name:string;path:string|null;target:Target}) {
  const [open,setOpen]=useState(false)
  return <><button type="button" onClick={()=>setOpen(true)}>Remover projeto</button>
    {open && <Dialog title={'Remover '+name} close={()=>setOpen(false)}><p>{name}</p><code>{path ?? 'Sem checkout em disco'}</code>
      <Cleanup target={target}/></Dialog>}</>
}

type Memory={state:string;draft:string|null;approved:string|null;error:string|null}
function ActivityArchive({activity,revision}:{activity:Activity;revision:number}) {
  const {target}=activity
  const {workspaceId,environmentId}=target
  const defaults=useContext(SessionDefaultsContext)
  const [retention,setRetention]=useState(String(defaults.archiveDays))
  const [pending,setPending]=useState<{action:string;token:string;issues:{kind:string;name:string}[]}>()
  const [generation,setGeneration]=useState('')
  useEffect(()=>{
    if(!activity.archived){setGeneration('');return}
    let mounted=true
    void window.mirai!.command(command('archive.state',{environmentId,workspaceId})).then(result=>{if(mounted)setGeneration(String(result.generation ?? ''))})
      .catch(err=>{if(mounted)setError(String(err))})
    return ()=>{mounted=false}
  },[environmentId,workspaceId,activity.archived])
  const [memory,setMemory]=useState<Memory>()
  const [text,setText]=useState(''),[days,setDays]=useState(''),[enabled,setEnabled]=useState(false)
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[policySaved,setPolicySaved]=useState(false)
  const lastDraft=useRef<string|null>(null)
  const showMemory=useCallback((value:Memory)=>{
    setMemory(value)
    if(value.draft!==lastDraft.current) {
      lastDraft.current=value.draft
      setText(value.draft ?? '')
    }
  },[])
  useEffect(()=>{
    let active=true
    void window.mirai!.command(command('memory.read',{environmentId,workspaceId},{revision})).then(data=>{
      if(active) showMemory(data as Memory)
    }).catch(err=>{if(active)setError(String(err))})
    return ()=>{active=false}
  },[environmentId,workspaceId,revision,showMemory])
  useEffect(()=>{
    let active=true
    void window.mirai!.command(command('cleanup.policy',{environmentId})).then(data=>{
      if(active){setEnabled(data.days!==null);setDays(String(data.days ?? ''))}
    }).catch(err=>{if(active)setError(String(err))})
    return ()=>{active=false}
  },[environmentId])
  async function decide(action:string,token?:string) {
    setBusy(true);setError('')
    try {
      let payload:Record<string,unknown>={}
      if(!activity.archived){
        if(!Number.isSafeInteger(Number(retention)) || Number(retention)<1)throw Error('Informe um prazo positivo em dias inteiros')
        if(!token){
          const preview=await window.mirai!.command(command('archive.preview',target))
          const issues=preview.issues as {kind:string;name:string}[]
          token=String(preview.token)
          if(issues.length){setPending({action,token,issues});return}
        }
        payload={token,days:Number(retention)}
      }
      setPending(undefined)
      if(action==='memory.generate')payload.authorized=true
      if(action==='memory.approve')payload.text=text
      if(action==='workspace.restore' || action==='workspace.delete')payload.generation=generation
      await window.mirai!.command(command(action,target,payload))
      if(action==='workspace.delete')return
      const result=await window.mirai!.command(command('memory.read',target))
      showMemory(result as Memory)
    } catch(err) {setError(String(err))} finally {setBusy(false)}
  }
  async function policy(event:React.FormEvent) {
    event.preventDefault();setBusy(true);setError('');setPolicySaved(false)
    try {await window.mirai!.command(command('cleanup.setPolicy',{environmentId},{days:enabled?Number(days):null}));setPolicySaved(true)}
    catch(err){setError(String(err))}finally{setBusy(false)}
  }
  const state=memory?.state
  return <>
    <p>{activity.title} · {activity.archived?'Arquivada':'Ativa'}</p>
    {!activity.archived && <label>Excluir após (dias)<input type="number" min={1} step={1} required disabled={!!pending} value={retention} onChange={event=>setRetention(event.target.value)}/></label>}
    {pending && <section aria-label="Pendências do arquivamento"><h3>Confirmar arquivamento</h3>
      <ul>{pending.issues.map(issue=><li key={JSON.stringify(issue)}>{{unchecked:'Arquivo fora da verificação do Git',file:'Arquivo aberto',draft:'Rascunho',change:'Alteração local',branch:'Branch com commits não integrados',terminal:'Será encerrado',inspection:'Verificação indisponível'}[issue.kind]} · {issue.name}</li>)}</ul>
      <button type="button" disabled={busy} onClick={()=>void decide(pending.action,pending.token)}>Confirmar arquivamento</button>
      <button type="button" onClick={()=>setPending(undefined)}>Cancelar arquivamento</button></section>}
    {activity.archived && <section aria-label="Ações da atividade arquivada">
      {activity.expiresAt && <p>Exclusão agendada para {new Date(activity.expiresAt).toLocaleString('pt-BR')}</p>}
      <button type="button" disabled={busy || !generation} onClick={()=>void decide('workspace.restore')}>Desarquivar</button>
      <button type="button" disabled={busy || !generation} onClick={()=>void decide('workspace.delete')}>Excluir agora</button></section>}
    {!pending && <section aria-label="Memória da atividade">
      {state==='none' && !activity.archived && <p>Ao arquivar, as conversas e os arquivos continuam disponíveis.</p>}
      {(state==='none' || state==='failed') && <>
        <p>A memória usa todas as conversas desta atividade, inclusive as anteriores aos resets.</p>
        {memory?.error && <p role="alert">{memory.error}</p>}
        <button type="button" disabled={busy} onClick={()=>void decide('memory.generate')}>Autorizar e gerar memória</button>
        <button type="button" disabled={busy} onClick={()=>void decide('memory.dismiss')}>Arquivar sem memória</button>
      </>}
      {state==='generating' && <p role="status">Gerando rascunho…</p>}
      {state==='review' && <><label>Rascunho da memória<textarea rows={8} value={text} onChange={e=>setText(e.target.value)}/></label>
        <button type="button" disabled={busy || !text.trim()} onClick={()=>void decide('memory.approve')}>Aprovar memória</button>
        <button type="button" disabled={busy} onClick={()=>void decide('memory.dismiss')}>Descartar rascunho</button></>}
      {state==='approved' && <><h3>Memória aprovada</h3><p>{memory?.approved}</p></>}
      {state==='dismissed' && activity.archived && <p>Arquivada sem memória.</p>}
      {!activity.archived && (state==='approved' || state==='dismissed') && <button type="button" disabled={busy} onClick={()=>void decide('workspace.archive')}>Arquivar atividade</button>}
    </section>}
    {activity.archived && <Cleanup target={{workspaceId,environmentId}}/>}
    <form onSubmit={policy}><fieldset><legend>Limpeza automática neste ambiente</legend>
      <label><input type="checkbox" checked={enabled} onChange={e=>{setEnabled(e.target.checked);setPolicySaved(false)}}/>Ativar limpeza por prazo</label>
      {enabled && <label>Dias após o arquivamento<input type="number" min={1} step={1} required value={days}
        onChange={e=>{setDays(e.target.value);setPolicySaved(false)}}/></label>}
      <button type="submit" disabled={busy}>Salvar prazo</button>
      {policySaved && <p role="status">Preferência salva.</p>}
    </fieldset></form>
    {error && <p role="alert">{error}</p>}
  </>
}

export function ArchivePanel({activity,revision}:{activity:Activity;revision:number}) {
  const [open,setOpen]=useState(false)
  return <><button type="button" onClick={()=>setOpen(true)}>Encerramento e limpeza</button>
    {open && <Dialog title="Encerramento e limpeza" close={()=>setOpen(false)}><ActivityArchive activity={activity} revision={revision}/></Dialog>}</>
}
