import { useContext, useEffect, useRef, useState, type FormEvent } from 'react'
import { AccessModePicker } from './AccessModePicker'
import { ProviderPicker } from './ProviderPicker'
import { SessionDefaultsContext, storeSessionDefaults, type SessionDefaults } from './defaults'

type Environment = { id: string; label: string; connected?: boolean }
type Action = { kind: 'settings'; onSave: (defaults: SessionDefaults) => void }

export function SessionDialog({environments, action, close}: {
  environments: Environment[]; action: Action; close: () => void
}) {
  const defaults = useContext(SessionDefaultsContext)
  const [archiveDays,setArchiveDays]=useState(String(defaults.archiveDays))
  const [accessMode,setAccessMode]=useState(defaults.accessMode)
  const [provider, setProvider] = useState(defaults.provider)
  const [environmentId, setEnvironment] = useState(defaults.environmentId)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const selected = environments.find(env => env.id === environmentId)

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
      const value = {environmentId, provider, accessMode,archiveDays:Number(archiveDays)}
      storeSessionDefaults(value)
      action.onSave(value)
      close()
    } catch (reason) { setError(String(reason)) }
    finally { setBusy(false) }
  }

  return <dialog ref={dialog} className="session-dialog" aria-labelledby="session-dialog-title"
    onCancel={event => {event.preventDefault(); if (!busy) close()}}>
    <h2 id="session-dialog-title">Configurações do Mirai</h2>
    <p>Escolha os padrões de sessão e arquivamento.</p>
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <label>Ambiente padrão<select value={environmentId} onChange={e => setEnvironment(e.target.value)}>
          <option value="">Primeiro ambiente conectado</option>
          {environmentId && !selected && <option disabled value={environmentId}>{environmentId} · indisponível</option>}
          {environments.map(env => <option key={env.id} value={env.id}>
            {env.label}{!env.connected && ' · indisponível'}
          </option>)}
        </select></label>
        <ProviderPicker label="Provedor padrão" value={provider} onChange={setProvider}/>
        <AccessModePicker label="Modo de acesso padrão" value={accessMode} onChange={setAccessMode}/>
        <label>Prazo padrão de exclusão (dias)<input type="number" min={1} step={1} required value={archiveDays} onChange={e=>setArchiveDays(e.target.value)}/></label>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" disabled={busy} onClick={close}>Cancelar</button>
        <button type="submit" disabled={busy}>Salvar padrões</button></footer>
    </form>
  </dialog>
}
