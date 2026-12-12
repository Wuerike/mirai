import { locale } from '../settings/locale'
import { appError,formatMessage,type Message } from "@mirai/contracts"
import { SessionDefaultsContext } from '../sessions/defaults'
import { useContext,useCallback,useEffect,useRef,useState } from 'react'
import { command,type Target } from '@mirai/contracts'
import type { Activity } from '../workspaces/WorkspaceForm'
import { ConfirmDialog } from '../ui/Dialog'
import { moment } from '../ui/format'
import { errorText } from '../ui/useAction'

type Item={id:string;projectId:string;name:string;path:string|null;reason:string|null;lastAutomaticReason:string|null}
export function Cleanup({target}:{target:Target}) {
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
    } catch(err) {setError(errorText(err))} finally {setBusy(false)}
  }
  return <section className="stack" aria-label="Limpeza de worktrees">
    <div className="actions"><button type="button" disabled={busy} onClick={()=>void act(false)}>{individual?'Verificar remoção':'Ver prévia da limpeza'}</button></div>
    {items && <>
      <h3>Prévia da remoção</h3>
      {items.length ? <ul className="item-list">{items.map(row=><li key={row.id}>
        <span className="item-head"><strong>{row.name}</strong><span className={row.reason ? 'tag warn' : 'tag'}>{row.reason ? 'Preservada' : 'Será removida'}</span></span>
        <code className="path">{row.path ?? 'Sem checkout em disco'}</code>
        {row.reason && <span className="field-hint">{row.reason}</span>}
        {row.lastAutomaticReason && <span className="field-hint">Última limpeza automática: {row.lastAutomaticReason}</span>}
      </li>)}</ul> : <p>Nenhuma worktree para recolher.</p>}
      {items.some(row=>!row.reason) && <div className="actions"><button type="button" className="danger" disabled={busy} onClick={()=>void act(true)}>
        {individual?'Confirmar remoção':'Confirmar limpeza'}</button></div>}
    </>}
    {feedback && <p className="pre-line" role="status">{feedback}</p>}
    {error && <p role="alert">{error}</p>}
  </section>
}

