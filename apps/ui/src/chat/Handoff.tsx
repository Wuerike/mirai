import { t } from '../settings/text'
import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {ApplicationError,command,providerNames,type ProviderName} from '@mirai/contracts'
import type {Session} from '../navigation'
import {HandoffEditor,textareaText,type HandoffMessage} from './HandoffEditor'
import {Dialog} from '../ui/Dialog'
import {errorText} from '../ui/useAction'

interface Preview {id:string;source:ProviderName;destination:ProviderName;resume:boolean;resumeThread?:string;replaces?:string;text:string;manual:boolean;reason?:string;
  messages:HandoffMessage[]}

export function Handoff({session,connected,choosingAgent,onInitialChoice}:{session:Session;connected:boolean;choosingAgent:boolean;onInitialChoice:(provider:ProviderName)=>Promise<void>}){
  const [review,setReview]=useState<Preview>(),[text,setText]=useState(''),[error,setError]=useState('')
  const [action,setAction]=useState<'cancel'|'confirm'|'check'>()
  const busy=action!==undefined
  const confirming=useRef(false)
  const [failedResume,setFailedResume]=useState(false)
  const [preparing,setPreparing]=useState<ProviderName>()
  const generation=useRef(0)
  const trigger=useRef<HTMLSelectElement>(null)
  const reviewHeading=useRef<HTMLHeadingElement>(null)
  const restoreFocus=useRef(false)
  useLayoutEffect(()=>{if(review)reviewHeading.current?.focus()},[review])
  useEffect(()=>()=>{generation.current++},[])
  const provider=session.provider??'claude'
  const pending=session.events.findLast(e=>e.kind.startsWith('handoff.'))
  const uncertain=pending?.kind==='handoff.uncertain'
  const sending=pending?.kind==='handoff.pending'
  const blocked=sending?t("passagem em envio"):uncertain?t("entrega incerta"):(session.pendingRequests.length || session.question)?t("solicitação pendente"):session.running?t("turno em andamento"):
    session.queue.items.length?t("mensagem na fila"):session.tasks.some(t=>t.state==='running')?t("tarefa em andamento"):undefined
  const disabled=!connected || busy || !!preparing || choosingAgent || !!blocked
  useEffect(()=>{
    if(!restoreFocus.current || review || disabled)return
    const frame=requestAnimationFrame(()=>{
      trigger.current?.focus()
      restoreFocus.current=false
    })
    return ()=>cancelAnimationFrame(frame)
  },[review,disabled])
  const request=(action:string,payload:Record<string,unknown>)=>window.mirai!.command(command(action,session.target,payload))
  async function preview(destination:ProviderName,replace?:string,notice=''){
    const token=++generation.current
    setPreparing(destination);setReview(undefined);setError('')
    try{
      const value=await request('handoff.preview',{provider:destination,replace}) as unknown as Preview
      if(token!==generation.current){
        await request('handoff.cancel',{id:value.id})
        return
      }
      setReview({...value,replaces:replace});setText(textareaText(value.text));setFailedResume(false);setError(notice)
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
    setAction('cancel')
    try{
      await request('handoff.cancel',{id:review.id})
      restoreFocus.current=true;setReview(undefined);setError('')
    }catch(e){setError(errorText(e))}finally{setAction(undefined)}
  }
  async function submit(){
    if(!review||busy||confirming.current)return
    confirming.current=true;setAction('confirm');setError('')
    try{
      const result=await request('handoff.confirm',{id:review.id,text})
      if(result.state==='resume_failed'){setFailedResume(true);setError(t("Não foi possível retomar a conversa de {0}. Revise uma nova conversa antes de enviar.",providerNames[review.destination]));return}
      if(result.state==='delivered'||result.state==='uncertain')setReview(undefined)
      else setError(t("A passagem aguarda confirmação do agente."))
    }catch(e){
      const message=errorText(e)
      if(e instanceof ApplicationError && ['conversationChangedGenerateANewPreview','theConversationOrAccessModeChangedGenerateA'].includes(e.issue.code)){
        await preview(review.destination,review.replaces,t("A conversa mudou. Confira a prévia atualizada."))
      }
      else setError(message)
    }finally{confirming.current=false;setAction(undefined)}
  }
  async function reconcile(){
    if(!pending)return
    setAction('check');setError('')
    try{const result=await request('handoff.check',{id:pending.payload.id})
      if(result.state==='uncertain')setError(t("O histórico do destino ainda não confirmou a entrega."))}
    catch(e){setError(errorText(e))}finally{setAction(undefined)}
  }
  const started=session.events.some(event=>event.kind==='chat.message'||event.kind==='turn.started')
  const showingReview=review && !(action==='confirm' && pending?.payload.id===review.id)
  return <div className="chat-agent-switch">
    <select ref={trigger} className="composer-chip" aria-label={started?t("Trocar agente"):t("Agente da conversa")}
      value={provider} disabled={disabled} onChange={e=>void (started?preview:onInitialChoice)(e.target.value as ProviderName)}>
      {Object.entries(providerNames).map(([id,label])=><option key={id} value={id}>
        {started && id!==provider?t("Trocar para {0} e revisar…",label):label}
      </option>)}
    </select>
    {blocked&&<span role="status">{t("Troca indisponível ·")} {blocked}</span>}
    {uncertain&&<button type="button" disabled={!connected||busy} onClick={()=>void reconcile()}>{t("Conferir entrega")}</button>}
    {!review&&error&&<span role="alert">{error}</span>}
    {(preparing || showingReview)&&createPortal(<Dialog label={t("Passagem de contexto")} onClose={()=>void cancel()} className="handoff-dialog">
      {preparing ? <>
        <h2>{t("Preparar passagem")}</h2>
        <p role="status">{t("{0} está preparando o resumo para {1}…",providerNames[provider],providerNames[preparing])}</p>
        <div className="dialog-actions"><button type="button" onClick={()=>void cancel()}>{t("Cancelar")}</button></div>
      </> : review && <>
        <h2 tabIndex={-1} ref={reviewHeading}>{providerNames[review.source]} → {providerNames[review.destination]}</h2>
        <p>{review.resume?t("Retomar conversa existente"):t("Abrir nova conversa")}</p>
        {review.resume&&<>
          <p>{t("A prévia reúne as novidades desde a última participação de {0}.",providerNames[review.destination])}</p>
          {review.resumeThread&&<details className="native-thread"><summary>{t("Identificar conversa de {0}",providerNames[review.destination])}</summary>
            <code>{review.resumeThread}</code></details>}
        </>}
        {review.replaces&&<p>{t("A nova conversa começa com o texto abaixo, preparado a partir de todo o histórico disponível.")}</p>}
        <HandoffEditor key={review.id} destination={review.destination} messages={review.messages} manual={review.manual}
          text={text} setText={setText} disabled={busy||failedResume}/>
        {error&&<p role="alert">{error}</p>}
        <div className="dialog-actions"><button type="button" disabled={busy} onClick={()=>void cancel()}>{t("Cancelar")}</button>
          {failedResume?<button type="button" className="primary" disabled={busy} onClick={()=>void preview(review.destination,review.id)}>{t("Revisar nova conversa")}</button>:
            <button type="button" className="primary" disabled={busy||!text.trim()||!!blocked} onClick={()=>void submit()}>{action==='confirm'
              ?t("Enviando para {0}…",providerNames[review.destination])
              :t("Enviar e trocar para {0}",providerNames[review.destination])}</button>}</div>
      </>}
    </Dialog>,document.body)}
  </div>
}
