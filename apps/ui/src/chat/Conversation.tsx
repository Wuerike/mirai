import {createTerminal} from '../worktrees/Terminals'
import { Markdown } from './Markdown'
import { AccessModePicker,modeLabels } from '../sessions/AccessModePicker'
import { SessionDefaultsContext, useSessionAccessMode, useSessionProvider } from '../sessions/defaults'
import { useContext, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { command, isRecord, type WorkspaceTab, type Event, type Target } from '@mirai/contracts'
import { ProviderPicker, providerLabel } from '../sessions/ProviderPicker'
import { Icon } from '../Icon'
import type { Session } from '../navigation'

export function Conversation({ session, connected, archived, previousMessages, open }: { open:(item:WorkspaceTab)=>void; archived?:boolean;previousMessages?:Event[];session: Session; connected: boolean;  }) {
  const [languages,setLanguages]=useState<string[]>([])
  useEffect(()=>{
    let active=true
    if(connected && !archived)void window.mirai!.command(command('terminal.languages',{environmentId:session.target.environmentId})).then(r=>{
      if(active)setLanguages(r.languages as string[])
    }).catch(()=>{if(active)setLanguages([])})
    else setLanguages([])
    return ()=>{active=false}
  },[session.target.environmentId,connected,archived])
  async function runCommand(content:string,intent:'review'|'execute'){
    open(await createTerminal(session.target,false,{command:content,intent}))
  }
  async function openFile(href:string){
    const result=await window.mirai!.command(command('files.resolveLink',session.target,{href}))
    open(result as WorkspaceTab)
  }
  const [draft, setDraft] = useState('')
  const [answers, setAnswers] = useState<Record<string,string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const history = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  useLayoutEffect(() => {
    if (session.messages.length && history.current && follow.current) history.current.scrollTop = history.current.scrollHeight
  }, [session.messages.length])
  const job=session.assignment
  const effectiveMode=job && (job.state!=='active' || job.intent!=='edit') ? 'read-only' : session.accessMode
  const available=!job || job.state==='active' || (job.intent==='read' && job.state==='blocked')
  const question = session.question
  const questions = Array.isArray(question?.payload.questions) ? question.payload.questions.filter(isRecord) : []
  async function send(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      const payload = question ? { requestId: question.payload.requestId, answers,
        text: questions.map(q => answers[String(q.id)]).join('\n') } : { text: draft }
      await window.mirai!.command(command(question ? 'chat.answer' : 'chat.send', session.target, payload))
      setDraft(''); setAnswers({})
    } catch (err) { setError(String(err)) }
    finally { setBusy(false) }
  }
  async function sessionAction(action: string) {
    setBusy(true); setError('')
    try { await window.mirai!.command(command(action,session.target)) }
    catch (err) {setError(String(err))} finally {setBusy(false)}
  }
  return <section className="conversation-body" aria-label="Conversa">
    <div className="history-scroll" ref={history} onScroll={event=>{
      const el = event.currentTarget
      follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48
    }}>
    {!archived && session.previous && !session.historyAllowed && <div className="review">
      <button type="button" disabled={!connected || busy} onClick={()=>void sessionAction('chat.allowHistory')}>Permitir leitura das conversas anteriores</button>
    </div>}
    {!archived && session.intervention && <div className="review"><button type="button" disabled={!connected || busy}
      onClick={()=>void sessionAction('chat.reconnect')}>Reconectar agente</button></div>}
    <section className="messages" aria-label="Mensagens" role="log">
      {session.messages.length ? session.messages.map(event => <article key={event.sequence} className={event.payload.role === 'user' ? 'user-message' : 'agent-message'}>
        <strong>{event.payload.role === 'user' ? 'Você' : event.payload.role === 'result' ? 'Resultado da adicional' : providerLabel(session.provider)}</strong>
        {event.payload.role==='user' ? <div>{String(event.payload.text ?? '')}</div> : <Markdown languages={languages} runCommand={runCommand} onFile={openFile} text={String(event.payload.text ?? '')}/>}</article>) : <div className="chat-start"><span className="chat-symbol"><Icon name="chat"/></span><h3>Nenhuma mensagem nesta conversa.</h3></div>}
    </section>
    {!!previousMessages?.length && <details className="messages"><summary>Conversas anteriores ao reset</summary>
      {previousMessages.map(e=><article key={e.sequence}><strong>{e.payload.role==='user'?'Você':providerLabel(session.provider)}</strong>{e.payload.role==='user' ? <div>{String(e.payload.text)}</div> : <Markdown languages={languages} runCommand={runCommand} onFile={openFile} text={String(e.payload.text)}/>}</article>)}
    </details>}
    </div>
    {!archived && <form className="composer" onSubmit={send}>
      {questions.length ? questions.map(q => <label key={String(q.id)}>{String(q.question)}
        <input required type={q.isSecret ? 'password' : 'text'} list={'options-' + q.id}
          value={answers[String(q.id)] ?? ''} onChange={e => setAnswers({ ...answers, [String(q.id)]: e.target.value })}/>
        {Array.isArray(q.options) && <datalist id={'options-' + q.id}>{q.options.filter(isRecord).map(o =>
          <option key={String(o.label)} value={String(o.label)} />)}</datalist>}
      </label>) : <div className="draft-label"><label htmlFor="chat-message">Mensagem</label><textarea id="chat-message" required rows={2} placeholder="Escreva uma mensagem…" value={draft} onChange={e => setDraft(e.target.value)}/></div>}
      {session.status && <span role="status">{session.status}</span>}
      {error && <p role="alert">{error}</p>}
      <div className="composer-actions"><span><Icon name="terminal"/>{providerLabel(session.provider)} · <output aria-label="Modo de acesso da sessão">{modeLabels[effectiveMode]}</output></span>
      <button type="submit" disabled={!connected || busy || !available || (questions.length ? questions.some(q => !answers[String(q.id)]?.trim()) : !draft.trim())}>
        {question ? 'Responder' : 'Enviar'}<Icon name="send"/>
      </button></div>
    </form>}
  </section>
}

