import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { command, type Data, type Event, type Target } from '@mirai/contracts'
import { Icon } from '../Icon'
import { Markdown } from './Markdown'
import { MessageImages } from './Attachments'
import { fillComposer } from './Composer'
import type { MarkdownActions } from './Timeline'

/** Above this height (24rem) a message folds behind "Mostrar mensagem inteira". */
const tall = 384

function time(ms: number) { return new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) }

function RewindDialog({ turns, files, busy, close, confirm }: { turns: number; files: boolean; busy: boolean; close: () => void; confirm: (restore: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [restore, setRestore] = useState(false)
  useEffect(() => { const dialog = ref.current!; dialog.showModal(); return () => dialog.close() }, [])
  return <dialog ref={ref} className="lifecycle rewind-dialog" aria-label="Voltar até aqui" onCancel={close}>
    <h2>Voltar até esta mensagem?</h2>
    <p>{turns === 1 ? '1 turno sai' : `${turns} turnos saem`} da conversa e {turns === 1 ? 'fica' : 'ficam'} em “Conversas anteriores”. O texto da mensagem volta para o campo de mensagem.</p>
    {files && <label className="rewind-files"><input type="checkbox" checked={restore} onChange={e => setRestore(e.target.checked)}/>Restaurar também os arquivos</label>}
    <p className="field-hint">Edições feitas por mirai_file não são restauradas.</p>
    <div className="rewind-actions">
      <button type="button" onClick={close}>Cancelar</button>
      <button type="button" className="home-primary" disabled={busy} onClick={() => confirm(restore)}>Voltar até aqui</button>
    </div>
  </dialog>
}

/**
 * The person's message: a bubble on the right; on hover its time, copy, "Voltar até aqui" and "Ramificar daqui"
 * (only on a message that opened a turn, never while a turn runs).
 */
export function UserMessage({ event, turnId, markdown, target, running, readOnly, onOpen }: {
  event: Event; turnId?: string; markdown: MarkdownActions; target: Target; running?: boolean; readOnly?: boolean; onOpen?: (target: Target) => void
}) {
  const text = String(event.payload.text ?? ''), at = Number(event.payload.at)
  const bubble = useRef<HTMLDivElement>(null)
  const [folded, setFolded] = useState<boolean>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [confirming, setConfirming] = useState<{ turns: number; files: boolean }>()
  useLayoutEffect(() => { if (folded === undefined && (bubble.current?.scrollHeight ?? 0) > tall) setFolded(true) }, [folded])
  if (event.payload.role === 'result') return <div className="user-message result"><div className="user-bubble">
    <strong>Resultado da adicional</strong><Markdown text={text} {...markdown}/></div></div>
  const actions = !readOnly && !!onOpen && turnId !== undefined
  async function run<T>(action: () => Promise<T>) {
    setBusy(true); setError('')
    try { return await action() } catch (err) { setError(String(err)); return undefined } finally { setBusy(false) }
  }
  const call = (action: string, payload: Data) => window.mirai!.command(command(action, target, { turnId, ...payload }))
  async function rewind(restoreFiles: boolean) {
    if (await run(() => call('chat.rewind', { restoreFiles }))) { setConfirming(undefined); fillComposer(target.conversationId ?? '', text) }
  }
  async function fork() {
    const result = await run(() => call('chat.fork', {}))
    if (result?.target) onOpen?.(result.target as Target)
  }
  const disabled = busy || running
  return <div className="user-message">
    <div className={`user-bubble${folded ? ' folded' : ''}`} ref={bubble}><MessageImages attachments={event.payload.attachments} target={target}/>{text}</div>
    {folded && <button type="button" className="ghost-button user-unfold" onClick={() => setFolded(false)}>Mostrar mensagem inteira</button>}
    <div className="user-actions">
      {Number.isFinite(at) && <time dateTime={new Date(at).toISOString()}>{time(at)}</time>}
      <button type="button" className="ghost-button" aria-label="Copiar mensagem" title={copied ? 'Copiado' : 'Copiar'}
        onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}><Icon name={copied ? 'check' : 'copy'}/></button>
      {actions && <>
        <button type="button" className="ghost-button" disabled={disabled} title={running ? 'Aguarde o turno terminar' : undefined}
          onClick={() => void run(() => call('chat.rewind', { dryRun: true })).then(r => r && setConfirming({ turns: Number(r.turns), files: r.files === true }))}>
          <Icon name="rewind"/>Voltar até aqui</button>
        <button type="button" className="ghost-button" disabled={disabled} title={running ? 'Aguarde o turno terminar' : undefined}
          onClick={() => void fork()}><Icon name="branchFrom"/>Ramificar daqui</button>
      </>}
    </div>
    {error && <p className="user-error" role="alert">{error.replace(/^Error: /, '')}</p>}
    {confirming && <RewindDialog {...confirming} busy={busy} close={() => setConfirming(undefined)} confirm={restore => void rewind(restore)}/>}
  </div>
}
