import { t } from '../settings/text'
import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {ApplicationError,command,providerNames,type ProviderName} from '@mirai/contracts'
import type {Session} from '../navigation'
import {Dialog} from '../ui/Dialog'
import {errorText} from '../ui/useAction'

interface Preview {id:string;source:ProviderName;destination:ProviderName;resume:boolean;text:string;manual:boolean;reason?:string;
  messages:{sequence:number;role:string;text:string}[]}

export function Handoff({session,connected,choosingAgent,onInitialChoice}:{session:Session;connected:boolean;choosingAgent:boolean;onInitialChoice:(provider:ProviderName)=>Promise<void>}){
  const [review,setReview]=useState<Preview>(),[text,setText]=useState(''),[error,setError]=useState('')
  const [busy,setBusy]=useState(false),[failedResume,setFailedResume]=useState(false)
  const [selected,setSelected]=useState<number[]>([])
  const [preparing,setPreparing]=useState<ProviderName>()
  const generation=useRef(0)
  const trigger=useRef<HTMLSelectElement>(null)
  const restoreFocus=useRef(false)
  useEffect(()=>()=>{generation.current++},[])
  const provider=session.provider??'claude'
  const pending=session.events.findLast(e=>e.kind.startsWith('handoff.'))
  const uncertain=pending?.kind==='handoff.uncertain'
  const blocked=uncertain?t("entrega incerta"):(session.pendingRequests.length || session.question)?t("solicitação pendente"):session.running?t("turno em andamento"):
    session.queue.items.length?t("mensagem na fila"):session.tasks.some(t=>t.state==='running')?t("tarefa em andamento"):undefined
  const disabled=!connected || busy || !!preparing || choosingAgent || !!blocked
  useEffect(()=>{
    if(!restoreFocus.current || review || disabled)return
    restoreFocus.current=false
    trigger.current?.focus()
  },[review,disabled])
  const request=(action:string,payload:Record<string,unknown>)=>window.mirai!.command(command(action,session.target,payload))
  async function preview(destination:ProviderName,replace?:string){
    const token=++generation.current
    setPreparing(destination);setReview(undefined);setError('')
    try{
      const value=await request('handoff.preview',{provider:destination,replace}) as unknown as Preview
      if(token!==generation.current){
        await request('handoff.cancel',{id:value.id})
        return
      }
      setReview(value);setText(value.text);setSelected([]);setFailedResume(false)
    }catch(err){
      if(token===generation.current)setError(errorText(err))
    }finally{
      if(token===generation.current)setPreparing(undefined)
    }
  }
  async function cancel(){
    if(preparing){
      generation.current++;restoreFocus.current=true;setPreparing(undefined);setError('')
      return
    }
    if(!review||busy)return
    setBusy(true)
    try{
      await request('handoff.cancel',{id:review.id})
      restoreFocus.current=true;setReview(undefined);setError('')
    }catch(e){setError(errorText(e))}finally{setBusy(false)}
  }
  async function submit(){
    if(!review||busy)return
    setBusy(true);setError('')
    try{
      const result=await request('handoff.confirm',{id:review.id,text})
      if(result.state==='resume_failed'){setFailedResume(true);setError(t("Não foi possível retomar a conversa existente."));return}
      if(result.state==='delivered'||result.state==='uncertain')setReview(undefined)
      else setError(t("A passagem aguarda confirmação do agente."))
    }catch(e){
      const message=errorText(e)
      if(e instanceof ApplicationError && ['conversationChangedGenerateANewPreview','theConversationOrAccessModeChangedGenerateA'].includes(e.issue.code)){await preview(review.destination);setError(t("A conversa mudou. Confira a prévia atualizada."))}
      else setError(message)
    }finally{setBusy(false)}
  }
  async function reconcile(){
    if(!pending)return
    setBusy(true);setError('')
    try{const result=await request('handoff.check',{id:pending.payload.id})
      if(result.state==='uncertain')setError(t("O histórico do destino ainda não confirmou a entrega."))}
    catch(e){setError(errorText(e))}finally{setBusy(false)}
  }
  const started=session.events.some(event=>event.kind==='chat.message'||event.kind==='turn.started')
  return <div className="chat-agent-switch">
    <select ref={trigger} className="composer-chip" aria-label={started?t("Trocar agente"):t("Agente da conversa")}
      value={provider} disabled={disabled} onChange={e=>void (started?preview:onInitialChoice)(e.target.value as ProviderName)}>
      {Object.entries(providerNames).map(([id,label])=><option key={id} value={id}>
        {started && id!==provider?t("Trocar para {0} e revisar…",label):label}
      </option>)}
    </select>
    {blocked&&<span role="status">{t("Troca indisponível ·")} {blocked}</span>}
    {uncertain&&<button type="button" disabled={!connected||busy} onClick={()=>void reconcile()}>{t("Conferir entrega")}</button>}
    {preparing&&createPortal(<Dialog label={t("Passagem de contexto")} onClose={()=>void cancel()} className="handoff-dialog">
      <h2>{t("Preparar passagem")}</h2>
      <p role="status">{t("{0} está preparando o resumo para {1}…",providerNames[provider],providerNames[preparing])}</p>
      <div className="dialog-actions"><button type="button" onClick={()=>void cancel()}>{t("Cancelar")}</button></div>
    </Dialog>,document.body)}
    {!review&&error&&<span role="alert">{error}</span>}
    {review&&createPortal(<Dialog label={t("Passagem de contexto")} onClose={()=>void cancel()} className="handoff-dialog">
      <h2>{providerNames[review.source]} → {providerNames[review.destination]}</h2>
      <p>{review.resume?t("Retomar conversa existente"):t("Abrir nova conversa")}</p>
      {review.manual&&<p>{t("Escreva a passagem ou selecione mensagens desta conversa.")}</p>}
      {!!review.messages.length&&<details open={review.manual}><summary>{t("Selecionar mensagens")}</summary><div className="handoff-messages">
        {review.messages.map(m=><label key={m.sequence}><input type="checkbox" checked={selected.includes(m.sequence)} disabled={busy||failedResume}
          onChange={e=>{const ids=e.target.checked?[...selected,m.sequence]:selected.filter(id=>id!==m.sequence)
            setSelected(ids);setText(review.messages.filter(m=>ids.includes(m.sequence)).map(m=>m.text).join('\n\n'))}}/>
          <span>{m.text}</span></label>)}</div></details>}
      <label>{t("Texto da passagem")}<textarea aria-label={t("Texto da passagem")} rows={9} value={text} disabled={busy||failedResume}
        onChange={e=>{setText(e.target.value);setSelected([])}}/></label>
      {error&&<p role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" disabled={busy} onClick={()=>void cancel()}>{t("Cancelar")}</button>
        {failedResume?<button type="button" className="primary" disabled={busy} onClick={()=>void preview(review.destination,review.id)}>{t("Revisar nova conversa")}</button>:
          <button type="button" className="primary" disabled={busy||!text.trim()||!!blocked} onClick={()=>void submit()}>{t("Confirmar troca")}</button>}</div>
    </Dialog>,document.body)}
  </div>
}