export function OpenChat({ environments, onOpen }: {
  environments: {id:string; label:string; connected?:boolean}[]; onOpen: (target: Target) => void
}) {
  const [accessMode,setAccessMode]=useSessionAccessMode()
  const [provider,setProvider]=useSessionProvider()
  const [directory, setDirectory] = useState('')
  const defaults = useContext(SessionDefaultsContext)
  const [environment, choose] = useState<string>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const available = environments.filter(env => env.connected)
  const selected = available.find(env => env.id === (environment ?? defaults.environmentId)) ?? available[0]
  async function open(event: FormEvent) {
    event.preventDefault()
    if (!selected || busy) return
    setBusy(true); setError('')
    try {
      const result = await window.mirai!.command(command('chat.open', { environmentId: selected.id }, { cwd: directory,provider,accessMode }))
      onOpen(result.target as Target)
    } catch (err) { setError(String(err)) } finally { setBusy(false) }
  }
  return <form className="open-chat" onSubmit={open}>
    {available.length > 1 && <label>Ambiente<select value={selected?.id} onChange={e => choose(e.target.value)}>
      {available.map(env => <option key={env.id} value={env.id}>{env.label}</option>)}</select></label>}
    <ProviderPicker label="Provedor da principal" value={provider} onChange={setProvider}/>
    <AccessModePicker label="Modo de acesso da principal" value={accessMode} onChange={setAccessMode}/>
    <label>Pasta do workspace<input required value={directory} placeholder="Caminho absoluto no ambiente"
      onChange={e => setDirectory(e.target.value)}/></label>
    <button type="submit" disabled={!selected || !directory.trim() || busy}>Abrir conversa principal</button>
    {error && <p role="alert">{error}</p>}
  </form>
}
