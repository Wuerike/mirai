import { useContext, useEffect, useRef, useState, type FormEvent } from 'react'
import { command, type Target } from '@mirai/contracts'
import { AccessModePicker } from './AccessModePicker'
import { ProviderPicker } from './ProviderPicker'
import { SessionDefaultsContext, storeSessionDefaults, type SessionDefaults } from './defaults'

type Environment = { id: string; label: string; connected?: boolean }
type Action = { kind: 'settings'; onSave: (defaults: SessionDefaults) => void }
  | { kind: 'global'; onOpen: (target: Target) => void }

export function SessionDialog({environments, action, close}: {
  environments: Environment[]; action: Action; close: () => void
}) {
  const setup = action.kind === 'settings'
  const defaults = useContext(SessionDefaultsContext)
  const [archiveDays,setArchiveDays]=useState(String(defaults.archiveDays))
  const [accessMode,setAccessMode]=useState(defaults.accessMode)
  const [provider, setProvider] = useState(defaults.provider)
  const firstAvailable = environments.find(env => env.connected)?.id ?? ''
  const [environmentId, setEnvironment] = useState(defaults.environmentId || (setup ? '' : firstAvailable))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const attempt = useRef<{environmentId: string; provider: string; accessMode:string; id: string} | undefined>(undefined)
  const selected = environments.find(env => env.id === environmentId)
  const title = setup ? 'Configurações do Mirai' : 'Nova global'

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    try {
      if (action.kind === 'settings') {
        const value = {environmentId, provider, accessMode,archiveDays:Number(archiveDays)}
        storeSessionDefaults(value)
        action.onSave(value)
      } else {
        if (!selected?.connected) return
        if (attempt.current?.environmentId !== environmentId || attempt.current.provider !== provider || attempt.current.accessMode !== accessMode) {
          attempt.current = {environmentId, provider, accessMode, id: crypto.randomUUID()}
        }
        const result = await window.mirai!.command(command('global.open', {environmentId}, {provider,accessMode}, attempt.current.id))
        action.onOpen(result.target as Target)
      }
      close()
    } catch (reason) { setError(String(reason)) }
    finally { setBusy(false) }
  }

  return <dialog ref={dialog} className="session-dialog" aria-labelledby="session-dialog-title"
    onCancel={event => {event.preventDefault(); if (!busy) close()}}>
    <h2 id="session-dialog-title">{title}</h2>
    <p>{setup ? 'Escolha os padrões de sessão e arquivamento.' : 'Estas escolhas valem apenas para esta conversa.'}</p>
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <label>{setup ? 'Ambiente padrão' : 'Ambiente'}<select value={environmentId} onChange={e => setEnvironment(e.target.value)}>
          {setup && <option value="">Primeiro ambiente conectado</option>}
          {environmentId && !selected && <option disabled value={environmentId}>{environmentId} · indisponível</option>}
          {environments.map(env => <option key={env.id} value={env.id} disabled={!setup && !env.connected}>
            {env.label}{!env.connected && ' · indisponível'}
          </option>)}
        </select></label>
        <ProviderPicker label={setup ? 'Provedor padrão' : 'Provedor'} value={provider} onChange={setProvider}/>
        <AccessModePicker label={setup ? 'Modo de acesso padrão' : 'Modo de acesso'} value={accessMode} onChange={setAccessMode}/>
        {setup && <label>Prazo padrão de exclusão (dias)<input type="number" min={1} step={1} required value={archiveDays} onChange={e=>setArchiveDays(e.target.value)}/></label>}
      </fieldset>
      {!setup && !selected?.connected && <p role="status">Escolha um ambiente conectado para abrir a conversa.</p>}
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" disabled={busy} onClick={close}>Cancelar</button>
        <button type="submit" disabled={busy || (!setup && !selected?.connected)}>
          {setup ? 'Salvar padrões' : busy ? 'Abrindo…' : 'Abrir conversa'}
        </button></footer>
    </form>
  </dialog>
}
