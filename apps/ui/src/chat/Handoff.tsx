import { t } from '../settings/text'
import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {ApplicationError,command,providerNames,type AgentInventoryState,type ProviderName} from '@mirai/contracts'
import type {Session} from '../navigation'
import {HandoffEditor,textareaText,type HandoffMessage} from './HandoffEditor'
import {Dialog} from '../ui/Dialog'
import {errorText} from '../ui/useAction'
import {agentOptionLabel,detectedAgents} from '../settings/useAgentInventory'

interface Preview {id:string;source:ProviderName;destination:ProviderName;resume:boolean;resumeThread?:string;replaces?:string;text:string;manual:boolean;reason?:string;
  messages:HandoffMessage[]}
interface ReviewDraft {review:Preview;text:string;failedResume?:boolean}
const reviews=new Map<string,ReviewDraft>()

export function Handoff({session,connected,inventory,choosingAgent,onInitialChoice}:{
  session:Session;connected:boolean;inventory?:AgentInventoryState;choosingAgent:boolean;onInitialChoice:(provider:ProviderName)=>Promise<void>
}){
  const identity=JSON.stringify([session.key,session.target.conversationId])
  const [draft,setDraft]=useState(()=>reviews.get(identity))
  const {review,text='',failedResume}=draft??{}
  const [error,setError]=useState('')
  const [action,setAction]=useState<'cancel'|'confirm'|'check'>()
  const busy=action!==undefined
  const confirming=useRef(false)
  const [preparing,setPreparing]=useState<ProviderName>()
  const generation=useRef(0)
  const trigger=useRef<HTMLSelectElement>(null)
  const reviewHeading=useRef<HTMLHeadingElement>(null)
  const restoreFocus=useRef(false)
  useLayoutEffect(()=>{if(review)reviewHeading.current?.focus()},[review])
  useEffect(()=>()=>{generation.current++},[])
  const provider=session.provider??'claude'
  const clients=detectedAgents(inventory)
  const selected=clients.find(client=>client.id===provider)?.id??''
  const destination=clients.find(client=>client.id===review?.destination)
  const readyToConfirm=connected&&destination?.status==='ready'
  const pending=session.events.findLast(e=>e.kind.startsWith('handoff.'))
  const uncertain=pending?.kind==='handoff.uncertain'
  const sending=pending?.kind==='handoff.pending'
  const blocked=sending?t('handoffInProgressBlocker'):uncertain?t('uncertainDeliveryBlocker'):(session.pendingRequests.length || session.question)?t('pendingRequestBlocker'):session.running?t('turnInProgressBlocker'):
    session.queue.items.length?t('queuedMessageBlocker'):session.tasks.some(t=>t.state==='running')?t('taskInProgressBlocker'):undefined
  const disabled=!connected || busy || !!preparing || choosingAgent || !!blocked || !clients.some(client=>client.id!==provider)
  useEffect(()=>{
    if(!restoreFocus.current || review || disabled)return
    const frame=requestAnimationFrame(()=>{
      trigger.current?.focus()
      restoreFocus.current=false
    })
    return ()=>cancelAnimationFrame(frame)
  },[review,disabled])
  function saveDraft(value:ReviewDraft|undefined){
    if(value)reviews.set(identity,value)
    else reviews.delete(identity)
    setDraft(value)
  }
  const request=(action:string,payload:Record<string,unknown>)=>window.mirai!.command(command(action,session.target,payload))
  async function preview(destination:ProviderName,replace?:string,notice=''){
    const token=++generation.current
    setPreparing(destination);saveDraft(undefined);setError('')
    try{
      const value=await request('handoff.preview',{provider:destination,replace}) as unknown as Preview
      if(token!==generation.current){
        await request('handoff.cancel',{id:value.id})
        return
      }
      saveDraft({review:{...value,replaces:replace},text:textareaText(value.text)});setError(notice)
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
      restoreFocus.current=true;saveDraft(undefined);setError('')
    }catch(e){setError(errorText(e))}finally{setAction(undefined)}
  }
  async function submit(){
    if(!draft||!review||busy||confirming.current||!readyToConfirm)return
    confirming.current=true;setAction('confirm');setError('')
    try{
      const result=await request('handoff.confirm',{id:review.id,text})
      if(result.state==='resume_failed'){saveDraft({...draft,failedResume:true});setError(t('resumeConversationFailedHint',providerNames[review.destination]));return}
      if(result.state==='delivered'||result.state==='uncertain')saveDraft(undefined)
      else setError(t('handoffAwaitingConfirmation'))
    }catch(e){
      const message=errorText(e)
      if(e instanceof ApplicationError && ['conversationChangedGenerateANewPreview','theConversationOrAccessModeChangedGenerateA'].includes(e.issue.code)){
        await preview(review.destination,review.replaces,t('reviewUpdatedPreview'))
      }
      else setError(message)
    }finally{confirming.current=false;setAction(undefined)}
  }
  async function reconcile(){
    if(!pending)return
    setAction('check');setError('')
    try{const result=await request('handoff.check',{id:pending.payload.id})
      if(result.state==='uncertain')setError(t('destinationDeliveryUnconfirmed'))}
    catch(e){setError(errorText(e))}finally{setAction(undefined)}
  }
  const started=session.events.some(event=>event.kind==='chat.message'||event.kind==='turn.started')
  const showingReview=review && !(action==='confirm' && pending?.payload.id===review.id)
  function choose(value:string){
    const client=clients.find(item=>item.id===value)
    if(!disabled&&client&&client.id!==provider)void (started?preview:onInitialChoice)(client.id)
  }
  return <div className="chat-agent-switch">
    <select ref={trigger} className="composer-chip" aria-label={started?t('switchAgent'):t('conversationAgent')}
      value={selected} disabled={disabled} onChange={e=>choose(e.target.value)}>
      {!selected&&<option value="" disabled>{t('chooseAgent')}</option>}
      {clients.map(client=><option key={client.id} value={client.id}>
        {started && client.id!==provider?t('switchAgentAndReview',agentOptionLabel(client)):agentOptionLabel(client)}
      </option>)}
    </select>
    {blocked&&<span role="status">{t('switchUnavailablePrefix')} {blocked}</span>}
    {uncertain&&<button type="button" disabled={!connected||busy||!clients.some(client=>client.id===provider&&client.status==='ready')} onClick={()=>void reconcile()}>{t('reviewDelivery')}</button>}
    {!review&&error&&<span role="alert">{error}</span>}
    {(preparing || showingReview)&&createPortal(<Dialog label={t('contextHandoff')} onClose={()=>void cancel()} className="handoff-dialog">
      {preparing ? <>
        <h2>{t('prepareHandoff')}</h2>
        <p role="status">{t('preparingHandoffSummary',providerNames[provider],providerNames[preparing])}</p>
        <div className="dialog-actions"><button type="button" onClick={()=>void cancel()}>{t('cancel')}</button></div>
      </> : review && <>
        <h2 tabIndex={-1} ref={reviewHeading}>{providerNames[review.source]} → {providerNames[review.destination]}</h2>
        <p>{review.resume?t('resumeExistingConversation'):t('openNewConversation')}</p>
        {review.resume&&<>
          <p>{t('handoffPreviewUpdates',providerNames[review.destination])}</p>
          {review.resumeThread&&<details className="native-thread"><summary>{t('identifyProviderConversation',providerNames[review.destination])}</summary>
            <code>{review.resumeThread}</code></details>}
        </>}
        {review.replaces&&<p>{t('newConversationHistoryHint')}</p>}
        <HandoffEditor key={review.id} destination={review.destination} messages={review.messages} manual={review.manual}
          text={text} setText={value=>saveDraft({review,text:value,failedResume})} disabled={busy||!!failedResume}/>
        {connected&&!readyToConfirm&&<p role="status">{providerNames[review.destination]+
          t(destination?.status==='login'?'signInRequiredSuffix':'providerUnavailableSuffix')}</p>}
        {error&&<p role="alert">{error}</p>}
        <div className="dialog-actions"><button type="button" disabled={busy} onClick={()=>void cancel()}>{t('cancel')}</button>
          {failedResume?<button type="button" className="primary" disabled={busy||!readyToConfirm} onClick={()=>void preview(review.destination,review.id)}>{t('reviewNewConversation')}</button>:
            <button type="button" className="primary" disabled={busy||!text.trim()||!!blocked||!readyToConfirm} onClick={()=>void submit()}>{action==='confirm'
              ?t('sendingToAgent',providerNames[review.destination])
              :t('sendAndSwitchAgent',providerNames[review.destination])}</button>}</div>
      </>}
    </Dialog>,document.body)}
  </div>
}
