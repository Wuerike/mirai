import {SubagentIssue} from './SubagentIssue'
import {ToolIssue} from './rows/ToolIssue'
import {HtmlPreview} from './RichBlocks'
import {Markdown as RichMarkdown} from './Markdown'
import {BlockIssue} from './BlockIssue'
import {TurnEnd, Timeline} from './TimelineView'
import {HistoryIssue} from './HistoryIssue'
import {ComposerAccess} from './Composer'
import type {AccessMode, Event} from '@mirai/contracts'
import {useState} from 'react'
import {Textarea, Button, EmptyState, Notice} from '../ui'
import {locale} from '../settings/locale'
import {t} from '../settings/text'

export default {title:'Composições'}

/** O histórico ocupa o espaço acima do compositor, sem uma faixa de custo da sessão. */
export function Conversa(){
  const [access,setAccess]=useState<AccessMode>('ask-for-approval')
  const en=locale()==='en'
  const [failed,setFailed]=useState(false)
  const [sending,setSending]=useState(false)
  const [events,setEvents]=useState<Event[]>([])
  const target={environmentId:'demo'}
  const [draft,setDraft]=useState('')
  const prompt=en?'Write a message':'Escreva uma mensagem'
  function submit(){
    if(!draft.trim()||sending)return
    setSending(true)
    const text=draft
    const operationId=crypto.randomUUID()
    const message:Event={operationId,target,sequence:events.length,kind:'chat.message',payload:{role:'user',text,at:Date.now()}}
    setDraft('')
    setEvents([...events,{...message,payload:{...message.payload,pending:true}}])
    // Simulate the receipt arriving before the conversation catches up.
    if(events.length||failed)setTimeout(()=>setEvents([...events,message]),350)
    setTimeout(()=>{
      setSending(false)
      if(!events.length&&!failed){
        setFailed(true)
        setEvents([])
        setDraft(current=>current||text)
        return
      }
      setFailed(false)
      const reply=en?'The tests passed. **All 12 checks** are green.':'Os testes passaram. **Todas as 12 verificações** foram concluídas.'
      setEvents([...events,message,
        {operationId,target,sequence:events.length+1,kind:'chat.item',payload:{kind:'text',itemId:operationId,provider:'claude',text:reply}},
      ])
    },700)
  }
  return <div className="conversation-body" style={{height:'70vh',maxWidth:760,margin:'auto'}}>
    <Timeline conversation="demo" events={events} target={target} cwd=""
      markdown={{languages:[],onFile:async()=>{},runCommand:async()=>{}}}
      empty={failed?<Notice role="alert" tone="error" title={en?'Message not sent':'Falha no envio'}>
        {en?'Your draft is still here. Try again.':'Seu rascunho foi mantido. Tente novamente.'}
      </Notice>:<EmptyState title={en?'Start a conversation':'Comece a conversa'}/>}/>
    <form className="chat-composer" onSubmit={e=>{e.preventDefault();submit()}}>
      <Textarea rows={3} aria-label={prompt} placeholder={prompt} value={draft} onChange={e=>setDraft(e.target.value)}/>
      <div className="composer-bar"><span>Claude Code</span><ComposerAccess current={access} disabled={sending} onChange={setAccess}/><Button type="submit" loading={sending} disabled={!draft.trim()} variant="primary">{t('send')}</Button></div>
    </form>
  </div>
}

export function RecuperacaoDoHistoricoDaConversa(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:
      <HistoryIssue issue={{operation:'chat.allowHistory',intent:'history',cause:'serviceDisconnected',outcome:'unknown',
        attempts:[{operation:'chat.allowHistory',result:'failed'}]}} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoHistoricoDeMensagens(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:
      <TurnEnd row={{kind:'turnEnd',key:'end',turnId:'demo',status:'failed',cause:'agentDisconnected'}} review={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoConteudoRico(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:
      <BlockIssue issue={{intent:'chatBlock',operation:'terminal.languages',cause:'serviceDisconnected',outcome:'unavailable',
        attempts:[{operation:'terminal.languages',result:'failed'}]}} recover={()=>setReady(true)}/>}
  </section>
}

export function PreviaHtmlEFormula(){
  return <section style={{maxWidth:320}}>
    <HtmlPreview code="<p>Mirai</p>"/>
    <RichMarkdown text="$x^2$" languages={[]} runCommand={async()=>{}} onFile={async()=>{}}/>
  </section>
}

export function RecuperacaoDeDetalhesDasFerramentas(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:
      <ToolIssue issue={{intent:'toolDetail',operation:'chat.output',cause:'outputNotFound',outcome:'unavailable',
        attempts:[{operation:'chat.output',result:'failed'}]}} recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeSubagentes(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<SubagentIssue state="failed" review={()=>setReady(true)}/>}
  </section>
}
