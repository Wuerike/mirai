import { useState, type FormEvent } from 'react'
import { command, isRecord, type Event, type Target } from '@mirai/contracts'
import { ProviderPicker, providerLabel } from '../sessions/ProviderPicker'
import type { Session } from '../navigation'

export function Conversation({ session, connected, uncertain, archived, previousMessages }: { archived?:boolean;previousMessages?:Event[];session: Session; connected: boolean; uncertain: Event[] }) {
  const [draft, setDraft] = useState('')
  const [answers, setAnswers] = useState<Record<string,string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const job=session.assignment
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
  async function decide(id: unknown, decision: string) {
    setBusy(true); setError('')
    try { await window.mirai!.command(command('delivery.decide', session.target, { delegationId: id, decision })) }
    catch (err) { setError(String(err)) } finally { setBusy(false) }
  }
  async function sessionAction(action: string) {
    setBusy(true); setError('')
    try { await window.mirai!.command(command(action,session.target)) }
    catch (err) {setError(String(err))} finally {setBusy(false)}
  }
  return <>
    {!archived && session.previous && !session.historyAllowed && <div className="review">
      <button type="button" disabled={!connected || busy} onClick={()=>void sessionAction('chat.allowHistory')}>Permitir leitura das conversas anteriores</button>
    </div>}
    {!archived && session.intervention && <div className="review"><button type="button" disabled={!connected || busy}
      onClick={()=>void sessionAction('chat.reconnect')}>Reconectar agente</button></div>}
    <section className="messages" aria-label="Mensagens" role="log">
      {session.messages.length ? session.messages.map(event => <article key={event.sequence}>
        <strong>{event.payload.role === 'user' ? 'Você' : event.payload.role === 'result' ? 'Resultado da adicional' : providerLabel(session.provider)}</strong>
        <div>{String(event.payload.text ?? '')}</div></article>) : <p>Nenhuma mensagem nesta conversa.</p>}
    </section>
    {!!previousMessages?.length && <details className="messages"><summary>Conversas anteriores ao reset</summary>
      {previousMessages.map(e=><article key={e.sequence}><strong>{e.payload.role==='user'?'Você':providerLabel(session.provider)}</strong><div>{String(e.payload.text)}</div></article>)}
    </details>}
    {!archived && uncertain.map(event => <section className="review" key={event.sequence}>
      <h3>Entrega incerta</h3>
      <p>Confira as mensagens desta conversa antes de decidir sobre o resultado.</p>
      <button type="button" disabled={!connected || busy} onClick={() => void decide(event.payload.delegationId, 'received')}>Já recebi o resultado</button>
      <button type="button" disabled={!connected || busy} onClick={() => void decide(event.payload.delegationId, 'resend')}>Autorizar reenvio</button>
    </section>)}
    {!archived && <form className="composer" onSubmit={send}>
      {questions.length ? questions.map(q => <label key={String(q.id)}>{String(q.question)}
        <input required type={q.isSecret ? 'password' : 'text'} list={'options-' + q.id}
          value={answers[String(q.id)] ?? ''} onChange={e => setAnswers({ ...answers, [String(q.id)]: e.target.value })}/>
        {Array.isArray(q.options) && <datalist id={'options-' + q.id}>{q.options.filter(isRecord).map(o =>
          <option key={String(o.label)} value={String(o.label)} />)}</datalist>}
      </label>) : <label>Mensagem<textarea required rows={3} value={draft} onChange={e => setDraft(e.target.value)}/></label>}
      {session.status && <span role="status">{session.status}</span>}
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={!connected || busy || !available || (questions.length ? questions.some(q => !answers[String(q.id)]?.trim()) : !draft.trim())}>
        {question ? 'Responder' : 'Enviar'}
      </button>
    </form>}
  </>
}

export function OpenChat({ environments, onOpen }: {
  environments: {id:string; label:string; connected?:boolean}[]; onOpen: (target: Target) => void
}) {
  const [provider,setProvider]=useState('codex')
  const [directory, setDirectory] = useState('')
  const [environment, choose] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const available = environments.filter(env => env.connected)
  const selected = available.find(env => env.id === environment) ?? available[0]
  async function open(event: FormEvent) {
    event.preventDefault()
    if (!selected || busy) return
    setBusy(true); setError('')
    try {
      const result = await window.mirai!.command(command('chat.open', { environmentId: selected.id }, { cwd: directory,provider }))
      onOpen(result.target as Target)
    } catch (err) { setError(String(err)) } finally { setBusy(false) }
  }
  return <form className="open-chat" onSubmit={open}>
    {available.length > 1 && <label>Ambiente<select value={selected?.id} onChange={e => choose(e.target.value)}>
      {available.map(env => <option key={env.id} value={env.id}>{env.label}</option>)}</select></label>}
    <ProviderPicker label="Provedor da principal" value={provider} onChange={setProvider}/>
    <label>Pasta do workspace<input required value={directory} placeholder="Caminho absoluto no ambiente"
      onChange={e => setDirectory(e.target.value)}/></label>
    <button type="submit" disabled={!selected || !directory.trim() || busy}>Abrir conversa principal</button>
    {error && <p role="alert">{error}</p>}
  </form>
}