type Memory={state:string;draft:string|null;approved:string|null;error:string|null;issue?:Message}
export function ActivityArchive({activity,revision}:{activity:Activity;revision:number}) {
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
      .catch(err=>{if(mounted)setError(errorText(err))})
    return ()=>{mounted=false}
  },[environmentId,workspaceId,activity.archived])
  const [memory,setMemory]=useState<Memory>()
  const [text,setText]=useState(''),[days,setDays]=useState(''),[enabled,setEnabled]=useState(false)
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[policySaved,setPolicySaved]=useState(false)
  const [deleting,setDeleting]=useState(false)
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
    }).catch(err=>{if(active)setError(errorText(err))})
    return ()=>{active=false}
  },[environmentId,workspaceId,revision,showMemory])
  useEffect(()=>{
    let active=true
    void window.mirai!.command(command('cleanup.policy',{environmentId})).then(data=>{
      if(active){setEnabled(data.days!==null);setDays(String(data.days ?? ''))}
    }).catch(err=>{if(active)setError(errorText(err))})
    return ()=>{active=false}
  },[environmentId])
  async function decide(action:string,token?:string) {
    setBusy(true);setError('')
    setDeleting(false)
    try {
      let payload:Record<string,unknown>={}
      if(!activity.archived){
        if(!Number.isSafeInteger(Number(retention)) || Number(retention)<1)throw appError('enterAPositiveWholeNumberOfDays')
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
    } catch(err) {setError(errorText(err))} finally {setBusy(false)}
  }
  async function policy(event:React.FormEvent) {
    event.preventDefault();setBusy(true);setError('');setPolicySaved(false)
    try {await window.mirai!.command(command('cleanup.setPolicy',{environmentId},{days:enabled?Number(days):null}));setPolicySaved(true)}
    catch(err){setError(errorText(err))}finally{setBusy(false)}
  }
  const state=memory?.state
  const issueLabels:Record<string,string>={unchecked:'Arquivo fora da verificação do Git',file:'Arquivo aberto',draft:'Rascunho',change:'Alteração local',
    branch:'Branch com commits não integrados',terminal:'Será encerrado',inspection:'Verificação indisponível'}
  return <div className="stack archive-panel">
    {!activity.archived && <label className="narrow-field">Excluir após (dias)<input type="number" inputMode="numeric" min={1} step={1} required disabled={!!pending}
      value={retention} onChange={event=>setRetention(event.target.value)}/></label>}
    {pending && <section className="notice warn" aria-label="Pendências do arquivamento"><h3 className="notice-title">Confirmar arquivamento</h3>
      <ul className="item-list">{pending.issues.map(issue=><li key={JSON.stringify(issue)}><span className="item-head"><strong>{issue.name}</strong>
        <span className="tag warn">{issueLabels[issue.kind] ?? issue.kind}</span></span></li>)}</ul>
      <div className="actions"><button type="button" className="primary" disabled={busy} onClick={()=>void decide(pending.action,pending.token)}>Confirmar arquivamento</button>
        <button type="button" className="ghost-button" onClick={()=>setPending(undefined)}>Cancelar</button></div></section>}
    {activity.archived && <section className="stack" aria-label="Ações da atividade arquivada">
      {activity.expiresAt && <p>Exclusão agendada para <time dateTime={new Date(activity.expiresAt).toISOString()}>{moment(activity.expiresAt)}</time>.</p>}
      <div className="actions">
        <button type="button" className="primary" disabled={busy || !generation} onClick={()=>void decide('workspace.restore')}>Desarquivar</button>
        <button type="button" className="danger" disabled={busy || !generation} onClick={()=>setDeleting(true)}>Excluir agora</button>
      </div></section>}
    {deleting && <ConfirmDialog title={`Excluir ${activity.title}?`} confirm="Excluir atividade" tone="danger" busy={busy}
      onClose={()=>setDeleting(false)} onConfirm={()=>void decide('workspace.delete')}>
      <p>A atividade é excluída agora, sem esperar o prazo agendado. Não dá para desfazer.</p>
    </ConfirmDialog>}
    {!pending && <section className="stack" aria-label="Memória da atividade">
      {state==='none' && !activity.archived && <p>Ao arquivar, as conversas e os arquivos continuam disponíveis.</p>}
      {(state==='none' || state==='failed') && <>
        <p className="field-hint">A memória usa todas as conversas desta atividade, inclusive as anteriores aos resets.</p>
        {memory?.error && <p role="alert">{memory.issue ? formatMessage(memory.issue,locale()) : memory.error}</p>}
        <div className="actions">
          <button type="button" className="primary" disabled={busy} onClick={()=>void decide('memory.generate')}>Autorizar e gerar memória</button>
          <button type="button" disabled={busy} onClick={()=>void decide('memory.dismiss')}>Arquivar sem memória</button>
        </div>
      </>}
      {state==='generating' && <p role="status">Gerando rascunho…</p>}
      {state==='review' && <>
        <label>Rascunho da memória<textarea rows={8} value={text} onChange={e=>setText(e.target.value)}/></label>
        <div className="actions">
          <button type="button" className="primary" disabled={busy || !text.trim()} onClick={()=>void decide('memory.approve')}>Aprovar memória</button>
          <button type="button" className="ghost-button" disabled={busy} onClick={()=>void decide('memory.dismiss')}>Descartar rascunho</button>
        </div>
      </>}
      {state==='approved' && <><h3>Memória aprovada</h3><p className="pre-line">{memory?.approved}</p></>}
      {state==='dismissed' && activity.archived && <p>Arquivada sem memória.</p>}
      {!activity.archived && (state==='approved' || state==='dismissed') && <div className="actions">
        <button type="button" className="primary" disabled={busy} onClick={()=>void decide('workspace.archive')}>Arquivar atividade</button></div>}
    </section>}
    {activity.archived && <Cleanup target={{workspaceId,environmentId}}/>}
    <form onSubmit={policy}><fieldset className="stack"><legend>Limpeza automática neste ambiente</legend>
      <label><input type="checkbox" checked={enabled} onChange={e=>{setEnabled(e.target.checked);setPolicySaved(false)}}/>Ativar limpeza por prazo</label>
      {enabled && <label className="narrow-field">Dias após o arquivamento<input type="number" inputMode="numeric" min={1} step={1} required value={days}
        onChange={e=>{setDays(e.target.value);setPolicySaved(false)}}/></label>}
      <div className="actions"><button type="submit" disabled={busy}>Salvar prazo</button>
        {policySaved && <span className="field-hint" role="status">Preferência salva.</span>}</div>
    </fieldset></form>
    {error && <p role="alert">{error}</p>}
  </div>
}
